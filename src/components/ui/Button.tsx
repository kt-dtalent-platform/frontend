import { LoaderCircle } from 'lucide-react'
import type { ComponentProps } from 'react'
import { buttonClass, type ButtonSize as Size, type ButtonVariant as Variant } from './buttonClass'

// busy: 서버에 보내는 동안. 누르지 못하게 막고, 도는 표시를 붙인다. 색은 회색(비활성)으로 바꾸지 않고 그대로 둔다
type Props = ComponentProps<'button'> & { variant?: Variant; size?: Size; busy?: boolean }

export function Button({ variant = 'secondary', size = 'md', className, type = 'button', busy = false, disabled, children, ...props }: Props) {
  return (
    <button
      type={type}
      className={buttonClass({ variant, size, className })}
      disabled={disabled || busy}
      data-busy={busy || undefined}
      aria-busy={busy || undefined}
      {...props}
    >
      {busy && <LoaderCircle size={size === 'compact' ? 14 : 16} strokeWidth={2.25} className="shrink-0 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}
