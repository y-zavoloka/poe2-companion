import { afterEach, expect, it, vi } from 'vitest'
import {
  defaultEconomyPreferences,
  economyPreferencesKey,
  loadEconomyPreferences,
  saveEconomyPreferences,
} from './economy-preferences'

afterEach(() => localStorage.clear())

it('falls back to defaults for stored settings that fail validation', () => {
  localStorage.setItem(
    economyPreferencesKey,
    JSON.stringify({ stage: 'earlyMaps', disabledRules: [''], minimumPhysicalDps: -1 }),
  )
  expect(loadEconomyPreferences()).toEqual(defaultEconomyPreferences)
})

it('allows checks when browser storage is unavailable', () => {
  const denyAccess = () => {
    throw new DOMException('Storage unavailable', 'SecurityError')
  }
  vi.stubGlobal('localStorage', { getItem: denyAccess, setItem: denyAccess, clear: vi.fn() })
  expect(() => saveEconomyPreferences(defaultEconomyPreferences)).not.toThrow()
  expect(loadEconomyPreferences()).toEqual(defaultEconomyPreferences)
})
