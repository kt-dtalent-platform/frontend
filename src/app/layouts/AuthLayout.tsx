import type { ReactNode } from 'react'
import foundationLogo from '../../assets/brand/foundation-logo.png'
import { BrandLockup } from '../../components/brand/BrandLockup'
import { BrandWash } from '../../components/brand/BrandWash'
import { Dinjae } from '../../components/brand/Dinjae'

/**
 * 로그인 전 화면 틀(로그인, 첫 비밀번호 변경).
 * 넓은 화면(1024 이상): 왼쪽 서비스 이름, 오른쪽 카드. 그보다 좁으면 이름 아래 카드(한 줄 이름이 카드 뒤로 들어가지 않게).
 * 카드 위 가장자리에 디인재 캐릭터가 고개를 내민다
 */
export function AuthLayout({ children, intro }: { children: ReactNode; intro?: ReactNode }) {
  return (
    <main className="relative flex min-h-dvh flex-col overflow-clip">
      <BrandWash full />

      <div className="relative mx-auto grid w-full max-w-page-narrow flex-1 content-center gap-20 px-8 pt-16 pb-10 lg:max-w-page-brand lg:px-16 lg:grid-cols-[minmax(0,1fr)_var(--spacing-auth-card-w)] lg:items-center lg:gap-24 lg:py-20">
        <div className="animate-[rise_.5s_ease-out_.2s_backwards]">
          <BrandLockup as="h1" size="lg" className="hidden lg:flex" />
          <BrandLockup as="h1" size="md" className="lg:hidden" />
          {intro && <p className="m-0 mt-4 text-ink-2 md:mt-5">{intro}</p>}
        </div>

        <div className="relative animate-[card-in_.6s_cubic-bezier(.2,.7,.2,1)_.1s_backwards]">
          <div className="rounded-xl border border-line bg-surface/90 px-6 py-10 backdrop-blur-lg md:px-12 md:py-14">{children}</div>
          {/* 카드 위 테두리에 손이 걸치도록 2px 겹친다. 카드보다 뒤에 두어야 카드 위에 그려진다 */}
          <Dinjae pose="peek" className="absolute right-8 bottom-[calc(100%-2px)] w-dinjae-peek" />
        </div>
      </div>

      {/* 운영 기관. 글자를 서체로 쓰지 않고 재단 원본 로고(재단로고.ai)를 그대로 쓴다 */}
      <footer className="relative px-8 pb-8 lg:px-16 lg:pb-10">
        <img src={foundationLogo} alt="KT그룹희망나눔재단" className="h-foundation-logo" />
      </footer>
    </main>
  )
}
