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
import { ArrowUpRight, Link2, Share2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { ErrorState } from '@/components/error-state'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { IconBadge } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatQuota } from '@/lib/format'
import type { ReferralInfo } from '@/lib/referral'

import type { UserWalletData } from '../types'

interface AffiliateRewardsCardProps {
  user: UserWalletData | null
  affiliateLink: string
  rebate?: ReferralInfo
  rebateLoading?: boolean
  onRetryRebate?: () => void
  onTransfer: () => void
  complianceConfirmed?: boolean
  loading?: boolean
}

export function AffiliateRewardsCard({
  user,
  affiliateLink,
  rebate,
  rebateLoading,
  onRetryRebate,
  onTransfer,
  complianceConfirmed = true,
  loading,
}: AffiliateRewardsCardProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  if (loading) {
    return (
      <Card data-card-hover='false' className='bg-muted/20 py-0'>
        <CardContent className='space-y-3 p-3 sm:space-y-4 sm:p-4'>
          <div>
            <Skeleton className='h-5 w-32' />
            <Skeleton className='mt-2 h-4 w-48' />
          </div>
          <Skeleton className='h-24 rounded-lg' />
          <div className='grid grid-cols-3 gap-4'>
            <Skeleton className='h-12 rounded-lg' />
            <Skeleton className='h-12 rounded-lg' />
            <Skeleton className='h-12 rounded-lg' />
          </div>
        </CardContent>
      </Card>
    )
  }

  const hasRewards = (user?.aff_quota ?? 0) > 0
  let rebateHeading: ReactNode
  if (rebateLoading) {
    rebateHeading = <Skeleton className='mx-auto h-5 w-3/4 max-w-sm' />
  } else if (!rebate) {
    rebateHeading = (
      <ErrorState onRetry={onRetryRebate} className='min-h-0 p-0' />
    )
  } else {
    const offer =
      rebate.enabled && rebate.rate_bps > 0 ? (
        <Trans
          t={t}
          i18nKey='Invite friends and earn <reward>{{percent}}% rebates</reward>'
          values={{ percent: formatNumber(rebate.rate_bps / 100, locale) }}
          components={{ reward: <span className='font-bold text-blue-500' /> }}
        />
      ) : (
        t('Recharge rebates are currently disabled')
      )
    rebateHeading = (
      <h4 className='text-xl leading-tight font-semibold tracking-tight text-balance sm:text-[22px]'>
        {offer}
      </h4>
    )
  }

  return (
    <Card data-card-hover='false' className='border-border/70 bg-card overflow-hidden py-0'>
      <CardContent className='p-0'>
        <div className='flex min-w-0 items-center gap-3 px-4 pt-4 sm:px-5'>
          <IconBadge tone='primary' className='rounded-[9px]'>
            <Share2 />
          </IconBadge>
          <div className='min-w-0'>
            <h3 className='truncate text-sm font-semibold'>
              {t('Invite friends')}
            </h3>
            <p className='text-muted-foreground mt-1 text-xs leading-relaxed'>
              {t(
                'Earn rewards when users join through your referral link. Transfer accumulated rewards to your balance anytime.'
              )}
            </p>
          </div>
        </div>

        <div className='grid gap-4 px-4 py-4 sm:px-5 md:grid-cols-[minmax(250px,0.8fr)_minmax(0,1.4fr)] md:items-center md:gap-8'>
          <div className='min-w-0 space-y-2'>
            {rebateHeading}
            <p className='text-muted-foreground text-xs leading-relaxed'>
              {t('Copy and share your invitation link')}
            </p>
          </div>
          <div className='border-primary/15 bg-muted/35 focus-within:border-primary/40 focus-within:ring-primary/10 flex min-w-0 items-center gap-3 rounded-[12px] border p-2 ps-3.5 transition-colors focus-within:ring-2'>
            <Link2 className='text-primary/70 size-4 shrink-0' aria-hidden='true' />
            <Input
              value={affiliateLink}
              readOnly
              aria-label={t('Your Referral Link')}
              className='h-9 min-w-0 flex-1 border-0 bg-transparent px-0 font-mono text-xs shadow-none focus-visible:ring-0 dark:bg-transparent'
            />
            <CopyButton
              value={affiliateLink}
              variant='default'
              size='sm'
              className='h-9 w-9 shrink-0 gap-1.5 rounded-[8px] text-xs sm:w-auto sm:px-3'
              iconClassName='size-3.5'
              tooltip={t('Copy referral link')}
              aria-label={t('Copy referral link')}
            >
              <span className='hidden sm:inline'>{t('Copy referral link')}</span>
            </CopyButton>
          </div>
        </div>

        <div className='border-border/60 bg-muted/20 flex flex-col gap-3 border-t px-4 py-3 sm:flex-row sm:items-center sm:gap-5 sm:px-5'>
          <div className='divide-border/70 grid min-w-0 flex-1 grid-cols-3 divide-x'>
            {[
              [t('Pending'), formatQuota(user?.aff_quota ?? 0)],
              [t('Total Earned'), formatQuota(user?.aff_history_quota ?? 0)],
              [t('Invites'), String(user?.aff_count ?? 0)],
            ].map(([label, value]) => (
              <div key={label} className='min-w-0 px-4 first:ps-0'>
                <div className='text-muted-foreground truncate text-[11px]'>
                  {label}
                </div>
                <div className='mt-1 truncate text-base leading-none font-semibold tabular-nums'>
                  {value}
                </div>
              </div>
            ))}
          </div>

          {hasRewards && (
            <Button
              onClick={onTransfer}
              variant='outline'
              disabled={!complianceConfirmed}
              className='bg-background/50 h-8 shrink-0 gap-1.5 self-stretch rounded-[8px] px-3 text-xs sm:self-auto'
              size='sm'
            >
              {t('Transfer to Balance')}
              <ArrowUpRight className='size-3.5' aria-hidden='true' />
            </Button>
          )}
        </div>
        {!complianceConfirmed ? (
          <p className='text-muted-foreground px-4 pb-3 text-xs sm:px-5'>
            {t(
              'Referral reward transfer is disabled until the administrator confirms compliance terms.'
            )}
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}
