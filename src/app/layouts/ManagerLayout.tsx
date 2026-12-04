import { Menu, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { NavLink, matchPath, useLocation } from 'react-router'
import { AppHeader } from './AppHeader'
import { PageTransition } from './PageTransition'
import { BrandWash } from '../../components/brand/BrandWash'
import { cn } from '../../lib/cn'

// also: 메뉴 밖 화면이지만 이 메뉴 아래로 보는 경로(개별 검토는 요청 관리 → 제출 현황에서 들어감)
const menu: { to: string; label: string; end?: boolean; also?: string[] }[] = [
  { to: '/manager', label: '홈', end: true },
  { to: '/manager/requests', label: '요청 관리', also: ['/manager/submissions'] },
  { to: '/manager/scholars', label: '장학생' },
]

function useActiveIndex() {
  const { pathname } = useLocation()
  return menu.findIndex(({ to, end, also = [] }) => [to, ...also].some((path) => matchPath({ path, end: !!end }, pathname)))
}

const linkBase =
  'relative inline-flex items-center rounded-full font-brand text-caption font-extralight whitespace-nowrap text-on-action/80 no-underline transition-colors hover:text-on-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-action'

// 넓은 화면: 상단 바 가운데 메뉴. 고른 메뉴의 둥근 바탕은 하나만 두고, 다른 메뉴로 옮기면 그 자리로 미끄러져 간다
function HeaderNav() {
  const active = useActiveIndex()
  const refs = useRef<(HTMLAnchorElement | null)[]>([])
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null)
  useLayoutEffect(() => {
    const el = refs.current[active]
    setPill(el ? { left: el.offsetLeft, width: el.offsetWidth } : null)
  }, [active])
  return (
    <nav aria-label="담당자 메뉴" className="relative hidden items-center gap-1 md:flex">
      {pill && (
        <span
          aria-hidden
          style={{ transform: `translateX(${pill.left}px)`, width: pill.width }}
          className="pointer-events-none absolute top-0 left-0 h-6 rounded-full bg-on-action/15 transition-[transform,width] duration-(--motion-slow) ease-(--ease-standard)"
        />
      )}
      {menu.map(({ to, label, end }, i) => (
        <NavLink
          key={to}
          ref={(el) => {
            refs.current[i] = el
          }}
          to={to}
          end={end}
          aria-current={i === active ? 'page' : undefined}
          className={cn(linkBase, 'h-6 px-3', i === active && 'text-on-action')}
        >
          {label}
        </NavLink>
      ))}
    </nav>
  )
}

// 좁은 화면(768px 미만): 상단 바의 메뉴 버튼으로 왼쪽에서 여는 메뉴. 브라우저 기본 <dialog>로 포커스 가두기·Esc 닫기.
function MobileNav() {
  const ref = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const active = useActiveIndex()
  // 메뉴를 연 채 화면을 넓히면 모달이 남아 화면이 막힌다. 그때 닫는다
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 768px)')
    const onChange = () => wide.matches && setOpen(false)
    wide.addEventListener('change', onChange)
    return () => wide.removeEventListener('change', onChange)
  }, [])

  // iOS Safari는 모달 뒤 본문도 스크롤되므로 열려 있는 동안 막는다
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      d.focus()
    }
    if (!open && d.open) d.close()
  }, [open])

  return (
    <>
      <button
        type="button"
        aria-label="메뉴 열기"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="-ml-2 grid size-8 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-on-action hover:bg-on-action/10 md:hidden"
      >
        <Menu size={18} strokeWidth={1.75} aria-hidden />
      </button>
      <dialog
        ref={ref}
        aria-label="담당자 메뉴"
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        // 열 때 메뉴 상자에 포커스를 둔다(Safari가 열면서 옮긴 포커스에 테두리를 그리지 않게)
        tabIndex={-1}
        className="m-0 h-dvh max-h-none w-sidebar-w bg-surface p-0 outline-none backdrop:bg-scrim md:hidden"
      >
        <div className="flex h-full flex-col gap-4 px-3 py-3">
          <div className="flex justify-end">
            <button
              type="button"
              aria-label="메뉴 닫기"
              onClick={() => setOpen(false)}
              className="grid size-8 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-ink hover:bg-surface-hover"
            >
              <X size={20} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
          <nav aria-label="담당자 메뉴" className="flex flex-col gap-1">
            {menu.map(({ to, label, end }, i) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={() => setOpen(false)}
                aria-current={i === active ? 'page' : undefined}
                className={cn(
                  'flex h-control-default items-center rounded-md px-3 text-label font-normal text-ink-2 no-underline hover:bg-surface-hover',
                  i === active && 'bg-surface-sunken font-semibold text-ink',
                )}
              >
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
      </dialog>
    </>
  )
}

// C02 담당자: 상단 바(가운데 메뉴) + 넓은 본문(1200). 왼쪽 메뉴는 없앴다(메뉴가 셋뿐이라 상단 바에 들어가고 본문이 넓어진다, 12/4)
export function ManagerLayout() {
  return (
    <div className="relative min-h-dvh">
      <AppHeader home="/manager" start={<MobileNav />} nav={<HeaderNav />} />
      <div className="relative">
        <BrandWash />
        <main className="relative min-w-0 px-5 pt-8 pb-12 md:px-8">
          <div className="mx-auto max-w-page-wide">
            <PageTransition />
          </div>
        </main>
      </div>
    </div>
  )
}
