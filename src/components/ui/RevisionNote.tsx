import { PencilLine } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

// 담당자가 남긴 보완 요청 내용. 주황 바탕 상자 대신 흰 바탕에 이름표만 주황(12/4 나안).
// 초록 바탕 위에서 주황 면이 색을 늘리지 않게, 주황은 이름표 글자와 연필 아이콘에만 쓴다.
// boxed: 제출 화면처럼 따로 놓일 때 흰 카드로 감싼다. 할 일 카드 안에서는 부르는 쪽이 구분선으로 나눈다(카드 안 카드를 만들지 않음).
// hint는 메모 아래 덧붙이는 안내
export function RevisionNote({ reason, hint, boxed = false }: { reason: ReactNode; hint?: ReactNode; boxed?: boolean }) {
  return (
    <div className={cn('flex flex-col gap-1.5', boxed && 'rounded-lg border border-line bg-surface px-6 py-5 md:px-8')}>
      <span className="inline-flex items-center gap-1.5 text-caption font-semibold text-warning-text">
        <PencilLine size={14} strokeWidth={2} aria-hidden />
        담당자 보완 요청
      </span>
      <p className="m-0 text-body text-ink">{reason}</p>
      {hint && <p className="m-0 text-caption text-ink-3">{hint}</p>}
    </div>
  )
}
