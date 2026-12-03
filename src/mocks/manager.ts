import { sortRows } from './sort'
// 담당자 화면 목업. 모양은 노션 명세서(옛 자료)에서 MVP 범위만 가져왔다(확인 필요).
import type { Cohort, CreateRequestBody, RequestRow, RequestTemplate } from '../api/manager'
import { dueIn } from './db'
import { enrolledCount } from './scholars'

// 검토 대기 수는 제출 현황 목업에서 세어 목록 응답에 붙인다(handlers)
type MockRow = Omit<RequestRow, 'waitingCount'>

const opened = (days: number) => dueIn(-days).replace('23:59:59', '09:00:00')

// 성적은 기수와 상관없이 학기마다 전원에게 한 번 받는다(11/12). 계절학기, 추가 제출은 두지 않는다.
// 진행 중 2, 작성 중 1, 마감 2. 2026년 선발은 2026학년도부터 받는다.
export function rows(): MockRow[] {
  const base = { templateCode: 'GRADE_CERTIFICATE', cohortName: null }
  const list: MockRow[] = [
    {
      ...base,
      id: 31,
      title: '2026학년도 1학기 성적증명서 제출',
      status: 'IN_PROGRESS',
      publishedAt: opened(12),
      closesAt: dueIn(2),
      targetCount: 94,
      submittedCount: 72,
      revisionCount: 5,
    },
    {
      ...base,
      id: 40,
      title: '2026학년도 2학기 성적증명서 제출',
      status: 'IN_PROGRESS',
      publishedAt: opened(1),
      closesAt: dueIn(21),
      targetCount: 94,
      submittedCount: 8,
      revisionCount: 0,
    },
    {
      ...base,
      id: 42,
      title: '2027학년도 1학기 성적증명서 제출',
      status: 'DRAFT',
      publishedAt: null,
      // 작성 중이어도 마감은 정해 둔다(백엔드 requests.closes_at NOT NULL)
      closesAt: dueIn(150),
      targetCount: 0,
      submittedCount: 0,
      revisionCount: 0,
    },
    {
      ...base,
      id: 28,
      title: '2025학년도 2학기 성적증명서 제출',
      status: 'CLOSED',
      publishedAt: opened(120),
      closesAt: dueIn(-100),
      targetCount: 47,
      submittedCount: 47,
      revisionCount: 0,
    },
    {
      ...base,
      id: 27,
      title: '2025학년도 1학기 성적증명서 제출',
      status: 'CLOSED',
      publishedAt: opened(290),
      closesAt: dueIn(-270),
      targetCount: 47,
      submittedCount: 46,
      revisionCount: 0,
    },
  ]
  // 수정·공개한 내용을 미리 만든 행에도 덮어쓴다
  const ed = edits()
  return [...created(), ...list].map((r) => (ed[r.id] ? { ...r, ...ed[r.id].row } : r))
}

export function requestList(status: string | null, page: number, pageSize: number, sort: string | null = null) {
  const order = ['IN_PROGRESS', 'DRAFT', 'CLOSED']
  // 기본 순서는 백엔드(KT-38)와 같게 진행 중 → 작성 중 → 마감, 같은 상태는 최근에 만든 것 먼저(새로 만든 요청이 앞에 있다)
  const base = rows()
    .filter((r) => !status || r.status === status)
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status))
  const all = sortRows(base, sort, { title: (r) => r.title, status: (r) => order.indexOf(r.status), closesAt: (r) => r.closesAt })
  const p = Math.max(1, page)
  return { items: all.slice((p - 1) * pageSize, p * pageSize), page: p, pageSize, total: all.length }
}

// ── 요청 만들기 목업 ──

export const templates: RequestTemplate[] = [
  {
    id: 1,
    code: 'GRADE_CERTIFICATE',
    name: '성적증명서 제출',
    fields: [
      { fieldKey: 'gpa', label: '학기 평점', fieldType: 'NUMBER', required: true },
      { fieldKey: 'gpa_scale', label: '만점 기준', fieldType: 'SELECT_ONE', required: true },
      { fieldKey: 'credits', label: '취득 학점', fieldType: 'NUMBER', required: true },
      { fieldKey: 'transcript', label: '성적증명서', fieldType: 'FILE', required: true },
    ],
  },
]

export const cohorts: Cohort[] = [
  { id: 5, name: '2025년 선발', startedOn: '2025-03-01', endedOn: null, scholarCount: 47 },
  { id: 6, name: '2026년 선발', startedOn: '2026-03-01', endedOn: null, scholarCount: 47 },
]

// 새로 만든 기수는 탭을 닫을 때까지 남긴다(다른 목업 데이터와 같게)
const COHORTS = 'kt-dtalent:mock-created-cohorts'
try {
  for (const c of JSON.parse(sessionStorage.getItem(COHORTS) ?? '[]') as Cohort[]) if (!cohorts.some((x) => x.id === c.id)) cohorts.push(c)
} catch {
  // 저장소를 못 쓰면 기본 기수만
}

export function createCohort(name: string) {
  if (cohorts.some((c) => c.name === name)) return { error: 'DUPLICATE_COHORT' as const }
  const c: Cohort = { id: Math.max(...cohorts.map((x) => x.id)) + 1, name, startedOn: null, endedOn: null, scholarCount: 0 }
  cohorts.push(c)
  try {
    sessionStorage.setItem(COHORTS, JSON.stringify(cohorts.filter((x) => x.id > 6)))
  } catch {
    // 저장 못 해도 이번 화면에서는 쓴다
  }
  return c
}

const KEY = 'kt-dtalent:mock-created-requests'
const BODIES = 'kt-dtalent:mock-created-request-bodies'

function bodies(): Record<number, CreateRequestBody> {
  try {
    return JSON.parse(sessionStorage.getItem(BODIES) ?? '{}') as Record<number, CreateRequestBody>
  } catch {
    return {}
  }
}

function saveBody(id: number, body: CreateRequestBody) {
  try {
    sessionStorage.setItem(BODIES, JSON.stringify({ ...bodies(), [id]: body }))
  } catch {
    // 저장소를 못 쓰면 이번 화면에서만
  }
}

function created(): MockRow[] {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as MockRow[]
  } catch {
    return []
  }
}

function saveCreated(list: MockRow[]) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // 저장소를 못 쓰면 이번 화면에서만 보인다
  }
}

export function createRequest(body: CreateRequestBody) {
  const list = created()
  const id = 100 + list.length
  const cohort = cohorts.find((c) => c.id === body.cohortId)
  const row: MockRow = {
    id,
    title: body.title,
    templateCode: templates.find((t) => t.id === body.templateId)?.code ?? null,
    cohortName: cohort?.name ?? null,
    status: 'DRAFT',
    publishedAt: null,
    closesAt: body.closesAt,
    targetCount: 0,
    submittedCount: 0,
    revisionCount: 0,
  }
  saveCreated([row, ...list])
  saveBody(id, body)
  return { id, status: row.status, fields: templates.find((t) => t.id === body.templateId)?.fields ?? [] }
}

// 대상 다시 맞추기(백엔드 #134). 목업은 대상이 된 재학생 수를 기준값으로 두고, 그 뒤 늘어난 만큼 더한다.
// 기준값은 공개 때 저장하고 줄이지 않는다(서버도 이미 대상인 사람은 다시 넣지 않는다)
const SYNC_KEY = 'kt-dtalent:mock-target-sync'
function syncBase(): Record<number, number> {
  try {
    return JSON.parse(sessionStorage.getItem(SYNC_KEY) ?? '{}') as Record<number, number>
  } catch {
    return {}
  }
}
function saveSyncBase(id: number, count: number) {
  try {
    sessionStorage.setItem(SYNC_KEY, JSON.stringify({ ...syncBase(), [id]: count }))
  } catch {
    // 저장하지 못해도 이번 결과는 돌려준다
  }
}
const enrolledFor = (cohortName: string | null) =>
  cohortName ? enrolledCount(cohorts.find((c) => c.name === cohortName)?.id ?? -1) : cohorts.reduce((n, c) => n + enrolledCount(c.id), 0)

export function syncTargets(id: number) {
  const row = rows().find((r) => r.id === id)
  if (!row) return { error: 'NOT_FOUND' as const }
  if (row.status !== 'IN_PROGRESS') return { error: 'NOT_IN_PROGRESS' as const }
  const now = enrolledFor(row.cohortName)
  const base = syncBase()[id] ?? Math.min(row.targetCount, now)
  const addedCount = Math.max(0, now - base)
  saveSyncBase(id, Math.max(base, now))
  const targetCount = row.targetCount + addedCount
  if (addedCount > 0) patch(id, { row: { targetCount } })
  return { id, addedCount, targetCount }
}

// 담당자가 직접 마감(백엔드 #131). 이미 마감이면 그대로
export function closeRequest(id: number) {
  const row = rows().find((r) => r.id === id)
  if (!row || row.status === 'DRAFT') return { error: 'NOT_FOUND' as const }
  if (row.status !== 'CLOSED') patch(id, { row: { status: 'CLOSED' } })
  return { requestId: id, status: 'CLOSED' as const }
}

export function publishRequest(id: number) {
  const row = rows().find((r) => r.id === id)
  if (!row) return { error: 'NOT_FOUND' as const }
  if (row.status !== 'DRAFT') return { error: 'INVALID_STATE_TRANSITION' as const }
  // 서버처럼 재학생만 대상
  const targetCount = enrolledFor(row.cohortName)
  if (targetCount === 0) return { error: 'NO_TARGETS' as const }
  saveSyncBase(id, targetCount)
  const publishedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
  patch(id, { row: { status: 'IN_PROGRESS', targetCount, publishedAt } })
  return { status: 'IN_PROGRESS' as const, targetCount, publishedAt }
}

// ── 작성 중 요청 열기·고치기 목업 ──

type Edit = { row: Partial<MockRow>; body?: CreateRequestBody }
const EDITS = 'kt-dtalent:mock-request-edits'

function edits(): Record<number, Edit> {
  try {
    return JSON.parse(sessionStorage.getItem(EDITS) ?? '{}') as Record<number, Edit>
  } catch {
    return {}
  }
}

function patch(id: number, e: Edit) {
  const all = edits()
  const prev = all[id] ?? { row: {} }
  all[id] = { row: { ...prev.row, ...e.row }, body: e.body ?? prev.body }
  try {
    sessionStorage.setItem(EDITS, JSON.stringify(all))
  } catch {
    // 저장소를 못 쓰면 이번 화면에서만
  }
}

export function requestDetail(id: number) {
  const row = rows().find((r) => r.id === id)
  if (!row) return null
  // 고친 적이 없으면 목록 행에서 만들어 낸다
  const body: CreateRequestBody = edits()[id]?.body ??
    bodies()[id] ?? {
      programId: 1,
      cohortId: cohorts.find((c) => c.name === row.cohortName)?.id ?? null,
      templateId: templates.find((t) => t.code === row.templateCode)?.id ?? 0,
      title: row.title,
      description: null,
      // 대상 학년도·학기는 제목("2027학년도 1학기 ...")에서 읽는다. 못 읽으면 2026학년도 2학기
      academicYear: Number(/(\d{4})학년도/.exec(row.title)?.[1]) || 2026,
      semester: (/(\d)학기/.exec(row.title)?.[1] as '1' | '2' | undefined) ?? '2',
      closesAt: row.closesAt,
      completionMessage: null,
    }
  return { id, status: row.status, ...body, templateId: body.templateId || null }
}

export function updateRequest(id: number, body: CreateRequestBody) {
  const row = rows().find((r) => r.id === id)
  if (!row) return { error: 'NOT_FOUND' as const }
  if (row.status !== 'DRAFT') return { error: 'INVALID_STATE_TRANSITION' as const }
  patch(id, {
    row: {
      title: body.title,
      templateCode: templates.find((t) => t.id === body.templateId)?.code ?? null,
      cohortName: cohorts.find((c) => c.id === body.cohortId)?.name ?? null,
      closesAt: body.closesAt,
    },
    body,
  })
  return { id, status: row.status }
}
