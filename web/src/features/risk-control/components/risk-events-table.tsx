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
import type { ColumnDef, PaginationState } from '@tanstack/react-table'
import { Eye } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTablePage, useDataTable } from '@/components/data-table'
import { StatusBadge, StatusBadgeList } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatTimestampToDate } from '@/lib/format'
import { createServerError } from '@/lib/server-error-message'

import { getRiskEvents } from '../api'
import {
  NO_COLUMN_FILTERS,
  RISK_ACTION_CONFIG,
  RISK_QUERY_KEY,
  parseMatchedWords,
} from '../constants'
import type { RiskEvent, RiskScope } from '../types'
import { RiskEventDetailDialog } from './risk-event-detail-dialog'

type RiskEventsTableProps = {
  scope: RiskScope
}

export function RiskEventsTable(props: RiskEventsTableProps) {
  const { t } = useTranslation()
  const isAdmin = props.scope === 'admin'
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 20,
  })
  const [word, setWord] = useState('')
  const [userId, setUserId] = useState('')
  const [tokenId, setTokenId] = useState('')
  const [detailId, setDetailId] = useState<number | null>(null)

  const { data, isLoading, isFetching } = useQuery({
    queryKey: [
      RISK_QUERY_KEY,
      props.scope,
      'events',
      pagination.pageIndex,
      pagination.pageSize,
      word,
      userId,
      tokenId,
    ],
    queryFn: async () => {
      const result = await getRiskEvents(props.scope, {
        p: pagination.pageIndex + 1,
        page_size: pagination.pageSize,
        word: word.trim(),
        user_id: userId.trim(),
        token_id: tokenId.trim(),
      })
      if (!result.success) {
        throw createServerError(result, t('Failed to load blocked requests'))
      }
      return result.data
    },
    placeholderData: (previous) => previous,
  })

  // Users see their own events only, without the filter instance.
  const columns = useMemo<ColumnDef<RiskEvent>[]>(
    () => [
      {
        accessorKey: 'created_at',
        header: t('Time'),
        cell: ({ row }) => formatTimestampToDate(row.original.created_at),
        size: 170,
      },
      ...(isAdmin
        ? [
            {
              accessorKey: 'username',
              header: t('User'),
              meta: { mobileTitle: true },
              cell: ({ row }) =>
                `${row.original.username} (#${row.original.user_id})`,
            } satisfies ColumnDef<RiskEvent>,
          ]
        : []),
      {
        accessorKey: 'token_name',
        header: t('API key'),
        meta: isAdmin ? undefined : { mobileTitle: true },
        cell: ({ row }) =>
          row.original.token_id > 0
            ? `${row.original.token_name} (#${row.original.token_id})`
            : '-',
      },
      { accessorKey: 'model', header: t('Model') },
      {
        accessorKey: 'matched',
        header: t('Blocked words'),
        cell: ({ row }) => (
          <StatusBadgeList
            items={parseMatchedWords(row.original.matched)}
            max={3}
            empty='-'
            renderItem={(item) => (
              <StatusBadge label={item} variant='danger' copyable={false} />
            )}
          />
        ),
      },
      ...(isAdmin
        ? [
            {
              accessorKey: 'instance_name',
              header: t('Instance'),
              cell: ({ row }) =>
                row.original.instance_name || row.original.instance_id || '-',
            } satisfies ColumnDef<RiskEvent>,
          ]
        : []),
      {
        accessorKey: 'action',
        header: t('Penalty'),
        meta: { mobileBadge: true },
        cell: ({ row }) => {
          const config = RISK_ACTION_CONFIG[row.original.action]
          if (!config) return row.original.action
          return (
            <StatusBadge
              label={t(config.labelKey)}
              variant={config.variant}
              copyable={false}
            />
          )
        },
      },
      {
        id: 'actions',
        header: () => <span className='sr-only'>{t('Actions')}</span>,
        cell: ({ row }) => (
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={t('View request')}
            title={t('View request')}
            onClick={() => setDetailId(row.original.id)}
          >
            <Eye className='size-4' aria-hidden='true' />
          </Button>
        ),
        size: 56,
      },
    ],
    [t, isAdmin]
  )

  const { table } = useDataTable({
    data: data?.items ?? [],
    columns,
    getRowId: (row) => String(row.id),
    columnFilters: NO_COLUMN_FILTERS,
    globalFilter: word,
    onGlobalFilterChange: (updater) => {
      setWord((previous) =>
        typeof updater === 'function' ? updater(previous) : String(updater)
      )
      setPagination((previous) => ({ ...previous, pageIndex: 0 }))
    },
    pagination,
    onPaginationChange: setPagination,
    manualPagination: true,
    manualFiltering: true,
    totalCount: data?.total ?? 0,
  })

  const idFilters = [
    ...(isAdmin
      ? [{ label: t('User ID'), value: userId, set: setUserId }]
      : []),
    { label: t('API key ID'), value: tokenId, set: setTokenId },
  ]

  return (
    <>
      <DataTablePage
        table={table}
        columns={columns}
        isLoading={isLoading}
        isFetching={isFetching}
        emptyTitle={t('No blocked requests')}
        emptyDescription={t(
          'Requests the request filter blocks are listed here'
        )}
        skeletonKeyPrefix='risk-events-skeleton'
        toolbarProps={{
          searchPlaceholder: t('Filter by blocked word...'),
          searchDebounceMs: 500,
          hideViewOptions: true,
          hasAdditionalFilters: userId !== '' || tokenId !== '',
          onReset: () => {
            setUserId('')
            setTokenId('')
          },
          additionalSearch: idFilters.map((filter) => (
            <Input
              key={filter.label}
              inputMode='numeric'
              placeholder={filter.label}
              aria-label={filter.label}
              value={filter.value}
              onChange={(event) => {
                filter.set(event.target.value.replaceAll(/\D/g, ''))
                setPagination((previous) => ({ ...previous, pageIndex: 0 }))
              }}
              className='w-full sm:w-28'
            />
          )),
        }}
      />
      <RiskEventDetailDialog
        scope={props.scope}
        eventId={detailId}
        onOpenChange={(open) => {
          if (!open) setDetailId(null)
        }}
      />
    </>
  )
}
