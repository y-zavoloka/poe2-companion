import { z } from 'zod'
import type { Catalog, FilterOptions } from '../api/client'

const mapping = z.record(z.string(), z.unknown())

const portableConfig = z.object({
  defaults: z.object({
    profile: z.enum(['start', 'maps']),
    build: z.string().min(1),
    theme: z.string().min(1),
    mapTier: z.number().int().min(1).max(15),
    audio: z.boolean(),
  }),
  builds: mapping,
  themes: mapping,
  scenarios: mapping,
  rules: z.array(z.unknown()),
  currencyFamilies: mapping.optional(),
})

export function parseConfig(input: string) {
  const document: unknown = JSON.parse(input)
  const shape = portableConfig.safeParse(document)
  if (!shape.success) {
    const issue = shape.error.issues[0]
    const location = issue?.path.join('.') || 'document'
    throw new Error(`Invalid configuration at ${location}: ${issue?.message || 'invalid value'}`)
  }

  // Validate nested filter definitions through the preview API before applying the import.
  return document as Catalog
}

export function configText(catalog: Catalog, options: FilterOptions) {
  return JSON.stringify({ ...catalog, defaults: options }, null, 2) + '\n'
}
