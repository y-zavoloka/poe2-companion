import type { Catalog, FilterOptions } from '../api/client'

interface SettingsProps {
  catalog: Catalog
  options: FilterOptions
  onOptions: (options: FilterOptions) => void
}

export function Settings({ catalog, options, onOptions }: SettingsProps) {
  const update = (values: Partial<FilterOptions>) => onOptions({ ...options, ...values })
  const mapProfile = options.profile === 'maps'
  const description = catalog.builds[options.build]?.description

  return (
    <section className="settings-panel" aria-label="Filter settings">
      <div className="settings-grid">
        <label className="field">
          <span>Profile</span>
          <select
            value={options.profile}
            onChange={(event) =>
              update({ profile: event.target.value === 'maps' ? 'maps' : 'start' })
            }
          >
            <option value="start">League start</option>
            <option value="maps">Strict maps</option>
          </select>
        </label>
        <label className="field">
          <span>Build</span>
          <select value={options.build} onChange={(event) => update({ build: event.target.value })}>
            {Object.entries(catalog.builds).map(([id, entry]) => (
              <option key={id} value={id}>
                {entry?.label ?? id}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Palette</span>
          <select value={options.theme} onChange={(event) => update({ theme: event.target.value })}>
            {Object.entries(catalog.themes).map(([id, entry]) => (
              <option key={id} value={id}>
                {entry?.label ?? id}
              </option>
            ))}
          </select>
        </label>
        <label className="field field-tier">
          <span>Working map tier</span>
          <input
            type="number"
            min={1}
            max={15}
            inputMode="numeric"
            placeholder="By area level"
            value={mapProfile ? options.mapTier : ''}
            disabled={!mapProfile}
            onChange={(event) => {
              const tier = event.target.valueAsNumber
              if (Number.isInteger(tier) && tier >= 1 && tier <= 15) update({ mapTier: tier })
            }}
          />
        </label>
        <label className="field-inline check">
          <input
            type="checkbox"
            checked={options.audio}
            onChange={(event) => update({ audio: event.target.checked })}
          />
          <span>Filter sounds</span>
        </label>
      </div>
      {typeof description === 'string' && description && (
        <p className="panel-caption settings-description">{description}</p>
      )}
    </section>
  )
}
