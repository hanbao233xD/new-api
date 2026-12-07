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
import type { UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import {
  SettingsControlGroup,
  SettingsControlChildren,
  SettingsSwitchItem,
  SettingsSwitchContent,
} from '../components/settings-form-layout'
import type { QuotaFormValues } from './quota-settings-section'

export function ReferralSettingsSection(props: {
  form: UseFormReturn<QuotaFormValues>
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const canEdit = useAuthStore(
    (state) => state.auth.user?.role === ROLE.SUPER_ADMIN
  )
  const enabled = props.form.watch('referral.enabled')
  const needsReview = props.form.watch('referral.needs_review')
  const disabled = !canEdit || props.disabled
  const labels = {
    admin_enabled: t('Administrator quota additions'),
    redemption_enabled: t('Redemption code quota'),
    online_enabled: t('Online recharge'),
  }
  return (
    <SettingsControlGroup>
      <FormField
        control={props.form.control}
        name='referral.enabled'
        render={({ field }) => (
          <SettingsSwitchItem>
            <SettingsSwitchContent>
              <FormLabel>{t('Recharge rebates')}</FormLabel>
              <FormDescription>
                {t(
                  'When enabled, users earn rebates when people they invite register and recharge.'
                )}
              </FormDescription>
            </SettingsSwitchContent>
            <FormControl>
              <Switch
                checked={field.value}
                onCheckedChange={(checked) => {
                  field.onChange(checked)
                  const rate = props.form.getValues('referral.rate_bps')
                  if (
                    !checked &&
                    (!Number.isInteger(rate) || rate < 0 || rate > 10000)
                  ) {
                    props.form.resetField('referral.rate_bps')
                  }
                }}
                disabled={disabled}
              />
            </FormControl>
          </SettingsSwitchItem>
        )}
      />
      {needsReview && (
        <p className='text-destructive text-sm'>
          {t(
            'Previous referral percentages differ. Set a unified percentage before enabling rebates.'
          )}
        </p>
      )}
      <SettingsControlChildren className='space-y-3'>
        <FormField
          control={props.form.control}
          name='referral.rate_bps'
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Percentage:')}</FormLabel>
              <FormControl>
                <Input
                  type='number'
                  min={0}
                  max={100}
                  step='0.01'
                  value={Number.isFinite(field.value) ? field.value / 100 : ''}
                  name={field.name}
                  onBlur={field.onBlur}
                  ref={field.ref}
                  onChange={(event) => {
                    const bps = event.currentTarget.valueAsNumber * 100
                    field.onChange(
                      Math.abs(bps - Math.round(bps)) < 0.000001
                        ? Math.round(bps)
                        : bps
                    )
                  }}
                  disabled={disabled || !enabled}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
          <FormField
            key={key}
            control={props.form.control}
            name={`referral.${key}`}
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{labels[key]}</FormLabel>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    disabled={disabled || !enabled}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />
        ))}
      </SettingsControlChildren>
    </SettingsControlGroup>
  )
}
