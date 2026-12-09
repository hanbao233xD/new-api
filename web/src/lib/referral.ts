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
import { requireServerSuccess } from '@/lib/server-error-message'

export type ReferralRules = {
  enabled: boolean
  rate_bps: number
  admin_enabled: boolean
  redemption_enabled: boolean
  online_enabled: boolean
  needs_review: boolean
  version: number
}

export type ReferralInfo = Pick<ReferralRules, 'enabled' | 'rate_bps'>

export type RefundPreview = {
  clawback_rewards: boolean
  user_id: number
  username: string
  quota: number
  inviter_id: number
  inviter_username: string
  rate_bps: number
  rule_version: number
  reward_deduction: number
  main_deduction: number
  inviter_quota: number
  inviter_aff_quota: number
  fingerprint: string
  expires_at: number
}

export type ReferralEntry = {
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
}

export async function getReferralInfo(): Promise<ReferralInfo> {
  return requireServerSuccess((await api.get('/api/user/referral/info')).data)
    .data
}

export async function getReferralRules(): Promise<ReferralRules> {
  return requireServerSuccess((await api.get('/api/user/referral/rules')).data)
    .data
}

export async function saveReferralRules(
  rules: ReferralRules
): Promise<ReferralRules> {
  return requireServerSuccess(
    (await api.put('/api/user/referral/rules', rules)).data
  ).data
}

export async function previewRefund(
  userId: number,
  clawbackRewards = false
): Promise<RefundPreview> {
  return requireServerSuccess(
    (
      await api.post(`/api/user/${userId}/refund/preview`, {
        clawback_rewards: clawbackRewards,
      })
    ).data
  ).data
}

export async function confirmRefund(
  userId: number,
  preview: RefundPreview,
  requestId: string
): Promise<ReferralEntry> {
  return requireServerSuccess(
    (
      await api.post(`/api/user/${userId}/refund`, {
        clawback_rewards: preview.clawback_rewards,
        request_id: requestId,
        fingerprint: preview.fingerprint,
        expires_at: preview.expires_at,
      })
    ).data
  ).data
}

export async function getReferralEntries(
  page: number
): Promise<{ items: ReferralEntry[]; total: number }> {
  return requireServerSuccess(
    (
      await api.get('/api/user/referral/entries', {
        params: { p: page, page_size: 10 },
      })
    ).data
  ).data
}
