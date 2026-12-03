import { delay, http, HttpResponse } from 'msw'
import type { CreateRequestBody } from '../api/manager'
import { scholarStatuses, type ScholarBulkCreate, type ScholarCreate, type ScholarUpdate, type StatusChange } from '../api/scholars'
import type { Answers } from '../api/submissions'
import { addFile, canChangeFile, fieldOf, fileOwner, getForm, now, removeFile, requestOfSubmission, saveDraft, submissionHistory, submit, taskList } from './db'
import {
  cohorts,
  createCohort,
  createRequest,
  closeRequest,
  publishRequest,
  syncTargets,
  requestDetail,
  requestList,
  templates,
  updateRequest,
} from './manager'
import { fail, ok } from './respond'
import { changeScholarStatus, createScholar, createScholarsBulk, enrolledCount, exportScholarsCsv, scholarDetail, scholarList, updateScholar } from './scholars'
import { searchSchools } from './schools'
import { getSender, noticeStatus, sendNotices, setSender } from './loginNotices'
import type { Sender } from '../api/loginNotices'
import { exportCsv, managerDashboard, review, submissionDetail, submissionList } from './review'

const BASE = '/v1'

const ME = {
  SCHOLAR: {
    id: 101,
    name: '홍길동',
    email: 'hong@kt.com',
    role: 'SCHOLAR',
    cohort: { id: 6, name: '2026년 선발' },
    university: '한양대학교',
    accessiblePrograms: null,
  },
  MANAGER: {
    id: 7,
    name: '정지은',
    email: 'admin@kt.com',
    role: 'MANAGER',
    cohort: null,
    university: null,
    accessiblePrograms: [{ id: 1, name: 'KT디지털인재장학' }],
  },
} as const

// 목업 계좌(장학생 한 명분). 저장소를 못 쓰는 브라우저에서는 새로고침하면 사라진다
type MockBank = { bankName: string; accountNumber: string; accountHolder: string }
const BANK = 'kt-dtalent:mock-bank-account'
let bankMemory: MockBank | null = null
// 저장소 쓰기에 실패했으면 그 뒤로는 메모리 값을 믿는다(저장소에 예전 값이 남아 있을 수 있다)
let bankWriteFailed = false
function loadBank(): MockBank | null {
  if (bankWriteFailed) return bankMemory
  try {
    const raw = localStorage.getItem(BANK)
    return raw ? (JSON.parse(raw) as MockBank) : bankMemory
  } catch {
    return bankMemory
  }
}
function saveBank(a: MockBank) {
  bankMemory = a
  try {
    localStorage.setItem(BANK, JSON.stringify(a))
    bankWriteFailed = false
  } catch {
    // 저장소를 못 쓰면 메모리에만 둔다
    bankWriteFailed = true
  }
}

// 목업 토큰에 역할을 담아 /me가 맞는 사람을 돌려주게 한다.
// 로그인만 실제 서버(VITE_LIVE_API=auth)일 때는 진짜 토큰(JWT)의 role 값을 읽는다.
const roleOf = (request: Request): 'MANAGER' | 'SCHOLAR' | null => {
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/, '')
  if (!token) return null
  if (token.startsWith('mock-')) return mockTokenRole(token)
  return jwtRole(token)
}

// 목업 토큰: mock-access-역할-만료시각(ms), mock-refresh-역할-번호. 백엔드처럼 액세스 30분, 리프레시는 한 번 쓰면 바뀐다
const ACCESS_MS = 30 * 60_000
const USED_REFRESH = 'kt-dtalent:mock-used-refresh'
const mockTokens = (role: 'MANAGER' | 'SCHOLAR') => ({
  accessToken: `mock-access-${role.toLowerCase()}-${Date.now() + ACCESS_MS}`,
  refreshToken: `mock-refresh-${role.toLowerCase()}-${Math.random().toString(36).slice(2)}`,
})
function mockTokenRole(token: string): 'MANAGER' | 'SCHOLAR' | null {
  const [, kind, role, exp] = token.split('-')
  if (kind !== 'access') return null
  // 예전 목업 토큰(만료 시각 없음)은 그대로 받는다
  if (exp && Number(exp) < Date.now()) return null
  return role === 'manager' ? 'MANAGER' : 'SCHOLAR'
}
function usedRefresh(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(USED_REFRESH) ?? '[]') as string[]
  } catch {
    return []
  }
}

function jwtRole(token: string): 'MANAGER' | 'SCHOLAR' | null {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const role = JSON.parse(atob(payload)).role
    return role === 'MANAGER' || role === 'SCHOLAR' ? role : null
  } catch {
    return null
  }
}

const unauthorized = (path: string) => fail(path, 401, 'UNAUTHORIZED', '인증 정보가 없거나 만료되었습니다')

// 상태 바꾸기 검사(한 명, 여러 명 공용). 백엔드와 같게 수료 연도는 수료일 때만, 중단 사유는 중단일 때만 받는다
function statusIssues(c: StatusChange) {
  return [
    !scholarStatuses.some((s) => s.value === c.status) && 'status',
    c.status === 'COMPLETED' ? !c.completedYear && 'completedYear' : c.completedYear != null && 'completedYear',
    c.status === 'WITHDRAWN' ? !c.withdrawalReason && 'withdrawalReason' : c.withdrawalReason != null && 'withdrawalReason',
    c.withdrawalReason === 'OTHER' && !c.withdrawalReasonDetail?.trim() && 'withdrawalReasonDetail',
  ]
}

// 목업 마감 연장: "요청:장학생" → 늘린 마감
const extended = new Map<string, string>()
function mockDeadline(requestId: number, scholarId: number) {
  const r = requestDetail(requestId)
  if (!r?.closesAt) return null
  return { requestId, scholarId, commonDueAt: r.closesAt, dueAt: extended.get(`${requestId}:${scholarId}`) ?? r.closesAt }
}

export const handlers = [
  // 백엔드처럼 토큰이 없거나 만료되면 어느 API든 먼저 401(담당자 전용 API의 403보다 앞선다). 로그인과 재발급은 빼고
  http.all(`${BASE}/*`, ({ request }) => {
    const path = new URL(request.url).pathname
    if (/\/v1\/auth\/(login|refresh|logout)$/.test(path)) return
    const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/, '')
    if (!token || (token.startsWith('mock-') && !mockTokenRole(token))) return unauthorized(path)
  }),
  // 로그인 안내 메일(백엔드 KT-60). /scholars/:id보다 먼저 둔다
  http.get(`${BASE}/scholars/login-notices/sender`, ({ request }) => {
    const path = '/v1/scholars/login-notices/sender'
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'ACCESS_DENIED', '담당자만 쓸 수 있습니다.')
    return ok(path, getSender())
  }),

  http.put(`${BASE}/scholars/login-notices/sender`, async ({ request }) => {
    const path = '/v1/scholars/login-notices/sender'
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'ACCESS_DENIED', '담당자만 쓸 수 있습니다.')
    const b = (await request.json()) as Partial<Sender>
    const bad = [!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.fromAddress ?? '') && 'fromAddress', !b.senderName?.trim() && 'senderName'].filter(Boolean)
    if (bad.length) return fail(path, 400, 'INVALID_REQUEST', '요청 값이 올바르지 않습니다.', bad)
    return ok(path, setSender({ fromAddress: b.fromAddress!.trim(), senderName: b.senderName!.trim() }))
  }),

  http.get(`${BASE}/scholars/login-notices`, ({ request }) => {
    const path = '/v1/scholars/login-notices'
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'ACCESS_DENIED', '담당자만 쓸 수 있습니다.')
    const ids = (new URL(request.url).searchParams.get('scholarIds') ?? '')
      .split(',')
      .map(Number)
      .filter((n) => n > 0)
    if (!ids.length || ids.length > 500) return fail(path, 400, 'INVALID_REQUEST', '요청 값이 올바르지 않습니다.')
    return ok(path, noticeStatus(ids))
  }),

  http.post(`${BASE}/scholars/login-notices`, async ({ request }) => {
    const path = '/v1/scholars/login-notices'
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'ACCESS_DENIED', '담당자만 쓸 수 있습니다.')
    const b = (await request.json()) as { scholarIds?: number[]; reissue?: boolean }
    const ids = b.scholarIds ?? []
    if (!ids.length || ids.length > 500 || new Set(ids).size !== ids.length)
      return fail(path, 400, 'INVALID_REQUEST', '요청 값이 올바르지 않습니다.', ['scholarIds'])
    await delay(400)
    const r = sendNotices(ids, !!b.reissue)
    if (r === 'MAIL_UNAVAILABLE') return fail(path, 503, 'MAIL_UNAVAILABLE', '메일 발송을 사용할 수 없습니다.')
    return ok(path, r, 202)
  }),

  http.post(`${BASE}/auth/login`, async ({ request }) => {
    const { email, password } = (await request.json()) as { email: string; password: string }
    // 목업: locked로 시작하면 5번 틀려 잠긴 계정(30분 뒤 풀림, 백엔드 #112)
    if (email.startsWith('locked'))
      return fail('/v1/auth/login', 423, 'ACCOUNT_LOCKED', '잠긴 계정입니다.', { lockedUntil: new Date(Date.now() + 30 * 60_000).toISOString() })
    if (password.length < 8) {
      return fail('/v1/auth/login', 401, 'LOGIN_FAILED', '이메일 또는 비밀번호가 올바르지 않습니다')
    }
    // 목업: admin 또는 newadmin으로 시작하면 담당자, new로 시작하면 임시 비밀번호로 처음 로그인한 계정
    const role = /^(new)?admin/.test(email) ? 'MANAGER' : 'SCHOLAR'
    // 목업: new로 시작하는 계정이 temp로 시작하는 임시 비밀번호로 들어오면 첫 로그인
    const first = email.startsWith('new') && password.startsWith('temp')
    return ok('/v1/auth/login', {
      ...mockTokens(role),
      role,
      name: ME[role].name,
      passwordChangeRequired: first,
    })
  }),

  // 토큰 재발급(백엔드 #108): 리프레시 토큰은 한 번만 쓸 수 있고 새 쌍을 준다
  http.post(`${BASE}/auth/refresh`, async ({ request }) => {
    const path = '/v1/auth/refresh'
    const { refreshToken } = (await request.json()) as { refreshToken: string }
    const [, kind, role] = (refreshToken ?? '').split('-')
    const used = usedRefresh()
    if (kind !== 'refresh' || used.includes(refreshToken))
      return fail(path, 401, 'INVALID_REFRESH_TOKEN', '만료되었거나 이미 사용된 토큰입니다. 다시 로그인해 주세요.')
    try {
      sessionStorage.setItem(USED_REFRESH, JSON.stringify([...used, refreshToken].slice(-50)))
    } catch {
      // 저장소를 못 쓰면 한 번 쓰기 검사만 건너뛴다
    }
    return ok(path, mockTokens(role === 'manager' ? 'MANAGER' : 'SCHOLAR'))
  }),

  http.post(`${BASE}/auth/logout`, () => ok('/v1/auth/logout', null)),

  http.get(`${BASE}/me`, ({ request }) => {
    const role = roleOf(request)
    if (!role) return unauthorized('/v1/me')
    return ok('/v1/me', ME[role])
  }),

  http.patch(`${BASE}/auth/password`, async ({ request }) => {
    const path = '/v1/auth/password'
    if (!roleOf(request)) return unauthorized(path)
    const { currentPassword, newPassword } = (await request.json()) as { currentPassword: string; newPassword: string }
    await delay(300)
    // 목업: 지금 비밀번호가 temp로 시작하지 않으면 틀린 것으로 본다
    if (newPassword.length < 8 || newPassword.length > 64) return fail(path, 400, 'INVALID_REQUEST', '요청 값이 올바르지 않습니다.')
    if (!currentPassword.startsWith('temp')) return fail(path, 400, 'PASSWORD_MISMATCH', '현재 비밀번호가 올바르지 않습니다.')
    if (newPassword === currentPassword) return fail(path, 400, 'SAME_AS_CURRENT', '기존 비밀번호와 동일합니다.')
    // 백엔드 #108: 이전 토큰은 끊기고 이 기기에서 쓸 새 쌍을 준다
    return ok(path, { passwordChangedAt: now(), ...mockTokens(roleOf(request)!) })
  }),

  // 장학금 받을 계좌(백엔드 #77). 목업은 이 브라우저에만 저장하고, 응답에는 뒤 4자리만 준다
  http.get(`${BASE}/me/bank-account`, ({ request }) => {
    const path = '/v1/me/bank-account'
    const role = roleOf(request)
    if (!role) return unauthorized(path)
    if (role !== 'SCHOLAR') return fail(path, 403, 'ACCESS_DENIED', '장학생만 쓸 수 있습니다.')
    const a = loadBank()
    return ok(path, a && { bankName: a.bankName, maskedAccountNumber: `****${a.accountNumber.slice(-4)}`, accountHolder: a.accountHolder })
  }),

  http.patch(`${BASE}/me/bank-account`, async ({ request }) => {
    const path = '/v1/me/bank-account'
    const role = roleOf(request)
    if (!role) return unauthorized(path)
    if (role !== 'SCHOLAR') return fail(path, 403, 'ACCESS_DENIED', '장학생만 쓸 수 있습니다.')
    const body = (await request.json()) as { bankName?: string; accountNumber?: string; accountHolder?: string }
    const number = (body.accountNumber ?? '').replace(/[ -]/g, '')
    const bad = [
      !body.bankName?.trim() && 'bankName',
      (!/^[0-9 -]+$/.test(body.accountNumber ?? '') || number.length < 5) && 'accountNumber',
      !body.accountHolder?.trim() && 'accountHolder',
    ].filter(Boolean)
    if (bad.length) return fail(path, 400, 'INVALID_REQUEST', '요청 값이 올바르지 않습니다.', bad)
    await delay(300)
    saveBank({ bankName: body.bankName!.trim(), accountNumber: number, accountHolder: body.accountHolder!.trim() })
    return ok(path, { updatedAt: now() })
  }),

  http.get(`${BASE}/me/tasks`, ({ request }) => {
    if (!roleOf(request)) return unauthorized('/v1/me/tasks')
    // 백엔드 필터: TODO(미제출·작성 중·보완 필요) / ALL
    const filter = new URL(request.url).searchParams.get('status') ?? 'TODO'
    const todo = (s: string) => s === 'NOT_SUBMITTED' || s === 'DRAFT' || s === 'REVISION_REQUIRED'
    const items = taskList()
      .filter((t) => filter === 'ALL' || todo(t.status))
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
    return ok('/v1/me/tasks', { items })
  }),

  http.get(`${BASE}/me/submissions`, ({ request }) => {
    if (!roleOf(request)) return unauthorized('/v1/me/submissions')
    const items = submissionHistory()
    return ok('/v1/me/submissions', { items, page: 1, pageSize: 100, total: items.length })
  }),

  http.get(`${BASE}/me/submissions/:requestId`, ({ params, request }) => {
    const path = `/v1/me/submissions/${params.requestId}`
    if (!roleOf(request)) return unauthorized(path)
    const form = getForm(Number(params.requestId))
    // 서버처럼 올리다 멈춘 파일(PENDING)도 함께 준다
    return form
      ? ok(path, { ...form, files: [...form.files, ...pendingFilesOf(Number(params.requestId))] })
      : fail(path, 404, 'REQUEST_NOT_FOUND', '요청을 찾을 수 없거나 아직 공개되지 않았습니다.')
  }),

  http.put(`${BASE}/me/submissions/:requestId/draft`, async ({ params, request }) => {
    const id = Number(params.requestId)
    const path = `/v1/me/submissions/${id}/draft`
    if (!roleOf(request)) return unauthorized(path)
    const form = getForm(id)
    if (!form) return fail(path, 404, 'REQUEST_NOT_FOUND', '요청을 찾을 수 없습니다')
    const body = (await request.json()) as { answers: Answers; version: number }
    const status = form.submission?.status ?? 'NOT_SUBMITTED'
    // 마감된 요청은 보완 요청을 받은 제출만 저장할 수 있다(백엔드 #131)
    if ((form.request.status === 'CLOSED' && status !== 'REVISION_REQUIRED') || ['SUBMITTED', 'RESUBMITTED', 'CONFIRMED'].includes(status)) {
      return fail(path, 422, 'SUBMISSION_LOCKED', '이미 제출했거나 마감된 요청입니다')
    }
    if (body.version !== (form.submission?.version ?? 0)) {
      return fail(path, 409, 'VERSION_CONFLICT', '다른 탭에서 수정되었습니다')
    }
    const saved = saveDraft(id, body.answers)
    return ok(path, { submissionId: saved.id, status: saved.status, savedAt: now(), version: saved.version })
  }),

  // 파일 1단계: 업로드 주소 발급. 진짜 S3 대신 목업 주소(/mock-s3/{fileId})를 준다.
  http.post(`${BASE}/submissions/:submissionId/files/presign`, async ({ params, request }) => {
    const sid = Number(params.submissionId)
    const path = `/v1/submissions/${sid}/files/presign`
    if (!roleOf(request)) return unauthorized(path)
    const requestId = requestOfSubmission(sid)
    if (!requestId) return fail(path, 404, 'RESOURCE_NOT_FOUND', '제출을 찾을 수 없습니다')
    const body = (await request.json()) as {
      fieldKey: string
      fileName: string
      contentType: string
      size: number
    }
    const rule = fieldOf(requestId, body.fieldKey)?.validation
    const raw = body.fileName.split('.').pop()?.toLowerCase() ?? ''
    const ext = raw === 'jpeg' ? 'jpg' : raw
    if (rule?.allowedExtensions && !rule.allowedExtensions.includes(ext)) return fail(path, 400, 'INVALID_EXTENSION', '허용되지 않은 파일 형식입니다')
    if (rule?.maxSizeMb && body.size > rule.maxSizeMb * 1024 * 1024) return fail(path, 413, 'FILE_TOO_LARGE', '허용 용량을 초과했습니다')
    // 서버처럼 올리는 중(PENDING)인 파일도 개수에 센다
    const pendingCount = [...pendingUploads.values()].filter((u) => u.requestId === requestId && u.fieldKey === body.fieldKey).length
    const uploadedCount = (getForm(requestId)?.files ?? []).filter((f) => f.fieldKey === body.fieldKey).length
    if (pendingCount + uploadedCount >= (rule?.maxFiles ?? 1)) return fail(path, 400, 'FILE_COUNT_EXCEEDED', '첨부 가능한 파일 개수를 초과했습니다.')
    const fileId = 9000 + Math.floor(Math.random() * 100000)
    pendingUploads.set(fileId, {
      requestId,
      fieldKey: body.fieldKey,
      originalName: body.fileName,
      size: body.size,
    })
    return ok(path, {
      fileId,
      uploadUrl: `${location.origin}/mock-s3/${fileId}`,
      expiresAt: now(),
    })
  }),

  // 파일 2단계: 저장소에 직접 올리기(목업). 진행률이 보이게 조금 늦춘다.
  http.put('*/mock-s3/:fileId', async () => {
    await delay(900)
    return new HttpResponse(null, { status: 200 })
  }),

  // 파일 3단계: 업로드 완료 처리
  // 문서 분석(백엔드 #94 #101): 목업은 분석하지 않고 완료 응답만 준다. 검토 화면 비교는 review.ts가 따로 만든다
  http.post(`${BASE}/submissions/:submissionId/files/:fileId/analysis`, async ({ params, request }) => {
    const path = `/v1/submissions/${params.submissionId}/files/${params.fileId}/analysis`
    if (!roleOf(request)) return unauthorized(path)
    await delay(800)
    return ok(path, {
      id: Date.now(),
      submissionId: Number(params.submissionId),
      fileId: Number(params.fileId),
      attemptNumber: 1,
      status: 'COMPLETED',
      overallResult: 'MATCH',
      comparisons: [],
      failureReason: null,
      outdated: false,
      requestedAt: now(),
      completedAt: now(),
    })
  }),

  http.post(`${BASE}/submissions/:submissionId/files/:fileId/complete`, ({ params, request }) => {
    const fileId = Number(params.fileId)
    const path = `/v1/submissions/${params.submissionId}/files/${fileId}/complete`
    if (!roleOf(request)) return unauthorized(path)
    const p = pendingUploads.get(fileId)
    if (!p) return fail(path, 400, 'UPLOAD_NOT_FOUND', 'S3에 파일이 존재하지 않습니다')
    pendingUploads.delete(fileId)
    if (!canChangeFile(p.requestId, p.fieldKey)) return fail(path, 422, 'FILE_LOCKED', '확인 중이거나 보완 요청되지 않은 항목의 파일은 바꿀 수 없습니다')
    addFile(p.requestId, {
      id: fileId,
      fieldKey: p.fieldKey,
      originalName: p.originalName,
      uploadStatus: 'UPLOADED',
    })
    return ok(path, { fileId, uploadStatus: 'UPLOADED', sizeBytes: p.size })
  }),

  http.delete(`${BASE}/files/:fileId`, ({ params, request }) => {
    const path = `/v1/files/${params.fileId}`
    if (!roleOf(request)) return unauthorized(path)
    // 올리다 실패한 파일(PENDING)은 자리만 지운다
    if (pendingUploads.delete(Number(params.fileId))) return ok(path, null)
    const owner = fileOwner(Number(params.fileId))
    if (!owner) return fail(path, 404, 'RESOURCE_NOT_FOUND', '파일을 찾을 수 없습니다')
    if (!canChangeFile(owner.requestId, owner.fieldKey))
      return fail(path, 422, 'FILE_LOCKED', '확인 중이거나 보완 요청되지 않은 항목의 파일은 삭제할 수 없습니다')
    return removeFile(Number(params.fileId)) ? ok(path, null) : fail(path, 404, 'RESOURCE_NOT_FOUND', '파일을 찾을 수 없습니다')
  }),

  // 제출 / 보완 후 다시 제출
  ...(['submit', 'resubmit'] as const).map((kind) =>
    http.post(`${BASE}/me/submissions/:requestId/${kind}`, async ({ params, request }) => {
      const id = Number(params.requestId)
      const path = `/v1/me/submissions/${id}/${kind}`
      if (!roleOf(request)) return unauthorized(path)
      const form = getForm(id)
      if (!form) return fail(path, 404, 'REQUEST_NOT_FOUND', '요청을 찾을 수 없습니다')
      const status = form.submission?.status ?? 'NOT_SUBMITTED'
      if (kind === 'resubmit' && status !== 'REVISION_REQUIRED') return fail(path, 422, 'NOT_IN_REVISION', '보완 요청 상태가 아닙니다')
      if (kind === 'submit' && (form.request.status === 'CLOSED' || ['SUBMITTED', 'RESUBMITTED', 'CONFIRMED', 'REVISION_REQUIRED'].includes(status))) {
        return fail(path, 422, 'SUBMISSION_LOCKED', '이미 제출했거나 마감된 요청입니다')
      }
      const body = (await request.json()) as {
        answers: Answers
        version: number
      }
      if (body.version !== (form.submission?.version ?? 0)) return fail(path, 409, 'VERSION_CONFLICT', '제출 상태가 변경되었습니다')
      if (kind === 'resubmit' && Object.keys(body.answers).some((k) => !form.revision?.fieldKeys.includes(k))) {
        return fail(path, 400, 'FIELD_NOT_EDITABLE', '보완 요청되지 않은 항목은 수정할 수 없습니다')
      }
      // 서버처럼 올리다 멈춘 파일이 있으면 그 항목 오류로 거절한다
      const stalled = pendingFilesOf(id)
      if (stalled.length)
        return fail(path, 400, 'VALIDATION_ERROR', '입력값을 확인해주세요.', {
          fieldErrors: [...new Set(stalled.map((f) => f.fieldKey))].map((key) => ({ key, message: '업로드를 완료하거나 진행 중 파일을 삭제하세요.' })),
        })
      const result = submit(id, body.answers, kind === 'resubmit')
      if ('fieldErrors' in result)
        return fail(path, 400, 'VALIDATION_ERROR', '입력값을 확인해주세요.', {
          fieldErrors: result.fieldErrors,
        })
      const at = now()
      return ok(
        path,
        kind === 'submit'
          ? {
              submissionId: result.saved.id,
              status: 'SUBMITTED',
              submittedAt: at,
              completionMessage: '제출이 완료되었습니다. 확인 후 안내드리겠습니다.',
            }
          : {
              submissionId: result.saved.id,
              status: 'RESUBMITTED',
              resubmittedAt: at,
              version: result.saved.version,
            },
      )
    }),
  ),

  // 담당자: 대시보드, 요청 목록
  http.get(`${BASE}/dashboard/manager`, ({ request }) => {
    const path = '/v1/dashboard/manager'
    const role = roleOf(request)
    if (!role) return unauthorized(path)
    if (role !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    return ok(path, managerDashboard())
  }),

  http.get(`${BASE}/requests`, async ({ request }) => {
    const path = '/v1/requests'
    const role = roleOf(request)
    if (!role) return unauthorized(path)
    if (role !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '접근 권한이 없는 프로그램입니다')
    await delay(250)
    const q = new URL(request.url).searchParams
    const list = requestList(q.get('status'), Number(q.get('page') ?? 1), Number(q.get('page_size') ?? 20), q.get('sort'))
    // 목업 행의 숫자를 제출 현황과 맞춘다(보완 요청, 확인 완료를 처리하면 목록에도 반영)
    const items = list.items.map((r) => {
      const s = submissionList(r.id, null, '', 1, 1)?.summary
      return s ? { ...r, waitingCount: s.submitted, revisionCount: s.revisionRequired } : { ...r, waitingCount: 0 }
    })
    return ok(path, { ...list, items })
  }),

  // 담당자: 요청별 제출 현황, 내보내기, 제출 상세, 확인 완료·보완 요청
  // 장학생별 마감 연장(백엔드 #78). 목업은 이 브라우저 메모리에만 둔다
  http.get(`${BASE}/requests/:requestId/targets/:scholarId/deadline`, ({ params, request }) => {
    const path = `/v1/requests/${params.requestId}/targets/${params.scholarId}/deadline`
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'ACCESS_DENIED', '담당자만 쓸 수 있습니다.')
    const d = mockDeadline(Number(params.requestId), Number(params.scholarId))
    return d ? ok(path, d) : fail(path, 404, 'RESOURCE_NOT_FOUND', '대상을 찾을 수 없습니다.')
  }),

  http.patch(`${BASE}/requests/:requestId/targets/:scholarId/deadline`, async ({ params, request }) => {
    const path = `/v1/requests/${params.requestId}/targets/${params.scholarId}/deadline`
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'ACCESS_DENIED', '담당자만 쓸 수 있습니다.')
    const requestId = Number(params.requestId)
    const scholarId = Number(params.scholarId)
    const d = mockDeadline(requestId, scholarId)
    if (!d) return fail(path, 404, 'RESOURCE_NOT_FOUND', '대상을 찾을 수 없습니다.')
    if (requestDetail(requestId)?.status !== 'IN_PROGRESS') return fail(path, 422, 'SUBMISSION_LOCKED', '수정할 수 없는 제출입니다.')
    const { dueAt } = (await request.json()) as { dueAt?: string }
    const at = dueAt ? Date.parse(dueAt) : NaN
    if (!(at > Date.now()) || !(at > Date.parse(d.dueAt))) return fail(path, 400, 'INVALID_REQUEST', '현재 유효 마감일보다 뒤인 미래 시각을 입력해 주세요.')
    await delay(300)
    extended.set(`${requestId}:${scholarId}`, dueAt!)
    return ok(path, mockDeadline(requestId, scholarId))
  }),

  http.get(`${BASE}/requests/:requestId/submissions`, async ({ params, request }) => {
    const path = `/v1/requests/${params.requestId}/submissions`
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '접근 권한이 없는 요청입니다')
    await delay(200)
    const q = new URL(request.url).searchParams
    const data = submissionList(
      Number(params.requestId),
      q.get('status'),
      q.get('keyword') ?? '',
      Number(q.get('page') ?? 1),
      Number(q.get('page_size') ?? 20),
      q.get('sort'),
    )
    return data ? ok(path, data) : fail(path, 404, 'REQUEST_NOT_FOUND', '요청을 찾을 수 없습니다')
  }),

  http.get(`${BASE}/requests/:requestId/export`, ({ params, request }) => {
    const path = `/v1/requests/${params.requestId}/export`
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '접근 권한이 없는 요청입니다')
    const q = new URL(request.url).searchParams
    const list = (k: string) => (q.get(k) ?? '').split(',').filter(Boolean)
    const csv = exportCsv(Number(params.requestId), list('status'), list('columns'))
    if (!csv) return fail(path, 404, 'REQUEST_NOT_FOUND', '요청을 찾을 수 없습니다')
    return new HttpResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="request_${params.requestId}.csv"; filename*=UTF-8''${encodeURIComponent(`제출현황_${params.requestId}.csv`)}`,
      },
    })
  }),

  // 원본 보기 주소. 실제로는 S3 임시 주소가 온다(백엔드 API 없음, 경로 확인 필요). 목업은 샘플 성적증명서를 돌려준다
  http.get(`${BASE}/submissions/:submissionId/files/:fileId/url`, async ({ params, request }) => {
    const path = `/v1/submissions/${params.submissionId}/files/${params.fileId}/url`
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    const file = submissionDetail(Number(params.submissionId))?.files.find((f) => f.id === Number(params.fileId))
    if (!file) return fail(path, 404, 'FILE_NOT_FOUND', '파일을 찾을 수 없습니다')
    await delay(200)
    const ext = file.contentType === 'application/pdf' ? 'pdf' : 'png'
    const url = new URL(`${import.meta.env.BASE_URL}mock/transcript-sample.${ext}`, location.origin).href
    return ok(path, { url, expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString() })
  }),

  http.get(`${BASE}/submissions/:submissionId`, async ({ params, request }) => {
    const path = `/v1/submissions/${params.submissionId}`
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '접근 권한이 없는 제출입니다')
    await delay(200)
    const d = submissionDetail(Number(params.submissionId))
    return d ? ok(path, d) : fail(path, 404, 'SUBMISSION_NOT_FOUND', '제출을 찾을 수 없습니다')
  }),

  ...(['confirm', 'revision'] as const).map((action) =>
    http.post(`${BASE}/submissions/:submissionId/${action}`, async ({ params, request }) => {
      const path = `/v1/submissions/${params.submissionId}/${action}`
      if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '접근 권한이 없는 제출입니다')
      const body = (await request.json()) as { version: number; fieldKeys?: string[]; reason?: string; dueAt?: string | null }
      if (action === 'revision' && (!body.fieldKeys?.length || !body.reason?.trim())) {
        return fail(
          path,
          400,
          'INVALID_REQUEST',
          '입력값을 확인해주세요.',
          [!body.fieldKeys?.length && 'fieldKeys', !body.reason?.trim() && 'reason'].filter(Boolean),
        )
      }
      // 보완 기한은 장학생 재제출 마감이 된다. 마감이 지났으면 꼭 있어야 한다(백엔드 #103)
      const sd = action === 'revision' ? submissionDetail(Number(params.submissionId)) : null
      if (sd) {
        const due = mockDeadline(sd.requestId, sd.scholar.id)
        const at = body.dueAt ? Date.parse(body.dueAt) : null
        const passed = due !== null && Date.parse(due.dueAt) <= Date.now()
        if ((passed && at === null) || (at !== null && at <= Date.now())) return fail(path, 400, 'INVALID_REQUEST', '입력값을 확인해주세요.', ['dueAt'])
      }
      await delay(300)
      const r = review(Number(params.submissionId), action, body)
      if ('error' in r) {
        if (r.error === 'NOT_FOUND') return fail(path, 404, 'SUBMISSION_NOT_FOUND', '제출을 찾을 수 없습니다')
        if (r.error === 'VERSION_CONFLICT') return fail(path, 409, 'VERSION_CONFLICT', '제출 내용이 변경되었습니다')
        return fail(path, 422, 'INVALID_STATE_TRANSITION', '검토 대기 상태에서만 처리할 수 있습니다')
      }
      // 처리가 끝난 뒤에만 장학생 마감을 늘린다(지금 마감보다 늦을 때만)
      if (sd && body.dueAt) {
        const due = mockDeadline(sd.requestId, sd.scholar.id)
        if (due && Date.parse(body.dueAt) > Date.parse(due.dueAt)) extended.set(`${sd.requestId}:${sd.scholar.id}`, body.dueAt)
      }
      return ok(path, r)
    }),
  ),

  // 요청 만들기: 템플릿, 기수, 만들기, 공개
  http.get(`${BASE}/request-templates`, ({ request }) => {
    const path = '/v1/request-templates'
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    return ok(path, { items: templates })
  }),

  // 기수 만들기(백엔드에 아직 없음, 11/15 요청)
  http.post(`${BASE}/programs/:programId/cohorts`, async ({ params, request }) => {
    const path = `/v1/programs/${params.programId}/cohorts`
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    const name = String(((await request.json()) as { name?: string }).name ?? '').trim()
    if (!name || name.length > 50) return fail(path, 400, 'INVALID_REQUEST', '입력값을 확인해주세요.', ['name'])
    await delay(300)
    const r = createCohort(name)
    return 'error' in r ? fail(path, 409, 'DUPLICATE_COHORT', '이미 있는 기수 이름입니다.') : ok(path, r)
  }),

  http.get(`${BASE}/programs/:programId/cohorts`, ({ params, request }) => {
    const path = `/v1/programs/${params.programId}/cohorts`
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    if (Number(params.programId) !== 1) return fail(path, 404, 'PROGRAM_NOT_FOUND', '프로그램을 찾을 수 없습니다.')
    return ok(path, { items: cohorts.map((c) => ({ ...c, enrolledScholarCount: enrolledCount(c.id) })) })
  }),

  http.post(`${BASE}/requests`, async ({ request }) => {
    const path = '/v1/requests'
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    const body = (await request.json()) as CreateRequestBody
    const bad = [!body.title?.trim() && 'title', !body.templateId && 'templateId', !body.closesAt && 'closesAt'].filter(Boolean)
    if (bad.length) return fail(path, 400, 'INVALID_REQUEST', '입력값을 확인해주세요.', bad)
    await delay(300)
    return ok(path, createRequest(body))
  }),

  http.get(`${BASE}/requests/:requestId`, async ({ params, request }) => {
    const path = `/v1/requests/${params.requestId}`
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    await delay(250)
    const d = requestDetail(Number(params.requestId))
    return d ? ok(path, d) : fail(path, 404, 'REQUEST_NOT_FOUND', '요청을 찾을 수 없습니다')
  }),

  http.patch(`${BASE}/requests/:requestId`, async ({ params, request }) => {
    const path = `/v1/requests/${params.requestId}`
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    const body = (await request.json()) as CreateRequestBody
    const bad = [!body.title?.trim() && 'title', !body.templateId && 'templateId', !body.closesAt && 'closesAt'].filter(Boolean)
    if (bad.length) return fail(path, 400, 'INVALID_REQUEST', '입력값을 확인해주세요.', bad)
    await delay(300)
    const r = updateRequest(Number(params.requestId), body)
    if ('error' in r) {
      return r.error === 'NOT_FOUND'
        ? fail(path, 404, 'REQUEST_NOT_FOUND', '요청을 찾을 수 없습니다')
        : fail(path, 422, 'INVALID_STATE_TRANSITION', '작성 중인 요청만 고칠 수 있습니다')
    }
    return ok(path, r)
  }),

  http.post(`${BASE}/requests/:requestId/targets/sync`, async ({ params, request }) => {
    const id = Number(params.requestId)
    const path = `/v1/requests/${id}/targets/sync`
    const role = roleOf(request)
    if (!role) return unauthorized(path)
    if (role !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    await delay(300)
    const result = syncTargets(id)
    if ('error' in result) {
      return result.error === 'NOT_FOUND'
        ? fail(path, 404, 'REQUEST_NOT_FOUND', '요청을 찾을 수 없습니다')
        : fail(path, 409, 'REQUEST_NOT_IN_PROGRESS', '진행 중인 요청에만 대상 장학생을 추가할 수 있습니다.')
    }
    return ok(path, result)
  }),

  http.post(`${BASE}/requests/:requestId/close`, async ({ params, request }) => {
    const id = Number(params.requestId)
    const path = `/v1/requests/${id}/close`
    const role = roleOf(request)
    if (!role) return unauthorized(path)
    if (role !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    await delay(300)
    const result = closeRequest(id)
    if ('error' in result) return fail(path, 404, 'REQUEST_NOT_FOUND', '요청을 찾을 수 없습니다')
    return ok(path, result)
  }),

  http.post(`${BASE}/requests/:requestId/publish`, async ({ params, request }) => {
    const path = `/v1/requests/${params.requestId}/publish`
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    await delay(300)
    const result = publishRequest(Number(params.requestId))
    if ('error' in result) {
      if (result.error === 'NO_TARGETS') return fail(path, 409, 'REQUEST_NOT_PUBLISHABLE', '요청을 공개할 수 없습니다.', ['targets'])
      return result.error === 'NOT_FOUND'
        ? fail(path, 404, 'REQUEST_NOT_FOUND', '요청을 찾을 수 없습니다')
        : fail(path, 422, 'INVALID_STATE_TRANSITION', '작성 중인 요청만 공개할 수 있습니다')
    }
    return ok(path, result)
  }),

  // 담당자: 장학생 명단·상세·수정·등록, 기수 목록
  // 학교 검색(백엔드에 아직 없음, 11/15 요청)
  http.get(`${BASE}/schools`, async ({ request }) => {
    const path = '/v1/schools'
    if (!roleOf(request)) return unauthorized(path)
    await delay(150)
    const q = new URL(request.url).searchParams
    return ok(path, searchSchools(q.get('keyword') ?? '', Number(q.get('size') ?? 8)))
  }),

  http.get(`${BASE}/scholars`, async ({ request }) => {
    const path = '/v1/scholars'
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    await delay(200)
    return ok(path, scholarList(new URL(request.url).searchParams))
  }),

  // 여러 명 상태 바꾸기, 명단 내보내기: 프론트 제안 모양(확인 필요). :scholarId보다 먼저 둬야 잡힌다
  http.patch(`${BASE}/scholars/status`, async ({ request }) => {
    const path = '/v1/scholars/status'
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    const { scholarIds, ...change } = (await request.json()) as StatusChange & { scholarIds: number[] }
    const bad = [!scholarIds?.length && 'scholarIds', ...statusIssues(change)].filter(Boolean)
    if (bad.length) return fail(path, 400, 'INVALID_REQUEST', '요청 값이 올바르지 않습니다.', bad)
    await delay(300)
    const updated = scholarIds.filter((id) => changeScholarStatus(id, change)).length
    return ok(path, { updated })
  }),

  http.get(`${BASE}/scholars/export`, ({ request }) => {
    const path = '/v1/scholars/export'
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    const q = new URL(request.url).searchParams
    const list = (k: string) => (q.get(k) ?? '').split(',').filter(Boolean)
    const csv = exportScholarsCsv(list('status'), Number(q.get('cohortId')) || null, list('columns'))
    return new HttpResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="scholars.csv"; filename*=UTF-8''${encodeURIComponent('장학생명단.csv')}`,
      },
    })
  }),

  http.get(`${BASE}/scholars/:scholarId`, ({ params, request }) => {
    const path = `/v1/scholars/${params.scholarId}`
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    const d = scholarDetail(Number(params.scholarId))
    return d ? ok(path, d) : fail(path, 404, 'SCHOLAR_NOT_FOUND', '장학생을 찾을 수 없습니다.')
  }),

  http.patch(`${BASE}/scholars/:scholarId`, async ({ params, request }) => {
    const path = `/v1/scholars/${params.scholarId}`
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    const body = (await request.json()) as ScholarUpdate
    if (!Object.keys(body).length) return fail(path, 400, 'INVALID_REQUEST', '수정할 필드의 문자열 값을 전달해야 합니다.')
    await delay(250)
    const r = updateScholar(Number(params.scholarId), body)
    return r ? ok(path, r) : fail(path, 404, 'SCHOLAR_NOT_FOUND', '장학생을 찾을 수 없습니다.')
  }),

  // 프론트 제안 모양(백엔드에 아직 없음, 확인 필요)
  http.patch(`${BASE}/scholars/:scholarId/status`, async ({ params, request }) => {
    const path = `/v1/scholars/${params.scholarId}/status`
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    const body = (await request.json()) as StatusChange
    const bad = statusIssues(body).filter(Boolean)
    if (bad.length) return fail(path, 400, 'INVALID_REQUEST', '요청 값이 올바르지 않습니다.', bad)
    await delay(250)
    const r = changeScholarStatus(Number(params.scholarId), body)
    return r ? ok(path, r) : fail(path, 404, 'SCHOLAR_NOT_FOUND', '장학생을 찾을 수 없습니다.')
  }),

  // 일괄 등록(백엔드에 아직 없음, 11/15 요청)
  http.post(`${BASE}/scholars/bulk`, async ({ request }) => {
    const path = '/v1/scholars/bulk'
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    const body = (await request.json()) as ScholarBulkCreate
    if (!body.cohortId || !Array.isArray(body.scholars) || body.scholars.length === 0) return fail(path, 400, 'INVALID_REQUEST', '입력값을 확인해주세요.')
    await delay(600)
    const r = createScholarsBulk(body.cohortId, body.scholars)
    if ('error' in r)
      return r.error === 'DUPLICATE_EMAIL'
        ? fail(path, 409, 'DUPLICATE_EMAIL', '이미 등록된 이메일이 있습니다.', r.emails)
        : fail(path, 404, 'COHORT_NOT_FOUND', '기수를 찾을 수 없습니다.')
    return ok(path, r)
  }),

  http.post(`${BASE}/scholars`, async ({ request }) => {
    const path = '/v1/scholars'
    if (roleOf(request) !== 'MANAGER') return fail(path, 403, 'FORBIDDEN', '담당자 권한이 필요합니다')
    const body = (await request.json()) as ScholarCreate
    const bad = [
      !body.cohortId && 'cohortId',
      !body.name?.trim() && 'name',
      !/^[^@\s]+@[^@\s]+$/.test(body.email ?? '') && 'email',
      !body.university?.trim() && 'university',
    ].filter(Boolean)
    if (bad.length) return fail(path, 400, 'INVALID_REQUEST', '입력값을 확인해주세요.', bad)
    await delay(300)
    const r = createScholar(body)
    if ('error' in r)
      return r.error === 'DUPLICATE_EMAIL'
        ? fail(path, 409, 'DUPLICATE_EMAIL', '이미 등록된 이메일입니다.')
        : fail(path, 404, 'COHORT_NOT_FOUND', '기수를 찾을 수 없습니다.')
    return ok(path, r)
  }),
]

// 발급만 하고 아직 완료 처리 안 된 파일(서버의 PENDING 행 역할).
// 서버처럼 새로고침해도 남도록 sessionStorage에 둔다
type PendingUpload = { requestId: number; fieldKey: string; originalName: string; size: number }
const PENDING_KEY = 'kt-dtalent:mock-pending-files'
const pendingUploads = {
  all(): Map<number, PendingUpload> {
    try {
      return new Map(JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? '[]') as [number, PendingUpload][])
    } catch {
      return new Map()
    }
  },
  save(m: Map<number, PendingUpload>) {
    try {
      sessionStorage.setItem(PENDING_KEY, JSON.stringify([...m]))
    } catch {
      // 저장소를 못 쓰면 이번 화면에서만 기억한다
    }
  },
  get(id: number) {
    return this.all().get(id)
  },
  set(id: number, v: PendingUpload) {
    const m = this.all()
    m.set(id, v)
    this.save(m)
  },
  delete(id: number) {
    const m = this.all()
    const had = m.delete(id)
    this.save(m)
    return had
  },
  values() {
    return this.all().values()
  },
}
// 그 요청의 올리다 멈춘 파일(서버 제출 폼 응답의 uploadStatus PENDING)
const pendingFilesOf = (requestId: number) =>
  [...pendingUploads.all()]
    .filter(([, u]) => u.requestId === requestId)
    .map(([id, u]) => ({ id, fieldKey: u.fieldKey, originalName: u.originalName, uploadStatus: 'PENDING' as const }))
