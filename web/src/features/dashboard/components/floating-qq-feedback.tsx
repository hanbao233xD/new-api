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
import { cn } from '@/lib/utils'

const QQ_GROUP_URL = 'https://qm.qq.com/q/fjuK9yIigo'

function QqOutlineIcon(props: { className?: string }) {
  return (
    <svg
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth='1.7'
      strokeLinecap='round'
      strokeLinejoin='round'
      aria-hidden='true'
      className={cn('size-5', props.className)}
    >
      {/* Head & body */}
      <path d='M12 3c-3.1 0-5.4 2.4-5.4 5.8v1.1c-1.5 1.4-2.5 3.6-2.2 5.4.2 1.1 1 .9 1.7-.2.2-.3.4-.7.6-1.1.4 1.7 1.3 3.1 2.5 3.9-.9.4-1.8 1-1.8 1.7 0 .8 1.5 1.1 3.3 1 .5 0 1-.1 1.3-.3.3.2.8.3 1.3.3 1.8.1 3.3-.2 3.3-1 0-.7-.9-1.3-1.8-1.7 1.2-.8 2.1-2.2 2.5-3.9.2.4.4.8.6 1.1.7 1.1 1.5 1.3 1.7.2.3-1.8-.7-4-2.2-5.4V8.8C17.4 5.4 15.1 3 12 3Z' />
      {/* Scarf */}
      <path d='M7.2 11.4c1.4.9 3.1 1.4 4.8 1.4s3.4-.5 4.8-1.4' />
      <path d='M14.3 12.5v2.6' />
      {/* Eyes */}
      <circle cx='10.1' cy='8.3' r='0.5' fill='currentColor' stroke='none' />
      <circle cx='13.9' cy='8.3' r='0.5' fill='currentColor' stroke='none' />
    </svg>
  )
}

export function FloatingQqFeedback() {
  return (
    <div className='fixed right-6 bottom-6 z-40 hidden items-center md:flex'>
      {/* Always-visible semi-transparent dark rectangular dialog */}
      <a
        href={QQ_GROUP_URL}
        target='_blank'
        rel='noopener noreferrer'
        className='mr-3 rounded-lg border border-white/15 bg-zinc-950/80 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap text-zinc-100 shadow-xl backdrop-blur-md transition-colors duration-200 hover:bg-zinc-900/90'
      >
        遇到问题？点我加交流群反馈
      </a>

      {/* Floating blue QQ outline icon */}
      <a
        href={QQ_GROUP_URL}
        target='_blank'
        rel='noopener noreferrer'
        aria-label='遇到问题？点我加交流群反馈'
        className='border-border/70 bg-background/85 flex size-11 items-center justify-center rounded-full border text-[#12B7F5] shadow-lg backdrop-blur-md transition-all duration-200 hover:scale-105 hover:border-[#12B7F5]/60'
      >
        <QqOutlineIcon />
      </a>
    </div>
  )
}
