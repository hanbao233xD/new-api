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
import type { ColumnDef } from '@tanstack/react-table'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTableRowActionMenu } from '@/components/data-table'
import { StatusBadge } from '@/components/status-badge'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatTimestampToDate } from '@/lib/format'

import { resetRiskCounter } from '../api'
import type { RiskSubjectType, RiskTokenStat, RiskUserStat } from '../types'
import type { RiskStatAction } from './risk-stats-table'

// Token and user status values shared by the backend.
const STATUS_ENABLED = 1
const STATUS_DISABLED = 2

type RowCounts = {
  total_count: number
  daily_count: number
  last_hit_at: number
}

/** The count and last-hit columns both tables share. */
function useCountColumns<TData extends RowCounts>() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  return useCallback(
    (): ColumnDef<TData>[] => [
      {
        accessorKey: 'daily_count',
        header: t('Today'),
        cell: ({ row }) => formatNumber(row.original.daily_count, locale),
        size: 90,
      },
      {
        accessorKey: 'total_count',
        header: t('Total'),
        cell: ({ row }) => formatNumber(row.original.total_count, locale),
        size: 90,
      },
      {
        accessorKey: 'last_hit_at',
        header: t('Latest hit'),
        cell: ({ row }) => formatTimestampToDate(row.original.last_hit_at),
        size: 170,
      },
    ],
    [t, locale]
  )
}

/** Menu items that reset a subject's day count or both counts. */
function useResetItems() {
  const { t } = useTranslation()
  return useCallback(
    (
      subjectType: RiskSubjectType,
      subjectId: number,
      name: string,
      request: (action: RiskStatAction) => void
    ) =>
      (['daily', 'all'] as const).map((scope) => (
        <DropdownMenuItem
          key={scope}
          onClick={() =>
            request({
              title:
                scope === 'daily'
                  ? t("Reset today's count?")
                  : t('Reset all counts?'),
              description: t('Counts of {{name}} start over from 0', { name }),
              confirmText: t('Reset'),
              successMessage: t('Counter reset'),
              destructive: scope === 'all',
              run: () =>
                resetRiskCounter({
                  subject_type: subjectType,
                  subject_id: subjectId,
                  scope,
                }),
            })
          }
        >
          {scope === 'daily' ? t("Reset today's count") : t('Reset all counts')}
        </DropdownMenuItem>
      )),
    [t]
  )
}

export function useRiskTokenColumns() {
  const { t } = useTranslation()
  const countColumns = useCountColumns<RiskTokenStat>()
  const resetItems = useResetItems()
  return useCallback(
    (request: (action: RiskStatAction) => void): ColumnDef<RiskTokenStat>[] => [
      {
        accessorKey: 'token_name',
        header: t('API key'),
        meta: { mobileTitle: true },
        cell: ({ row }) =>
          `${row.original.token_name || t('Deleted')} (#${row.original.token_id})`,
      },
      {
        accessorKey: 'username',
        header: t('User'),
        cell: ({ row }) =>
          row.original.user_id > 0
            ? `${row.original.username} (#${row.original.user_id})`
            : '-',
      },
      {
        accessorKey: 'token_status',
        header: t('Status'),
        meta: { mobileBadge: true },
        cell: ({ row }) => {
          const status = row.original.token_status
          if (status === STATUS_ENABLED) {
            return (
              <StatusBadge
                label={t('Enabled')}
                variant='success'
                copyable={false}
              />
            )
          }
          if (status === STATUS_DISABLED) {
            return (
              <StatusBadge
                label={t('Disabled')}
                variant='danger'
                copyable={false}
              />
            )
          }
          return (
            <StatusBadge
              label={t('Unavailable')}
              variant='neutral'
              copyable={false}
            />
          )
        },
      },
      ...countColumns(),
      {
        id: 'actions',
        header: () => <span className='sr-only'>{t('Actions')}</span>,
        size: 56,
        cell: ({ row }) => {
          const stat = row.original
          const name = stat.token_name || `#${stat.token_id}`
          return (
            <DataTableRowActionMenu ariaLabel={t('Actions')}>
              {resetItems('token', stat.token_id, name, request)}
            </DataTableRowActionMenu>
          )
        },
      },
    ],
    [t, countColumns, resetItems]
  )
}

export function useRiskUserColumns() {
  const { t } = useTranslation()
  const countColumns = useCountColumns<RiskUserStat>()
  const resetItems = useResetItems()
  return useCallback(
    (request: (action: RiskStatAction) => void): ColumnDef<RiskUserStat>[] => [
      {
        accessorKey: 'username',
        header: t('User'),
        meta: { mobileTitle: true },
        cell: ({ row }) =>
          `${row.original.username || t('Deleted')} (#${row.original.user_id})`,
      },
      {
        accessorKey: 'user_status',
        header: t('Status'),
        meta: { mobileBadge: true },
        cell: ({ row }) =>
          row.original.user_status === STATUS_DISABLED ? (
            <StatusBadge
              label={t('Disabled')}
              variant='danger'
              copyable={false}
            />
          ) : (
            <StatusBadge
              label={t('Enabled')}
              variant='success'
              copyable={false}
            />
          ),
      },
      ...countColumns(),
      {
        id: 'actions',
        header: () => <span className='sr-only'>{t('Actions')}</span>,
        size: 56,
        cell: ({ row }) => (
          <DataTableRowActionMenu ariaLabel={t('Actions')}>
            {resetItems(
              'user',
              row.original.user_id,
              row.original.username || `#${row.original.user_id}`,
              request
            )}
          </DataTableRowActionMenu>
        ),
      },
    ],
    [t, countColumns, resetItems]
  )
}
