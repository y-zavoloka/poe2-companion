import { formatDistanceToNowStrict, parseISO } from 'date-fns'
import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Catalog, FilterOptions, SavedPreset } from '../api/client'
import { configText, parseConfig } from '../domain/config'
import { downloadFile } from '../domain/filter'

interface ConfigurationProps {
  catalog: Catalog
  options: FilterOptions
  presets: SavedPreset[] | undefined
  presetError: Error | null
  onApply: (catalog: Catalog) => Promise<void>
  onReset: () => void
  onSave: (name: string) => Promise<void>
  onLoad: (preset: SavedPreset) => void
  onDelete: (preset: SavedPreset) => Promise<void>
}

export function Configuration({
  catalog,
  options,
  presets,
  presetError,
  onApply,
  onReset,
  onSave,
  onLoad,
  onDelete,
}: ConfigurationProps) {
  const snapshot = configText(catalog, options)
  const [draft, setDraft] = useState<string | undefined>()
  const [presetName, setPresetName] = useState('')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<{ text: string; error?: boolean }>()
  const filePicker = useRef<HTMLInputElement>(null)

  async function act(work: () => Promise<void>, success: string) {
    setPending(true)
    setMessage(undefined)
    try {
      await work()
      setMessage({ text: success })
    } catch (error) {
      setMessage({
        text: error instanceof Error ? error.message : 'The request failed.',
        error: true,
      })
    } finally {
      setPending(false)
    }
  }

  async function apply(text: string) {
    setDraft(text)
    await act(async () => {
      await onApply(parseConfig(text))
      setDraft(undefined)
    }, 'Configuration applied.')
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = presetName.trim()
    if (!name) return

    void act(async () => {
      await onSave(name)
      setPresetName('')
    }, 'Preset saved.')
  }

  return (
    <div className="content-card">
      <div className="panel-head">
        <div>
          <h2 className="panel-heading">Portable configuration</h2>
          <p className="panel-caption">
            Import or export rules, palettes, builds, and test scenes as JSON.
          </p>
        </div>
      </div>
      <div className="config-actions">
        <button
          type="button"
          className="button primary"
          disabled={pending}
          onClick={() => void apply(draft ?? snapshot)}
        >
          Apply JSON
        </button>
        <button
          type="button"
          className="button secondary"
          disabled={pending}
          onClick={() => filePicker.current?.click()}
        >
          Import JSON
        </button>
        <input
          ref={filePicker}
          type="file"
          accept=".json,application/json"
          aria-label="Import configuration file"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) {
              void file
                .text()
                .then(apply, () => setMessage({ text: 'The file could not be read.', error: true }))
            }
          }}
        />
        <button
          type="button"
          className="button secondary"
          onClick={() => downloadFile('poe2-filter-config.json', snapshot, 'application/json')}
        >
          Download JSON
        </button>
        <button
          type="button"
          className="button quiet"
          disabled={pending}
          onClick={() => {
            onReset()
            setDraft(undefined)
            setMessage({ text: 'Default configuration restored.' })
          }}
        >
          Restore defaults
        </button>
      </div>
      <textarea
        className="config-editor"
        aria-label="Configuration JSON"
        value={draft ?? snapshot}
        spellCheck={false}
        wrap="off"
        onChange={(event) => setDraft(event.target.value)}
      />
      {message && (
        <p
          className={`status-line${message.error ? ' error' : ''}`}
          role={message.error ? 'alert' : 'status'}
        >
          {message.text}
        </p>
      )}
      <section aria-labelledby="saved-presets-title" className="mt-6 rounded-card bg-panel">
        <h2 id="saved-presets-title" className="panel-heading">
          Saved presets
        </h2>
        <form aria-label="Save current settings" className="preset-form" onSubmit={save}>
          <label className="field">
            <span>Preset name</span>
            <input
              value={presetName}
              onChange={(event) => setPresetName(event.target.value)}
              maxLength={80}
              required
            />
          </label>
          <button type="submit" className="button primary" disabled={pending || !presetName.trim()}>
            Save preset
          </button>
        </form>
        {presetError && (
          <p className="status-line error" role="alert">
            {presetError.message}
          </p>
        )}
        {presets?.length === 0 && <p className="panel-caption">No presets saved.</p>}
        {presets && presets.length > 0 && (
          <ul className="preset-list">
            {presets.map((preset) => (
              <li key={preset.id} className="preset-row">
                <div>
                  <strong>{preset.name}</strong>
                  <div className="panel-caption">
                    <time dateTime={preset.createdAt}>
                      {formatDistanceToNowStrict(parseISO(preset.createdAt), { addSuffix: true })}
                    </time>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="button secondary compact"
                    disabled={pending}
                    onClick={() => {
                      onLoad(preset)
                      setDraft(undefined)
                      setMessage({ text: 'Preset loaded.' })
                    }}
                  >
                    Load<span className="sr-only"> {preset.name}</span>
                  </button>
                  <button
                    type="button"
                    className="button quiet compact"
                    disabled={pending}
                    onClick={() => void act(() => onDelete(preset), 'Preset deleted.')}
                  >
                    Delete<span className="sr-only"> {preset.name}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
