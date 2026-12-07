/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.
*/
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { QuotaSettingsSection } from '../quota-settings-section'

const originalSeparator = i18next.options.nsSeparator
const quotaDefaults = {
  QuotaForNewUser: 0,
  QuotaForInviter: 0,
  QuotaForInvitee: 0,
  TopUpLink: '',
  quota_setting: {
    trust_quota_usd: 0,
    pre_consume_multiplier: 1,
    enable_free_model_pre_consume: false,
  },
}
beforeEach(() => {
  i18next.options.nsSeparator = false
})
let client: QueryClient
let actions: HTMLDivElement
afterEach(() => {
  i18next.options.nsSeparator = originalSeparator
  client?.clear()
  actions?.remove()
  useAuthStore.getState().auth.reset()
  vi.restoreAllMocks()
})

function renderSettings(role: number) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  actions = document.createElement('div')
  document.body.append(actions)
  useAuthStore.getState().auth.setUser({ id: 1, username: 'admin', role })
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <SettingsPageProvider actionsContainer={actions}>
          <QuotaSettingsSection defaultValues={quotaDefaults} />
        </SettingsPageProvider>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

const initialRules = {
  enabled: true,
  rate_bps: 500,
  admin_enabled: false,
  redemption_enabled: false,
  online_enabled: false,
  version: 1,
  needs_review: false,
}

it('uses one Save action and does not write untouched quota or referral settings', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: initialRules },
  })
  const put = vi.spyOn(api, 'put').mockResolvedValue({
    data: { success: true },
  })
  renderSettings(100)

  await screen.findByRole('switch', { name: 'Recharge rebates' })
  expect(screen.getAllByRole('button', { name: 'Save Changes' })).toHaveLength(
    1
  )
  await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() => expect(put).not.toHaveBeenCalled())
  expect(api.get).toHaveBeenCalledWith('/api/user/referral/rules')
})

it('saves the master setting, percentage, and source switches atomically', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: initialRules },
  })
  const put = vi.spyOn(api, 'put').mockResolvedValue({
    data: {
      success: true,
      data: { ...initialRules, rate_bps: 525, version: 2 },
    },
  })
  renderSettings(100)

  const rate = await screen.findByLabelText('Percentage:')
  await userEvent.clear(rate)
  await userEvent.type(rate, '5.25')
  await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() =>
    expect(put).toHaveBeenCalledWith('/api/user/referral/rules', {
      enabled: true,
      rate_bps: 525,
      admin_enabled: false,
      redemption_enabled: false,
      online_enabled: false,
      version: 1,
      needs_review: false,
    })
  )
})

it('disables dependent controls and preserves source values when rebates are off', async () => {
  const configuredRules = {
    ...initialRules,
    enabled: false,
    admin_enabled: true,
    redemption_enabled: true,
    online_enabled: true,
  }
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: configuredRules },
  })
  const put = vi.spyOn(api, 'put').mockResolvedValue({
    data: {
      success: true,
      data: { ...configuredRules, version: 2 },
    },
  })
  renderSettings(100)

  expect(await screen.findByLabelText('Percentage:')).toBeDisabled()
  for (const name of [
    'Administrator quota additions',
    'Redemption code quota',
    'Online recharge',
  ]) {
    expect(screen.getByRole('switch', { name })).toHaveAttribute(
      'aria-disabled',
      'true'
    )
  }
  await userEvent.click(
    await screen.findByRole('switch', { name: 'Recharge rebates' })
  )
  expect(screen.getByLabelText('Percentage:')).toBeEnabled()
  expect(
    screen.getByRole('switch', { name: 'Administrator quota additions' })
  ).toHaveAttribute('aria-checked', 'true')
  expect(put).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() =>
    expect(put).toHaveBeenCalledWith('/api/user/referral/rules', {
      ...configuredRules,
      enabled: true,
    })
  )
})

it('turns rebates off and saves without changing the percentage or source choices', async () => {
  const configuredRules = {
    ...initialRules,
    admin_enabled: true,
    redemption_enabled: true,
    online_enabled: false,
  }
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: configuredRules },
  })
  const put = vi.spyOn(api, 'put').mockResolvedValue({
    data: { success: true, data: { ...configuredRules, enabled: false } },
  })
  renderSettings(100)

  await userEvent.click(
    await screen.findByRole('switch', { name: 'Recharge rebates' })
  )
  expect(screen.getByLabelText('Percentage:')).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() =>
    expect(put).toHaveBeenCalledWith('/api/user/referral/rules', {
      ...configuredRules,
      enabled: false,
    })
  )
})

it('restores the saved percentage when disabling rebates after clearing it', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: initialRules },
  })
  const put = vi.spyOn(api, 'put').mockResolvedValue({
    data: { success: true, data: { ...initialRules, enabled: false } },
  })
  renderSettings(100)

  const rate = await screen.findByLabelText('Percentage:')
  await userEvent.clear(rate)
  await userEvent.click(
    await screen.findByRole('switch', { name: 'Recharge rebates' })
  )
  expect(rate).toBeDisabled()
  expect(rate).toHaveValue(5)
  await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() =>
    expect(put).toHaveBeenCalledWith('/api/user/referral/rules', {
      ...initialRules,
      enabled: false,
    })
  )
})

it('preserves referral edits after a failed save so they can be retried', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: initialRules },
  })
  const put = vi
    .spyOn(api, 'put')
    .mockRejectedValueOnce(new Error('temporary failure'))
    .mockResolvedValueOnce({
      data: { success: true, data: { ...initialRules, enabled: false } },
    })
  renderSettings(100)

  await screen.findByRole('switch', { name: 'Recharge rebates' })
  const rate = screen.getByLabelText('Percentage:')
  await userEvent.clear(rate)
  await userEvent.type(rate, '5.25')
  await userEvent.click(
    screen.getByRole('switch', { name: 'Administrator quota additions' })
  )
  await userEvent.click(
    screen.getByRole('switch', { name: 'Recharge rebates' })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
  expect(rate).toHaveValue(5.25)
  expect(
    screen.getByRole('switch', { name: 'Recharge rebates' })
  ).toHaveAttribute('aria-checked', 'false')
  await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(2))
  expect(put).toHaveBeenLastCalledWith('/api/user/referral/rules', {
    ...initialRules,
    enabled: false,
    rate_bps: 525,
    admin_enabled: true,
  })
})

it('shows the legacy review notice until the unified percentage is set', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: { ...initialRules, needs_review: true },
    },
  })
  renderSettings(100)

  expect(
    await screen.findByText(
      'Previous referral percentages differ. Set a unified percentage before enabling rebates.'
    )
  ).toBeInTheDocument()
  expect(
    screen.getByText(
      'When enabled, users earn rebates when people they invite register and recharge.'
    )
  ).toBeInTheDocument()
})

it('preserves dirty referral edits when refreshed rules arrive in the query cache', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: initialRules },
  })
  renderSettings(100)

  const rate = await screen.findByLabelText('Percentage:')
  await userEvent.clear(rate)
  await userEvent.type(rate, '5.25')
  const adminSource = screen.getByRole('switch', {
    name: 'Administrator quota additions',
  })
  await userEvent.click(adminSource)

  act(() => {
    client.setQueryData(['referral-rules'], {
      ...initialRules,
      version: 2,
      rate_bps: 300,
    })
  })

  expect(rate).toHaveValue(5.25)
  expect(adminSource).toHaveAttribute('aria-checked', 'true')
})

it('keeps referral settings read-only for a non-root administrator', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: initialRules },
  })
  renderSettings(10)

  expect(await screen.findByLabelText('Percentage:')).toBeDisabled()
  expect(
    screen.getByRole('switch', { name: 'Recharge rebates' })
  ).toHaveAttribute('aria-disabled', 'true')
  expect(
    screen.getByRole('button', { name: 'Save Changes' })
  ).toBeInTheDocument()
})
