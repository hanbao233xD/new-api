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
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { getRiskTokenStats, getRiskUserStats } from './api'
import { RiskEventsTable } from './components/risk-events-table'
import {
  useRiskTokenColumns,
  useRiskUserColumns,
} from './components/risk-stat-columns'
import { RiskStatsTable } from './components/risk-stats-table'

export function RiskControl() {
  const { t } = useTranslation()
  const tokenColumns = useRiskTokenColumns()
  const userColumns = useRiskUserColumns()

  return (
    <SectionPageLayout fixedContent>
      <SectionPageLayout.Title>{t('Risk management')}</SectionPageLayout.Title>
      <SectionPageLayout.Content>
        <Tabs defaultValue='events' className='flex h-full min-h-0 flex-col'>
          <TabsList>
            <TabsTrigger value='events'>{t('Blocked requests')}</TabsTrigger>
            <TabsTrigger value='tokens'>{t('API key statistics')}</TabsTrigger>
            <TabsTrigger value='users'>{t('User statistics')}</TabsTrigger>
          </TabsList>
          <TabsContent value='events' className='min-h-0 flex-1'>
            <RiskEventsTable scope='admin' />
          </TabsContent>
          <TabsContent value='tokens' className='min-h-0 flex-1'>
            <RiskStatsTable
              kind='tokens'
              fetch={getRiskTokenStats}
              columns={tokenColumns}
              getRowId={(row) => String(row.token_id)}
              emptyTitle={t('No API key has been blocked')}
            />
          </TabsContent>
          <TabsContent value='users' className='min-h-0 flex-1'>
            <RiskStatsTable
              kind='users'
              fetch={getRiskUserStats}
              columns={userColumns}
              getRowId={(row) => String(row.user_id)}
              emptyTitle={t('No user has been blocked')}
            />
          </TabsContent>
        </Tabs>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
