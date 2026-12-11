import { z } from 'zod'
import type { EconomyStage } from '../api/client'

export const economyStages = {
  campaign: 'Campaign',
  earlyMaps: 'Early maps',
  endgame: 'Endgame',
} satisfies Record<EconomyStage, string>

export const economyPreferencesKey = 'poe2.economy.preferences.v1'
const preferencesSchema = z.object({
  stage: z.enum(['campaign', 'earlyMaps', 'endgame']),
  disabledRules: z.array(z.string().min(1).max(128)).max(100),
  minimumPhysicalDps: z.number().nonnegative().optional(),
})

export type EconomyPreferences = z.infer<typeof preferencesSchema>
export const defaultEconomyPreferences: EconomyPreferences = {
  stage: 'earlyMaps',
  disabledRules: [],
}

export function loadEconomyPreferences(): EconomyPreferences {
  try {
    const value = localStorage.getItem(economyPreferencesKey)
    return value
      ? (preferencesSchema.safeParse(JSON.parse(value)).data ?? defaultEconomyPreferences)
      : defaultEconomyPreferences
  } catch {
    return defaultEconomyPreferences
  }
}

export function saveEconomyPreferences(preferences: EconomyPreferences) {
  try {
    localStorage.setItem(economyPreferencesKey, JSON.stringify(preferences))
  } catch {
    // Preferences still apply for this visit when storage is unavailable.
  }
}
