import { LogOut } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { useMe } from '../../api/auth'

// 상단 바 오른쪽(검정 바탕): 이름 + 로그아웃. 장학생은 이름을 누르면 내 정보로 간다(11/15)
export function UserMenu() {
  const { data: me } = useMe()
  const navigate = useNavigate()
  if (!me) return null
  const initial = me.name.slice(0, 1)
  const name = (
    <>
      <span aria-hidden className="grid size-5 place-items-center rounded-full bg-on-action/15 text-overline font-normal text-on-action">
        {initial}
      </span>
      {/* 좁은 화면에서는 이름 글자 대신 첫 글자 동그라미만 */}
      <span className="sr-only sm:not-sr-only">{me.name}</span>
    </>
  )
  const item = 'inline-flex h-7 items-center gap-2 rounded-full px-2 font-brand text-caption font-extralight whitespace-nowrap text-on-action/90 no-underline'
  const pressable = `${item} hover:bg-on-action/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-action`

  return (
    <div className="flex items-center gap-1">
      {me.role === 'SCHOLAR' ? (
        <Link to="/me" className={pressable}>
          {name}
          <span className="sr-only">내 정보</span>
        </Link>
      ) : (
        <span className={item}>{name}</span>
      )}
      {/* 주소 이동이라 작성 중인 화면이면 먼저 "저장하지 않고 나가기"를 묻는다 */}
      <button type="button" className={`${pressable} cursor-pointer border-0 bg-transparent`} onClick={() => navigate('/logout')}>
        <LogOut size={14} strokeWidth={2} aria-hidden />
        <span className="sr-only sm:not-sr-only">로그아웃</span>
      </button>
    </div>
  )
}
