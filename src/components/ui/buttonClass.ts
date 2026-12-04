import { cn } from '../../lib/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost'
export type ButtonSize = 'compact' | 'default' | 'md' | 'cta'
type Variant = ButtonVariant
type Size = ButtonSize

const variants: Record<Variant, string> = {
  // 주요 버튼은 화면에 하나.
  primary: 'bg-action text-on-action hover:bg-action-hover active:bg-gray-600 data-busy:disabled:bg-action data-busy:disabled:text-on-action',
  // 보조 버튼: 외곽선 대신 연한 바탕(11/12). 외곽선은 입력칸에만 써서 누르는 곳과 입력하는 곳을 나눈다
  secondary:
    'bg-control-tonal text-ink hover:bg-control-tonal-hover active:bg-control-tonal-active data-busy:disabled:bg-control-tonal data-busy:disabled:text-ink',
  // 테두리 없는 버튼: 상단 바 로그아웃처럼 덜 중요한 행동
  // 비활성이어도 면을 깔지 않는다(아이콘 버튼이 눌린 것처럼 보이지 않게). 글자색만 흐려진다
  ghost:
    'bg-transparent text-ink hover:bg-surface-hover active:bg-surface-sunken disabled:bg-transparent disabled:hover:bg-transparent data-busy:disabled:text-ink',
}

const sizes: Record<Size, string> = {
  compact: 'h-control-compact px-3 text-label-sm',
  default: 'h-control-default px-4 text-label',
  md: 'h-control-h px-5 text-label',
  cta: 'h-control-cta px-6 text-label',
}

// 링크를 버튼 모양으로 보여 줄 때도 같은 클래스를 쓴다(예: "요청 만들기" 링크)
export function buttonClass({ variant = 'secondary', size = 'md', className }: { variant?: Variant; size?: Size; className?: string } = {}) {
  return cn(
    'press inline-flex items-center justify-center gap-2 rounded-md font-bold whitespace-nowrap no-underline',
    // 비활성은 흐리게(opacity) 하지 않고 회색 면으로 바꾼다.
    'disabled:cursor-not-allowed disabled:border-transparent disabled:bg-gray-150 disabled:text-ink-disabled data-busy:cursor-progress',
    variants[variant],
    sizes[size],
    className,
  )
}
