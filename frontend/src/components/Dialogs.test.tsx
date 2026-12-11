import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import type { Catalog, LootItem } from '../api/client'
import { CustomItemDialog, OutputDialog } from './Dialogs'

const catalog: Catalog = {
  defaults: { profile: 'start', theme: 'green', build: 'generic', mapTier: 15, audio: true },
  builds: {},
  themes: {},
  rules: [],
  scenarios: {
    drops: {
      label: 'Map drops',
      areaLevel: 80,
      items: [{ name: 'Tier 15 Waystone', BaseType: 'Waystone (Tier 15)', Class: 'Waystones' }],
    },
  },
}

const text = 'Show\n  Class == "Waystones"\n'
const filename = 'companion.filter'

afterEach(() => vi.restoreAllMocks())

it('copies the rendered filter exactly and downloads it under the displayed file name', async () => {
  const user = userEvent.setup()
  const createUrl = vi.spyOn(URL, 'createObjectURL')
  const downloaded = vi.fn<(name: string, href: string) => void>()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloaded(this.download, this.href)
  })
  render(<OutputDialog text={text} filename={filename} onClose={vi.fn()} />)

  const dialog = within(screen.getByRole('dialog', { name: 'Generated filter' }))
  expect(dialog.getByText(filename)).toBeVisible()
  expect(dialog.getByRole('textbox', { name: 'Filter text' })).toHaveValue(text)

  await user.click(dialog.getByRole('button', { name: 'Copy' }))
  expect(await dialog.findByRole('status')).toHaveTextContent('Filter copied.')
  expect(await navigator.clipboard.readText()).toBe(text)

  await user.click(dialog.getByRole('button', { name: 'Download .filter' }))
  expect(downloaded).toHaveBeenCalledExactlyOnceWith(filename, createUrl.mock.results[0]?.value)
  const file = createUrl.mock.calls[0]?.[0]
  if (!(file instanceof Blob)) throw new Error('Expected a filter file blob')
  expect(file.type).toBe('text/plain;charset=utf-8')
  expect(await file.text()).toBe(text)
})

it('selects the filter text when the clipboard is unavailable and allows closing the dialog', async () => {
  const user = userEvent.setup()
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('Clipboard denied'))
  const close = vi.fn()
  render(<OutputDialog text={text} filename={filename} onClose={close} />)

  const dialog = within(screen.getByRole('dialog', { name: 'Generated filter' }))
  await user.click(dialog.getByRole('button', { name: 'Copy' }))
  expect(await dialog.findByRole('status')).toHaveTextContent(
    'Filter text selected. Use your keyboard shortcut to copy it.',
  )
  const field = dialog.getByRole<HTMLTextAreaElement>('textbox', { name: 'Filter text' })
  expect(field).toHaveFocus()
  expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe(text)

  await user.click(dialog.getByRole('button', { name: 'Close dialog' }))
  expect(close).toHaveBeenCalledOnce()
})

it('fills the item class from a known base and keeps explicitly entered zero values', async () => {
  const user = userEvent.setup()
  const add = vi.fn<(item: LootItem) => void>()
  render(<CustomItemDialog catalog={catalog} onItem={add} onClose={vi.fn()} />)

  const dialog = within(screen.getByRole('dialog', { name: 'Test an item' }))
  await user.type(dialog.getByRole('combobox', { name: 'Base type' }), 'Waystone (Tier 15)')
  expect(dialog.getByRole('combobox', { name: 'Item class' })).toHaveValue('Waystones')
  await user.selectOptions(dialog.getByRole('combobox', { name: 'Rarity' }), 'Rare')
  await user.type(dialog.getByRole('spinbutton', { name: 'Waystone tier' }), '15')
  await user.type(dialog.getByRole('spinbutton', { name: 'Quality' }), '0')
  await user.click(dialog.getByRole('checkbox', { name: 'Identified' }))
  await user.click(dialog.getByRole('checkbox', { name: 'Corrupted' }))
  await user.click(dialog.getByRole('button', { name: 'Add to scene' }))

  expect(add).toHaveBeenCalledExactlyOnceWith({
    name: 'Waystone (Tier 15)',
    BaseType: 'Waystone (Tier 15)',
    Class: 'Waystones',
    Rarity: 'Rare',
    Identified: true,
    Corrupted: true,
    Mirrored: false,
    WaystoneTier: 15,
    Quality: 0,
    StackSize: 1,
  })
})

it('rejects a whitespace-only custom item class and lets the user cancel', async () => {
  const user = userEvent.setup()
  const add = vi.fn()
  const close = vi.fn()
  render(<CustomItemDialog catalog={catalog} onItem={add} onClose={close} />)

  const dialog = within(screen.getByRole('dialog', { name: 'Test an item' }))
  await user.type(dialog.getByRole('combobox', { name: 'Base type' }), 'Unlisted item')
  await user.type(dialog.getByRole('combobox', { name: 'Item class' }), '   ')
  await user.click(dialog.getByRole('button', { name: 'Add to scene' }))

  expect(await dialog.findByRole('alert')).toHaveTextContent('Enter a base type and item class.')
  expect(add).not.toHaveBeenCalled()
  await user.click(dialog.getByRole('button', { name: 'Cancel' }))
  expect(close).toHaveBeenCalledOnce()
  expect(add).not.toHaveBeenCalled()
})
