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
import { useEffect, useState } from 'react'

import { cn } from '@/lib/utils'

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

interface StreamingHeadlineProps {
  className?: string
}

export function StreamingHeadline(props: StreamingHeadlineProps) {
  const [isIntro, setIsIntro] = useState(true)
  const [loopIndex, setLoopIndex] = useState(0)
  const [charCount, setCharCount] = useState(0)
  const [phase, setPhase] = useState<'typing' | 'deleting'>('typing')

  const currentHeadline = isIntro
    ? HERO_INTRO_HEADLINE
    : HERO_LOOP_HEADLINES[loopIndex]

  useEffect(() => {
    const chars = [...currentHeadline]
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

  const currentChars = [...currentHeadline]
  const phraseKey = isIntro ? 'intro' : `loop-${loopIndex}`
  const displayedChars = currentChars
    .slice(0, charCount)
    .map((value, position) => ({ value, id: `${phraseKey}-${position}` }))
  const isDotIdle =
    (phase === 'typing' && charCount >= currentChars.length) ||
    (phase === 'deleting' && charCount === 0)

  return (
    <h1
      aria-label={`${HERO_GREETING}${currentHeadline}`}
      className={cn(
        'landing-animate-fade-up text-[clamp(2rem,4.2vw,3rem)] leading-[1.25] font-bold tracking-tight',
        props.className
      )}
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
        {displayedChars.map((char) => (
          <span
            key={char.id}
            className='hero-char-in inline-block whitespace-pre'
          >
            {char.value}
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
  )
}
