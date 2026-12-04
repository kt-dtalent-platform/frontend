// 입력칸 공통 모양. 손가락으로 쓰는 기기는 늘 16px(아이폰 Safari는 16px보다 작은 칸을 누르면 확대한다. 가로로 눕혀 768px을 넘어도 마찬가지),
// 마우스로 쓰는 넓은 화면(md:pointer-fine)만 본문 14px.
// 포커스 선은 칸 테두리 자리에 겹쳐 그린다. 칸 밖으로 커지지 않아 아래 도움말과 닿지 않는다.
// 쓰는 중에는 KT Shadow 1을 더해 지금 칸만 살짝 떠 보이게 한다.
// 테두리 색(마우스 올림 포함)은 fieldBorder가 정한다. 여기서 hover 색을 주면 오류 칸의 빨간 테두리를 덮어쓴다
export const fieldBase =
  'w-full rounded-md border bg-surface px-4 text-input-touch text-ink outline-hidden md:pointer-fine:text-body focus-visible:shadow-1 focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-1 focus-visible:outline-focus disabled:bg-surface-sunken'
export const fieldControl = `${fieldBase} h-control-h`
// 목록 위 필터 줄(기수 고르기, 찾기). 칩과 같은 32px, 테두리 없이 칩과 같은 연한 바탕.
// 폼 입력칸은 외곽선, 필터 줄은 바탕으로 나눠서 필터가 폼처럼 무거워 보이지 않게 한다(11/12)
export const filterField =
  'h-control-compact w-full rounded-md bg-control-tonal px-3 text-input-touch text-ink outline-hidden placeholder:text-ink-3 hover:bg-control-tonal-hover md:pointer-fine:text-body focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus'
// 오류 칸은 마우스를 올려도 빨간 테두리를 유지한다
export const fieldBorder = (invalid: boolean) => (invalid ? 'border-danger-line' : 'border-line-input hover:border-line-input-hover')
// 입력칸 위 이름표
export const fieldLabel = 'text-field-label text-ink-2'
