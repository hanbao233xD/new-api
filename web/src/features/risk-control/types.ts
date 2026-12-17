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

export type RiskAction =
  | 'recorded'
  | 'token_disabled'
  | 'user_tokens_disabled'
  | 'user_disabled'

export type RiskEvent = {
  id: number
  created_at: number
  user_id: number
  username: string
  token_id: number
  token_name: string
  model: string
  path: string
  stage: string
  instance_id: string
  instance_name: string
  rule_id: string
  /** JSON array of the matched words. */
  matched: string
  ip: string
  action: RiskAction
}

export type RiskEventDetail = RiskEvent & {
  request_text: string
  truncated: boolean
  expired: boolean
}

export type RiskTokenStat = {
  token_id: number
  token_name: string
  /** 0 when the API key no longer exists. */
  token_status: number
  user_id: number
  username: string
  total_count: number
  daily_count: number
  last_hit_at: number
}

export type RiskUserStat = {
  user_id: number
  username: string
  user_status: number
  total_count: number
  daily_count: number
  last_hit_at: number
}

/** admin lists every user's events; self lists the signed-in user's. */
export type RiskScope = 'admin' | 'self'

export type RiskStatSort = 'recent' | 'today' | 'total'

export type RiskSubjectType = 'token' | 'user'

export type ApiResponse<T = unknown> = {
  success: boolean
  message?: string
  data?: T
}

export type PageData<T> = {
  items: T[]
  total: number
  page: number
  page_size: number
}

export type RiskEventQuery = {
  p: number
  page_size: number
  word?: string
  user_id?: string
  token_id?: string
}

export type RiskStatQuery = {
  p: number
  page_size: number
  sort: RiskStatSort
}
