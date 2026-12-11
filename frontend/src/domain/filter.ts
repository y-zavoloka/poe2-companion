import type { Catalog, FilterOptions, LootItem } from '../api/client'

export function itemName(item: LootItem) {
  return item.name || item.BaseType || 'Item'
}

export function itemMeta(item: LootItem) {
  const details: string[] = []
  if (item.GemLevel) details.push(`Gem ${item.GemLevel}`)
  if (item.WaystoneTier) details.push(`T${item.WaystoneTier}`)
  if (item.StackSize && item.StackSize > 1) details.push(`×${item.StackSize}`)
  return details.join(' · ')
}

export function footprint(item: LootItem) {
  if (!item.Width || !item.Height) return ''
  return `${item.Width} × ${item.Height} · ${item.Width * item.Height} cells`
}

export function filterFileName(options: FilterOptions) {
  return (
    `poe2-${options.profile}-${options.build}-${options.theme}`.replace(/[^a-z0-9_-]/gi, '-') +
    '.filter'
  )
}

export function formatCondition(condition: readonly unknown[]) {
  const [field, operator, value] = condition
  const fields = Array.isArray(value) ? value.join(', ') : String(value)
  return `${String(field)} ${String(operator)} ${fields}`
}

export function filterItems(query: string, item: LootItem) {
  const search = query.trim().toLowerCase()
  return [itemName(item), item.Class, item.Rarity, itemMeta(item)]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(search)
}

export function initialScenario(catalog: Catalog, requested?: string | null) {
  if (requested && Object.hasOwn(catalog.scenarios, requested)) return requested
  return Object.keys(catalog.scenarios)[0]
}

export function downloadFile(name: string, text: string, mimeType: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
