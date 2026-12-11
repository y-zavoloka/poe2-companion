import {
  checkEconomyItem,
  createPreset,
  deletePreset,
  getCatalog,
  getEconomyGuide,
  listPresets,
  previewFilter,
} from './generated'
import type { ItemCheckRequest, ListPresetsParams, PresetCreate, PreviewRequest } from './generated'

export type {
  Catalog,
  EconomyGuide,
  EconomyStage,
  FilterOptions,
  FilterStyle,
  ItemCheckRequest,
  ItemCheckResult,
  ItemPreview,
  LootItem,
  ModifierRule,
  PresetCreate,
  PreviewRequest,
  PreviewResponse,
  SavedPreset,
} from './generated'

export const api = {
  catalog: (signal?: AbortSignal) => getCatalog({ signal }),
  preview: (body: PreviewRequest, signal?: AbortSignal) => previewFilter(body, { signal }),
  economyGuide: (signal?: AbortSignal) => getEconomyGuide({ signal }),
  checkItem: (body: ItemCheckRequest) => checkEconomyItem(body),
  presets: (page: ListPresetsParams, signal?: AbortSignal) => listPresets(page, { signal }),
  savePreset: (body: PresetCreate) => createPreset(body),
  deletePreset: (presetId: string) => deletePreset(presetId),
}
