import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../App'
import type { EconomyGuide, ItemCheckRequest, ItemCheckResult } from '../api/client'
import { economyPreferencesKey } from '../domain/economy-preferences'

const guide: EconomyGuide = {
  version: '1',
  rules: [
    {
      id: 'boot-movement',
      title: 'Movement and resistance',
      slot: 'Boots',
      buyer: 'A buyer filling a defensive gap.',
      summary: 'Look for Movement Speed and Resistance together.',
      stages: ['campaign', 'earlyMaps'],
    },
    {
      id: 'ring-attacks',
      title: 'Damage and Life',
      slot: 'Rings',
      buyer: 'An attack build.',
      summary: 'Look for added damage to attacks with Life.',
      stages: ['endgame'],
    },
  ],
}

const boots: ItemCheckResult = {
  name: 'Ash Trail',
  itemClass: 'Boots',
  baseType: 'Iron Greaves',
  requiredLevel: 52,
  itemLevel: 68,
  verdict: 'checkMarket',
  matches: [
    {
      ruleId: 'boot-movement',
      title: 'Movement and resistance',
      buyer: 'A buyer filling a defensive gap.',
      evidence: ['25% increased Movement Speed', '+31% to Fire Resistance'],
    },
  ],
}

function mount({
  getGuide = () => Response.json(guide),
  checkItem = () => Response.json(boots),
}: {
  getGuide?: () => Response
  checkItem?: (request: ItemCheckRequest) => Response | Promise<Response>
} = {}) {
  history.replaceState(null, '', '/#economy')
  const checks: ItemCheckRequest[] = []
  const transport = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === '/api/v1/economy/guide') return getGuide()
    if (url === '/api/v1/economy/check' && options?.method === 'POST') {
      const request = JSON.parse(String(options.body)) as ItemCheckRequest
      checks.push(request)
      return checkItem(request)
    }
    throw new Error(`Unexpected request: ${url}`)
  })
  vi.stubGlobal('fetch', transport)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  const view = render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  )
  return { user: userEvent.setup(), checks, transport, ...view }
}

afterEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/')
})

describe('Economy workspace', () => {
  it('checks an item and shows the relevant modifier guide for the selected stage and slot', async () => {
    const { user, checks, transport } = mount()
    expect(screen.getByRole('link', { name: 'Economy' })).toHaveAttribute('aria-current', 'page')
    const submit = screen.getByRole('button', { name: 'Check item' })
    expect(submit).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Try sample boots' }))
    await user.click(submit)
    expect(await screen.findByRole('heading', { name: 'Ash Trail' })).toBeVisible()
    expect(screen.getByText('Check market')).toBeVisible()
    expect(
      within(screen.getByRole('region', { name: 'Item evaluation' })).getByText(
        'A buyer filling a defensive gap.',
      ),
    ).toBeVisible()
    expect(screen.getByText('+31% to Fire Resistance')).toBeVisible()
    expect(screen.getByText(/Requires level 52/)).toHaveTextContent('Item level 68')
    expect(screen.getByRole('link', { name: 'Open PoE 2 Trade' })).toHaveAttribute(
      'href',
      'https://www.pathofexile.com/trade2',
    )
    expect(checks).toEqual([
      {
        itemText: expect.stringContaining('Item Class: Boots'),
        stage: 'earlyMaps',
        disabledRules: [],
      },
    ])
    expect(transport.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/economy/guide',
      '/api/v1/economy/check',
    ])

    await user.click(screen.getByRole('tab', { name: 'Modifier guide' }))
    expect(screen.getByRole('heading', { name: 'Movement and resistance' })).toBeVisible()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Item slot' }), 'Rings')
    expect(screen.getByText('No combinations for this slot and stage.')).toBeVisible()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Progression' }), 'endgame')
    expect(screen.getByRole('heading', { name: 'Damage and Life' })).toBeVisible()
    await user.click(screen.getByRole('tab', { name: 'Check item' }))
    expect(screen.queryByRole('heading', { name: 'Ash Trail' })).not.toBeInTheDocument()
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Item text' }).value).toContain(
      'Ash Trail',
    )
  })

  it('remembers preferences across visits, applies them to checks, and resets them', async () => {
    const first = mount()
    await first.user.click(screen.getByText('Checker settings'))
    const rule = await screen.findByRole('checkbox', { name: 'Boots · Movement and resistance' })
    await first.user.click(rule)
    await first.user.type(screen.getByRole('spinbutton', { name: 'Minimum physical DPS' }), '120')
    await first.user.selectOptions(
      screen.getByRole('combobox', { name: 'Progression' }),
      'campaign',
    )
    first.unmount()

    const { user, checks } = mount({
      checkItem: () => Response.json({ ...boots, verdict: 'reviewRolls', matches: [] }),
    })
    expect(screen.getByRole('combobox', { name: 'Progression' })).toHaveValue('campaign')
    await user.click(screen.getByText('Checker settings'))
    expect(
      await screen.findByRole('checkbox', { name: 'Boots · Movement and resistance' }),
    ).not.toBeChecked()
    expect(screen.getByRole('spinbutton', { name: 'Minimum physical DPS' })).toHaveValue(120)
    await user.click(screen.getByRole('button', { name: 'Try sample boots' }))
    await user.click(screen.getByRole('button', { name: 'Check item' }))
    expect(await screen.findByText('Review the rolls')).toBeVisible()
    expect(checks).toEqual([
      {
        itemText: expect.stringContaining('Ash Trail'),
        stage: 'campaign',
        disabledRules: ['boot-movement'],
        minimumPhysicalDps: 120,
      },
    ])
    await user.click(screen.getByRole('button', { name: 'Reset economy settings' }))
    expect(screen.getByRole('checkbox', { name: 'Boots · Movement and resistance' })).toBeChecked()
    expect(screen.getByRole('spinbutton', { name: 'Minimum physical DPS' })).toHaveValue(null)
    expect(screen.getByRole('combobox', { name: 'Progression' })).toHaveValue('earlyMaps')
    expect(screen.queryByText('Review the rolls')).not.toBeInTheDocument()
  })

  it('recovers from guide and checker errors and discards a stale request after edits', async () => {
    let complete!: (response: Response) => void
    const pending = new Promise<Response>((resolve) => {
      complete = resolve
    })
    const getGuide = vi
      .fn(() => Response.json(guide))
      .mockReturnValueOnce(Response.json({ detail: 'Guide unavailable.' }, { status: 503 }))
    const checkItem = vi
      .fn((): Response | Promise<Response> =>
        Response.json({
          name: 'Unusual item',
          itemClass: 'Other',
          physicalDps: 185,
          verdict: 'unsupported',
          matches: [],
        } satisfies ItemCheckResult),
      )
      .mockReturnValueOnce(Response.json({ detail: 'Item format is invalid.' }, { status: 422 }))
      .mockReturnValueOnce(pending)
    localStorage.setItem(economyPreferencesKey, 'not valid JSON')
    const { user } = mount({ getGuide, checkItem })
    await user.click(screen.getByRole('tab', { name: 'Modifier guide' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Guide unavailable.')
    await user.click(screen.getByRole('button', { name: 'Retry guide' }))
    expect(await screen.findByRole('heading', { name: 'Movement and resistance' })).toBeVisible()
    await user.click(screen.getByRole('tab', { name: 'Check item' }))
    await user.click(screen.getByRole('button', { name: 'Try sample boots' }))
    const submit = screen.getByRole('button', { name: 'Check item' })
    await user.click(submit)
    expect(await screen.findByRole('alert')).toHaveTextContent('Item format is invalid.')
    await user.click(submit)
    expect(await screen.findByText('Checking item…')).toBeVisible()
    const input = screen.getByRole('textbox', { name: 'Item text' })
    await user.clear(input)
    await user.type(input, 'Other item')
    await user.click(submit)
    expect(await screen.findByText('Manual review')).toBeVisible()
    expect(screen.getByText('Other · 185 physical DPS')).toBeVisible()

    await act(async () => complete(Response.json(boots)))
    await waitFor(() => expect(screen.getByText('Manual review')).toBeVisible())
    expect(screen.queryByRole('heading', { name: 'Ash Trail' })).not.toBeInTheDocument()
  })
})
