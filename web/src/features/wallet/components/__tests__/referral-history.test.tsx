/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { ReferralHistoryCard } from '../referral-history-card'

let client: QueryClient
afterEach(() => {
  client?.clear()
  useAuthStore.getState().auth.reset()
  vi.restoreAllMocks()
})

it.each([
  ['en', '5.25%'],
  ['zhCN', '5.25%'],
  ['zhTW', '5.25%'],
  ['fr', '5,25%'],
  ['ru', '5,25%'],
  ['ja', '5.25%'],
  ['vi', '5,25%'],
])(
  'shows the recorded percentage in %s without changing its value',
  async (language, expected) => {
    const i18n = createInstance()
    await i18n.init({
      lng: language,
      fallbackLng: 'en',
      resources: { en: { translation: {} } },
      initAsync: false,
    })
    useAuthStore
      .getState()
      .auth.setUser({ id: 2, username: 'inviter', role: 1 })
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: true,
        data: {
          total: 1,
          items: [
            {
              id: 1,
              source_type: 'admin_adjustment',
              source_id: '1',
              invitee_id: 3,
              inviter_id: 2,
              credited_quota: 1000,
              reward_quota: 52,
              main_quota_delta: 0,
              rate_bps: 525,
              rule_version: 1,
              status: 'credited',
              created_at: 1,
            },
          ],
        },
      },
    })
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={client}>
          <ReferralHistoryCard />
        </QueryClientProvider>
      </I18nextProvider>
    )
    expect(await screen.findByText(expected)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  }
)
