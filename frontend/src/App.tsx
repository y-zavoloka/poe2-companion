import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { api } from './api/client'
import type { Catalog, FilterOptions, LootItem, PreviewRequest, SavedPreset } from './api/client'
import { Configuration } from './components/Configuration'
import { CustomItemDialog, OutputDialog } from './components/Dialogs'
import { Economy } from './components/Economy'
import { Currency, Rules, Scene } from './components/Scene'
import { Settings } from './components/Settings'
import { WorkspaceTabs } from './components/WorkspaceTabs'
import { downloadFile, filterFileName, initialScenario } from './domain/filter'

const tabs = [
  { id: 'preview', label: 'Preview' },
  { id: 'currency', label: 'Currency' },
  { id: 'rules', label: 'Rules' },
  { id: 'configuration', label: 'Configuration' },
] as const

type Tab = (typeof tabs)[number]['id']
type Workspace = 'filter' | 'economy'
const PRESET_PAGE_SIZE = 25
const PRESETS_KEY = ['presets'] as const

function previewKey(request: PreviewRequest) {
  return ['preview', request] as const
}

function Header({ workspace }: { workspace: Workspace }) {
  return (
    <header className="site-header">
      <div className="header-layout">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            ◇
          </span>
          <span className="brand-title">PoE 2 Companion</span>
        </div>
        <nav className="workspace-nav" aria-label="Workspaces">
          <a href="#filter" aria-current={workspace === 'filter' ? 'page' : undefined}>
            Filter
          </a>
          <a href="#economy" aria-current={workspace === 'economy' ? 'page' : undefined}>
            Economy
          </a>
        </nav>
      </div>
    </header>
  )
}

function FilterIntro({ onOutput, onDownload }: { onOutput?: () => void; onDownload?: () => void }) {
  return (
    <div className="page-intro filter-intro">
      <h1 className="intro-title">Loot filter</h1>
      <div className="header-actions">
        <button type="button" className="button secondary" disabled={!onOutput} onClick={onOutput}>
          Filter source
        </button>
        <button
          type="button"
          className="button primary"
          disabled={!onDownload}
          onClick={onDownload}
        >
          Download .filter
        </button>
      </div>
    </div>
  )
}

function Workshop({ builtIn }: { builtIn: Catalog }) {
  const [imported, setImported] = useState<Catalog>()
  const catalog = imported ?? builtIn
  const [options, setOptions] = useState(builtIn.defaults)
  const [scenarioId, setScenarioId] = useState(
    () => initialScenario(builtIn, new URLSearchParams(location.search).get('scene')) ?? '',
  )
  const [areaLevel, setAreaLevel] = useState<number>()
  const [items, setItems] = useState<LootItem[]>([])
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const [showHidden, setShowHidden] = useState(
    () => builtIn.scenarios[scenarioId]?.compareFootprints ?? false,
  )
  const [tab, setTab] = useState<Tab>('preview')
  const [dialog, setDialog] = useState<'output' | 'custom'>()
  const cache = useQueryClient()
  const activeImport = useRef<AbortController | null>(null)

  useEffect(() => () => activeImport.current?.abort(), [])

  const request: PreviewRequest = {
    options,
    catalog: imported,
    scenarioId: scenarioId || undefined,
    areaLevel,
    customItems: items,
  }
  const preview = useQuery({
    queryKey: previewKey(request),
    queryFn: ({ signal }) => api.preview(request, signal),
    staleTime: 60_000,
    gcTime: 60_000,
  })
  const presets = useInfiniteQuery({
    queryKey: PRESETS_KEY,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      api.presets({ limit: PRESET_PAGE_SIZE, offset: pageParam }, signal),
    getNextPageParam: (lastPage, _pages, offset) =>
      lastPage.length === PRESET_PAGE_SIZE ? offset + PRESET_PAGE_SIZE : undefined,
    enabled: tab === 'configuration',
  })
  const save = useMutation({
    mutationFn: api.savePreset,
    onSuccess: async () => cache.invalidateQueries({ queryKey: PRESETS_KEY }),
  })
  const remove = useMutation({
    mutationFn: api.deletePreset,
    onSuccess: async () => cache.invalidateQueries({ queryKey: PRESETS_KEY }),
  })

  function cancelImport() {
    activeImport.current?.abort()
    activeImport.current = null
  }

  function changeOptions(next: FilterOptions) {
    cancelImport()
    setOptions(next)
  }

  function changeAreaLevel(level: number | undefined) {
    cancelImport()
    setAreaLevel(level)
  }

  function selectScenario(id: string) {
    cancelImport()
    setScenarioId(id)
    setAreaLevel(undefined)
    setSelectedIndex(null)
    if (catalog.scenarios[id]?.compareFootprints) setShowHidden(true)
  }

  function adopt(next: Catalog | undefined, settings: FilterOptions) {
    cancelImport()
    const nextCatalog = next ?? builtIn
    const chosen = initialScenario(nextCatalog, scenarioId) ?? ''
    setImported(next)
    setOptions(settings)
    setScenarioId(chosen)
    setAreaLevel(undefined)
    setSelectedIndex(null)
    setShowHidden(nextCatalog.scenarios[chosen]?.compareFootprints ?? false)
  }

  async function importConfig(readCatalog: () => Promise<Catalog>) {
    cancelImport()
    const controller = new AbortController()
    activeImport.current = controller
    try {
      const next = await readCatalog()
      if (controller.signal.aborted) return false
      const candidate: PreviewRequest = {
        catalog: next,
        options: next.defaults,
        scenarioId: initialScenario(next, scenarioId),
        customItems: items,
      }
      const accepted = await api.preview(candidate, controller.signal)
      if (controller.signal.aborted) return false
      activeImport.current = null
      cache.setQueryData(previewKey({ ...candidate, options: accepted.options }), accepted)
      adopt(next, accepted.options)
      return true
    } catch (error) {
      if (controller.signal.aborted) return false
      throw error
    } finally {
      if (activeImport.current === controller) activeImport.current = null
    }
  }

  function loadPreset(preset: SavedPreset) {
    adopt(preset.catalog ?? undefined, preset.options)
  }

  function addItem(item: LootItem) {
    if (items.length >= 100) return
    cancelImport()
    setItems([...items, item])
    setSelectedIndex((catalog.scenarios[scenarioId]?.items.length ?? 0) + items.length)
    setShowHidden(true)
    setDialog(undefined)
  }

  const available = preview.data
  const filename = available && filterFileName(available.options)
  const download =
    available && filename
      ? () => downloadFile(filename, available.filterText, 'text/plain;charset=utf-8')
      : undefined

  return (
    <>
      <main className="page-shell">
        <FilterIntro
          onOutput={available ? () => setDialog('output') : undefined}
          onDownload={download}
        />
        <Settings catalog={catalog} options={options} onOptions={changeOptions} />
        <WorkspaceTabs label="Filter workspace" tabs={tabs} tab={tab} onTab={setTab} />
        {preview.isPending && (
          <p className="status-line" role="status">
            Evaluating filter…
          </p>
        )}
        {preview.error && (
          <div className="status-line error" role="alert">
            {preview.error.message}
            <button
              type="button"
              className="button quiet compact"
              onClick={() => void preview.refetch()}
            >
              Retry preview
            </button>
          </div>
        )}
        <section
          id="panel-preview"
          role="tabpanel"
          aria-labelledby="tab-preview"
          hidden={tab !== 'preview'}
        >
          {tab === 'preview' && (
            <Scene
              catalog={catalog}
              scenarioId={scenarioId}
              areaLevel={areaLevel}
              preview={available}
              showHidden={showHidden}
              selectedIndex={selectedIndex}
              onScenario={selectScenario}
              onAreaLevel={changeAreaLevel}
              onShowHidden={setShowHidden}
              onSelected={setSelectedIndex}
              onCustomItem={() => setDialog('custom')}
              onRemoveCustomItem={(index) => {
                cancelImport()
                setItems(items.filter((_, position) => position !== index))
                setSelectedIndex(null)
              }}
            />
          )}
        </section>
        <section
          id="panel-currency"
          role="tabpanel"
          aria-labelledby="tab-currency"
          hidden={tab !== 'currency'}
        >
          {tab === 'currency' && (
            <Currency preview={available} areaLevel={areaLevel} onAreaLevel={changeAreaLevel} />
          )}
        </section>
        <section
          id="panel-rules"
          role="tabpanel"
          aria-labelledby="tab-rules"
          hidden={tab !== 'rules'}
        >
          {tab === 'rules' && <Rules preview={available} />}
        </section>
        <section
          id="panel-configuration"
          role="tabpanel"
          aria-labelledby="tab-configuration"
          hidden={tab !== 'configuration'}
        >
          <Configuration
            catalog={catalog}
            options={options}
            presets={presets.data?.pages.flat()}
            presetError={presets.error}
            loadingMorePresets={presets.isFetchingNextPage}
            onMorePresets={presets.hasNextPage ? () => void presets.fetchNextPage() : undefined}
            onRetryPresets={() => void presets.refetch()}
            onApply={importConfig}
            onReset={() => adopt(undefined, builtIn.defaults)}
            onSave={async (name) => {
              await save.mutateAsync({ name, options, catalog: imported })
            }}
            onLoad={loadPreset}
            onDelete={async (preset) => {
              await remove.mutateAsync(preset.id)
            }}
          />
        </section>
      </main>
      {dialog === 'custom' && (
        <CustomItemDialog catalog={catalog} onItem={addItem} onClose={() => setDialog(undefined)} />
      )}
      {dialog === 'output' && available && filename && (
        <OutputDialog
          text={available.filterText}
          filename={filename}
          onClose={() => setDialog(undefined)}
        />
      )}
    </>
  )
}

function FilterWorkspace() {
  const catalog = useQuery({
    queryKey: ['catalog'],
    queryFn: ({ signal }) => api.catalog(signal),
    staleTime: Infinity,
  })

  if (catalog.data) return <Workshop builtIn={catalog.data} />

  return (
    <main className="page-shell">
      <FilterIntro />
      {catalog.error ? (
        <div className="status-line error" role="alert">
          {catalog.error.message}
          <button
            type="button"
            className="button quiet compact"
            onClick={() => void catalog.refetch()}
          >
            Retry
          </button>
        </div>
      ) : (
        <p className="status-line" role="status">
          Loading filter catalog…
        </p>
      )}
    </main>
  )
}

function workspaceFromLocation(): Workspace {
  return location.hash === '#economy' ? 'economy' : 'filter'
}

export function App() {
  const [workspace, setWorkspace] = useState(workspaceFromLocation)
  const [visited, setVisited] = useState(() => new Set([workspace]))

  useEffect(() => {
    function syncWorkspace() {
      const next = workspaceFromLocation()
      setWorkspace(next)
      setVisited((previous) => new Set([...previous, next]))
    }
    window.addEventListener('hashchange', syncWorkspace)
    return () => window.removeEventListener('hashchange', syncWorkspace)
  }, [])

  return (
    <>
      <Header workspace={workspace} />
      {visited.has('filter') && (
        <div hidden={workspace !== 'filter'}>
          <FilterWorkspace />
        </div>
      )}
      {visited.has('economy') && (
        <div hidden={workspace !== 'economy'}>
          <Economy />
        </div>
      )}
    </>
  )
}
