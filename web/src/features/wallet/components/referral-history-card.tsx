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
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { StaticDataTable } from '@/components/data-table'
import { ErrorState } from '@/components/error-state'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatQuota, formatTimestampToDate } from '@/lib/format'
import { getReferralEntries, type ReferralEntry } from '@/lib/referral'
import { useAuthStore } from '@/stores/auth-store'

export function ReferralHistoryCard() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [page, setPage] = useState(1)
  const userId = useAuthStore((state) => state.auth.user?.id)
  const query = useQuery({
    queryKey: ['referral-entries', userId, page],
    enabled: !!userId,
    queryFn: () => getReferralEntries(page),
  })
  const sources: Record<string, string> = {
    admin_adjustment: t('Admin'),
    redemption: t('Redemption Code'),
    online_topup: t('Recharge'),
    transfer: t('Transfer Rewards'),
    refund: t('Refund'),
    admin_deduction: t('Subtract'),
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('Referral reward history')}</CardTitle>
      </CardHeader>
      <CardContent className='space-y-3'>
        {query.isError && <ErrorState onRetry={() => void query.refetch()} />}
        {query.isPending && <p>{t('Loading...')}</p>}
        {query.isSuccess && (
          <>
            <StaticDataTable<ReferralEntry>
              data={query.data.items}
              getRowKey={(row) => row.id}
              emptyContent={t('No records')}
              columns={[
                {
                  id: 'date',
                  header: t('Time'),
                  cell: (row) => formatTimestampToDate(row.created_at),
                },
                {
                  id: 'source',
                  header: t('Source'),
                  cell: (row) => sources[row.source_type] || row.source_type,
                },
                {
                  id: 'user',
                  header: t('User ID'),
                  cell: (row) => row.invitee_id,
                },
                {
                  id: 'inviter',
                  header: t('Inviter'),
                  cell: (row) => row.inviter_id || t('None'),
                },
                {
                  id: 'amount',
                  header: t('Amount'),
                  cell: (row) => formatQuota(row.credited_quota),
                },
                {
                  id: 'rate',
                  header: t('Percentage:'),
                  cell: (row) => `${formatNumber(row.rate_bps / 100, locale)}%`,
                },
                {
                  id: 'reward',
                  header: t('Inviter Reward'),
                  cell: (row) => formatQuota(row.reward_quota),
                },
                {
                  id: 'main',
                  header: t('Balance'),
                  cell: (row) => formatQuota(row.main_quota_delta),
                },
              ]}
            />
            <div className='flex justify-end gap-2'>
              <Button
                variant='outline'
                size='sm'
                disabled={page <= 1}
                onClick={() => setPage((current) => current - 1)}
              >
                {t('Previous')}
              </Button>
              <Button
                variant='outline'
                size='sm'
                disabled={page * 10 >= query.data.total}
                onClick={() => setPage((current) => current + 1)}
              >
                {t('Next')}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
