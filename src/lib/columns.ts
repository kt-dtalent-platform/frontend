// 목록 표의 학교 열 폭(U4): 이 쪽에서 가장 긴 학교 이름만큼. 한글 한 글자 = 본문 글자 크기 하나.
// em 대신 본문 크기 토큰으로 계산한다. em이면 머리줄(작은 글자)과 행(본문)에서 폭이 달라 오른쪽 열이 어긋난다
export function schoolColumnWidth(universities: (string | null | undefined)[]) {
  const longest = Math.max(4, ...universities.map((u) => (u ?? '').length))
  return `calc(${longest + 1} * var(--text-body))`
}
