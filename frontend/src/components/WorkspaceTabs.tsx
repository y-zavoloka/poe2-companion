import type { KeyboardEvent } from 'react'

export function WorkspaceTabs<Tab extends string>({
  label,
  tab,
  tabs,
  onTab,
}: {
  label: string
  tab: Tab
  tabs: readonly { id: Tab; label: string }[]
  onTab: (tab: Tab) => void
}) {
  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    const active = tabs.findIndex((item) => item.id === tab)
    const directions: Record<string, number> = {
      ArrowLeft: (active + tabs.length - 1) % tabs.length,
      ArrowRight: (active + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }
    const index = directions[event.key]
    const next = index === undefined ? undefined : tabs[index]
    if (!next) return
    event.preventDefault()
    onTab(next.id)
    event.currentTarget.querySelector<HTMLButtonElement>(`#tab-${next.id}`)?.focus()
  }

  return (
    <div className="tab-strip" role="tablist" aria-label={label} onKeyDown={keyDown}>
      {tabs.map((item) => (
        <button
          type="button"
          className="tab"
          id={`tab-${item.id}`}
          key={item.id}
          role="tab"
          aria-controls={`panel-${item.id}`}
          aria-selected={tab === item.id}
          tabIndex={tab === item.id ? 0 : -1}
          onClick={() => onTab(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
