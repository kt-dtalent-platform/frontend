import { useId } from 'react'
import frontBody from '../../assets/character/front-body.webp'
import frontSprout from '../../assets/character/front-sprout.webp'
import peekBody from '../../assets/character/peek-body.webp'
import peekSprout from '../../assets/character/peek-sprout.webp'
import { cn } from '../../lib/cn'
import './dinjae.css'

// 재단이 준 디인재 캐릭터 그림을 그대로 쓴다(다시 그리지 않음). 새싹만 따로 오려 흔들고, 눈 위에 감은 눈을 잠깐 덮어 깜빡이게 한다.
// 좌표는 원본 그림의 픽셀 기준
const POSES = {
  // 카드 위로 고개를 내민 모습. 아래에서 올라오며 나타난다
  peek: {
    w: 409,
    h: 352,
    body: peekBody,
    sprout: { src: peekSprout, x: 118, w: 182, h: 84 },
    eyes: [
      { cx: 138, rx: 16.5, line: 6.16 },
      { cx: 268.5, rx: 16, line: 5.94 },
    ],
    eyeY: 246,
    eyeRy: 20.5,
  },
  // 정면에 선 모습. 제자리에서 살짝 들썩인다
  front: {
    w: 320,
    h: 459,
    body: frontBody,
    sprout: { src: frontSprout, x: 95, w: 131, h: 62 },
    eyes: [
      { cx: 118.5, rx: 12, line: 4.18 },
      { cx: 200.5, rx: 12, line: 4.18 },
    ],
    eyeY: 181,
    eyeRy: 14.5,
  },
} as const

export type DinjaePose = keyof typeof POSES

/** 디인재 캐릭터. 꾸밈 그림이라 화면 낭독기에는 읽히지 않는다. 크기는 className의 너비로 정한다 */
export function Dinjae({ pose, className }: { pose: DinjaePose; className?: string }) {
  const clip = useId()
  const p = POSES[pose]
  const lid = p.eyeRy * 0.5
  return (
    // 새싹이 흔들리며 그림 위로 조금 나가므로 위쪽에 12만큼 여유를 둔다
    <svg className={cn('dinjae', `dinjae--${pose}`, className)} viewBox={`0 -12 ${p.w} ${p.h + 12}`} aria-hidden focusable="false">
      <defs>
        {/* 고개 내밀기: 그림 아래 끝에서 잘라, 올라오는 동안 카드 뒤에서 나오는 것처럼 보이게 */}
        <clipPath id={clip}>
          <rect x={-50} y={-60} width={p.w + 100} height={p.h + 60} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <g className="dinjae__all">
          <image href={p.body} width={p.w} height={p.h} />
          <image
            className="dinjae__sprout"
            href={p.sprout.src}
            x={p.sprout.x}
            width={p.sprout.w}
            height={p.sprout.h}
            style={{ transformOrigin: `${p.sprout.x + p.sprout.w / 2}px ${p.sprout.h}px` }}
          />
          {p.eyes.map((e) => (
            <g key={e.cx} className="dinjae__lid">
              <ellipse cx={e.cx} cy={p.eyeY} rx={e.rx} ry={p.eyeRy} fill="#fff" />
              <path
                d={`M${e.cx - e.rx + 1} ${p.eyeY + 1} Q${e.cx} ${p.eyeY + 1 + lid} ${e.cx + e.rx - 1} ${p.eyeY + 1}`}
                stroke="#111"
                strokeWidth={e.line}
                fill="none"
                strokeLinecap="round"
              />
            </g>
          ))}
        </g>
      </g>
    </svg>
  )
}
