import type { ReactNode } from 'react'
import { Link } from 'react-router'
import ktOnDark from '../../assets/brand/kt-wordmark-on-dark.png'
import { UserMenu } from '../../components/ui/UserMenu'

// 상단 바(두 역할 공통): 검정 40px. 왼쪽 kt 로고(재단이 준 KT CI 원본) + 서비스 이름, 가운데 메뉴, 오른쪽 이름.
// 화면을 좁아 보이게 하지 않으려고 낮고 글자는 작고 가늘게(12/4)
export function AppHeader({ home, nav, start }: { home: string; nav?: ReactNode; start?: ReactNode }) {
  return (
    <header className="sticky top-0 z-(--z-sticky) h-header-h bg-header text-on-action">
      <div className="mx-auto flex h-full max-w-page-wide items-center justify-between gap-3 px-5 md:grid md:grid-cols-[1fr_auto_1fr] md:gap-4 md:px-8">
        <div className="flex min-w-0 items-center gap-1">
          {start}
          <Link
            to={home}
            className="inline-flex items-center gap-2.5 rounded-xs font-brand text-caption font-light whitespace-nowrap text-on-action no-underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-on-action"
          >
            <img src={ktOnDark} alt="kt" className="h-3.5 w-auto" />
            <span aria-hidden className="h-3 w-px bg-on-action/30" />
            디지털인재장학생
          </Link>
        </div>
        {/* 넓은 화면은 세 칸 격자라 메뉴가 없어도 가운데 칸을 비워 둔다(없으면 이름이 가운데로 밀림). 좁은 화면은 양끝 정렬이라 숨긴다 */}
        <div className={nav ? undefined : 'hidden md:block'}>{nav}</div>
        <div className="flex shrink-0 justify-end">
          <UserMenu />
        </div>
      </div>
    </header>
  )
}
