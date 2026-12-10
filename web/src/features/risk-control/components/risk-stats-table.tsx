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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ColumnDef, PaginationState } from '@tanstack/react-table'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { DataTablePage, useDataTable } from '@/components/data-table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { createServerError } from '@/lib/server-error-message'

import {
  NO_COLUMN_FILTERS,
  RISK_QUERY_KEY,
  RISK_STAT_SORTS,
} from '../constants'
import type {
  ApiResponse,
  PageData,
  RiskStatQuery,
  RiskStatSort,
} from '../types'

/** An action that asks for confirmation, then calls the server. */
export type RiskStatAction = {
  title: string
  description: string
  confirmText: string
  successMessage: string
  destructive?: boolean
  run: () => Promise<ApiResponse>
}

type RiskStatsTableProps<TData> = {
  kind: 'tokens' | 'users'
  fetch: (query: RiskStatQuery) => Promise<ApiResponse<PageData<TData>>>
  /** Builds the columns; request opens the confirmation of an action. */
  columns: (request: (action: RiskStatAction) => void) => ColumnDef<TData>[]
  getRowId: (row: TData) => string
  emptyTitle: string
}

export function RiskStatsTable<TData>(props: RiskStatsTableProps<TData>) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 20,
  })
  const [sort, setSort] = useState<RiskStatSort>('recent')
  const [pending, setPending] = useState<RiskStatAction | null>(null)

  const { data, isLoading, isFetching } = useQuery({
    queryKey: [
      RISK_QUERY_KEY,
      props.kind,
      pagination.pageIndex,
      pagination.pageSize,
      sort,
    ],
    queryFn: async () => {
      const result = await props.fetch({
        p: pagination.pageIndex + 1,
        page_size: pagination.pageSize,
        sort,
      })
      if (!result.success) {
        throw createServerError(result, t('Failed to load statistics'))
      }
      return result.data
    },
    placeholderData: (previous) => previous,
  })

  const mutation = useMutation({
    mutationFn: async (action: RiskStatAction) => {
      const result = await action.run()
      if (!result.success) throw createServerError(result)
      return action
    },
    onSuccess: (action) => {
      toast.success(action.successMessage)
      setPending(null)
      void queryClient.invalidateQueries({ queryKey: [RISK_QUERY_KEY] })
    },
  })

  const buildColumns = props.columns
  const columns = useMemo(() => buildColumns(setPending), [buildColumns])
  const { table } = useDataTable({
    data: data?.items ?? [],
    columns,
    getRowId: props.getRowId,
    columnFilters: NO_COLUMN_FILTERS,
    pagination,
    onPaginationChange: setPagination,
    manualPagination: true,
    manualFiltering: true,
    totalCount: data?.total ?? 0,
  })

  const sortOptions = RISK_STAT_SORTS.map((option) => ({
    value: option.value,
    label: t(option.labelKey),
  }))

  return (
    <>
      <DataTablePage
        table={table}
        columns={columns}
        isLoading={isLoading}
        isFetching={isFetching}
        emptyTitle={props.emptyTitle}
        skeletonKeyPrefix={`risk-${props.kind}-skeleton`}
        toolbarProps={{
          hideViewOptions: true,
          customSearch: (
            <Select
              value={sort}
              items={sortOptions}
              onValueChange={(value) => {
                if (!value) return
                setSort(value as RiskStatSort)
                setPagination((previous) => ({ ...previous, pageIndex: 0 }))
              }}
            >
              <SelectTrigger
                aria-label={t('Sort by')}
                className='w-full sm:w-48'
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sortOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ),
        }}
      />
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null)
        }}
        title={pending?.title ?? ''}
        desc={pending?.description ?? ''}
        confirmText={pending?.confirmText}
        destructive={pending?.destructive}
        isLoading={mutation.isPending}
        handleConfirm={() => {
          if (pending) mutation.mutate(pending)
        }}
      />
    </>
  )
}
