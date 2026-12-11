import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Catalog, FilterStyle, ItemPreview, PreviewResponse } from '../api/client'
import { Currency, Rules, Scene } from './Scene'

const style: FilterStyle = {
  text: '#ffffff',
  background: '#190b2180',
  border: '#e6b952',
  fontSize: 40,
  icon: { size: 1, color: 'Yellow', shape: 'Diamond' },
  beam: { color: 'Yellow', temporary: true },
  sound: { id: 2, volume: 150 },
}

const rareBoots: ItemPreview = {
  item: {
    name: 'Templar Boots',
    Class: 'Boots',
    BaseType: 'Templar Boots',
    Rarity: 'Rare',
    Width: 2,
    Height: 3,
    Identified: false,
    Corrupted: true,
    UnidentifiedItemTier: 5,
  },
  ruleId: 'keep-rares',
  style,
  visible: true,
  source: 'scenario',
}

const scroll: ItemPreview = {
  item: {
    name: 'Scroll of Wisdom',
    Class: 'Stackable Currency',
    BaseType: 'Scroll of Wisdom',
  },
  ruleId: 'hide-remaining',
  style: null,
  visible: false,
  source: 'scenario',
}

const catalog: Catalog = {
  defaults: { profile: 'start', theme: 'green', build: 'generic', mapTier: 15, audio: true },
  themes: { green: { label: 'Green', styles: { rare: style } } },
  builds: {
    generic: { label: 'Generic', weaponClasses: [], gearClasses: [], focusBases: [] },
  },
  scenarios: {
    campaign: { label: 'Campaign drops', areaLevel: 68, compareFootprints: true, items: [] },
    maps: { label: 'Map drops', areaLevel: 79, items: [] },
  },
  rules: [{ id: 'keep-rares', label: 'Valuable rare gear', action: 'Show', conditions: [] }],
}

const preview: PreviewResponse = {
  options: catalog.defaults,
  scenario: { id: 'campaign', label: 'Campaign drops', areaLevel: 68, compareFootprints: true },
  items: [rareBoots, scroll],
  rules: [
    {
      id: 'keep-rares',
      label: 'Valuable rare gear',
      action: 'Show',
      conditions: [['Rarity', '==', 'Rare']],
      resolvedStyle: style,
      style: 'rare',
    },
    {
      id: 'hide-remaining',
      label: 'Remaining items',
      action: 'Hide',
      conditions: [],
      resolvedStyle: null,
    },
  ],
  currencyFamilies: [],
  filterText: 'Show\n  Rarity == Rare\nHide\n',
}

type SceneProps = ComponentProps<typeof Scene>

function renderScene(overrides: Partial<SceneProps> = {}) {
  const user = userEvent.setup()
  const props = {
    catalog,
    scenarioId: 'campaign',
    areaLevel: undefined,
    preview,
    showHidden: false,
    selectedIndex: null,
    onScenario: vi.fn(),
    onAreaLevel: vi.fn(),
    onShowHidden: vi.fn(),
    onSelected: vi.fn(),
    onCustomItem: vi.fn(),
    onRemoveCustomItem: vi.fn(),
    ...overrides,
  }
  return { user, props, ...render(<Scene {...props} />) }
}

describe('drop scene', () => {
  it('keeps hidden drops out of search results until requested', async () => {
    const { user, props, rerender } = renderScene()
    const scene = within(screen.getByRole('region', { name: 'Drop scene' }))
    const search = scene.getByRole('searchbox', { name: 'Search items' })

    expect(scene.getByRole('button', { name: /Templar Boots/ })).toBeVisible()
    expect(scene.queryByRole('button', { name: /Scroll of Wisdom/ })).not.toBeInTheDocument()
    expect(scene.getByText('Shown: 1 · Hidden: 1')).toBeVisible()

    await user.type(search, 'remaining items')
    expect(scene.getByText('No items match the search.')).toBeVisible()
    await user.click(scene.getByRole('checkbox', { name: 'Show hidden items' }))
    expect(props.onShowHidden).toHaveBeenCalledWith(true)

    rerender(<Scene {...props} showHidden />)
    expect(scene.getByRole('button', { name: /Scroll of Wisdom Hidden/ })).toBeVisible()
    expect(scene.getByText('Shown: 1 · Hidden: 1 · Matches: 1')).toBeVisible()

    await user.clear(search)
    await user.type(search, 'tier 5')
    expect(scene.getByRole('button', { name: /Templar Boots/ })).toBeVisible()
    expect(scene.queryByRole('button', { name: /Scroll of Wisdom/ })).not.toBeInTheDocument()
  })

  it('shows the selected item footprint and the resolved style of its matched rule', async () => {
    const { user, props, rerender } = renderScene({ showHidden: true })
    const scene = within(screen.getByRole('region', { name: 'Drop scene' }))
    const inspector = within(screen.getByRole('complementary', { name: 'Filter decision' }))
    const boots = scene.getByRole('button', { name: /Templar Boots/ })

    expect(boots).toHaveAttribute('aria-pressed', 'true')
    expect(within(boots).getByText('2 × 3 · 6 cells')).toBeVisible()
    expect(within(boots).getByText('Tier 5')).toBeVisible()
    expect(inspector.getByText('Valuable rare gear')).toBeVisible()
    expect(inspector.getByText('Rarity == Rare')).toBeVisible()
    expect(inspector.getByText('SetFontSize').nextElementSibling).toHaveTextContent('40')
    expect(inspector.getByText('Label opacity').nextElementSibling).toHaveTextContent('50%')
    expect(inspector.getByText('Border opacity').nextElementSibling).toHaveTextContent('100%')
    expect(inspector.getByText('Minimap icon').nextElementSibling).toHaveTextContent(
      'Yellow · Diamond',
    )
    expect(inspector.getByText('Beam').nextElementSibling).toHaveTextContent('Yellow · Temporary')
    expect(inspector.getByText('Identified').nextElementSibling).toHaveTextContent('No')
    expect(inspector.getByText('Corrupted').nextElementSibling).toHaveTextContent('Yes')

    await user.click(scene.getByRole('button', { name: /Scroll of Wisdom/ }))
    expect(props.onSelected).toHaveBeenCalledWith(1)
    rerender(<Scene {...props} selectedIndex={1} />)
    expect(inspector.getByRole('heading', { name: 'Scroll of Wisdom' })).toBeVisible()
    expect(inspector.getByText('Hidden')).toBeVisible()
    expect(inspector.getByText('Remaining items')).toBeVisible()
    expect(inspector.queryByText('SetFontSize')).not.toBeInTheDocument()
  })

  it('commits area levels on Enter or blur and clears the search when a scene changes', async () => {
    const { user, props } = renderScene()
    const areaLevel = screen.getByRole('spinbutton', { name: 'Area level' })
    const search = screen.getByRole('searchbox', { name: 'Search items' })

    expect(areaLevel).toHaveValue(68)
    await user.clear(areaLevel)
    await user.type(areaLevel, '105')
    expect(props.onAreaLevel).not.toHaveBeenCalled()
    await user.keyboard('{Enter}')
    expect(props.onAreaLevel).toHaveBeenLastCalledWith(100)

    await user.clear(areaLevel)
    await user.tab()
    expect(props.onAreaLevel).toHaveBeenLastCalledWith(undefined)

    await user.type(search, 'boots')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Scene' }), 'maps')
    expect(props.onScenario).toHaveBeenCalledWith('maps')
    expect(search).toHaveValue('')

    await user.click(screen.getByRole('button', { name: 'Light' }))
    expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('handles an unavailable sound and retries with the configured volume', async () => {
    const play = vi
      .fn()
      .mockRejectedValueOnce(new Error('Audio unavailable'))
      .mockResolvedValueOnce(undefined)
    const pause = vi.fn()
    const instance = { play, pause, volume: 1 }
    const audio = vi.fn(function (): typeof instance {
      return instance
    })
    vi.stubGlobal('Audio', audio)
    const { user } = renderScene()
    const button = screen.getByRole('button', { name: 'Play sound #2' })

    await user.click(button)
    expect(await screen.findByRole('status')).toHaveTextContent('The sound sample is unavailable.')
    expect(audio).toHaveBeenCalledWith('https://www.filterblade.xyz/assets/sounds/AlertSound2.mp3')
    expect(instance.volume).toBe(0.5)

    await user.click(button)
    expect(pause).toHaveBeenCalledOnce()
    expect(play).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})

describe('filter reference views', () => {
  it('shows visibility and the matched rule for each currency tier', () => {
    const currency: PreviewResponse = {
      ...preview,
      rules: [
        ...preview.rules,
        {
          id: 'keep-greater',
          label: "Keep Greater Jeweller's Orb",
          action: 'Show',
          conditions: [['BaseType', '==', "Greater Jeweller's Orb"]],
          resolvedStyle: style,
        },
      ],
      currencyFamilies: [
        {
          id: 'jewellers',
          label: "Jeweller's Orbs",
          tiers: [
            {
              label: 'Lesser',
              name: "Lesser Jeweller's Orb",
              result: {
                ...scroll,
                item: {
                  name: "Lesser Jeweller's Orb",
                  Class: 'Stackable Currency',
                  BaseType: "Lesser Jeweller's Orb",
                },
                source: 'currency',
              },
            },
            {
              label: 'Greater',
              name: "Greater Jeweller's Orb",
              result: {
                item: {
                  name: "Greater Jeweller's Orb",
                  Class: 'Stackable Currency',
                  BaseType: "Greater Jeweller's Orb",
                },
                ruleId: 'keep-greater',
                style,
                visible: true,
                source: 'currency',
              },
            },
          ],
        },
      ],
    }
    const onAreaLevel = vi.fn()
    const { rerender } = render(
      <Currency preview={currency} areaLevel={undefined} onAreaLevel={onAreaLevel} />,
    )
    const [lesser, greater] = screen.getAllByRole('listitem').map((tier) => within(tier))

    expect(screen.getByRole('heading', { name: "Jeweller's Orbs" })).toBeVisible()
    expect(screen.getByRole('spinbutton', { name: 'Area level' })).toHaveValue(68)
    expect(lesser?.getByText('Lesser')).toBeVisible()
    expect(lesser?.getByText("Lesser Jeweller's Orb")).toBeVisible()
    expect(lesser?.getByText('Hidden · Remaining items')).toBeVisible()
    expect(greater?.getByText("Greater Jeweller's Orb")).toBeVisible()
    expect(greater?.getByText("Keep Greater Jeweller's Orb")).toBeVisible()

    rerender(<Currency preview={preview} areaLevel={75} onAreaLevel={onAreaLevel} />)
    expect(screen.getByRole('spinbutton', { name: 'Area level' })).toHaveValue(75)
    expect(screen.getByText('This configuration has no currency families.')).toBeVisible()
  })

  it('finds rules by their conditions and keeps their original evaluation positions', async () => {
    const user = userEvent.setup()
    render(<Rules preview={preview} />)
    const search = screen.getByRole('searchbox', { name: 'Search rules' })

    expect(screen.getByText('2 of 2 rules in evaluation order.')).toBeVisible()
    expect(screen.getByText('Matches any item that reaches this rule.')).toBeInTheDocument()

    await user.type(search, 'rarity == rare')
    expect(screen.getByText('1 of 2 rules in evaluation order.')).toBeVisible()
    expect(screen.getByText('Valuable rare gear')).toBeVisible()
    expect(screen.getByText('Style: rare')).toBeInTheDocument()
    expect(screen.queryByText('Remaining items')).not.toBeInTheDocument()

    await user.clear(search)
    await user.type(search, 'hide-remaining')
    expect(screen.getByText('2', { selector: '.rule-order' })).toBeVisible()
    expect(screen.getByText('Hide')).toBeVisible()

    await user.clear(search)
    await user.type(search, 'nonexistent')
    expect(screen.getByText('No rules match the search.')).toBeVisible()
  })
})
