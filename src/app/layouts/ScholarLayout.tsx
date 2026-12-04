import { AppHeader } from './AppHeader'
import { PageTransition } from './PageTransition'
import { BrandWash } from '../../components/brand/BrandWash'

// C02 장학생: 상단 바(메뉴 없음, 이름을 누르면 내 정보). 본문은 목록 폭(1008)까지, 폼 화면은 각 화면에서 560으로 좁힌다
export function ScholarLayout() {
  return (
    <div className="relative min-h-dvh">
      <AppHeader home="/tasks" />
      <div className="relative overflow-clip">
        <BrandWash />
        <main className="relative mx-auto max-w-page-list px-6 pt-10 pb-16 md:px-8 md:pt-14">
          <PageTransition tone="expressive" />
        </main>
      </div>
    </div>
  )
}
