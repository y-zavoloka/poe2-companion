import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import type { Catalog, FilterOptions } from '../api/client'
import { Settings } from './Settings'

const catalog: Catalog = {
  defaults: { profile: 'start', theme: 'green', build: 'generic', mapTier: 15, audio: true },
  builds: {
    generic: { label: 'Generic', weaponClasses: [], gearClasses: [], focusBases: [] },
    warbringer: {
      label: 'Warbringer',
      weaponClasses: ['One Hand Maces'],
      gearClasses: ['Shields'],
      focusBases: [],
      description: 'Prioritizes mace and shield upgrades.',
    },
  },
  themes: {
    green: { label: 'Green', styles: {} },
    ochre: { label: 'Ochre', styles: {} },
  },
  rules: [],
  scenarios: {},
}

function mount() {
  const changes = vi.fn<(options: FilterOptions) => void>()

  function ControlledSettings() {
    const [options, setOptions] = useState(catalog.defaults)
    return (
      <Settings
        catalog={catalog}
        options={options}
        onOptions={(next) => {
          setOptions(next)
          changes(next)
        }}
      />
    )
  }

  render(<ControlledSettings />)
  return { changes, user: userEvent.setup() }
}

it('accepts only integer map tiers from 1 to 15 and remembers the tier in league start mode', async () => {
  const { changes, user } = mount()
  const profile = screen.getByRole('combobox', { name: 'Profile' })
  const tier = screen.getByRole('spinbutton', { name: 'Working map tier' })
  expect(tier).toBeDisabled()
  expect(tier).toHaveValue(null)

  await user.selectOptions(profile, 'maps')
  expect(tier).toBeEnabled()
  expect(tier).toHaveValue(15)
  changes.mockClear()

  for (const invalid of ['', '0', '16', '1.5']) {
    fireEvent.change(tier, { target: { value: invalid } })
  }
  expect(changes).not.toHaveBeenCalled()

  fireEvent.change(tier, { target: { value: '12' } })
  expect(changes).toHaveBeenCalledExactlyOnceWith({
    ...catalog.defaults,
    profile: 'maps',
    mapTier: 12,
  })
  expect(tier).toHaveValue(12)

  await user.selectOptions(profile, 'start')
  expect(tier).toBeDisabled()
  expect(tier).toHaveValue(null)
  await user.selectOptions(profile, 'maps')
  expect(tier).toHaveValue(12)
})

it('combines the selected build, palette, and sound settings', async () => {
  const { changes, user } = mount()
  const build = screen.getByRole('combobox', { name: 'Build' })
  const palette = screen.getByRole('combobox', { name: 'Palette' })
  const sounds = screen.getByRole('checkbox', { name: 'Filter sounds' })
  expect(sounds).toBeChecked()

  await user.selectOptions(build, 'warbringer')
  expect(screen.getByText('Prioritizes mace and shield upgrades.')).toBeVisible()
  await user.selectOptions(palette, 'ochre')
  await user.click(sounds)

  expect(sounds).not.toBeChecked()
  expect(changes).toHaveBeenLastCalledWith({
    ...catalog.defaults,
    build: 'warbringer',
    theme: 'ochre',
    audio: false,
  })

  await user.selectOptions(build, 'generic')
  expect(screen.queryByText('Prioritizes mace and shield upgrades.')).not.toBeInTheDocument()
  expect(palette).toHaveValue('ochre')
  expect(sounds).not.toBeChecked()
})
