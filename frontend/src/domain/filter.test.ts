import { describe, expect, it } from 'vitest'
import type { Catalog, FilterOptions, LootItem } from '../api/client'
import { configText, parseConfig } from './config'
import { filterFileName, filterItems, footprint, initialScenario, itemMeta } from './filter'

const defaults: FilterOptions = {
  profile: 'start',
  theme: 'green',
  build: 'generic',
  mapTier: 15,
  audio: true,
}
const catalog: Catalog = {
  builds: { generic: { label: 'Generic', weaponClasses: [], gearClasses: [], focusBases: [] } },
  themes: { green: { label: 'Green', styles: {} } },
  defaults,
  scenarios: { campaign: { label: 'Campaign', areaLevel: 11, items: [] } },
  rules: [{ id: 'fallback', label: 'Other loot', action: 'Show', conditions: [] }],
}
const item: LootItem = {
  name: 'Waystone (Tier 15)',
  Class: 'Waystones',
  BaseType: 'Waystone (Tier 15)',
  Rarity: 'Rare',
  Width: 1,
  Height: 2,
  WaystoneTier: 15,
  StackSize: 2,
}

describe('filter display', () => {
  it('composes inventory and tier metadata without ranking the item', () => {
    expect(itemMeta(item)).toBe('T15 · ×2')
    expect(footprint(item)).toBe('1 × 2 · 2 cells')
    expect(footprint({ ...item, Height: null })).toBe('')
    expect(filterItems('  waystone ', item)).toBe(true)
    expect(filterItems('gem', item)).toBe(false)
  })

  it('falls back to the first listed scenario and creates a safe file name', () => {
    expect(initialScenario(catalog, 'unknown')).toBe('campaign')
    expect(filterFileName({ ...defaults, theme: 'amber / green' })).toBe(
      'poe2-start-generic-amber---green.filter',
    )
  })
})

describe('portable configurations', () => {
  it('exports the current settings and accepts the legacy catalog shape', () => {
    const document = parseConfig(configText(catalog, { ...defaults, audio: false }))
    expect(document.defaults.audio).toBe(false)
    expect(document.rules).toEqual(catalog.rules)
    expect(
      parseConfig(JSON.stringify({ ...catalog, currencyFamilies: null })).currencyFamilies,
    ).toBeNull()
  })

  it('reports invalid settings before preview validation', () => {
    expect(() =>
      parseConfig(JSON.stringify({ ...catalog, defaults: { ...defaults, mapTier: 99 } })),
    ).toThrow('defaults.mapTier')
  })
})
