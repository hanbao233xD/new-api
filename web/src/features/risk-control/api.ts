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
import { api } from '@/lib/api'

import type {
  ApiResponse,
  PageData,
  RiskEvent,
  RiskEventDetail,
  RiskEventQuery,
  RiskScope,
  RiskStatQuery,
  RiskSubjectType,
  RiskTokenStat,
  RiskUserStat,
} from './types'

/** Administrators read every event; a user reads only their own. */
const EVENTS_PATH: Record<RiskScope, string> = {
  admin: '/api/risk_control/events',
  self: '/api/risk_control/self/events',
}

export async function getRiskEvents(
  scope: RiskScope,
  query: RiskEventQuery
): Promise<ApiResponse<PageData<RiskEvent>>> {
  const params = new URLSearchParams({
    p: String(query.p),
    page_size: String(query.page_size),
  })
  if (query.word) params.set('word', query.word)
  if (query.user_id) params.set('user_id', query.user_id)
  if (query.token_id) params.set('token_id', query.token_id)
  const res = await api.get(`${EVENTS_PATH[scope]}?${params.toString()}`)
  return res.data
}

export async function getRiskEvent(
  scope: RiskScope,
  id: number
): Promise<ApiResponse<RiskEventDetail>> {
  const res = await api.get(`${EVENTS_PATH[scope]}/${id}`)
  return res.data
}

export async function getRiskTokenStats(
  query: RiskStatQuery
): Promise<ApiResponse<PageData<RiskTokenStat>>> {
  const res = await api.get('/api/risk_control/tokens', { params: query })
  return res.data
}

export async function getRiskUserStats(
  query: RiskStatQuery
): Promise<ApiResponse<PageData<RiskUserStat>>> {
  const res = await api.get('/api/risk_control/users', { params: query })
  return res.data
}

export async function resetRiskCounter(body: {
  subject_type: RiskSubjectType
  subject_id: number
  scope: 'daily' | 'all'
}): Promise<ApiResponse> {
  const res = await api.post('/api/risk_control/counters/reset', body)
  return res.data
}
