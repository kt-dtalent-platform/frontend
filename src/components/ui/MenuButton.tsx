import { ChevronDown } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { cn } from '../../lib/cn'
import { buttonClass, type ButtonSize, type ButtonVariant } from './buttonClass'

// 항목은 화면 이동(to)이나 동작(onSelect) 중 하나
export type MenuItem = { label: string; description?: string } & ({ to: string; onSelect?: never } | { onSelect: () => void; to?: never })

// 누르면 고를 수 있는 항목이 펼쳐지는 버튼(메뉴 버튼). 같은 일을 하는 방법이 여럿일 때 버튼 하나로 묶는다
// 예: 장학생 등록 → 한 명 / 엑셀로 여러 명(Carbon Menu button: 같은 무게의 만들기 방법을 한곳에)
// 접근성: WAI-ARIA menu button 패턴. 버튼에서 ↓↑로 열고, 위아래 화살표·Home·End로 옮기고, Esc로 닫으면 버튼으로 돌아간다
// placement: 화면 아래에 있는 버튼이면 위로 펼친다
export function MenuButton({
  label,
  icon,
  items,
  variant = 'primary',
  size = 'compact',
  placement = 'bottom',
  align = 'end',
}: {
  label: string
  icon?: ReactNode
  items: MenuItem[]
  variant?: ButtonVariant
  size?: ButtonSize
  placement?: 'top' | 'bottom'
  // 목록이 버튼의 어느 쪽 끝에 맞춰 펼쳐질지. 화면 왼쪽에 있는 버튼이면 start
  align?: 'start' | 'end'
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  // 마우스로 닫을 때(바깥 누르기, 버튼 다시 누르기)만 0.1초 흐려진 뒤 닫는다. 키보드로 닫으면 바로 닫는다
  const [closing, setClosing] = useState(false)
  // 열릴 때 초점을 둘 항목(버튼에서 ↑를 누르면 마지막 항목)
  const [start, setStart] = useState<'first' | 'last'>('first')
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const itemRefs = useRef<(HTMLAnchorElement | HTMLButtonElement | null)[]>([])

  // 바깥을 누르면 닫는다
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setClosing(true)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  // 열리면 첫 항목(또는 마지막 항목)으로 초점을 옮긴다
  useEffect(() => {
    if (open) itemRefs.current[start === 'first' ? 0 : items.length - 1]?.focus()
  }, [open, start, items.length])

  const finishClose = () => {
    setOpen(false)
    setClosing(false)
  }
  // 페이드가 끝났다는 신호가 오지 않아도(애니메이션이 취소된 경우) 닫힌 상태로 마무리한다
  useEffect(() => {
    if (!closing) return
    const t = setTimeout(finishClose, 300)
    return () => clearTimeout(t)
  }, [closing])

  const close = () => {
    setOpen(false)
    setClosing(false)
    button.current?.focus()
  }

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setStart('first')
          if (open && !closing) setClosing(true)
          else {
            setClosing(false)
            setOpen(true)
          }
        }}
        // APG 메뉴 버튼: ↓는 첫 항목, ↑는 마지막 항목으로 열린다
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
          e.preventDefault()
          setStart(e.key === 'ArrowDown' ? 'first' : 'last')
          setClosing(false)
          setOpen(true)
        }}
        className={buttonClass({ variant, size })}
      >
        {icon}
        {label}
        <ChevronDown size={16} strokeWidth={2} aria-hidden className={cn('transition-transform', open && 'rotate-180')} />
      </button>
      <ul
        id={id}
        role="menu"
        aria-label={label}
        hidden={!open}
        onAnimationEnd={(e) => e.animationName === 'fade-out' && finishClose()}
        onKeyDown={(e) => {
          const i = itemRefs.current.findIndex((el) => el === document.activeElement)
          if (e.key === 'Escape') {
            e.preventDefault()
            close()
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const step = e.key === 'ArrowDown' ? 1 : -1
            itemRefs.current[(i + step + items.length) % items.length]?.focus()
          } else if (e.key === 'Home' || e.key === 'End') {
            e.preventDefault()
            itemRefs.current[e.key === 'Home' ? 0 : items.length - 1]?.focus()
          } else if (e.key === 'Tab') {
            setOpen(false)
            setClosing(false)
          }
        }}
        className={cn(
          'absolute z-(--z-popover) m-0 w-64 list-none rounded-md bg-surface p-1 shadow-pop',
          align === 'start' ? 'left-0' : 'right-0',
          // 열릴 때 버튼 쪽에서 살짝 나온다. hidden이 풀릴 때마다 다시 재생된다
          placement === 'top' ? 'bottom-full mb-1' : 'top-full mt-1',
          closing ? 'animate-fade-out' : placement === 'top' ? 'animate-pop-up' : 'animate-pop-down',
        )}
      >
        {items.map((item, i) => {
          const ref = (el: HTMLAnchorElement | HTMLButtonElement | null) => {
            itemRefs.current[i] = el
          }
          const cls =
            'flex w-full flex-col items-start gap-0.5 rounded-sm px-3 py-2 text-left text-ink no-underline outline-none hover:bg-control-tonal-hover focus-visible:bg-control-tonal-hover'
          const body = (
            <>
              <span className="text-label">{item.label}</span>
              {item.description && <span className="text-caption text-ink-3">{item.description}</span>}
            </>
          )
          return (
            <li key={item.label} role="none">
              {item.to !== undefined ? (
                // 항목은 화살표로만 옮겨 다닌다(Tab 순서에서 뺀다)
                <Link
                  ref={ref}
                  role="menuitem"
                  tabIndex={-1}
                  to={item.to}
                  onClick={() => {
                    setOpen(false)
                    setClosing(false)
                  }}
                  className={cls}
                >
                  {body}
                </Link>
              ) : (
                <button
                  ref={ref}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  onClick={() => {
                    setOpen(false)
                    setClosing(false)
                    // 동작 뒤 초점이 사라지지 않게 버튼으로 돌려준다(대화상자를 여는 동작이면 대화상자가 가져간다)
                    button.current?.focus()
                    item.onSelect?.()
                  }}
                  className={cls}
                >
                  {body}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
