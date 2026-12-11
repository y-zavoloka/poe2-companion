import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, CSSProperties } from 'react'
import type { Catalog, FilterStyle, ItemPreview, LootItem, PreviewResponse } from '../api/client'
import { filterItems, footprint, formatCondition, itemMeta, itemName } from '../domain/filter'

type Rule = PreviewResponse['rules'][number]
type TokenStyle = CSSProperties & Partial<Record<`--${string}`, string>>

interface SceneProps {
  catalog: Catalog
  scenarioId: string
  areaLevel: number | undefined
  preview: PreviewResponse | undefined
  showHidden: boolean
  selectedIndex: number | null
  onScenario: (id: string) => void
  onAreaLevel: (level: number | undefined) => void
  onShowHidden: (visible: boolean) => void
  onSelected: (index: number) => void
  onCustomItem: () => void
  onRemoveCustomItem: (customIndex: number) => void
}

interface AreaFieldProps {
  areaLevel: number | undefined
  fallback: number | undefined
  onAreaLevel: (level: number | undefined) => void
  className?: string
}

const groundOptions = [
  { id: 'stone', label: 'Dark' },
  { id: 'light', label: 'Light' },
  { id: 'ash', label: 'Ash' },
] as const

const properties = [
  ['Class', 'Class'],
  ['BaseType', 'Base type'],
  ['Rarity', 'Rarity'],
  ['AreaLevel', 'Area level'],
  ['ItemLevel', 'Item level'],
  ['GemLevel', 'Gem level'],
  ['WaystoneTier', 'Waystone tier'],
  ['StackSize', 'Stack size'],
  ['UnidentifiedItemTier', 'Unidentified tier'],
  ['Sockets', 'Sockets'],
  ['Quality', 'Quality'],
  ['Identified', 'Identified'],
  ['Corrupted', 'Corrupted'],
  ['Mirrored', 'Mirrored'],
] as const satisfies ReadonlyArray<readonly [keyof LootItem, string]>

function effectColor(color: string) {
  return `var(--poe-comp-loot-effect-${color.toLowerCase()})`
}

function AreaLevelField({ areaLevel, fallback, onAreaLevel, className = '' }: AreaFieldProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const value = areaLevel ?? fallback
  return (
    <label className={`field ${className}`}>
      <span>Area level</span>
      <input
        type="number"
        min="1"
        max="100"
        step="1"
        inputMode="numeric"
        value={draft ?? value ?? ''}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={(event) => {
          if (draft === null) return
          const level = event.currentTarget.valueAsNumber
          setDraft(null)
          onAreaLevel(
            Number.isFinite(level) ? Math.min(100, Math.max(1, Math.trunc(level))) : undefined,
          )
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
    </label>
  )
}

function LootLabel({ entry }: { entry: ItemPreview }) {
  const { item, style, visible } = entry
  const labelStyle: TokenStyle | undefined = style
    ? {
        '--item-fg': style.text,
        '--item-bg': style.background,
        '--item-border': style.border,
        '--item-game-font': String(style.fontSize),
      }
    : undefined
  const iconStyle: TokenStyle | undefined = style?.icon
    ? { '--icon-color': effectColor(style.icon.color) }
    : undefined
  return (
    <span className="loot-label" style={labelStyle}>
      {visible && style?.icon && (
        <span
          className="loot-icon"
          style={iconStyle}
          data-shape={style.icon.shape.toLowerCase()}
          aria-hidden="true"
        />
      )}
      <span className="loot-label-text">{itemName(item)}</span>
    </span>
  )
}

function LootButton({
  entry,
  selected,
  compareFootprints,
  onSelect,
}: {
  entry: ItemPreview
  selected: boolean
  compareFootprints: boolean
  onSelect: () => void
}) {
  const { item, style, visible, source } = entry
  const size = compareFootprints ? footprint(item) : ''
  const sizeStyle: TokenStyle = {
    '--footprint-width': String(item.Width),
    '--footprint-height': String(item.Height),
  }
  const meta = [itemMeta(item), visible ? '' : 'Hidden', source === 'custom' ? 'Custom' : '']
    .filter(Boolean)
    .join(' · ')
  const tier = item.Identified ? null : item.UnidentifiedItemTier
  const beamStyle: TokenStyle | undefined =
    visible && style?.beam ? { '--beam-color': effectColor(style.beam.color) } : undefined
  return (
    <button
      className={`loot-item${visible ? '' : ' is-hidden'}${beamStyle ? ' has-beam' : ''}`}
      type="button"
      style={beamStyle}
      aria-pressed={selected}
      onClick={onSelect}
    >
      <LootLabel entry={entry} />
      {size && (
        <span className="loot-footprint">
          <span className="loot-footprint-grid" style={sizeStyle} aria-hidden="true" />
          {size}
        </span>
      )}
      {meta && <span className="loot-meta">{meta}</span>}
      {Boolean(tier) && (
        <span
          className={`loot-tier${(tier ?? 0) >= 5 ? ' loot-tier-high' : ''}`}
          title="Unidentified item tier"
        >
          Tier {tier}
        </span>
      )}
    </button>
  )
}

function opacityPercent(hex: string) {
  const alpha = hex.length === 9 ? Number.parseInt(hex.slice(7), 16) : 255
  return `${Math.round((100 * alpha) / 255)}%`
}

function styleProperties(style: FilterStyle | null): Array<[string, string | number]> {
  if (!style) return []
  const values: Array<[string, string | number]> = [
    ['SetFontSize', style.fontSize],
    ['Label opacity', opacityPercent(style.background)],
    ['Border opacity', opacityPercent(style.border)],
  ]
  if (style.icon) values.push(['Minimap icon', `${style.icon.color} · ${style.icon.shape}`])
  if (style.beam) {
    values.push([
      'Beam',
      `${style.beam.color} · ${style.beam.temporary ? 'Temporary' : 'Persistent'}`,
    ])
  }
  if (style.sound) values.push(['Sound', `#${style.sound.id} · Volume ${style.sound.volume}`])
  return values
}

function Inspector({
  entry,
  rule,
  onRemove,
}: {
  entry: ItemPreview | undefined
  rule: Rule | undefined
  onRemove?: () => void
}) {
  const [audioError, setAudioError] = useState('')
  const audio = useRef<HTMLAudioElement | null>(null)

  useEffect(() => () => audio.current?.pause(), [])

  async function playSound(sound: NonNullable<FilterStyle['sound']>) {
    audio.current?.pause()
    setAudioError('')
    try {
      const next = new Audio(`https://www.filterblade.xyz/assets/sounds/AlertSound${sound.id}.mp3`)
      audio.current = next
      next.volume = Math.max(0, Math.min(1, sound.volume / 300))
      await next.play()
    } catch {
      setAudioError('The sound sample is unavailable.')
    }
  }

  if (!entry) return <p className="empty-state">Select an item to see its matched rule.</p>
  const { item, style, visible } = entry
  const size = footprint(item)
  const rows = properties.flatMap(([property, label]) => {
    const value = item[property]
    if (value === undefined || value === null) return []
    return [[label, typeof value === 'boolean' ? (value ? 'Yes' : 'No') : value]] as const
  })

  return (
    <>
      <span className={`inspection-chip ${visible ? 'shown' : 'concealed'}`}>
        {visible ? 'Shown' : 'Hidden'}
      </span>
      <h3 className="inspection-title">{itemName(item)}</h3>
      {rule && (
        <>
          <p className="inspection-rule">{rule.label}</p>
          <code className="inspection-id">{rule.id}</code>
          {rule.conditions.length > 0 && (
            <ul className="condition-list">
              {rule.conditions.map((condition, index) => (
                <li key={index}>
                  <code className="condition-code">{formatCondition(condition)}</code>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <dl className="inspector-list">
        {rows.map(([label, value]) => (
          <div className="property-row" key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        {size && (
          <div className="property-row">
            <dt>Inventory footprint</dt>
            <dd>{size}</dd>
          </div>
        )}
        {styleProperties(style).map(([label, value]) => (
          <div className="property-row" key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {style?.sound && (
        <button
          className="button secondary compact"
          type="button"
          onClick={() => style.sound && void playSound(style.sound)}
        >
          Play sound #{style.sound.id}
        </button>
      )}
      {onRemove && (
        <button className="button quiet compact" type="button" onClick={onRemove}>
          Remove custom item
        </button>
      )}
      {audioError && (
        <p className="status-line error" role="status">
          {audioError}
        </p>
      )}
    </>
  )
}

export function Scene({
  catalog,
  scenarioId,
  areaLevel,
  preview,
  showHidden,
  selectedIndex,
  onScenario,
  onAreaLevel,
  onShowHidden,
  onSelected,
  onCustomItem,
  onRemoveCustomItem,
}: SceneProps) {
  const [query, setQuery] = useState('')
  const [ground, setGround] = useState<(typeof groundOptions)[number]['id']>('stone')
  const inspector = useRef<HTMLElement | null>(null)
  const scenario = catalog.scenarios[scenarioId]
  const items = preview?.items ?? []
  const matchedRules = new Map(preview?.rules.map((rule) => [rule.id, rule]))
  const visibleCount = items.filter((entry) => entry.visible).length
  const firstVisibleIndex = items.findIndex((entry) => entry.visible)
  const activeIndex = selectedIndex ?? (firstVisibleIndex === -1 ? 0 : firstVisibleIndex)
  const selected = items[activeIndex]
  const selectedRule = selected?.ruleId ? matchedRules.get(selected.ruleId) : undefined
  const search = query.trim().toLowerCase()
  const matchedItems = items
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => {
      if (!entry.visible && !showHidden) return false
      const rule = entry.ruleId ? matchedRules.get(entry.ruleId) : undefined
      return (
        filterItems(search, entry.item) ||
        [
          entry.item.BaseType,
          entry.item.UnidentifiedItemTier ? `Tier ${entry.item.UnidentifiedItemTier}` : '',
          rule?.id,
          rule?.label,
        ].some((value) => value?.toLowerCase().includes(search))
      )
    })
  const customIndex =
    selected?.source === 'custom'
      ? items.slice(0, activeIndex).filter((entry) => entry.source === 'custom').length
      : null

  function selectScene(event: ChangeEvent<HTMLSelectElement>) {
    const id = event.currentTarget.value
    setQuery('')
    onScenario(id)
    if (catalog.scenarios[id]?.compareFootprints) onShowHidden(true)
  }

  function selectItem(index: number) {
    onSelected(index)
    if (window.matchMedia('(max-width: 760px)').matches) {
      inspector.current?.scrollIntoView({ block: 'nearest' })
    }
  }

  return (
    <div className="preview-layout">
      <section className="arena-panel" aria-labelledby="scene-title">
        <div className="panel-head">
          <h2 className="panel-heading" id="scene-title">
            Drop scene
          </h2>
          <button className="button secondary compact" type="button" onClick={onCustomItem}>
            Add custom item
          </button>
        </div>
        <div className="arena-toolbar">
          <label className="field scene-field">
            <span>Scene</span>
            <select value={scenarioId} onChange={selectScene}>
              {Object.entries(catalog.scenarios).map(([id, example]) => (
                <option key={id} value={id}>
                  {example.label}
                </option>
              ))}
            </select>
          </label>
          <AreaLevelField
            areaLevel={areaLevel}
            fallback={scenario?.areaLevel}
            onAreaLevel={onAreaLevel}
            className="area-field"
          />
          <div className="field ground-field">
            <span id="ground-label">Lighting</span>
            <div className="segmented" role="group" aria-labelledby="ground-label">
              {groundOptions.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={ground === id}
                  onClick={() => setGround(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="arena-tools">
          <label className="preview-search">
            <span className="sr-only">Search items</span>
            <input
              type="search"
              placeholder="Search items"
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={showHidden}
              onChange={(event) => onShowHidden(event.currentTarget.checked)}
            />
            <span>Show hidden items</span>
          </label>
        </div>
        <div className="loot-board" data-ground={ground} aria-label="Items on the scene">
          {matchedItems.map(({ entry, index }) => (
            <LootButton
              key={index}
              entry={entry}
              selected={index === activeIndex}
              compareFootprints={Boolean(scenario?.compareFootprints)}
              onSelect={() => selectItem(index)}
            />
          ))}
          {preview && matchedItems.length === 0 && (
            <p className="empty-state">
              {search ? 'No items match the search.' : 'No drops to show.'}
            </p>
          )}
        </div>
        <p className="preview-stats" aria-live="polite">
          {preview &&
            `Shown: ${visibleCount} · Hidden: ${items.length - visibleCount}${search ? ` · Matches: ${matchedItems.length}` : ''}`}
        </p>
      </section>
      <aside className="inspector-panel" aria-labelledby="inspector-title" ref={inspector}>
        <div className="panel-head">
          <div>
            <h2 className="panel-heading" id="inspector-title">
              Filter decision
            </h2>
            <p className="panel-caption">The first matching rule decides how the item appears.</p>
          </div>
        </div>
        <div className="inspector-body">
          <Inspector
            key={`${preview?.scenario.id ?? ''}-${activeIndex}`}
            entry={selected}
            rule={selectedRule}
            onRemove={customIndex === null ? undefined : () => onRemoveCustomItem(customIndex)}
          />
        </div>
      </aside>
    </div>
  )
}

export function Currency({
  preview,
  areaLevel,
  onAreaLevel,
}: Pick<SceneProps, 'preview' | 'areaLevel' | 'onAreaLevel'>) {
  const matchedRules = new Map(preview?.rules.map((rule) => [rule.id, rule]))
  return (
    <section className="content-card" aria-labelledby="currency-title">
      <div className="panel-head">
        <div>
          <h2 className="panel-heading" id="currency-title">
            Currency tiers
          </h2>
          <p className="panel-caption">
            Compare each orb variant under the current filter settings.
          </p>
        </div>
        <AreaLevelField
          areaLevel={areaLevel}
          fallback={preview?.scenario.areaLevel}
          onAreaLevel={onAreaLevel}
          className="currency-level-field"
        />
      </div>
      <div className="currency-families">
        {preview?.currencyFamilies.map((family) => (
          <section className="currency-family" key={family.id}>
            <h3 className="currency-family-title">{family.label}</h3>
            <ul className="currency-tiers">
              {family.tiers.map((tier) => {
                const rule = tier.result.ruleId ? matchedRules.get(tier.result.ruleId) : undefined
                return (
                  <li
                    key={tier.name}
                    className={`currency-tier${tier.result.visible ? '' : ' is-hidden'}`}
                  >
                    <span className="currency-rank">{tier.label}</span>
                    <LootLabel entry={tier.result} />
                    <span className="currency-tier-status">
                      {[tier.result.visible ? '' : 'Hidden', rule?.label]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
        {preview && preview.currencyFamilies.length === 0 && (
          <p className="empty-state">This configuration has no currency families.</p>
        )}
      </div>
    </section>
  )
}

export function Rules({ preview }: Pick<SceneProps, 'preview'>) {
  const [query, setQuery] = useState('')
  const rules = preview?.rules ?? []
  const search = query.trim().toLowerCase()
  const matched = rules
    .map((rule, index) => ({ rule, index }))
    .filter(({ rule }) =>
      [rule.id, rule.label, rule.action, ...rule.conditions.map(formatCondition)]
        .join(' ')
        .toLowerCase()
        .includes(search),
    )
  return (
    <section className="content-card" aria-labelledby="rules-title">
      <div className="panel-head">
        <div>
          <h2 className="panel-heading" id="rules-title">
            Active rules
          </h2>
          {preview && (
            <p className="panel-caption">
              {matched.length} of {rules.length} rules in evaluation order.
            </p>
          )}
        </div>
        <label className="preview-search">
          <span className="sr-only">Search rules</span>
          <input
            type="search"
            placeholder="Name, ID or condition"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
        </label>
      </div>
      <div className="rule-table">
        {matched.map(({ rule, index }) => (
          <details className="rule-row" key={rule.id}>
            <summary className="rule-summary">
              <span className="rule-order">{index + 1}</span>
              <span className={`rule-action ${rule.action === 'Show' ? 'shown' : 'concealed'}`}>
                {rule.action}
              </span>
              <span className="rule-label">{rule.label}</span>
              <code className="rule-id">{rule.id}</code>
            </summary>
            <div className="rule-details">
              <pre className="code-panel">
                {rule.conditions.length > 0
                  ? rule.conditions.map(formatCondition).join('\n')
                  : 'Matches any item that reaches this rule.'}
              </pre>
              {rule.style && <p className="panel-caption">Style: {rule.style}</p>}
            </div>
          </details>
        ))}
        {preview && matched.length === 0 && (
          <p className="empty-state">No rules match the search.</p>
        )}
      </div>
    </section>
  )
}
