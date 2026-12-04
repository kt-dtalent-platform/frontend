import { AppHeader } from './AppHeader'
import { PageTransition } from './PageTransition'
import { BrandWash } from '../../components/brand/BrandWash'

// C02 장학생: 상단 바(메뉴 없음, 이름을 누르면 내 정보) + 가운데 폼 폭.
export function ScholarLayout() {
  return (
    <div className="relative min-h-dvh">
      <AppHeader home="/tasks" />
      <div className="relative overflow-clip">
        <BrandWash />
        <main className="relative mx-auto max-w-page-form px-5 py-8">
          <PageTransition tone="expressive" />
        </main>
      </div>
    </div>
  )
}
