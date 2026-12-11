import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import type { EconomyStage, ItemCheckResult } from '../api/client'
import {
  defaultEconomyPreferences,
  economyStages,
  loadEconomyPreferences,
  saveEconomyPreferences,
} from '../domain/economy-preferences'
import type { EconomyPreferences } from '../domain/economy-preferences'
import { WorkspaceTabs } from './WorkspaceTabs'

const tabs = [
  { id: 'check-item', label: 'Check item' },
  { id: 'modifier-guide', label: 'Modifier guide' },
] as const

const sample = `Item Class: Boots
Rarity: Rare
Ash Trail
Iron Greaves
--------
Armour: 135
--------
Requires: Level 52, 75 Str
--------
Item Level: 68
--------
25% increased Movement Speed
+84 to maximum Life
+31% to Fire Resistance
+28% to Cold Resistance`

const verdicts = {
  checkMarket: {
    title: 'Check market',
    description: 'These modifiers form one or more combinations worth comparing on Trade.',
  },
  reviewRolls: {
    title: 'Review the rolls',
    description: 'No enabled combination matched for this stage and these checker settings.',
  },
  unsupported: {
    title: 'Manual review',
    description: 'The checker covers supported classes of identified rare gear.',
  },
} satisfies Record<ItemCheckResult['verdict'], { title: string; description: string }>

function ItemResult({ result }: { result: ItemCheckResult }) {
  const verdict = verdicts[result.verdict]
  const itemDetails = [
    result.baseType && result.baseType !== result.name ? result.baseType : result.itemClass,
    result.requiredLevel != null ? `Requires level ${result.requiredLevel}` : null,
    result.itemLevel != null ? `Item level ${result.itemLevel}` : null,
    result.physicalDps != null ? `${result.physicalDps} physical DPS` : null,
  ]

  return (
    <>
      <div>
        <span className="economy-verdict" data-verdict={result.verdict}>
          {verdict.title}
        </span>
        <h2 className="panel-heading economy-item-name">{result.name}</h2>
        <p className="panel-caption">{itemDetails.filter(Boolean).join(' · ')}</p>
        <p className="economy-verdict-note">{verdict.description}</p>
      </div>
      {result.matches.map((match) => (
        <section className="economy-result-section" key={match.ruleId}>
          <h3>{match.title}</h3>
          <p className="panel-caption">{match.buyer}</p>
          <ul className="economy-rolls">
            {match.evidence.map((modifier) => (
              <li key={modifier}>{modifier}</li>
            ))}
          </ul>
        </section>
      ))}
      {result.verdict === 'checkMarket' && (
        <section className="economy-result-section">
          <h3>Compare on Trade</h3>
          <p className="panel-caption">
            Compare {result.itemClass.toLowerCase()} with a similar level requirement and the
            matched stats in your league. Prices are unchecked.
          </p>
          <a
            className="button compact economy-trade"
            href="https://www.pathofexile.com/trade2"
            target="_blank"
            rel="noreferrer"
          >
            Open PoE 2 Trade
          </a>
        </section>
      )}
    </>
  )
}

export function Economy() {
  const [tab, setTab] = useState<(typeof tabs)[number]['id']>('check-item')
  const [preferences, setPreferences] = useState(loadEconomyPreferences)
  const [text, setText] = useState('')
  const [slot, setSlot] = useState('')
  const guide = useQuery({
    queryKey: ['economy-guide'],
    queryFn: ({ signal }) => api.economyGuide(signal),
    staleTime: Infinity,
  })
  const check = useMutation({ mutationFn: api.checkItem })

  function changeText(value: string) {
    setText(value)
    check.reset()
  }

  function changePreferences(next: EconomyPreferences) {
    setPreferences(next)
    saveEconomyPreferences(next)
    check.reset()
  }

  const rules = guide.data?.rules ?? []
  const slots = [...new Set(rules.map((rule) => rule.slot))].sort()
  const visibleRules = rules.filter(
    (rule) => (!slot || rule.slot === slot) && rule.stages.includes(preferences.stage),
  )
  const guideStatus = guide.error ? (
    <div className="status-line error" role="alert">
      {guide.error.message}
      <button type="button" className="button quiet compact" onClick={() => void guide.refetch()}>
        Retry guide
      </button>
    </div>
  ) : guide.isPending ? (
    <p className="panel-caption" role="status">
      Loading modifier guide…
    </p>
  ) : null

  return (
    <main className="page-shell economy-page">
      <div className="page-intro">
        <h1 className="intro-title">Economy</h1>
        <p className="intro-description">
          Check a rare drop or look up useful modifier combinations.
        </p>
      </div>
      <WorkspaceTabs label="Economy workspace" tabs={tabs} tab={tab} onTab={setTab} />
      <div className="economy-controls">
        <label className="field">
          Progression
          <select
            value={preferences.stage}
            onChange={(event) =>
              changePreferences({ ...preferences, stage: event.target.value as EconomyStage })
            }
          >
            {Object.entries(economyStages).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {tab === 'modifier-guide' && (
          <label className="field">
            Item slot
            <select value={slot} onChange={(event) => setSlot(event.target.value)}>
              <option value="">All slots</option>
              {slots.map((itemSlot) => (
                <option key={itemSlot}>{itemSlot}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <section
        id="panel-check-item"
        role="tabpanel"
        aria-labelledby="tab-check-item"
        hidden={tab !== 'check-item'}
      >
        <div className="economy-check-layout">
          <form
            className="settings-panel economy-item-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (!text.trim() || check.isPending) return
              check.mutate({
                itemText: text.trim(),
                stage: preferences.stage,
                disabledRules: preferences.disabledRules,
                minimumPhysicalDps: preferences.minimumPhysicalDps,
              })
            }}
          >
            <div className="field">
              <label htmlFor="economy-item-text">Item text</label>
              <small id="economy-copy-help">
                Hover an identified item in game, press Ctrl+C, and paste its English text.
              </small>
              <textarea
                className="economy-item-text"
                id="economy-item-text"
                aria-describedby="economy-copy-help"
                value={text}
                maxLength={12000}
                rows={9}
                onChange={(event) => changeText(event.target.value)}
              />
            </div>
            <div className="economy-actions">
              <button
                className="button primary"
                type="submit"
                disabled={!text.trim() || check.isPending}
              >
                Check item
              </button>
              <button className="button quiet" type="button" onClick={() => changeText(sample)}>
                Try sample boots
              </button>
            </div>
            <details className="economy-settings">
              <summary>Checker settings</summary>
              <p className="panel-caption">Customize matching in this browser.</p>
              <label className="field">
                Minimum physical DPS
                <input
                  type="number"
                  min={0}
                  step="any"
                  placeholder="Any physical DPS"
                  value={preferences.minimumPhysicalDps ?? ''}
                  onChange={(event) => {
                    const value = event.target.valueAsNumber
                    changePreferences({
                      ...preferences,
                      minimumPhysicalDps: Number.isFinite(value) && value >= 0 ? value : undefined,
                    })
                  }}
                />
              </label>
              <fieldset className="economy-rule-settings">
                <legend>Enabled rules</legend>
                {guideStatus}
                {rules.map((rule) => (
                  <label className="check" key={rule.id}>
                    <input
                      type="checkbox"
                      checked={!preferences.disabledRules.includes(rule.id)}
                      onChange={(event) =>
                        changePreferences({
                          ...preferences,
                          disabledRules: event.target.checked
                            ? preferences.disabledRules.filter((id) => id !== rule.id)
                            : [...preferences.disabledRules, rule.id],
                        })
                      }
                    />
                    {rule.slot} · {rule.title}
                  </label>
                ))}
              </fieldset>
              <button
                className="button quiet compact"
                type="button"
                onClick={() => changePreferences(defaultEconomyPreferences)}
              >
                Reset economy settings
              </button>
            </details>
          </form>
          <section className="settings-panel economy-result" aria-label="Item evaluation">
            <div className="sr-only" role="status">
              {check.data && `${check.data.name}. ${verdicts[check.data.verdict].title}.`}
            </div>
            {check.data ? (
              <ItemResult result={check.data} />
            ) : check.error ? (
              <p className="status-line error" role="alert">
                {check.error.message}
              </p>
            ) : (
              <div>
                <h2 className="panel-heading">Item evaluation</h2>
                <p className="panel-caption" role="status">
                  {check.isPending
                    ? 'Checking item…'
                    : 'Paste an item or try the sample to get an evaluation.'}
                </p>
              </div>
            )}
          </section>
        </div>
      </section>
      <section
        id="panel-modifier-guide"
        role="tabpanel"
        aria-labelledby="tab-modifier-guide"
        hidden={tab !== 'modifier-guide'}
      >
        {guideStatus}
        {guide.data &&
          (visibleRules.length ? (
            <ul className="economy-guide-list">
              {visibleRules.map((rule) => (
                <li className="settings-panel economy-guide-card" key={rule.id}>
                  <p className="panel-caption">{rule.slot}</p>
                  <h2 className="panel-heading">{rule.title}</h2>
                  <p>{rule.summary}</p>
                  <p className="panel-caption">{rule.buyer}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="panel-caption" role="status">
              No combinations for this slot and stage.
            </p>
          ))}
      </section>
    </main>
  )
}
