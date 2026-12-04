import { useId, type CSSProperties } from 'react'
import frontBody from '../../assets/character/front-body.webp'
import frontSprout from '../../assets/character/front-sprout.webp'
import peekHands from '../../assets/character/peek-hands.webp'
import peekHead from '../../assets/character/peek-head.webp'
import peekSprout from '../../assets/character/peek-sprout.webp'
import { cn } from '../../lib/cn'
import './dinjae.css'

// 재단이 준 디인재 캐릭터 그림을 그대로 쓴다(다시 그리지 않음). 움직이려고 원본을 몇 조각으로만 나눴다.
// 새싹을 오려 흔들고, 눈 위에 감은 눈을 잠깐 덮어 깜빡이게 한다. 고개 내밀기는 손을 오려 머리보다 먼저 올린다.
// 조각을 다시 겹치면 원본과 같다. 새싹 조각은 잎 끝까지 넉넉히 잘라 흔들려도 잎이 잘리지 않게 한다. 좌표는 원본 그림의 픽셀 기준
const POSES = {
  // 카드 위로 고개를 내민 모습. 손이 먼저 카드 테두리를 잡고, 머리가 빼꼼 올라온다
  peek: {
    w: 409,
    h: 352,
    body: peekHead,
    hands: peekHands as string | undefined,
    sprout: { src: peekSprout, x: 109, w: 200, h: 84 },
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
    hands: undefined,
    sprout: { src: frontSprout, x: 89, w: 143, h: 62 },
    eyes: [
      { cx: 118.5, rx: 12, line: 4.18 },
      { cx: 200.5, rx: 12, line: 4.18 },
    ],
    eyeY: 181,
    eyeRy: 14.5,
  },
} as const

export type DinjaePose = keyof typeof POSES

/**
 * 디인재 캐릭터. 꾸밈 그림이라 화면 낭독기에는 읽히지 않는다. 크기는 className의 너비로 정한다.
 * delay: 고개 내밀기를 시작할 때(초). 화면의 다른 요소가 먼저 나온 뒤 시작하게 맞춘다
 */
export function Dinjae({ pose, className, delay = 0.4 }: { pose: DinjaePose; className?: string; delay?: number }) {
  const clip = useId()
  const p = POSES[pose]
  const lid = p.eyeRy * 0.5
  return (
    // 새싹이 흔들리며 그림 위로 조금 나가므로 위쪽에 12만큼 여유를 둔다
    <svg
      className={cn('dinjae', `dinjae--${pose}`, className)}
      style={{ '--dinjae-delay': `${delay}s` } as CSSProperties}
      viewBox={`0 -12 ${p.w} ${p.h + 12}`}
      aria-hidden
      focusable="false"
    >
      <defs>
        {/* 그림 아래 끝(카드 테두리)에서 잘라, 올라오는 동안 카드 뒤에서 나오는 것처럼 보이게 */}
        <clipPath id={clip}>
          <rect x={-50} y={-60} width={p.w + 100} height={p.h + 60} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <g className="dinjae__head">
          <image href={p.body} width={p.w} height={p.h} />
          <image className="dinjae__sprout" href={p.sprout.src} x={p.sprout.x} width={p.sprout.w} height={p.sprout.h} />
          {p.eyes.map((e) => (
            // 감은 눈: 원본 그림의 눈 흰자와 테두리 색을 그대로 맞춘 값이라 토큰을 쓰지 않는다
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
        {p.hands && <image className="dinjae__hands" href={p.hands} width={p.w} height={p.h} />}
      </g>
    </svg>
  )
}
