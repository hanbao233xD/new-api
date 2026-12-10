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
import { Link } from '@tanstack/react-router'
import { ChevronLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useSystemConfig } from '@/hooks/use-system-config'

import { SignUpBrandPanel } from '../sign-up/components/sign-up-brand-panel'

interface AuthSplitLayoutProps {
  children: ReactNode
}

export function AuthSplitLayout(props: AuthSplitLayoutProps) {
  const { t } = useTranslation()
  const { systemName, logo, loading } = useSystemConfig()

  return (
    <div className='bg-background relative grid min-h-svh grid-cols-1 lg:grid-cols-[minmax(420px,42%)_1fr]'>
      <SignUpBrandPanel />

      <div className='relative flex min-h-svh flex-col items-center justify-center px-4 py-16 sm:px-8'>
        {/* Mobile top-left brand */}
        <Link
          to='/'
          className='absolute top-4 left-4 flex items-center gap-2 transition-opacity hover:opacity-80 sm:top-6 sm:left-6 lg:hidden'
        >
          <div className='relative size-8'>
            {loading ? (
              <Skeleton className='absolute inset-0 rounded-full' />
            ) : (
              <img
                src={logo}
                alt={t('Logo')}
                className='size-8 rounded-full object-cover'
              />
            )}
          </div>
          {loading ? (
            <Skeleton className='h-5 w-20' />
          ) : (
            <span className='text-base font-semibold'>{systemName}</span>
          )}
        </Link>

        {/* Top-right back button */}
        <Button
          variant='outline'
          size='sm'
          className='border-border/60 bg-background/80 hover:bg-muted/60 absolute top-4 right-4 h-8 gap-1 rounded-full px-3 text-xs backdrop-blur-xs sm:top-6 sm:right-6'
          render={<Link to='/' />}
        >
          <ChevronLeft className='size-3.5' />
          <span>{t('Back')}</span>
        </Button>

        {/* Auth form card */}
        <div className='border-border/60 bg-card/70 w-full max-w-[460px] space-y-6 rounded-2xl border p-6 shadow-xs backdrop-blur-sm sm:p-8'>
          {props.children}
        </div>
      </div>
    </div>
  )
}
