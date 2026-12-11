import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { Catalog, LootItem } from '../api/client'
import { downloadFile } from '../domain/filter'

interface DialogProps {
  title: string
  id: string
  onClose: () => void
  children: ReactNode
}

function Dialog({ title, id, onClose, children }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (!element?.open) element?.showModal()
  }, [])

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby={id} onClose={onClose}>
      <div className="dialog-head">
        <h2 className="panel-heading" id={id}>
          {title}
        </h2>
        <button
          type="button"
          className="button quiet compact"
          aria-label="Close dialog"
          onClick={onClose}
        >
          ×
        </button>
      </div>
      {children}
    </dialog>
  )
}

export function OutputDialog({
  text,
  filename,
  onClose,
}: {
  text: string
  filename: string
  onClose: () => void
}) {
  const code = useRef<HTMLTextAreaElement>(null)
  const [message, setMessage] = useState('')

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setMessage('Filter copied.')
    } catch {
      code.current?.focus()
      code.current?.select()
      setMessage('Filter text selected. Use your keyboard shortcut to copy it.')
    }
  }

  return (
    <Dialog id="output-title" title="Generated filter" onClose={onClose}>
      <p className="panel-caption">{filename}</p>
      <textarea
        className="filter-code"
        aria-label="Filter text"
        ref={code}
        value={text}
        spellCheck={false}
        readOnly
        wrap="off"
      />
      {message && (
        <p className="status-line" role="status">
          {message}
        </p>
      )}
      <div className="dialog-footer">
        <button type="button" className="button secondary" onClick={() => void copy()}>
          Copy
        </button>
        <button
          type="button"
          className="button primary"
          onClick={() => downloadFile(filename, text, 'text/plain;charset=utf-8')}
        >
          Download .filter
        </button>
      </div>
    </Dialog>
  )
}

const numericFields = [
  { name: 'ItemLevel', label: 'Item level', min: 0, max: 100 },
  { name: 'GemLevel', label: 'Gem level', min: 0, max: 30 },
  { name: 'WaystoneTier', label: 'Waystone tier', min: 0, max: 16 },
  { name: 'StackSize', label: 'Stack size', min: 1, max: 9999 },
  { name: 'UnidentifiedItemTier', label: 'Unidentified tier', min: 0, max: 10 },
  { name: 'Width', label: 'Width in cells', min: 1, max: 6 },
  { name: 'Height', label: 'Height in cells', min: 1, max: 5 },
  { name: 'Sockets', label: 'Sockets', min: 0, max: 6 },
  { name: 'Quality', label: 'Quality', min: 0, max: 100 },
] as const
const rarities = ['Normal', 'Magic', 'Rare', 'Unique'] as const

export function CustomItemDialog({
  catalog,
  onItem,
  onClose,
}: {
  catalog: Catalog
  onItem: (item: LootItem) => void
  onClose: () => void
}) {
  const examples = Object.values(catalog.scenarios).flatMap((scene) => scene?.items ?? [])
  const bases = [...new Set(examples.map((item) => item.BaseType).filter(Boolean))]
  const classes = [...new Set(examples.map((item) => item.Class).filter(Boolean))]
  const [base, setBase] = useState('')
  const [itemClass, setItemClass] = useState('')
  const [message, setMessage] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const baseType = base.trim()
    const className = itemClass.trim()
    if (!baseType || !className) {
      setMessage('Enter a base type and item class.')
      return
    }

    const rarity = rarities.find((candidate) => candidate === values.get('Rarity')) ?? 'Normal'
    const numbers = Object.fromEntries(
      numericFields.flatMap(({ name }) => {
        const value = values.get(name)
        return typeof value === 'string' && value !== '' ? [[name, Number(value)]] : []
      }),
    )
    onItem({
      name: baseType,
      BaseType: baseType,
      Class: className,
      Rarity: rarity,
      Identified: values.has('Identified'),
      Corrupted: values.has('Corrupted'),
      Mirrored: values.has('Mirrored'),
      ...numbers,
    })
  }

  return (
    <Dialog id="custom-title" title="Test an item" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="custom-grid">
          <label className="field">
            <span>Base type</span>
            <input
              name="BaseType"
              list="custom-bases"
              maxLength={200}
              required
              value={base}
              onChange={(event) => {
                const value = event.target.value
                setBase(value)
                const match = examples.find((candidate) => candidate.BaseType === value)
                if (match?.Class) setItemClass(match.Class)
              }}
            />
            <datalist id="custom-bases">
              {bases.map((value) => value && <option key={value} value={value} />)}
            </datalist>
          </label>
          <label className="field">
            <span>Item class</span>
            <input
              name="Class"
              list="custom-classes"
              maxLength={200}
              required
              value={itemClass}
              onChange={(event) => setItemClass(event.target.value)}
            />
            <datalist id="custom-classes">
              {classes.map((value) => value && <option key={value} value={value} />)}
            </datalist>
          </label>
          <label className="field">
            <span>Rarity</span>
            <select name="Rarity">
              {rarities.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          {numericFields.map((field) => (
            <label key={field.name} className="field">
              <span>{field.label}</span>
              <input
                type="number"
                name={field.name}
                inputMode="numeric"
                min={field.min}
                max={'max' in field ? field.max : undefined}
                defaultValue={field.name === 'StackSize' ? 1 : undefined}
              />
            </label>
          ))}
          {(['Identified', 'Corrupted', 'Mirrored'] as const).map((name) => (
            <label key={name} className="check">
              <input type="checkbox" name={name} />
              <span>{name}</span>
            </label>
          ))}
        </div>
        {message && (
          <p className="status-line error" role="alert">
            {message}
          </p>
        )}
        <div className="dialog-footer">
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button primary">
            Add to scene
          </button>
        </div>
      </form>
    </Dialog>
  )
}
