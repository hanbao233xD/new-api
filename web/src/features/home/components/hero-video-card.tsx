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
import { Play } from 'lucide-react'
import { useRef, useState } from 'react'

import { cn } from '@/lib/utils'

const INTRO_VIDEO_SRC = '/littleapi-intro.mp4'
const INTRO_VIDEO_POSTER = '/littleapi-intro-poster.jpg?v=2'

interface HeroVideoCardProps {
  className?: string
}

export function HeroVideoCard(props: HeroVideoCardProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [isPlaying, setIsPlaying] = useState(false)

  const handlePlay = () => {
    const video = videoRef.current
    if (!video) return
    setIsPlaying(true)
    video.currentTime = 0
    void video.play().catch(() => {
      setIsPlaying(false)
    })
  }

  return (
    <div className={cn('mx-auto w-full max-w-2xl', props.className)}>
      <div
        className={cn(
          'relative aspect-video w-full overflow-hidden rounded-2xl border bg-black',
          'border-border/60 shadow-[0_20px_50px_-25px_rgba(15,23,42,0.22)]',
          'dark:border-white/[0.08] dark:shadow-[0_20px_60px_-25px_rgba(0,0,0,0.75)]'
        )}
      >
        <video
          ref={videoRef}
          src={INTRO_VIDEO_SRC}
          poster={INTRO_VIDEO_POSTER}
          controls={isPlaying}
          playsInline
          preload='metadata'
          onEnded={() => setIsPlaying(false)}
          className='size-full object-cover'
        />

        {!isPlaying && (
          <button
            type='button'
            onClick={handlePlay}
            aria-label='播放视频：初来乍到？30s了解LittleAPI'
            className='group absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center'
          >
            <img
              src={INTRO_VIDEO_POSTER}
              alt=''
              aria-hidden='true'
              className='absolute inset-0 size-full object-cover'
            />
            <span
              aria-hidden='true'
              className='absolute inset-0 bg-gradient-to-t from-black/75 via-black/45 to-black/30 backdrop-blur-[1px] transition-colors duration-300 group-hover:via-black/35'
            />

            <span className='relative z-10 flex size-16 items-center justify-center rounded-full bg-white/95 text-zinc-950 shadow-[0_0_40px_rgba(139,92,246,0.45)] transition-transform duration-300 group-hover:scale-110 sm:size-20'>
              <Play className='ml-1 size-7 fill-current sm:size-8' />
            </span>

            <span className='relative z-10 space-y-1.5'>
              <span className='block text-xl font-bold tracking-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.7)] sm:text-2xl md:text-[28px]'>
                初来乍到？30s了解LittleAPI
              </span>
              <span className='inline-flex items-center rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-white/90 backdrop-blur-md'>
                点击播放介绍视频
              </span>
            </span>
          </button>
        )}
      </div>
    </div>
  )
}
