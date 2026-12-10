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
*/
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { AffiliateRewardsCard } from '@/features/wallet/components/affiliate-rewards-card'
import { TransferDialog } from '@/features/wallet/components/dialogs/transfer-dialog'
import { ReferralHistoryCard } from '@/features/wallet/components/referral-history-card'
import { useAffiliate } from '@/features/wallet/hooks/use-affiliate'
import { useTopupInfo } from '@/features/wallet/hooks/use-topup-info'
import type { UserWalletData } from '@/features/wallet/types'
import { getSelf } from '@/lib/api'
import { getReferralInfo } from '@/lib/referral'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

export function InviteFriends() {
  const { t } = useTranslation()
  const [transferOpen, setTransferOpen] = useState(false)
  const userId = useAuthStore((state) => state.auth.user?.id)
  const user = useQuery({
    queryKey: ['invite-user', userId],
    queryFn: async () =>
      requireServerSuccess(await getSelf()).data as UserWalletData,
  })
  const affiliate = useAffiliate()
  const rebate = useQuery({
    queryKey: ['referral-info'],
    queryFn: getReferralInfo,
    staleTime: 0,
  })
  const { topupInfo, loading: topupLoading } = useTopupInfo()
  const complianceConfirmed =
    !!topupInfo && topupInfo.payment_compliance_confirmed !== false

  const handleTransfer = async (amount: number, all = false) => {
    if (!complianceConfirmed) return false
    const success = await affiliate.transferQuota(amount, all)
    if (success) await user.refetch()
    return success
  }

  return (
    <>
      <SectionPageLayout>
        <SectionPageLayout.Title>{t('Invite friends')}</SectionPageLayout.Title>
        <SectionPageLayout.Content>
          <div className='mx-auto flex w-full max-w-7xl flex-col gap-4 sm:gap-5'>
            {user.isError ? (
              <ErrorState onRetry={() => void user.refetch()} />
            ) : (
              <AffiliateRewardsCard
                user={user.data ?? null}
                affiliateLink={affiliate.affiliateLink}
                rebate={rebate.data}
                rebateLoading={rebate.isPending}
                onRetryRebate={() => void rebate.refetch()}
                onTransfer={() => setTransferOpen(true)}
                complianceConfirmed={complianceConfirmed}
                loading={user.isPending || affiliate.loading || topupLoading}
              />
            )}
            <ReferralHistoryCard />
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>
      <TransferDialog
        open={transferOpen}
        onOpenChange={setTransferOpen}
        onConfirm={handleTransfer}
        availableQuota={user.data?.aff_quota ?? 0}
        transferring={affiliate.transferring}
      />
    </>
  )
}
