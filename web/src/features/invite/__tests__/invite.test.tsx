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
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { InviteFriends } from '@/features/invite'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

let client: QueryClient
let userData: Record<string, unknown>
let referralEntries: {
  id: number
  source_type: string
  source_id: string
  invitee_id: number
  inviter_id: number
  credited_quota: number
  rate_bps: number
  reward_quota: number
  main_quota_delta: number
  rule_version: number
  status: string
  created_at: number
}[]

function renderInvite(options?: {
  complianceConfirmed?: boolean
  rebateInfo?: { enabled: boolean; rate_bps: number }
  rebateInfoError?: boolean
  rebateInfoLoading?: boolean
}) {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  userData = {
    id: 4,
    username: 'invitee',
    quota: 0,
    used_quota: 0,
    request_count: 0,
    aff_quota: 2400,
    aff_history_quota: 6500,
    aff_count: 7,
    group: 'default',
  }
  referralEntries = [
    {
      id: 1,
      source_type: 'online_topup',
      source_id: 'order-1',
      invitee_id: 5,
      inviter_id: 4,
      credited_quota: 100,
      rate_bps: 500,
      reward_quota: 100,
      main_quota_delta: 0,
      rule_version: 1,
      status: 'credited',
      created_at: 1,
    },
  ]
  useAuthStore.getState().auth.setUser({
    id: 4,
    username: 'invitee',
    role: 1,
  })

  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/user/self') {
      return { data: { success: true, data: userData } }
    }
    if (url === '/api/user/aff') {
      return { data: { success: true, data: 'invite-code' } }
    }
    if (url === '/api/user/topup/info') {
      return {
        data: {
          success: true,
          data: {
            payment_compliance_confirmed: options?.complianceConfirmed ?? true,
            pay_methods: [],
            amount_options: [],
            discount: {},
          },
        },
      }
    }
    if (url === '/api/user/referral/entries') {
      return {
        data: { success: true, data: { items: referralEntries, total: 1 } },
      }
    }
    if (url === '/api/user/referral/info') {
      if (options?.rebateInfoLoading) {
        return await new Promise(() => {})
      }
      if (options?.rebateInfoError) {
        throw new Error('Temporary referral configuration failure')
      }
      return {
        data: {
          success: true,
          data: options?.rebateInfo ?? { enabled: true, rate_bps: 800 },
        },
      }
    }
    return { data: { success: true, data: {} } }
  })

  return render(
    <QueryClientProvider client={client}>
      <InviteFriends />
    </QueryClientProvider>
  )
}

afterEach(() => {
  cleanup()
  client?.clear()
  useAuthStore.getState().auth.reset()
  vi.restoreAllMocks()
})

it('shows referral stats and copies the generated invitation link', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })
  renderInvite()

  expect(await screen.findByDisplayValue(/invite-code/)).toBeInTheDocument()
  expect(await screen.findByText(/8% rebates/i)).toBeInTheDocument()
  expect(screen.getByText('7')).toBeInTheDocument()
  expect(screen.getByText('Referral reward history')).toBeInTheDocument()
  expect(await screen.findByText('Recharge')).toBeInTheDocument()

  await userEvent.click(
    screen.getByRole('button', { name: 'Copy referral link' })
  )
  expect(writeText).toHaveBeenCalledWith(
    screen.getByDisplayValue(/invite-code/).getAttribute('value')
  )
})

it.each([
  [{ enabled: true, rate_bps: 1250 }, /12\.5% rebates/i],
  [{ enabled: true, rate_bps: 425 }, /4\.25% rebates/i],
  [{ enabled: true, rate_bps: 1 }, /0\.01% rebates/i],
] as const)(
  'shows the configured rebate rate %#',
  async (rebateInfo, expected) => {
    renderInvite({ rebateInfo })

    expect(await screen.findByText(expected)).toBeInTheDocument()
  }
)

it.each([
  [{ enabled: false, rate_bps: 800 }],
  [{ enabled: true, rate_bps: 0 }],
] as const)(
  'does not advertise disabled or zero rebates %#',
  async (rebateInfo) => {
    renderInvite({ rebateInfo })
    expect(
      await screen.findByText('Recharge rebates are currently disabled')
    ).toBeInTheDocument()
    expect(screen.queryByText(/8% rebates/i)).not.toBeInTheDocument()
  }
)

it('does not show a fallback rebate percentage while referral info is loading', async () => {
  renderInvite({ rebateInfoLoading: true })
  await screen.findByDisplayValue(/invite-code/)
  expect(screen.queryByText(/8% rebates/i)).not.toBeInTheDocument()
})

it('keeps the link usable and does not invent a rebate rate while configuration is unavailable', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })
  const get = vi.spyOn(api, 'get')
  get.mockImplementation(async (url) => {
    if (url === '/api/user/referral/info') {
      throw new Error('Temporary referral configuration failure')
    }
    if (url === '/api/user/self') {
      return { data: { success: true, data: userData } }
    }
    if (url === '/api/user/aff') {
      return { data: { success: true, data: 'invite-code' } }
    }
    if (url === '/api/user/topup/info') {
      return {
        data: {
          success: true,
          data: {
            payment_compliance_confirmed: true,
            pay_methods: [],
            amount_options: [],
            discount: {},
          },
        },
      }
    }
    if (url === '/api/user/referral/entries') {
      return {
        data: { success: true, data: { items: referralEntries, total: 1 } },
      }
    }
    return { data: { success: true, data: {} } }
  })
  renderInvite({ rebateInfoError: true })

  expect(await screen.findByDisplayValue(/invite-code/)).toBeInTheDocument()
  expect(screen.getByText('7')).toBeInTheDocument()
  expect(screen.queryByText(/8% rebates/i)).not.toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: 'Copy referral link' })
  ).toBeEnabled()
  await userEvent.click(
    screen.getByRole('button', { name: 'Copy referral link' })
  )
  expect(writeText).toHaveBeenCalledWith(
    screen.getByDisplayValue(/invite-code/).getAttribute('value')
  )

  const retryButton = await screen.findByRole('button', {
    name: /retry|try again/i,
  })
  await userEvent.click(retryButton)
  expect(get).toHaveBeenCalledWith('/api/user/referral/info')
})

it('keeps a failed all-rewards request id on retry and refreshes user and history after success', async () => {
  renderInvite()
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValueOnce({
      data: { success: false, message: 'Temporary transfer failure' },
    } as never)
    .mockImplementationOnce(async () => {
      userData = { ...userData, aff_quota: 0, quota: 2400 }
      referralEntries = [
        {
          id: 2,
          source_type: 'transfer',
          source_id: 'transfer-1',
          invitee_id: 4,
          inviter_id: 4,
          credited_quota: 2400,
          rate_bps: 0,
          reward_quota: -2400,
          main_quota_delta: 2400,
          rule_version: 1,
          status: 'transferred',
          created_at: 2,
        },
      ]
      return { data: { success: true, data: {} } }
    })

  await screen.findByText('Referral reward history')
  await userEvent.click(
    await screen.findByRole('button', { name: 'Transfer to Balance' })
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Transfer all rewards' })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Transfer' }))
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
  expect(screen.getByRole('dialog')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Transfer' }))
  await waitFor(() => expect(post).toHaveBeenCalledTimes(2))
  const failedRequest = post.mock.calls[0][1] as Record<string, unknown>
  const retriedRequest = post.mock.calls[1][1] as Record<string, unknown>
  expect(failedRequest).toMatchObject({ quota: 0, all: true })
  expect(retriedRequest).toEqual(failedRequest)

  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
  expect(
    screen.queryByRole('button', { name: 'Transfer to Balance' })
  ).not.toBeInTheDocument()
  await screen.findByText('Transfer Rewards')
})

it('submits the minimum quota from the invitation page', async () => {
  renderInvite()
  const post = vi.spyOn(api, 'post').mockResolvedValue({
    data: { success: true, data: {} },
  } as never)

  await userEvent.click(
    await screen.findByRole('button', { name: 'Transfer to Balance' })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Transfer' }))

  await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
  expect(post.mock.calls[0][1]).toMatchObject({ quota: 1, all: false })
})

it('disables reward transfers until compliance is confirmed', async () => {
  const post = vi.spyOn(api, 'post')
  renderInvite({ complianceConfirmed: false })

  expect(
    await screen.findByText(
      'Referral reward transfer is disabled until the administrator confirms compliance terms.'
    )
  ).toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: 'Transfer to Balance' })
  ).toBeDisabled()
  expect(post).not.toHaveBeenCalled()
})
