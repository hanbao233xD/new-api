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
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from '@tanstack/react-router'
import { useEffect, useRef, type BaseSyntheticEvent } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'

import {
  SettingsForm,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'
import type { RiskControlSettings } from '../types'
import {
  RISK_CONTROL_OPTION_PREFIX,
  riskControlSchema,
  toRiskControlFormValues,
  type RiskControlFormValues,
  type RiskControlKey,
} from './risk-control-config'

type RiskControlSectionProps = {
  defaultValues: RiskControlSettings
}

export function RiskControlSection(props: RiskControlSectionProps) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const baselineRef = useRef(toRiskControlFormValues(props.defaultValues))
  const form = useForm<RiskControlFormValues>({
    resolver: zodResolver(riskControlSchema),
    defaultValues: toRiskControlFormValues(props.defaultValues),
  })

  useEffect(() => {
    baselineRef.current = toRiskControlFormValues(props.defaultValues)
    form.reset(baselineRef.current)
  }, [props.defaultValues, form])

  const onSubmit = async (values: RiskControlFormValues) => {
    const changed = (Object.keys(values) as RiskControlKey[]).filter(
      (key) => values[key] !== baselineRef.current[key]
    )
    if (changed.length === 0) {
      toast.info(t('No changes to save'))
      return
    }
    for (const key of changed) {
      await updateOption.mutateAsync({
        key: `${RISK_CONTROL_OPTION_PREFIX}${key}`,
        value: values[key],
      })
    }
    baselineRef.current = values
  }

  // Build the submit handler at event time so render never reads baselineRef.
  const handleSave = (event?: BaseSyntheticEvent) =>
    form.handleSubmit(onSubmit)(event)

  const switches: {
    name: RiskControlKey
    label: string
    description: string
  }[] = [
    {
      name: 'enabled',
      label: t('Enable risk control'),
      description: t(
        'Record requests the request filter blocks, count them and apply penalties'
      ),
    },
    {
      name: 'return_matched_words',
      label: t('Name blocked words in the rejection'),
      description: t('The client sees which words caused the rejection'),
    },
  ]
  const numbers: {
    name: RiskControlKey
    label: string
    description: string
    min: number
  }[] = [
    {
      name: 'token_daily_threshold',
      label: t('Daily blocks per API key'),
      description: t('The API key action runs at this count; 0 turns it off'),
      min: 0,
    },
    {
      name: 'user_daily_threshold',
      label: t('Daily blocks per user'),
      description: t('The user action runs at this count; 0 turns it off'),
      min: 0,
    },
    {
      name: 'payload_retention_days',
      label: t('Request text retention (days)'),
      description: t('Request text of blocked requests is deleted after this'),
      min: 1,
    },
  ]
  const selects: {
    name: RiskControlKey
    label: string
    options: { value: string; label: string }[]
  }[] = [
    {
      name: 'token_action',
      label: t('API key action'),
      options: [
        { value: 'disable_token', label: t('Disable the API key') },
        { value: 'record_only', label: t('Record only') },
      ],
    },
    {
      name: 'user_action',
      label: t('User action'),
      options: [
        { value: 'record_only', label: t('Record only') },
        {
          value: 'disable_all_tokens',
          label: t('Disable all API keys of the user'),
        },
        { value: 'disable_user', label: t('Disable the account') },
      ],
    },
  ]

  return (
    <SettingsSection title={t('Risk management')}>
      <Form {...form}>
        <SettingsForm onSubmit={handleSave}>
          <SettingsPageFormActions
            onSave={handleSave}
            isSaving={updateOption.isPending}
            saveLabel='Save risk control settings'
          />
          <div className='flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm'>
            <span className='text-muted-foreground'>
              {t(
                'Blocked words are set in the request filter instances of Request processing'
              )}
            </span>
            <Button
              size='sm'
              variant='outline'
              render={<Link to='/request-processing' />}
            >
              {t('Edit blocked words')}
            </Button>
          </div>
          {switches.map((item) => (
            <FormField
              key={item.name}
              control={form.control}
              name={item.name}
              render={({ field }) => (
                <SettingsSwitchItem>
                  <SettingsSwitchContent>
                    <FormLabel>{item.label}</FormLabel>
                    <FormDescription>{item.description}</FormDescription>
                  </SettingsSwitchContent>
                  <FormControl>
                    <Switch
                      checked={field.value === true}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </SettingsSwitchItem>
              )}
            />
          ))}
          {numbers.map((item) => (
            <FormField
              key={item.name}
              control={form.control}
              name={item.name}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{item.label}</FormLabel>
                  <FormControl>
                    <Input
                      type='number'
                      min={item.min}
                      step={1}
                      value={String(field.value)}
                      onChange={(event) =>
                        field.onChange(
                          Number.parseInt(event.target.value, 10) || item.min
                        )
                      }
                    />
                  </FormControl>
                  <FormDescription>{item.description}</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          ))}
          {selects.map((item) => (
            <FormField
              key={item.name}
              control={form.control}
              name={item.name}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{item.label}</FormLabel>
                  <Select
                    value={String(field.value)}
                    items={item.options}
                    onValueChange={(value) => {
                      if (value) field.onChange(value)
                    }}
                  >
                    <FormControl>
                      <SelectTrigger className='w-full sm:w-72'>
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {item.options.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
          ))}
          <FormField
            control={form.control}
            name='email_enabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('Email the user')}</FormLabel>
                  <FormDescription>
                    {t(
                      'Sent when an API key is disabled, if email delivery is set up'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />
          <FormField
            control={form.control}
            name='email_subject'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Email subject')}</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name='email_content'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Email content')}</FormLabel>
                <FormControl>
                  <Textarea rows={3} {...field} />
                </FormControl>
                <FormDescription>
                  {t('{name} is replaced with the API key name')}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
