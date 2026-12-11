import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Catalog, FilterOptions, SavedPreset } from '../api/client'
import { Configuration } from './Configuration'

const options: FilterOptions = {
  profile: 'maps',
  theme: 'green',
  build: 'generic',
  mapTier: 12,
  audio: true,
}

const catalog: Catalog = {
  defaults: { ...options, profile: 'start' },
  builds: {},
  themes: {},
  scenarios: {},
  rules: [{ id: 'currency', label: 'Currency', action: 'Show', conditions: [] }],
}

function renderConfiguration(overrides: Partial<ComponentProps<typeof Configuration>> = {}) {
  const props: ComponentProps<typeof Configuration> = {
    catalog,
    options,
    presets: [],
    presetError: null,
    loadingMorePresets: false,
    onMorePresets: undefined,
    onRetryPresets: vi.fn(),
    onApply: vi.fn(async (readCatalog) => {
      await readCatalog()
      return true
    }),
    onReset: vi.fn(),
    onSave: vi.fn(),
    onLoad: vi.fn(),
    onDelete: vi.fn(),
    ...overrides,
  }
  return { ...render(<Configuration {...props} />), props, user: userEvent.setup() }
}

afterEach(() => vi.restoreAllMocks())

describe('portable configuration controls', () => {
  it('reads, validates, and forwards a selected JSON file for application', async () => {
    const applyCatalog = vi.fn()
    const applyResult = Promise.withResolvers<boolean>()
    const { user } = renderConfiguration({
      onApply: async (readCatalog) => {
        applyCatalog(await readCatalog())
        return applyResult.promise
      },
    })
    const imported = { ...catalog, defaults: { ...options, audio: false } }
    const file = new File([JSON.stringify(imported)], 'quiet-maps.json', {
      type: 'application/json',
    })
    const picker = screen.getByLabelText<HTMLInputElement>('Import configuration file')
    const openPicker = vi.spyOn(picker, 'click')
    const importButton = screen.getByRole('button', { name: 'Import JSON' })

    await user.click(importButton)
    expect(openPicker).toHaveBeenCalledOnce()
    await user.upload(picker, file)

    await waitFor(() => expect(applyCatalog).toHaveBeenCalledWith(imported))
    expect(importButton).toBeDisabled()
    expect(screen.getByRole('textbox', { name: 'Configuration JSON' })).toHaveAttribute('readonly')

    applyResult.resolve(true)
    expect(await screen.findByRole('status')).toHaveTextContent('Configuration applied.')
    expect(importButton).toBeEnabled()
    expect(picker.files).toHaveLength(0)
  })

  it('keeps an unapplied edit if the selected file cannot be read', async () => {
    const { user } = renderConfiguration()
    const editor = screen.getByRole('textbox', { name: 'Configuration JSON' })
    await user.clear(editor)
    await user.paste('{"my": "draft"}')

    const file = new File(['{}'], 'unreadable.json', { type: 'application/json' })
    vi.spyOn(file, 'text').mockRejectedValue(new Error('File is no longer available.'))
    await user.upload(screen.getByLabelText('Import configuration file'), file)

    expect(await screen.findByRole('alert')).toHaveTextContent('The file could not be read.')
    expect(editor).toHaveValue('{"my": "draft"}')
  })

  it('downloads the active settings while leaving draft edits intact until reset', async () => {
    const { props, user } = renderConfiguration()
    const editor = screen.getByRole('textbox', { name: 'Configuration JSON' })
    const exportBlob = vi.spyOn(URL, 'createObjectURL')
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    await user.clear(editor)
    await user.paste('{"my": "draft"}')

    await user.click(screen.getByRole('button', { name: 'Download JSON' }))

    expect(click).toHaveBeenCalledOnce()
    expect(click.mock.contexts[0]).toHaveProperty('download', 'poe2-filter-config.json')
    const blob = exportBlob.mock.calls[0]?.[0] as Blob
    expect(blob.type).toBe('application/json')
    expect(JSON.parse(await blob.text())).toEqual({ ...catalog, defaults: options })
    expect(editor).toHaveValue('{"my": "draft"}')

    await user.click(screen.getByRole('button', { name: 'Restore defaults' }))
    expect(props.onReset).toHaveBeenCalledOnce()
    expect(screen.getByRole('status')).toHaveTextContent('Default configuration restored.')
    expect(editor).toHaveValue(JSON.stringify({ ...catalog, defaults: options }, null, 2) + '\n')
  })
})

describe('saved preset controls', () => {
  it('loads a chosen preset and clears an unapplied edit', async () => {
    const preset: SavedPreset = {
      id: 'quiet-campaign',
      name: 'Quiet campaign',
      createdAt: '2026-12-12T01:00:00Z',
      options: { ...catalog.defaults, audio: false },
    }
    const { props, rerender, user } = renderConfiguration({ presets: undefined })
    const region = within(screen.getByRole('region', { name: 'Saved presets' }))
    expect(region.getByRole('status')).toHaveTextContent('Loading presets')

    rerender(<Configuration {...props} presets={[preset]} />)
    const editor = screen.getByRole('textbox', { name: 'Configuration JSON' })
    await user.clear(editor)
    await user.paste('{"my": "draft"}')
    await user.click(region.getByRole('button', { name: 'Load Quiet campaign' }))

    expect(props.onLoad).toHaveBeenCalledWith(preset)
    expect(screen.getByRole('status')).toHaveTextContent('Preset loaded.')
    expect(editor).toHaveValue(JSON.stringify({ ...catalog, defaults: options }, null, 2) + '\n')
  })

  it('preserves the preset name for retry when saving fails', async () => {
    const onSave = vi
      .fn<(name: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error('The preset could not be saved.'))
      .mockResolvedValueOnce(undefined)
    const { user } = renderConfiguration({ onSave })
    const name = screen.getByRole('textbox', { name: 'Preset name' })
    const save = screen.getByRole('button', { name: 'Save preset' })
    await user.type(name, '  Quiet maps  ')

    await user.click(save)
    expect(await screen.findByRole('alert')).toHaveTextContent('The preset could not be saved.')
    expect(name).toHaveValue('  Quiet maps  ')
    expect(save).toBeEnabled()

    await user.click(save)
    expect(await screen.findByRole('status')).toHaveTextContent('Preset saved.')
    expect(name).toHaveValue('')
    expect(onSave).toHaveBeenNthCalledWith(1, 'Quiet maps')
    expect(onSave).toHaveBeenNthCalledWith(2, 'Quiet maps')
  })
})
