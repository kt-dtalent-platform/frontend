import { FileText, RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './Button'
import { errorText } from '../../api/errorText'

// 불러오는 중: 실제 내용과 비슷한 회색 덩어리. 0.3초 안에 끝나면 보이지 않는다(animate-loader-in)
export function LoadingCards({ count = 3 }: { count?: number }) {
  return (
    <div className="flex animate-loader-in flex-col gap-3" aria-busy="true" aria-label="불러오는 중">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex animate-pulse flex-col gap-3 rounded-lg border border-line bg-surface px-6 py-6 md:px-8">
          <div className="h-6 w-20 rounded-sm bg-gray-150" />
          <div className="h-6 w-2/3 rounded-sm bg-gray-150" />
          <div className="h-4 w-40 rounded-sm bg-gray-150" />
        </div>
      ))}
    </div>
  )
}

// 불러오는 중(표 화면): 표 줄 모양 덩어리. 카드 덩어리 대신 결과와 같은 모양이라 바뀔 때 화면이 덜 튄다
const ROW_WIDTHS = ['w-24', 'w-40', 'w-32', 'w-20']
export function LoadingRows({ count = 6 }: { count?: number }) {
  return (
    <div className="animate-loader-in overflow-hidden rounded-lg border border-line bg-surface" aria-busy="true" aria-label="불러오는 중">
      <div className="h-10 border-b border-line bg-surface" />
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex h-row-h animate-pulse items-center gap-8 border-b border-line-subtle px-6 last:border-b-0">
          {ROW_WIDTHS.map((w, j) => (
            <div key={j} className={`h-4 rounded-sm bg-gray-150 ${j === 0 ? w : j === 3 ? `${w} ml-auto` : `hidden md:block ${w}`}`} />
          ))}
        </div>
      ))}
    </div>
  )
}

export function EmptyState({ title, children, icon = <FileText size={24} strokeWidth={1.75} /> }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-line bg-surface px-8 py-12 text-center text-ink-3">
      <span aria-hidden>{icon}</span>
      <h2 className="m-0 mt-2 text-title-2 text-ink">{title}</h2>
      {children && <p className="m-0">{children}</p>}
    </div>
  )
}

// 실패: 무엇이 안 됐는지 + 다시 시도
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = errorText(error)
  return (
    <div role="alert" className="flex flex-col items-center gap-2 rounded-lg border border-line bg-surface px-8 py-12 text-center">
      <h2 className="m-0 text-title-2">불러오지 못했어요</h2>
      <p className="m-0 text-ink-3">{message}</p>
      {onRetry && (
        <Button size="default" className="mt-4" onClick={onRetry}>
          <RefreshCw size={16} strokeWidth={2} aria-hidden />
          다시 시도
        </Button>
      )}
    </div>
  )
}

export function FullPageLoading() {
  return (
    <div className="grid min-h-dvh animate-loader-in place-items-center text-ink-3" aria-busy="true">
      불러오는 중
    </div>
  )
}
