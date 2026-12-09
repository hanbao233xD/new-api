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
import { ArrowRight, BookOpen } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useStatus } from '@/hooks/use-status'
import { cn } from '@/lib/utils'

import { HeroTerminalDemo } from '../hero-terminal-demo'

const HERO_GREETING = '你好喵，我是LittleAPI'
const HERO_INTRO_HEADLINE = '很高兴认识你喵'
const HERO_LOOP_HEADLINES = [
  '一元起充，超低价接入国内外主流大模型',
  '不掺水，零数据留存',
  '不满意可随时申请退款',
] as const

const TYPE_SPEED_MS = 80
const DELETE_SPEED_MS = 32
const HOLD_DURATION_MS = 2200
const NEXT_PHRASE_DELAY_MS = 280

interface HeroProps {
  className?: string
  isAuthenticated?: boolean
}

const HERO_PRICING_HIGHLIGHTS = [
  {
    name: 'OpenAI',
    price: '官方定价 0.075x 起',
    icon: <OpenAI size={20} className='shrink-0 text-[#10a37f]' />,
  },
  {
    name: 'DeepSeek',
    price: '官方定价 0.13x 起',
    icon: <DeepSeek.Color size={20} className='shrink-0' />,
  },
  {
    name: 'Gemini',
    price: '0.02/次 起',
    icon: <Gemini.Color size={20} className='shrink-0' />,
  },
] as const

export function Hero(props: HeroProps) {
  const { t } = useTranslation()
  const { status } = useStatus()
  const [isIntro, setIsIntro] = useState(true)
  const [loopIndex, setLoopIndex] = useState(0)
  const [charCount, setCharCount] = useState(0)
  const [phase, setPhase] = useState<'typing' | 'deleting'>('typing')

  const currentHeadline = isIntro
    ? HERO_INTRO_HEADLINE
    : HERO_LOOP_HEADLINES[loopIndex]

  useEffect(() => {
    const chars = Array.from(currentHeadline)
    let timerId: number

    if (phase === 'typing') {
      if (charCount < chars.length) {
        timerId = window.setTimeout(() => {
          setCharCount((prev) => prev + 1)
        }, TYPE_SPEED_MS)
      } else {
        timerId = window.setTimeout(() => {
          setPhase('deleting')
        }, HOLD_DURATION_MS)
      }
    } else if (charCount > 0) {
      timerId = window.setTimeout(() => {
        setCharCount((prev) => prev - 1)
      }, DELETE_SPEED_MS)
    } else {
      timerId = window.setTimeout(() => {
        if (isIntro) {
          setIsIntro(false)
          setLoopIndex(0)
        } else {
          setLoopIndex((prev) => (prev + 1) % HERO_LOOP_HEADLINES.length)
        }
        setPhase('typing')
      }, NEXT_PHRASE_DELAY_MS)
    }

    return () => window.clearTimeout(timerId)
  }, [currentHeadline, charCount, phase, isIntro])

  const currentChars = Array.from(currentHeadline)
  const displayedChars = currentChars.slice(0, charCount)
  const phraseKey = isIntro ? 'intro' : `loop-${loopIndex}`
  const isDotIdle =
    (phase === 'typing' && charCount >= currentChars.length) ||
    (phase === 'deleting' && charCount === 0)

  const docsUrl =
    (status?.docs_link as string | undefined) || 'https://docs.newapi.pro'

  const renderDocsButton = () => {
    const isExternal = docsUrl.startsWith('http')
    if (isExternal) {
      return (
        <Button
          variant='outline'
          className='group border-border/50 hover:border-border hover:bg-muted/50 inline-flex h-11 items-center gap-1.5 rounded-lg px-5 text-sm font-medium'
          render={
            <a href={docsUrl} target='_blank' rel='noopener noreferrer' />
          }
        >
          <BookOpen className='text-muted-foreground/80 group-hover:text-foreground size-4 transition-colors duration-200' />
          <span>{t('Docs')}</span>
        </Button>
      )
    }
    return (
      <Button
        variant='outline'
        className='group border-border/50 hover:border-border hover:bg-muted/50 inline-flex h-11 items-center gap-1.5 rounded-lg px-5 text-sm font-medium'
        render={<Link to={docsUrl} />}
      >
        <BookOpen className='text-muted-foreground/80 group-hover:text-foreground size-4 transition-colors duration-200' />
        <span>{t('Docs')}</span>
      </Button>
    )
  }

  return (
    <section className='relative z-10 overflow-hidden px-6 pt-24 pb-16 md:pt-32 md:pb-24 lg:pt-36 lg:pb-28'>
      {/* Radial gradient background */}
      <div
        aria-hidden
        className='pointer-events-none absolute inset-0 -z-10 opacity-25 dark:opacity-[0.12]'
        style={{
          background: [
            'radial-gradient(ellipse 60% 50% at 20% 20%, oklch(0.72 0.18 250 / 80%) 0%, transparent 70%)',
            'radial-gradient(ellipse 50% 40% at 80% 15%, oklch(0.65 0.15 200 / 60%) 0%, transparent 70%)',
            'radial-gradient(ellipse 40% 35% at 40% 80%, oklch(0.70 0.12 280 / 40%) 0%, transparent 70%)',
          ].join(', '),
        }}
      />
      {/* Grid pattern */}
      <div
        aria-hidden
        className='absolute inset-0 -z-10 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_30%,black_20%,transparent_100%)] bg-[size:4rem_4rem] opacity-[0.08]'
      />

      <div className='mx-auto grid max-w-6xl grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:gap-8'>
        {/* Left Column: Title, description, action buttons and application support */}
        <div className='flex flex-col items-start text-left lg:col-span-6'>
          <h1
            aria-label={`${HERO_GREETING}${currentHeadline}`}
            className='landing-animate-fade-up text-[clamp(2rem,4.2vw,3rem)] leading-[1.25] font-bold tracking-tight'
            style={{ animationDelay: '0ms' }}
          >
            <span className='block'>
              <span className='hero-gradient-flow bg-gradient-to-r from-blue-400 via-violet-400 to-purple-500 bg-[length:200%_auto] bg-clip-text text-transparent'>
                你好喵~
              </span>
              <br />
              我是
              <span className='hero-gradient-flow bg-gradient-to-r from-blue-400 via-violet-400 to-purple-500 bg-[length:200%_auto] bg-clip-text text-transparent'>
                LittleAPI
              </span>
            </span>
            <span
              aria-hidden='true'
              className='text-foreground/95 mt-1.5 block min-h-[1.25em] text-[0.78em] font-semibold'
            >
              {displayedChars.map((char, index) => (
                <span
                  key={`${phraseKey}-${index}`}
                  className='hero-char-in inline-block whitespace-pre'
                >
                  {char}
                </span>
              ))}
              <span
                className={cn(
                  'ml-1.5 inline-block size-[0.52em] rounded-full bg-gradient-to-tr from-blue-400 via-violet-400 to-purple-500 align-[-0.06em]',
                  isDotIdle ? 'hero-typing-dot-pulse' : 'hero-typing-dot-active'
                )}
              />
            </span>
          </h1>
          <p
            className='landing-animate-fade-up text-muted-foreground/80 mt-4 max-w-xl text-base leading-relaxed opacity-0 md:text-[15px]'
            style={{ animationDelay: '120ms' }}
          >
            本站与New API项目方无关，域名仅为娱乐。LittleAPI依法不向中国大陆用户提供服务，使用前请确保已获得授权，平台不面向公众开放注册、充值、购买、代充、转售或任何商业化使用，非授权人员请立即停止访问。
          </p>

          <div
            className='landing-animate-fade-up mt-8 flex flex-wrap items-center gap-3 opacity-0'
            style={{ animationDelay: '180ms' }}
          >
            {props.isAuthenticated ? (
              <>
                <Button
                  className='group h-11 rounded-lg px-5 text-sm font-medium'
                  render={<Link to='/dashboard' />}
                >
                  {t('Go to Dashboard')}
                  <ArrowRight className='ml-1.5 size-4 transition-transform duration-200 group-hover:translate-x-0.5' />
                </Button>
                {renderDocsButton()}
              </>
            ) : (
              <>
                <Button
                  className='group h-11 rounded-lg px-5 text-sm font-medium'
                  render={<Link to='/sign-up' />}
                >
                  {t('Get Started')}
                  <ArrowRight className='ml-1.5 size-4 transition-transform duration-200 group-hover:translate-x-0.5' />
                </Button>
                <Button
                  variant='outline'
                  className='border-border/50 hover:border-border hover:bg-muted/50 h-11 rounded-lg px-5 text-sm font-medium'
                  render={<Link to='/pricing' />}
                >
                  {t('View Pricing')}
                </Button>
                {renderDocsButton()}
              </>
            )}
          </div>

          {/* Model Pricing Showcase */}
          <div
            className='landing-animate-fade-up mt-10 w-full max-w-xl opacity-0'
            style={{ animationDelay: '240ms' }}
          >
            <div className='mb-4 flex flex-col gap-1'>
              <span className='text-muted-foreground/50 text-[10px] font-bold tracking-[0.15em] uppercase'>
                模型定价展示
              </span>
              <p className='text-muted-foreground/60 text-xs leading-relaxed'>
                热门模型超低价接入，透明计费
              </p>
            </div>
            <div className='flex flex-wrap items-center gap-3'>
              {HERO_PRICING_HIGHLIGHTS.map((item) => (
                <Link
                  key={item.name}
                  to='/pricing'
                  className='group border-border/40 bg-muted/15 text-foreground/85 hover:border-border hover:bg-muted/30 hover:text-foreground flex items-center gap-2.5 rounded-full border px-4 py-2.5 text-sm font-medium shadow-[0_1px_2.5px_rgba(0,0,0,0.01)] backdrop-blur-xs transition-all duration-300 hover:scale-[1.02]'
                >
                  {item.icon}
                  <span className='font-semibold'>{item.name}</span>
                  <span className='text-muted-foreground group-hover:text-foreground/80 text-xs font-medium transition-colors'>
                    {item.price}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Hero Terminal API Demo */}
        <div
          className='landing-animate-fade-up flex w-full justify-center opacity-0 lg:col-span-6'
          style={{ animationDelay: '320ms' }}
        >
          <HeroTerminalDemo className='mt-8 lg:mt-0' />
        </div>
      </div>
    </section>
  )
}
