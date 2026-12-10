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
import * as z from 'zod'

import type { RiskControlSettings } from '../types'

export const riskControlSchema = z.object({
  enabled: z.boolean(),
  return_matched_words: z.boolean(),
  token_daily_threshold: z.number().int().min(0),
  token_action: z.enum(['record_only', 'disable_token']),
  user_daily_threshold: z.number().int().min(0),
  user_action: z.enum(['record_only', 'disable_all_tokens', 'disable_user']),
  payload_retention_days: z.number().int().min(1).max(365),
  email_enabled: z.boolean(),
  email_subject: z.string().max(200),
  email_content: z.string().max(2000),
})

export type RiskControlFormValues = z.infer<typeof riskControlSchema>
export type RiskControlKey = keyof RiskControlFormValues

export const RISK_CONTROL_OPTION_PREFIX = 'risk_control_setting.'

/** The backend defaults of risk_control_setting. */
export const DEFAULT_RISK_CONTROL_SETTINGS: RiskControlSettings = {
  'risk_control_setting.enabled': true,
  'risk_control_setting.return_matched_words': true,
  'risk_control_setting.token_daily_threshold': 20,
  'risk_control_setting.token_action': 'disable_token',
  'risk_control_setting.user_daily_threshold': 0,
  'risk_control_setting.user_action': 'record_only',
  'risk_control_setting.payload_retention_days': 7,
  'risk_control_setting.email_enabled': false,
  'risk_control_setting.email_subject': '【LittleAPI】APIKEY 已被禁用',
  'risk_control_setting.email_content':
    '【LittleAPI】您的 Apikey：{name} 由于多次触发风控已被禁用，您的额度不会受到影响',
}

/** The risk control options of a settings object that holds more. */
export function pickRiskControlSettings(
  settings: RiskControlSettings
): RiskControlSettings {
  return Object.fromEntries(
    Object.keys(DEFAULT_RISK_CONTROL_SETTINGS).map((key) => [
      key,
      settings[key as keyof RiskControlSettings],
    ])
  ) as RiskControlSettings
}

function readFormFields(settings: RiskControlSettings) {
  return Object.fromEntries(
    Object.keys(riskControlSchema.shape).map((key) => [
      key,
      settings[
        `${RISK_CONTROL_OPTION_PREFIX}${key}` as keyof RiskControlSettings
      ],
    ])
  )
}

/** Saved values that fail the schema, such as an unknown action, fall back to the defaults. */
export function toRiskControlFormValues(
  settings: RiskControlSettings
): RiskControlFormValues {
  const parsed = riskControlSchema.safeParse(readFormFields(settings))
  return parsed.success
    ? parsed.data
    : riskControlSchema.parse(readFormFields(DEFAULT_RISK_CONTROL_SETTINGS))
}
