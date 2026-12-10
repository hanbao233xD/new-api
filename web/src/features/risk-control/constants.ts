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
import type { ColumnFiltersState } from '@tanstack/react-table'

import type { StatusVariant } from '@/components/status-badge'

import type { RiskAction, RiskStatSort } from './types'

/**
 * The tables filter on the server, so they have no column filters. useDataTable
 * puts this state into the table as given, so it must not be undefined.
 */
export const NO_COLUMN_FILTERS: ColumnFiltersState = []

/** labelKey is an i18n key; render it with t(). */
export const RISK_ACTION_CONFIG: Record<
  RiskAction,
  { labelKey: string; variant: StatusVariant }
> = {
  recorded: { labelKey: 'Recorded', variant: 'neutral' },
  token_disabled: { labelKey: 'API key disabled', variant: 'warning' },
  user_tokens_disabled: {
    labelKey: 'All API keys disabled',
    variant: 'danger',
  },
  user_disabled: { labelKey: 'Account disabled', variant: 'danger' },
}

export const RISK_STAT_SORTS: { value: RiskStatSort; labelKey: string }[] = [
  { value: 'recent', labelKey: 'Latest hit' },
  { value: 'today', labelKey: 'Most hits today' },
  { value: 'total', labelKey: 'Most hits in total' },
]

export const RISK_QUERY_KEY = 'risk-control'

/** Parses the JSON array of matched words an event stores. */
export function parseMatchedWords(matched: string): string[] {
  try {
    const value: unknown = JSON.parse(matched)
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    return []
  }
}
