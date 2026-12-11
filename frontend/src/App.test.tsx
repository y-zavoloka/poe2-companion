import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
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

function mount() {
  const previews: PreviewRequest[] = []
  let presets: SavedPreset[] = []
  const transport = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (url === '/api/v1/catalog') return Response.json(catalog)
    if (url === '/api/v1/filters/preview' && method === 'POST') {
      const request = JSON.parse(String(init?.body)) as PreviewRequest
      previews.push(request)
      return Response.json(fakePreview(request))
    }
    if (url === '/api/v1/presets' && method === 'GET') return Response.json(presets)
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

  it('validates imports and stores presets through the generated API client', async () => {
    const { user, previews, transport } = mount()
    await user.click(await screen.findByRole('tab', { name: 'Configuration' }))
    const editor = screen.getByRole('textbox', { name: 'Configuration JSON' })
    await user.clear(editor)
    await user.paste('{"rules":[]}')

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
})
