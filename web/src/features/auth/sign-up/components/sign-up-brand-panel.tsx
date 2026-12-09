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
import { DeepSeek, Gemini, OpenAI } from '@lobehub/icons'
import { Link } from '@tanstack/react-router'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { StreamingHeadline } from '@/components/streaming-headline'
import { Skeleton } from '@/components/ui/skeleton'
import { useSystemConfig } from '@/hooks/use-system-config'

const FEATURE_BULLETS = [
  '一元起充，超低价接入主流大模型',
  '不掺水，零数据留存，隐私有保障',
  '按量计费，透明可查，不满意随时退款',
] as const

const SUPPORTED_MODELS = [
  {
    name: 'ChatGPT',
    icon: <OpenAI size={24} className='shrink-0 text-[#10a37f]' />,
  },
  {
    name: 'DeepSeek',
    icon: <DeepSeek.Color size={24} className='shrink-0' />,
  },
  {
    name: 'Gemini',
    icon: <Gemini.Color size={24} className='shrink-0' />,
  },
] as const

// Realistic remaining-quota samples (in ¥) showing steady per-call deductions and top-up
const QUOTA_SERIES = [
  9.98, 9.952, 9.934, 9.896, 9.871, 9.838, 9.812, 9.776, 9.749, 9.718, 9.685,
  9.654, 9.621, 9.592, 9.56, 9.528, 9.495, 9.468,
] as const

const VISIBLE_POINTS = 10
const TICK_INTERVAL_MS = 1800

function buildQuotaChartPaths(values: number[]): {
  linePath: string
  areaPath: string
  lastX: number
  lastY: number
} {
  const width = 280
  const height = 48
  const paddingY = 6
  const minVal = 9.4
  const maxVal = 10.05
  const stepX = width / (values.length - 1)

  const coords = values.map((val, idx) => {
    const x = idx * stepX
    const ratio = (val - minVal) / (maxVal - minVal)
    const y = height - paddingY - ratio * (height - paddingY * 2)
    return { x, y }
  })

  const linePath = coords
    .map(
      (pt, idx) =>
        `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`
    )
    .join(' ')

  const last = coords[coords.length - 1]
  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`

  return { linePath, areaPath, lastX: last.x, lastY: last.y }
}

export function SignUpBrandPanel() {
  const { t } = useTranslation()
  const { systemName, logo, loading } = useSystemConfig()
  const gradientId = useId()
  const [offset, setOffset] = useState(0)

  useEffect(() => {
    const timerId = window.setInterval(() => {
      setOffset((prev) => (prev + 1) % QUOTA_SERIES.length)
    }, TICK_INTERVAL_MS)
    return () => window.clearInterval(timerId)
  }, [])

  const visibleValues = Array.from(
    { length: VISIBLE_POINTS },
    (_, idx) => QUOTA_SERIES[(offset + idx) % QUOTA_SERIES.length]
  )
  const currentQuota = visibleValues[visibleValues.length - 1]
  const previousQuota = visibleValues[visibleValues.length - 2]
  const quotaDelta = currentQuota - previousQuota
  const isTopUp = quotaDelta > 0
  const { linePath, areaPath, lastX, lastY } =
    buildQuotaChartPaths(visibleValues)

  return (
    <aside className='border-border/50 bg-muted/20 relative hidden flex-col justify-between overflow-hidden border-r px-10 py-10 lg:flex xl:px-14 xl:py-12'>
      {/* Ambient theme-aligned radial glow */}
      <div
        aria-hidden='true'
        className='pointer-events-none absolute inset-0 -z-10'
        style={{
          background: [
            'radial-gradient(ellipse 80% 55% at 15% 10%, color-mix(in oklch, var(--primary) 16%, transparent) 0%, transparent 70%)',
            'radial-gradient(ellipse 65% 50% at 85% 90%, color-mix(in oklch, var(--primary) 10%, transparent) 0%, transparent 70%)',
          ].join(', '),
        }}
      />

      {/* Top brand header */}
      <Link
        to='/'
        className='group inline-flex w-fit items-center gap-3 transition-opacity hover:opacity-85'
      >
        <div className='border-border/60 bg-background/80 relative flex size-9 items-center justify-center overflow-hidden rounded-xl border shadow-xs'>
          {loading ? (
            <Skeleton className='size-full rounded-xl' />
          ) : (
            <img
              src={logo}
              alt={t('Logo')}
              className='size-7 rounded-lg object-contain'
            />
          )}
        </div>
        {loading ? (
          <Skeleton className='h-5 w-24' />
        ) : (
          <span className='text-base font-semibold tracking-tight'>
            {systemName}
          </span>
        )}
      </Link>

      {/* Middle headline, description, bullets */}
      <div className='my-auto py-8'>
        <StreamingHeadline className='text-[clamp(1.75rem,2.5vw,2.35rem)]' />

        <p className='text-muted-foreground mt-4 max-w-md text-sm leading-relaxed'>
          一个Key调用多家主流大模型，计费透明可查，零数据留存
        </p>

        <ul className='mt-6 space-y-2.5 text-sm'>
          {FEATURE_BULLETS.map((bullet) => (
            <li
              key={bullet}
              className='text-foreground/85 flex items-center gap-2.5'
            >
              <span
                aria-hidden='true'
                className='bg-primary size-1.5 shrink-0 rounded-full'
              />
              <span>{bullet}</span>
            </li>
          ))}
        </ul>

        {/* Supported models */}
        <div className='mt-8'>
          <span className='text-muted-foreground/70 text-xs font-medium'>
            已接入热门模型
          </span>
          <div className='mt-3 flex items-center gap-6'>
            {SUPPORTED_MODELS.map((model) => (
              <div
                key={model.name}
                className='flex flex-col items-center gap-1.5'
              >
                <div className='border-border/50 bg-background/60 flex size-10 items-center justify-center rounded-xl border shadow-2xs'>
                  {model.icon}
                </div>
                <span className='text-muted-foreground text-[11px] font-medium'>
                  {model.name}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom real-time quota monitor card */}
      <div className='border-border/60 bg-card/65 max-w-sm rounded-xl border p-4 shadow-xs backdrop-blur-xs'>
        <div className='mb-2.5 flex items-center justify-between'>
          <div className='flex items-center gap-2'>
            <span className='bg-primary hero-typing-dot-pulse inline-block size-2 rounded-full' />
            <span className='text-muted-foreground text-xs font-medium'>
              实时额度监控
            </span>
          </div>
          <div className='flex items-baseline gap-2 font-mono tabular-nums'>
            <span
              className={
                isTopUp
                  ? 'text-[11px] font-medium text-emerald-500'
                  : 'text-muted-foreground text-[11px]'
              }
            >
              {isTopUp ? '+' : '-'}¥{Math.abs(quotaDelta).toFixed(3)}
            </span>
            <span className='text-primary text-xs font-semibold'>
              ¥{currentQuota.toFixed(3)}
            </span>
          </div>
        </div>

        <svg
          viewBox='0 0 280 48'
          className='h-12 w-full overflow-visible'
          aria-hidden='true'
        >
          <defs>
            <linearGradient id={gradientId} x1='0' y1='0' x2='0' y2='1'>
              <stop
                offset='0%'
                stopColor='var(--primary)'
                stopOpacity='0.24'
              />
              <stop
                offset='100%'
                stopColor='var(--primary)'
                stopOpacity='0'
              />
            </linearGradient>
          </defs>
          <line
            x1='0'
            y1='12'
            x2='280'
            y2='12'
            stroke='var(--border)'
            strokeOpacity='0.5'
            strokeDasharray='2 3'
          />
          <line
            x1='0'
            y1='32'
            x2='280'
            y2='32'
            stroke='var(--border)'
            strokeOpacity='0.5'
            strokeDasharray='2 3'
          />
          <path d={areaPath} fill={`url(#${gradientId})`} />
          <path
            d={linePath}
            fill='none'
            stroke='var(--primary)'
            strokeWidth='1.75'
            strokeLinecap='round'
            strokeLinejoin='round'
          />
          <circle cx={lastX} cy={lastY} r='3' fill='var(--primary)' />
        </svg>
      </div>
    </aside>
  )
}
