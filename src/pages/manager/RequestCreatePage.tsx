import { ChevronDown, ChevronLeft } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { useMe } from '../../api/auth'
import { ApiError } from '../../api/client'
import {
  useCohorts,
  useCreateRequest,
  usePublishRequest,
  useRequestTemplates,
  useUpdateRequest,
  type RequestDetail,
  type RequestStatus,
  type Semester,
} from '../../api/manager'
import { fieldErrorsOf } from '../../api/types'
import { fieldBase, fieldBorder, fieldControl, fieldLabel } from '../../components/form/fieldClass'
import { UnsavedChangesGuard } from '../../components/form/UnsavedChangesGuard'
import { Banner } from '../../components/ui/Banner'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { PageTitle } from '../../components/ui/PageTitle'
import { ErrorState, LoadingCards } from '../../components/ui/StateView'
import { cn } from '../../lib/cn'
import { kstParts, kstToday, kstToUtc } from '../../lib/time'
import { usePageTitle } from '../../lib/usePageTitle'
import { Radio } from '../../components/form/Radio'
import { useToast } from '../../components/ui/useToast'
import { errorText } from '../../api/errorText'

export type Notice = { tone: 'warning'; title: string; body: string }

type Values = {
  templateId: string
  title: string
  cohortId: string // '' = 전체 기수
  academicYear: string
  semester: Semester
  closeDate: string // YYYY-MM-DD
  closeTime: string // HH:mm
  description: string
  completionMessage: string
}

const semesters: { value: Semester; label: string }[] = [
  { value: '1', label: '1학기' },
  { value: '2', label: '2학기' },
  { value: 'SUMMER', label: '여름학기' },
  { value: 'WINTER', label: '겨울학기' },
]

function defaults(): Values {
  const now = new Date()
  const due = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000)
  const month = now.getMonth() + 1
  return {
    templateId: '',
    title: '',
    cohortId: '',
    // 1~2월은 아직 지난해 2학기
    academicYear: String(month <= 2 ? now.getFullYear() - 1 : now.getFullYear()),
    semester: month >= 3 && month <= 8 ? '1' : '2',
    closeDate: kstParts(due).date,
    closeTime: '23:59',
    description: '',
    completionMessage: '',
  }
}

// 저장된 작성 중 요청을 입력칸 값으로
// 서버 마감 시각(UTC) → 화면의 한국 날짜와 시각(YYYY-MM-DD, HH:mm:ss)
function splitClose(closesAt: string | null) {
  if (!closesAt) return { date: '', time: '' }
  return kstParts(closesAt)
}

function fromDetail(d: RequestDetail): Values {
  const { date, time } = splitClose(d.closesAt)
  return {
    templateId: d.templateId ? String(d.templateId) : '',
    title: d.title,
    cohortId: d.cohortId ? String(d.cohortId) : '',
    academicYear: String(d.academicYear),
    semester: d.semester,
    closeDate: date,
    closeTime: time.slice(0, 5) || '23:59',
    description: d.description ?? '',
    completionMessage: d.completionMessage ?? '',
  }
}

// A03·A04 요청 만들기: 유형 고르기 → 요청 정보 → 작성 중으로 저장 또는 공개
export function RequestCreatePage() {
  usePageTitle('요청 만들기')
  return <RequestFormShell title="요청 만들기">{(props) => <CreateForm {...props} />}</RequestFormShell>
}

// 요청 만들기·작성 중 요청 고치기가 함께 쓰는 틀: 담당 프로그램·유형·기수를 불러온 뒤 폼을 그린다
export function RequestFormShell({
  title,
  extraLoading,
  extraError,
  onRetryExtra,
  children,
}: {
  title: string
  extraLoading?: boolean
  extraError?: Error | null
  onRetryExtra?: () => void
  children: (props: FormProps) => ReactNode
}) {
  const me = useMe()
  const programId = me.data?.accessiblePrograms?.[0]?.id
  const templates = useRequestTemplates()
  const cohorts = useCohorts(programId, { fresh: true })

  const loading = me.isPending || templates.isPending || (programId !== undefined && cohorts.isPending) || !!extraLoading
  const error = me.error ?? templates.error ?? cohorts.error ?? extraError ?? null

  return (
    <div className="mx-auto flex w-full max-w-page-form flex-col gap-6">
      <Link to="/manager/requests" className="inline-flex items-center gap-1 self-start text-label text-ink-3 no-underline hover:text-ink">
        <ChevronLeft size={16} strokeWidth={2} aria-hidden />
        요청 관리
      </Link>
      <PageTitle>{title}</PageTitle>
      {loading && <LoadingCards count={2} />}
      {error && (
        <ErrorState
          error={error}
          onRetry={() => (me.error ? me.refetch() : templates.error ? templates.refetch() : cohorts.error ? cohorts.refetch() : onRetryExtra?.())}
        />
      )}
      {!loading && !error && programId === undefined && (
        <Banner tone="danger" title="담당 프로그램이 없어요">
          재단 관리자에게 담당 프로그램 지정을 요청해 주세요.
        </Banner>
      )}
      {!loading &&
        !error &&
        programId !== undefined &&
        templates.data &&
        cohorts.data &&
        children({ programId, templates: templates.data, cohorts: cohorts.data })}
    </div>
  )
}

export type FormProps = {
  programId: number
  templates: NonNullable<ReturnType<typeof useRequestTemplates>['data']>
  cohorts: NonNullable<ReturnType<typeof useCohorts>['data']>
  existing?: RequestDetail // 있으면 작성 중 요청 고치기
}

export function CreateForm({ programId, templates, cohorts, existing }: FormProps) {
  const navigate = useNavigate()
  const create = useCreateRequest()
  const update = useUpdateRequest(existing?.id ?? 0)
  const publish = usePublishRequest()
  const [confirming, setConfirming] = useState(false)
  // 저장이 끝나 이동할 곳. 이동 확인 창이 뜨지 않도록 렌더 뒤에 이동한다
  // 끝난 일(toast)은 완료 알림으로, 다시 해야 할 일(notice, 공개 실패)은 목록 위 안내로
  const [leaving, setLeaving] = useState<{ status: RequestStatus; toast?: string; notice?: Notice } | null>(null)
  const [today] = useState(kstToday)
  const running = useRef(false) // 빠르게 두 번 눌러도 한 번만 보내게
  const { register, handleSubmit, control, setError, setFocus, trigger, formState } = useForm<Values>({
    // 요청 유형이 하나뿐이면 미리 골라 둔다
    // 요청 유형이 하나뿐이면 미리 골라 둔다(고치는 요청에 유형이 비어 있어도). 고르는 칸이 없으니 비워 둘 수 없다
    defaultValues: withSingleTemplate(existing ? fromDetail(existing) : defaults(), templates),
    mode: 'onBlur',
  })
  const errors = formState.errors

  const toast = useToast()
  useEffect(() => {
    if (!leaving) return
    if (leaving.toast) toast(leaving.toast)
    // replace: 뒤로 가기로 빈 만들기 화면에 돌아오지 않게
    navigate(`/manager/requests?status=${leaving.status}`, { replace: true, state: leaving.notice ? { notice: leaving.notice } : null })
  }, [leaving, navigate, toast])

  const [templateId, cohortId] = useWatch({ control, name: ['templateId', 'cohortId'] })
  const template = templates.find((t) => String(t.id) === templateId)
  const cohort = cohorts.find((c) => String(c.id) === cohortId)
  // 공개하면 재학생만 대상이 된다. 서버가 재학생 수를 아직 주지 않으면 전체 장학생 수로 대신한다
  const enrolled = (c: (typeof cohorts)[number]) => c.enrolledScholarCount ?? c.scholarCount
  const targetCount = cohort ? enrolled(cohort) : cohorts.reduce((n, c) => n + enrolled(c), 0)
  // 재학생 수를 받기 전 서버는 휴학, 수료까지 센 수라 '장학생'으로 쓴다
  const who = cohorts.some((c) => c.enrolledScholarCount !== undefined) ? '재학생' : '장학생'
  // 재학생 0명으로 공개를 누른 뒤에만 보이는 대상 칸 오류. 칸에서 포커스가 빠져도 지워지지 않게 폼 오류와 따로 둔다
  const [zeroTried, setZeroTried] = useState(false)
  const zeroError = zeroTried && targetCount === 0 ? `${who}이 없어 공개할 수 없어요.` : undefined
  const busy = formState.isSubmitting || create.isPending || update.isPending || publish.isPending

  // 날짜·시각을 그대로 두면 서버 값의 초(예: 23:59:59)를 지킨다
  const original = existing ? splitClose(existing.closesAt) : null
  const seconds = (v: Values) =>
    original && original.date === v.closeDate && original.time.slice(0, 5) === v.closeTime ? original.time.slice(6, 8) || '00' : '00'

  const toBody = (v: Values) => ({
    programId,
    cohortId: v.cohortId ? Number(v.cohortId) : null,
    templateId: Number(v.templateId),
    title: v.title.trim(),
    description: v.description.trim() || null,
    academicYear: Number(v.academicYear),
    semester: v.semester,
    closesAt: kstToUtc(v.closeDate, `${v.closeTime}:${seconds(v)}`),
    completionMessage: v.completionMessage.trim() || null,
  })

  const showServerErrors = (error: unknown) => {
    if (!(error instanceof ApiError)) return
    const map: Record<string, keyof Values> = { closesAt: 'closeDate', templateId: 'templateId', title: 'title' }
    fieldErrorsOf(error.details).forEach((fe, i) => {
      const key = map[fe.key] ?? (fe.key as keyof Values)
      setError(key, { message: fe.message }, { shouldFocus: i === 0 })
    })
  }

  // 새로 만들거나(POST) 작성 중 요청을 고친다(PATCH). 요청 번호를 돌려준다
  const save = async (v: Values) => (existing ? (await update.mutateAsync(toBody(v)), existing.id) : (await create.mutateAsync(toBody(v))).id)

  const onSaveDraft = handleSubmit(async (v) => {
    try {
      await save(v)
      setLeaving({ status: 'DRAFT', toast: '작성 중으로 저장했어요' })
    } catch (error) {
      showServerErrors(error)
    }
  })

  // 빠르게 두 번 눌러도 한 번만 실행되게 한다(검사가 끝나 버튼이 꺼지기 전의 두 번째 누름)
  const once = (run: () => Promise<void>) => () => {
    if (running.current) return
    running.current = true
    void run().finally(() => {
      running.current = false
    })
  }

  const onPublishClick = handleSubmit(() => {
    // 재학생이 없으면 서버가 공개를 거절한다. 미리 알린다
    if (targetCount === 0) {
      setZeroTried(true)
      return setFocus('cohortId')
    }
    setConfirming(true)
  })

  const doPublish = handleSubmit(async (v) => {
    setConfirming(false)
    try {
      const id = await save(v)
      try {
        await publish.mutateAsync(id)
        setLeaving({ status: 'IN_PROGRESS', toast: '요청을 공개했어요' })
      } catch (err) {
        // 이미 공개된 요청(다른 탭에서 먼저 공개 등)이면 진행 중 목록으로
        if (publishReason(err) === 'status') {
          setLeaving({
            status: 'IN_PROGRESS',
            notice: { tone: 'warning', title: '이미 공개된 요청이에요', body: `"${v.title.trim()}" 요청을 진행 중 목록에서 확인해 주세요.` },
          })
          return
        }
        // 만들기는 됐고 공개만 실패: 같은 요청을 다시 만들지 않도록 작성 중 목록으로 보낸다
        setLeaving({
          status: 'DRAFT',
          notice: { tone: 'warning', title: '작성 중으로 저장됐지만 공개하지 못했어요', body: `"${v.title.trim()}" ${publishFailText(err)}` },
        })
      }
    } catch (error) {
      showServerErrors(error)
    }
  })

  const saveError = create.error ?? update.error
  const actionError = saveError instanceof ApiError ? saveError : saveError ? new ApiError(0, { code: 'NETWORK_ERROR', message: '' }) : null

  return (
    <form onSubmit={(e) => e.preventDefault()} noValidate className="flex flex-col gap-6">
      <UnsavedChangesGuard when={formState.isDirty && !leaving} />

      {/* U6: 고를 유형이 하나뿐이면 고르는 칸을 두지 않고 요청 정보 맨 위에 한 줄로 보여 준다(값은 미리 골라 둠). 유형이 늘면 다시 나온다 */}
      {templates.length > 1 && (
        <section className="flex flex-col gap-4 rounded-lg border border-line bg-surface px-6 py-8 md:px-10">
          <h2 className="m-0 text-title-2">무엇을 받을지</h2>
          <fieldset className="m-0 flex flex-col border-0 p-0" aria-describedby={errors.templateId ? 'templateId-error' : undefined}>
            <legend className="mb-2 p-0 text-label">
              요청 유형
              <Required />
            </legend>
            {templates.map((t) => (
              <label key={t.id} className="flex cursor-pointer items-start gap-3 border-b border-line-subtle py-3 last:border-b-0">
                <Radio
                  className="mt-0.5"
                  value={String(t.id)}
                  aria-invalid={!!errors.templateId}
                  {...register('templateId', { required: '요청 유형을 골라 주세요.' })}
                />
                <span className="flex flex-col gap-0.5">
                  <span className="text-body-strong">{t.name}</span>
                  <span className="text-caption text-ink-3">{t.fields.map((f) => f.label).join(', ') || '입력 항목 없음'}</span>
                </span>
              </label>
            ))}
            {errors.templateId && <ErrorText id="templateId-error">{errors.templateId.message}</ErrorText>}
          </fieldset>
        </section>
      )}

      <section className="flex flex-col gap-8 rounded-lg border border-line bg-surface px-6 py-8 md:px-10 md:py-10">
        <h2 className="m-0 text-title-2">요청 정보</h2>
        {templates.length === 1 && (
          <div className="flex flex-col gap-1">
            <span className={fieldLabel}>요청 유형</span>
            <span className="text-body-strong">{(template ?? templates[0]).name}</span>
            <span className="text-caption text-ink-3">{(template ?? templates[0]).fields.map((f) => f.label).join(', ') || '입력 항목 없음'}</span>
            {errors.templateId && <ErrorText id="templateId-error">{errors.templateId.message}</ErrorText>}
          </div>
        )}

        <Field label="제목" required error={errors.title?.message}>
          {(p) => (
            <input
              {...p}
              placeholder={template ? `예: 2학기 ${template.name}` : undefined}
              className={cn(fieldControl, fieldBorder(!!errors.title))}
              {...register('title', {
                validate: (s) => (s.trim() ? true : '제목을 입력해 주세요.'),
                maxLength: { value: 200, message: '200자 안으로 입력해 주세요.' },
              })}
            />
          )}
        </Field>

        <Field label="대상" required hint={`${who} ${targetCount}명`} error={errors.cohortId?.message ?? zeroError}>
          {(p) => (
            <SelectBox>
              <select
                {...p}
                className={cn(fieldControl, 'appearance-none pr-10', fieldBorder(!!(errors.cohortId ?? zeroError)))}
                {...register('cohortId', { onChange: () => setZeroTried(false) })}
              >
                <option value="">전체 기수</option>
                {cohorts.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </SelectBox>
          )}
        </Field>

        <div className="contents">
          <Field label="대상 연도" required>
            {(p) => (
              <SelectBox>
                <select {...p} className={cn(fieldControl, 'appearance-none pr-10', fieldBorder(false))} {...register('academicYear')}>
                  {yearOptions().map((y) => (
                    <option key={y} value={String(y)}>
                      {y}년
                    </option>
                  ))}
                </select>
              </SelectBox>
            )}
          </Field>
          <Field label="대상 학기" required>
            {(p) => (
              <SelectBox>
                <select {...p} className={cn(fieldControl, 'appearance-none pr-10', fieldBorder(false))} {...register('semester')}>
                  {semesters.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </SelectBox>
            )}
          </Field>
        </div>

        <div className="contents">
          <Field label="마감일" required error={errors.closeDate?.message}>
            {(p) => (
              <input
                {...p}
                type="date"
                min={today}
                className={cn(fieldControl, fieldBorder(!!errors.closeDate))}
                {...register('closeDate', {
                  required: '마감일을 골라 주세요.',
                  validate: (d, all) => (!all.closeTime || Date.parse(kstToUtc(d, all.closeTime)) > Date.now() ? true : '마감은 지금보다 뒤여야 해요.'),
                })}
              />
            )}
          </Field>
          <Field label="마감 시각" required error={errors.closeTime?.message}>
            {(p) => (
              <input
                {...p}
                type="time"
                className={cn(fieldControl, fieldBorder(!!errors.closeTime))}
                // 시각을 바꾸면 "마감은 지금보다 뒤" 검사를 날짜 쪽에서 다시 한다
                {...register('closeTime', {
                  required: '마감 시각을 골라 주세요.',
                  onChange: () => formState.touchedFields.closeDate && void trigger('closeDate'),
                })}
              />
            )}
          </Field>
        </div>

        <Field label="제출 안내" hint="장학생 제출 화면 맨 위에 보여요">
          {(p) => (
            <textarea
              {...p}
              rows={4}
              className={cn(fieldBase, 'resize-y py-3 text-input-touch md:pointer-fine:text-body-long', fieldBorder(false))}
              {...register('description')}
            />
          )}
        </Field>

        <Field label="제출 완료 안내" hint="제출하면 장학생에게 보여요">
          {(p) => (
            <textarea
              {...p}
              rows={2}
              className={cn(fieldBase, 'resize-y py-3 text-input-touch md:pointer-fine:text-body-long', fieldBorder(false))}
              {...register('completionMessage')}
            />
          )}
        </Field>
      </section>

      {actionError && (
        <Banner
          tone="danger"
          title={actionError.code === 'INVALID_REQUEST' || actionError.code === 'VALIDATION_ERROR' ? '확인이 필요한 항목이 있어요' : '저장하지 못했어요'}
        >
          {actionError.code === 'INVALID_REQUEST' || actionError.code === 'VALIDATION_ERROR'
            ? '빨간색으로 표시된 항목을 고쳐 주세요.'
            : `${errorText(actionError)} 입력한 내용은 그대로 있어요.`}
        </Banner>
      )}

      <div className="grid grid-cols-2 gap-3 md:flex md:justify-end">
        <Button busy={(create.isPending || update.isPending) && !confirming} disabled={busy} onClick={once(onSaveDraft)}>
          {(create.isPending || update.isPending) && !confirming ? '저장하는 중' : '작성 중으로 저장'}
        </Button>
        <Button busy={publish.isPending} variant="primary" disabled={busy} onClick={() => void onPublishClick()}>
          {publish.isPending ? '공개하는 중' : '공개하기'}
        </Button>
      </div>

      <ConfirmDialog open={confirming} title="공개하기" confirmLabel="공개하기" onConfirm={once(doPublish)} onCancel={() => setConfirming(false)}>
        {cohort ? cohort.name : '전체 기수'} {who} {targetCount}명의 내 할 일에 이 요청이 바로 보여요. 공개한 뒤에는 입력 항목을 바꿀 수 없어요.
      </ConfirmDialog>
    </form>
  )
}

// 올해 기준 앞뒤 1년
function yearOptions() {
  const y = new Date().getFullYear()
  return [y - 1, y, y + 1]
}

function Required() {
  return (
    <>
      <span className="ml-0.5 text-kt-red-text" aria-hidden>
        *
      </span>
      <span className="sr-only">(필수)</span>
    </>
  )
}

function ErrorText({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="m-0 mt-2 text-caption text-danger-text">
      {children}
    </p>
  )
}

function SelectBox({ children }: { children: ReactNode }) {
  return (
    <div className="relative">
      {children}
      <ChevronDown size={20} strokeWidth={1.75} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-3" aria-hidden />
    </div>
  )
}

// 라벨 + 입력칸 + 도움말/오류. 입력칸에 id·aria 속성을 넘겨준다.
function Field({
  label,
  required,
  hint,
  error,
  children,
}: {
  label: string
  required?: boolean
  hint?: string
  error?: string
  children: (props: { id: string; 'aria-invalid': boolean; 'aria-required'?: boolean; 'aria-describedby'?: string }) => ReactNode
}) {
  const id = useId()
  const describedBy = [hint && !error && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className={fieldLabel}>
        {label}
        {required && <Required />}
      </label>
      {children({ id, 'aria-invalid': !!error, 'aria-required': required || undefined, 'aria-describedby': describedBy })}
      {hint && !error && (
        <p id={`${id}-hint`} className="m-0 text-caption text-ink-3">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="m-0 text-caption text-danger-text">
          {error}
        </p>
      )}
    </div>
  )
}

// 공개 실패 이유(백엔드 #81: 409 REQUEST_NOT_PUBLISHABLE, details에 걸린 항목 하나)
function publishReason(err: unknown) {
  return err instanceof ApiError && err.code === 'REQUEST_NOT_PUBLISHABLE' && Array.isArray(err.details) ? err.details[0] : null
}

function publishFailText(err: unknown) {
  const reason = publishReason(err)
  if (reason === 'closesAt') return '요청의 마감 시각이 이미 지났어요. 요청을 열어 마감을 고친 뒤 공개해 주세요.'
  if (reason === 'targets') return '받을 장학생이 없어요. 대상 기수에 장학생을 등록한 뒤 공개해 주세요.'
  if (reason === 'fields') return '요청 유형의 제출 항목 설정에 문제가 있어요. 개발팀에 알려 주세요.'
  return '요청을 열어 다시 공개해 주세요.'
}

// 요청 유형이 하나뿐이면 그 유형으로 채운다
function withSingleTemplate(v: Values, templates: { id: number }[]): Values {
  return templates.length === 1 && !v.templateId ? { ...v, templateId: String(templates[0].id) } : v
}
