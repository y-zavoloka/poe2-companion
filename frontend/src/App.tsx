import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { KeyboardEvent } from 'react'
import { api } from './api/client'
import type { Catalog, FilterOptions, LootItem, PreviewRequest, SavedPreset } from './api/client'
import { Configuration } from './components/Configuration'
import { CustomItemDialog, OutputDialog } from './components/Dialogs'
import { Currency, Rules, Scene } from './components/Scene'
import { Settings } from './components/Settings'
import { downloadFile, filterFileName, initialScenario } from './domain/filter'

const tabs = [
  { id: 'preview', label: 'Preview' },
  { id: 'currency', label: 'Currency' },
  { id: 'rules', label: 'Rules' },
  { id: 'configuration', label: 'Configuration' },
] as const

type Tab = (typeof tabs)[number]['id']
type Action = ReturnType<typeof api.savePreset>

function Header({ onOutput, onDownload }: { onOutput?: () => void; onDownload?: () => void }) {
  return (
    <header className="site-header">
      <div className="header-layout">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            ◇
          </span>
          <span className="brand-title">PoE 2 Companion</span>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="button secondary"
            disabled={!onOutput}
            onClick={onOutput}
          >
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
    </header>
  )
}

function TabList({ tab, onTab }: { tab: Tab; onTab: (tab: Tab) => void }) {
  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    const active = tabs.findIndex((item) => item.id === tab)
    const directions: Record<string, number> = {
      ArrowLeft: (active + tabs.length - 1) % tabs.length,
      ArrowRight: (active + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }
    const index = directions[event.key]
    const next = index === undefined ? undefined : tabs[index]
    if (!next) return
    event.preventDefault()
    onTab(next.id)
    event.currentTarget.querySelector<HTMLButtonElement>(`#tab-${next.id}`)?.focus()
  }

  return (
    <div className="tab-strip" role="tablist" aria-label="Filter workspace" onKeyDown={keyDown}>
      {tabs.map((item) => (
        <button
          type="button"
          className="tab"
          id={`tab-${item.id}`}
          key={item.id}
          role="tab"
          aria-controls={`panel-${item.id}`}
          aria-selected={tab === item.id}
          tabIndex={tab === item.id ? 0 : -1}
          onClick={() => onTab(item.id)}
        >
          {item.label}
        </button>
      ))}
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

  const request: PreviewRequest = {
    options,
    catalog: imported,
    scenarioId: scenarioId || undefined,
    areaLevel,
    customItems: items,
  }
  const preview = useQuery({
    queryKey: ['preview', request],
    queryFn: ({ signal }) => api.preview(request, signal),
    staleTime: 60_000,
    gcTime: 60_000,
  })
  const presets = useQuery({
    queryKey: ['presets'],
    queryFn: ({ signal }) => api.presets(signal),
    enabled: tab === 'configuration',
  })
  const save = useMutation({
    mutationFn: (name: string): Action => api.savePreset({ name, options, catalog: imported }),
    onSuccess: async () => cache.invalidateQueries({ queryKey: ['presets'] }),
  })
  const remove = useMutation({
    mutationFn: (id: string) => api.deletePreset(id),
    onSuccess: async () => cache.invalidateQueries({ queryKey: ['presets'] }),
  })

  function selectScenario(id: string) {
    setScenarioId(id)
    setAreaLevel(undefined)
    setSelectedIndex(null)
    if (catalog.scenarios[id]?.compareFootprints) setShowHidden(true)
  }

  function adopt(next: Catalog | undefined, settings: FilterOptions) {
    const nextCatalog = next ?? builtIn
    const chosen = initialScenario(nextCatalog, scenarioId) ?? ''
    setImported(next)
    setOptions(settings)
    setScenarioId(chosen)
    setAreaLevel(undefined)
    setSelectedIndex(null)
    setShowHidden(nextCatalog.scenarios[chosen]?.compareFootprints ?? false)
  }

  async function importConfig(next: Catalog) {
    const nextScenario = initialScenario(next, scenarioId)
    const candidate: PreviewRequest = {
      catalog: next,
      options: next.defaults,
      scenarioId: nextScenario,
      areaLevel: undefined,
      customItems: items,
    }
    const accepted = await api.preview(candidate)
    cache.setQueryData(['preview', candidate], accepted)
    adopt(next, accepted.options)
  }

  function loadPreset(preset: SavedPreset) {
    adopt(preset.catalog ?? undefined, preset.options)
  }

  function addItem(item: LootItem) {
    if (items.length >= 100) return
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
      <Header onOutput={available ? () => setDialog('output') : undefined} onDownload={download} />
      <main className="page-shell">
        <div className="page-intro">
          <h1 className="intro-title">Loot filter</h1>
        </div>
        <Settings catalog={catalog} options={options} onOptions={setOptions} />
        <TabList tab={tab} onTab={setTab} />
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
              onAreaLevel={setAreaLevel}
              onShowHidden={setShowHidden}
              onSelected={setSelectedIndex}
              onCustomItem={() => setDialog('custom')}
              onRemoveCustomItem={(index) => {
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
            <Currency preview={available} areaLevel={areaLevel} onAreaLevel={setAreaLevel} />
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
          {tab === 'configuration' && (
            <Configuration
              catalog={catalog}
              options={options}
              presets={presets.data}
              presetError={presets.error}
              onApply={importConfig}
              onReset={() => adopt(undefined, builtIn.defaults)}
              onSave={async (name) => {
                await save.mutateAsync(name)
              }}
              onLoad={loadPreset}
              onDelete={async (preset) => {
                await remove.mutateAsync(preset.id)
              }}
            />
          )}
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

export function App() {
  const catalog = useQuery({
    queryKey: ['catalog'],
    queryFn: ({ signal }) => api.catalog(signal),
    staleTime: Infinity,
  })

  if (catalog.data) return <Workshop builtIn={catalog.data} />

  return (
    <>
      <Header />
      <main className="page-shell">
        <h1 className="intro-title">Loot filter</h1>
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
    </>
  )
}
