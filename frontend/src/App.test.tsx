import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import type {
  Catalog,
  ItemPreview,
  PreviewRequest,
  PreviewResponse,
  SavedPreset,
} from './api/client'

const item = { name: 'Divine Orb', Class: 'Stackable Currency', BaseType: 'Divine Orb' }
const hidden = {
  name: 'Scroll of Wisdom',
  Class: 'Stackable Currency',
  BaseType: 'Scroll of Wisdom',
}

afterEach(() => history.replaceState(null, '', '/'))
const catalog: Catalog = {
  defaults: { profile: 'start', theme: 'green', build: 'generic', mapTier: 15, audio: true },
  themes: { green: { label: 'Green', styles: {} } },
  builds: {
    generic: {
      label: 'Generic',
      weaponClasses: [],
      gearClasses: [],
      focusBases: [],
      description: 'A profile for any build.',
    },
  },
  scenarios: { campaign: { label: 'Campaign test', areaLevel: 11, items: [item, hidden] } },
  rules: [
    {
      id: 'currency',
      label: 'Currency to pick up',
      action: 'Show',
      conditions: [],
    },
  ],
}

function fakePreview(request: PreviewRequest): PreviewResponse {
  const configured = request.catalog ?? catalog
  const options = { ...configured.defaults, ...request.options } as PreviewResponse['options']
  const scenarioId = request.scenarioId ?? 'campaign'
  const scenario = configured.scenarios[scenarioId] ?? catalog.scenarios.campaign!
  const shown: ItemPreview = {
    item,
    ruleId: 'currency',
    style: null,
    source: 'scenario',
    visible: true,
  }
  return {
    options,
    filterText: `# ${options.profile}\nShow\n`,
    scenario: { ...scenario, id: scenarioId, compareFootprints: false },
    items: [
      shown,
      { item: hidden, ruleId: 'cull', style: null, source: 'scenario', visible: false },
      ...(request.customItems ?? []).map((sample): ItemPreview => ({
        ...shown,
        item: sample,
        source: 'custom',
      })),
    ],
    rules: [
      {
        id: 'currency',
        label: 'Currency to pick up',
        action: 'Show',
        conditions: [],
        resolvedStyle: null,
      },
      {
        id: 'cull',
        label: 'Low priority scrolls',
        action: 'Hide',
        conditions: [],
        resolvedStyle: null,
      },
    ],
    currencyFamilies: [],
  }
}

function mount({
  catalogResponse,
  previewResponse,
  initialPresets = [],
  presetStorageUnavailable = false,
}: {
  catalogResponse?: () => Response | undefined
  previewResponse?: (
    request: PreviewRequest,
    signal?: AbortSignal | null,
  ) => Promise<Response> | undefined
  initialPresets?: SavedPreset[]
  presetStorageUnavailable?: boolean
} = {}) {
  const previews: PreviewRequest[] = []
  let presets = initialPresets
  const transport = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (url === '/api/v1/catalog') return catalogResponse?.() ?? Response.json(catalog)
    if (url === '/api/v1/filters/preview' && method === 'POST') {
      const request = JSON.parse(String(init?.body)) as PreviewRequest
      previews.push(request)
      return previewResponse?.(request, init?.signal) ?? Response.json(fakePreview(request))
    }
    if (url.startsWith('/api/v1/presets?') && method === 'GET') {
      if (presetStorageUnavailable) {
        presetStorageUnavailable = false
        return Response.json({ detail: 'Preset storage is unavailable.' }, { status: 503 })
      }
      const params = new URL(url, 'http://localhost').searchParams
      const offset = Number(params.get('offset') ?? 0)
      const limit = Number(params.get('limit') ?? 25)
      return Response.json(presets.slice(offset, offset + limit))
    }
    if (url === '/api/v1/presets' && method === 'POST') {
      const payload = JSON.parse(String(init?.body)) as Pick<
        SavedPreset,
        'name' | 'options' | 'catalog'
      >
      const preset = { id: 'preset-1', createdAt: '2026-12-12T01:00:00Z', ...payload }
      presets = [preset, ...presets]
      return Response.json(preset, { status: 201 })
    }
    if (url === '/api/v1/presets/preset-1' && method === 'DELETE') {
      presets = []
      return new Response(null, { status: 204 })
    }
    return Response.json({ detail: 'Unexpected API request.' }, { status: 404 })
  })
  vi.stubGlobal('fetch', transport)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  )
  return { user: userEvent.setup(), previews, transport }
}

describe('filter workshop', () => {
  it('keeps the active filter tab and its options when visiting Economy', async () => {
    const { user } = mount()
    await screen.findByRole('button', { name: /Divine Orb/ })
    await user.selectOptions(screen.getByRole('combobox', { name: 'Profile' }), 'maps')
    await user.click(screen.getByRole('tab', { name: 'Rules' }))
    await user.click(screen.getByRole('link', { name: 'Economy' }))
    expect(await screen.findByRole('heading', { name: 'Economy' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Download .filter' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Filter' }))
    expect(await screen.findByRole('tabpanel', { name: 'Rules' })).toBeVisible()
    expect(screen.getByRole('combobox', { name: 'Profile' })).toHaveValue('maps')
  })

  it('recovers the catalog and preview without exposing a stale download', async () => {
    const { user, previews } = mount({
      catalogResponse: vi
        .fn<() => Response | undefined>()
        .mockReturnValueOnce(Response.json({ detail: 'Catalog unavailable.' }, { status: 503 })),
      previewResponse: vi
        .fn<() => Promise<Response> | undefined>()
        .mockResolvedValueOnce(Response.json({ detail: 'Preview unavailable.' }, { status: 503 })),
    })
    const download = screen.getByRole('button', { name: 'Download .filter' })
    expect(await screen.findByRole('alert')).toHaveTextContent('Catalog unavailable.')
    expect(download).toBeDisabled()
    expect(previews).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Preview unavailable.')
    expect(screen.getByRole('button', { name: 'Download .filter' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Retry preview' }))
    await screen.findByRole('button', { name: /Divine Orb/ })
    expect(screen.getByRole('button', { name: 'Download .filter' })).toBeEnabled()
    expect(previews).toHaveLength(2)
  })

  it('supports keyboard navigation with wraparound between workspace tabs', async () => {
    const { user } = mount()
    const preview = await screen.findByRole('tab', { name: 'Preview' })
    await user.click(preview)
    await user.keyboard('{ArrowLeft}')

    const configuration = screen.getByRole('tab', { name: 'Configuration' })
    expect(configuration).toHaveFocus()
    expect(configuration).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel', { name: 'Configuration' })).toBeVisible()

    await user.keyboard('{ArrowRight}')
    expect(preview).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Currency' })).toHaveFocus()
    await user.keyboard('{End}')
    expect(configuration).toHaveFocus()
    await user.keyboard('{Home}')
    expect(preview).toHaveFocus()
  })
  it('uses API decisions, changes profiles, and shows the generated filter', async () => {
    const { user, previews } = mount()
    await screen.findByRole('button', { name: /Divine Orb/ })
    expect(screen.queryByRole('button', { name: /Scroll of Wisdom/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: /Show hidden items/ }))
    await user.click(screen.getByRole('button', { name: /Scroll of Wisdom/ }))
    expect(screen.getByText('Low priority scrolls')).toBeInTheDocument()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Profile' }), 'maps')
    await waitFor(() => expect(previews.at(-1)?.options?.profile).toBe('maps'))
    const source = screen.getByRole('button', { name: 'Filter source' })
    await waitFor(() => expect(source).toBeEnabled())
    await user.click(source)
    expect(
      within(screen.getByRole('dialog')).getByRole('textbox', { name: 'Filter text' }),
    ).toHaveValue('# maps\nShow\n')
  })

  it('previews, inspects, and removes a custom drop', async () => {
    const { user, previews } = mount()
    await user.click(await screen.findByRole('button', { name: 'Add custom item' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Test an item' }))
    await user.type(dialog.getByRole('combobox', { name: 'Base type' }), 'Unlisted Orb')
    await user.type(dialog.getByRole('combobox', { name: 'Item class' }), 'Stackable Currency')
    const stackSize = dialog.getByRole('spinbutton', { name: 'Stack size' })
    await user.clear(stackSize)
    await user.type(stackSize, '4')
    await user.click(dialog.getByRole('button', { name: 'Add to scene' }))

    const drop = await screen.findByRole('button', { name: /Unlisted Orb/ })
    expect(previews.at(-1)?.customItems).toEqual([
      expect.objectContaining({
        name: 'Unlisted Orb',
        BaseType: 'Unlisted Orb',
        Class: 'Stackable Currency',
        StackSize: 4,
      }),
    ])

    await user.click(drop)
    expect(drop).toHaveAttribute('aria-pressed', 'true')
    const inspector = within(screen.getByRole('complementary', { name: 'Filter decision' }))
    expect(inspector.getByRole('heading', { name: 'Unlisted Orb' })).toBeInTheDocument()
    expect(inspector.getByText('Currency to pick up')).toBeInTheDocument()

    await user.click(inspector.getByRole('button', { name: 'Remove custom item' }))
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Unlisted Orb/ })).not.toBeInTheDocument(),
    )
    expect(inspector.getByRole('heading', { name: 'Divine Orb' })).toBeInTheDocument()
  })

  it('validates imports and stores presets through the generated API client', async () => {
    const { user, previews, transport } = mount()
    await user.click(await screen.findByRole('tab', { name: 'Configuration' }))
    const editor = screen.getByRole('textbox', { name: 'Configuration JSON' })
    await user.clear(editor)
    await user.paste('{"rules":[]}')

    await user.click(screen.getByRole('tab', { name: 'Preview' }))
    await user.click(screen.getByRole('tab', { name: 'Configuration' }))
    expect(editor).toHaveValue('{"rules":[]}')

    await user.click(screen.getByRole('button', { name: 'Apply JSON' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid configuration')

    await user.clear(editor)
    const imported = { ...catalog, defaults: { ...catalog.defaults, audio: false } }
    await user.paste(JSON.stringify(imported))
    await user.click(screen.getByRole('button', { name: 'Apply JSON' }))
    await screen.findByText('Configuration applied.')
    expect(previews.some((request) => request.catalog?.defaults.audio === false)).toBe(true)
    expect(screen.getByRole('checkbox', { name: 'Filter sounds' })).not.toBeChecked()

    await user.type(screen.getByRole('textbox', { name: 'Preset name' }), 'Quiet campaign')
    await user.click(screen.getByRole('button', { name: 'Save preset' }))
    await screen.findByRole('button', { name: 'Load Quiet campaign' })
    await user.click(screen.getByRole('button', { name: 'Delete Quiet campaign' }))
    await screen.findByText('No presets saved.')
    expect(transport).toHaveBeenCalledWith(
      '/api/v1/presets/preset-1',
      expect.objectContaining({ method: 'DELETE' }),
    )
  })

  it('keeps a newer settings choice when a portable import resolves out of order', async () => {
    const importedPreview = Promise.withResolvers<Response>()
    const { user, previews } = mount({
      previewResponse: (request) => (request.catalog ? importedPreview.promise : undefined),
    })
    await user.click(await screen.findByRole('tab', { name: 'Configuration' }))
    const editor = screen.getByRole('textbox', { name: 'Configuration JSON' })
    const imported = { ...catalog, defaults: { ...catalog.defaults, audio: false } }
    await user.clear(editor)
    await user.paste(JSON.stringify(imported))
    await user.click(screen.getByRole('button', { name: 'Apply JSON' }))
    await waitFor(() => expect(previews.at(-1)?.catalog?.defaults.audio).toBe(false))

    const profile = screen.getByRole('combobox', { name: 'Profile' })
    await user.selectOptions(profile, 'maps')
    importedPreview.resolve(Response.json(fakePreview({ catalog: imported })))

    await screen.findByText('Configuration import canceled because the preview changed.')
    expect(profile).toHaveValue('maps')
    expect(screen.getByRole('checkbox', { name: 'Filter sounds' })).toBeChecked()
  })

  it('loads saved presets beyond the first page', async () => {
    const initialPresets = Array.from({ length: 26 }, (_, index): SavedPreset => ({
      id: `preset-${index}`,
      name: `Test preset ${index + 1}`,
      createdAt: '2026-12-12T01:00:00Z',
      options: catalog.defaults,
    }))
    const { user, transport } = mount({ initialPresets })
    await user.click(await screen.findByRole('tab', { name: 'Configuration' }))
    expect(await screen.findByRole('button', { name: 'Load Test preset 25' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load Test preset 26' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Load more presets' }))
    expect(await screen.findByRole('button', { name: 'Load Test preset 26' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Load Test preset 1' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load more presets' })).not.toBeInTheDocument()
    expect(transport).toHaveBeenCalledWith(
      '/api/v1/presets?limit=25&offset=25',
      expect.objectContaining({ method: 'GET' }),
    )
  })

  it('loads a saved preset with its portable catalog and selects an available scene', async () => {
    const savedCatalog: Catalog = {
      ...catalog,
      scenarios: { maps: { label: 'Atlas test', areaLevel: 80, items: [item] } },
    }
    const options = { ...catalog.defaults, profile: 'maps', mapTier: 12, audio: false } as const
    const { user, previews } = mount({
      initialPresets: [
        {
          id: 'atlas',
          name: 'Atlas setup',
          options,
          catalog: savedCatalog,
          createdAt: '2026-12-12T01:00:00Z',
        },
      ],
    })
    await user.click(await screen.findByRole('tab', { name: 'Configuration' }))
    await user.click(await screen.findByRole('button', { name: 'Load Atlas setup' }))

    expect(screen.getByRole('combobox', { name: 'Profile' })).toHaveValue('maps')
    expect(screen.getByRole('spinbutton', { name: 'Working map tier' })).toHaveValue(12)
    expect(screen.getByRole('checkbox', { name: 'Filter sounds' })).not.toBeChecked()
    await waitFor(() =>
      expect(previews.at(-1)).toMatchObject({ catalog: savedCatalog, scenarioId: 'maps', options }),
    )
    await user.click(screen.getByRole('tab', { name: 'Preview' }))
    expect(screen.getByRole('combobox', { name: 'Scene' })).toHaveValue('maps')
  })

  it('keeps portable configuration available when preset storage is unavailable', async () => {
    const { user } = mount({ presetStorageUnavailable: true })
    await user.click(await screen.findByRole('tab', { name: 'Configuration' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Preset storage is unavailable.')
    await user.type(screen.getByRole('textbox', { name: 'Preset name' }), 'Campaign')
    const save = screen.getByRole('button', { name: 'Save preset' })
    expect(save).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Download JSON' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: 'Retry presets' }))
    await screen.findByText('No presets saved.')
    expect(save).toBeEnabled()
  })
})
