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
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Dialog } from '@/components/dialog'
import { EmptyState } from '@/components/empty-state'
import { LoadingState } from '@/components/loading-state'
import { formatTimestampToDate } from '@/lib/format'
import { createServerError } from '@/lib/server-error-message'

import { getRiskEvent } from '../api'
import { RISK_QUERY_KEY, parseMatchedWords } from '../constants'
import type { RiskScope } from '../types'

type RiskEventDetailDialogProps = {
  scope: RiskScope
  eventId: number | null
  onOpenChange: (open: boolean) => void
}

export function RiskEventDetailDialog(props: RiskEventDetailDialogProps) {
  const { t } = useTranslation()
  const isAdmin = props.scope === 'admin'
  const { data, isLoading } = useQuery({
    queryKey: [RISK_QUERY_KEY, props.scope, 'event', props.eventId],
    enabled: props.eventId !== null,
    queryFn: async () => {
      const result = await getRiskEvent(props.scope, props.eventId ?? 0)
      if (!result.success || !result.data) {
        throw createServerError(result, t('Failed to load the request'))
      }
      return result.data
    },
  })

  // A user is not shown which filter instance and rule blocked them.
  const rows = data
    ? [
        { label: t('Time'), value: formatTimestampToDate(data.created_at) },
        isAdmin && {
          label: t('User'),
          value: `${data.username} (#${data.user_id})`,
        },
        {
          label: t('API key'),
          value: `${data.token_name} (#${data.token_id})`,
        },
        { label: t('Model'), value: data.model },
        { label: t('Path'), value: data.path },
        isAdmin && { label: t('Stage'), value: data.stage },
        isAdmin && {
          label: t('Instance'),
          value: data.instance_name || data.instance_id,
        },
        isAdmin && { label: t('Rule'), value: data.rule_id },
        {
          label: t('Blocked words'),
          value: parseMatchedWords(data.matched).join(', '),
        },
        { label: t('IP'), value: data.ip },
      ].filter((row) => row !== false)
    : []

  return (
    <Dialog
      open={props.eventId !== null}
      onOpenChange={props.onOpenChange}
      title={t('Blocked request')}
      description={t('Text of the request as it was blocked, without media')}
      contentClassName='sm:max-w-3xl'
    >
      {isLoading || !data ? (
        <LoadingState />
      ) : (
        <div className='space-y-4'>
          <dl className='grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm'>
            {rows.map((row) => (
              <div key={row.label} className='contents'>
                <dt className='text-muted-foreground'>{row.label}</dt>
                <dd className='min-w-0 break-all'>{row.value || '-'}</dd>
              </div>
            ))}
          </dl>
          {data.expired ? (
            <EmptyState
              title={t('Request text expired')}
              description={t(
                'Request text is kept only for the configured number of days'
              )}
            />
          ) : (
            <div className='space-y-2'>
              <div className='flex items-center justify-between gap-2'>
                <span className='text-sm font-medium'>
                  {t('Request text')}
                  {data.truncated && (
                    <span className='text-muted-foreground ms-2 font-normal'>
                      {t('(truncated)')}
                    </span>
                  )}
                </span>
                <CopyButton value={data.request_text} size='sm' />
              </div>
              <pre className='bg-muted max-h-96 overflow-auto rounded-md p-3 text-xs break-all whitespace-pre-wrap'>
                {data.request_text}
              </pre>
            </div>
          )}
        </div>
      )}
    </Dialog>
  )
}
