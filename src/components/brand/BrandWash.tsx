import './brand-wash.css'

// 회로선: 디인재 캐릭터 머리의 회로선에서 가져온 모양. 꺾인 선 끝에 속이 빈 점과 찬 점.
// 본문(가운데) 바깥 양옆에만 두고, 아래로 갈수록 흐려진다
const LEFT = ['M0 120 H220 L290 190 H420', 'M80 0 V40 L150 110', 'M0 300 H120 L170 350']
const RIGHT = ['M480 140 H240 L170 210 H50', 'M400 0 V50 L330 120', 'M480 330 H340 L290 380']
const LEFT_DOTS: [number, number, boolean][] = [
  [420, 190, false],
  [150, 110, true],
  [170, 350, true],
]
const RIGHT_DOTS: [number, number, boolean][] = [
  [50, 210, false],
  [330, 120, true],
  [290, 380, false],
]

function Circuit({ paths, dots, side }: { paths: string[]; dots: [number, number, boolean][]; side: 'left' | 'right' }) {
  return (
    <svg className={`brand-wash__circuit brand-wash__circuit--${side}`} viewBox="0 0 480 440" width="480" height="440" fill="none" aria-hidden>
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
      {dots.map(([cx, cy, filled]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="4.5" className={filled ? 'is-filled' : undefined} />
      ))}
    </svg>
  )
}

/** 상단 바 아래 화면 전체에 깔리는 옅은 민트 빛과 회로선. 띠로 끊지 않고 아래로 서서히 사라진다 */
export function BrandWash() {
  return (
    <div className="brand-wash" aria-hidden>
      <Circuit paths={LEFT} dots={LEFT_DOTS} side="left" />
      <Circuit paths={RIGHT} dots={RIGHT_DOTS} side="right" />
    </div>
  )
}
