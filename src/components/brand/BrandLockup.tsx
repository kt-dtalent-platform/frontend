import ktWordmark from '../../assets/brand/kt-wordmark.png'
import { cn } from '../../lib/cn'

/** 로그인 전 화면의 이름: kt 원본 로고와 서비스 이름을 한 줄로. 서비스 이름은 KT 서체 Medium */
export function BrandLockup({ as: Tag = 'p', size = 'lg', className }: { as?: 'h1' | 'p'; size?: 'lg' | 'md'; className?: string }) {
  return (
    <Tag
      className={cn(
        'm-0 flex items-center font-brand font-medium whitespace-nowrap text-ink',
        size === 'lg' ? 'gap-3 text-lockup' : 'gap-2 text-lockup-sm',
        className,
      )}
    >
      <img src={ktWordmark} alt="kt" className={size === 'lg' ? 'h-lockup-mark' : 'h-lockup-mark-sm'} />
      디지털인재장학생
    </Tag>
  )
}
