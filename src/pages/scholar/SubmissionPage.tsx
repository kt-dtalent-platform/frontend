import { Check, ChevronLeft } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type BaseSyntheticEvent } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useBlocker, useParams } from 'react-router'
import { ApiError } from '../../api/client'
import { UploadError, useFileActions } from '../../api/files'
import { useQueryClient } from '@tanstack/react-query'
import {
  submissionKey,
  useSaveDraft,
  useSubmissionForm,
  useSubmit,
  type Answers,
  type FormField as Field,
  type SubmissionForm,
  type SubmitResult,
} from '../../api/submissions'
import { fieldErrorsOf } from '../../api/types'
import type { FileHandlers } from '../../components/form/FileField'
import { FormField, type FormValues } from '../../components/form/FormField'
import { Banner } from '../../components/ui/Banner'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { PageTitle } from '../../components/ui/PageTitle'
import { ErrorState, LoadingCards } from '../../components/ui/StateView'
import { RevisionNote } from '../../components/ui/RevisionNote'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Tag } from '../../components/ui/Tag'
import { daysUntil, isPastDue } from '../../api/tasks'
import { dDayText, formatDue, formatTime } from '../../lib/format'
import { usePageTitle } from '../../lib/usePageTitle'
import { MetaList } from '../../components/ui/MetaList'
import { cn } from '../../lib/cn'
import { errorCode, errorText } from '../../api/errorText'

// S02 제출 입력 · 임시 저장

const STALLED_NOTICE = { title: '업로드에 실패한 파일이 있어요', body: '삭제한 뒤 다시 올리고 제출해 주세요.' }
export function SubmissionPage() {
  const requestId = Number(useParams().requestId)
  const query = useSubmissionForm(requestId)
  usePageTitle(query.data?.request.title ?? '제출')

  return (
    <div className="mx-auto flex w-full max-w-page-form flex-col gap-6">
      <Link to="/tasks" className="inline-flex items-center gap-1 self-start text-label text-ink-3 no-underline hover:text-ink">
        <ChevronLeft size={16} strokeWidth={2} aria-hidden />내 할 일
      </Link>
      {query.isPending && <LoadingCards count={2} />}
      {query.isError && <ErrorState error={query.error} onRetry={() => query.refetch()} />}
      {/* key: 다른 요청으로 옮겨 가면 폼과 저장 시각을 새로 시작한다.
          저장으로 버전이 바뀌어도 폼은 그대로 둔다(저장 중에 입력한 내용을 지키기 위해). */}
      {query.data && (
        <div className="flex animate-fade-in flex-col gap-6">
          <SubmissionEditor key={requestId} requestId={requestId} form={query.data} onReload={() => query.refetch()} />
        </div>
      )}
    </div>
  )
}

type EditorProps = {
  requestId: number
  form: SubmissionForm
  onReload: () => Promise<{ data?: SubmissionForm }>
}

function SubmissionEditor({ requestId, form, onReload }: EditorProps) {
  const save = useSaveDraft(requestId)
  const submit = useSubmit(requestId)
  const fileActions = useFileActions(requestId)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [notice, setNotice] = useState<{ title: string; body: string } | null>(null)
  const [submitted, setSubmitted] = useState<SubmitResult | null>(null)
  const [busyFields, setBusyFields] = useState<string[]>([])
  const topRef = useRef<HTMLDivElement>(null)
  const defaults = useMemo(() => toFormValues(form.fields, form.answers), [form.fields, form.answers])
  const queryClient = useQueryClient()
  const { register, handleSubmit, watch, setError, clearErrors, reset, getValues, trigger, formState } = useForm<FormValues>({
    defaultValues: defaults,
    mode: 'onBlur',
  })

  const locked = form.editableFieldKeys.length === 0
  const isRevision = form.status === 'REVISION_REQUIRED'
  const dDay = daysUntil(form.request.dueAt)
  const late = !locked && isPastDue(form.request.dueAt)
  const uploading = busyFields.length > 0

  // 저장·제출 직전의 최신 서버 상태(버전, 제출 ID). 렌더 사이에 바뀌었을 수 있어 캐시에서 바로 읽는다.
  const latest = useCallback(() => queryClient.getQueryData<SubmissionForm>(submissionKey(requestId)) ?? form, [queryClient, requestId, form])

  // 화면에 등록되지 않은 항목(파일, 잠긴 항목)의 오류는 handleSubmit이 다시 검사하지 않아 남는다. 저장·제출 전에 지운다.
  const clearUnregistered = () =>
    clearErrors(form.fields.filter((f) => f.fieldType === 'FILE' || !form.editableFieldKeys.includes(f.fieldKey)).map((f) => f.fieldKey))

  const showFieldErrors = useCallback(
    (error: unknown) => {
      if (!(error instanceof ApiError)) return
      fieldErrorsOf(error.details).forEach((fe, i) => setError(fe.key, { message: fe.message }, { shouldFocus: i === 0 }))
    },
    [setError],
  )

  // 임시 저장은 한 번에 하나만. 수동 저장과 파일 때문의 자동 저장이 겹치지 않게 진행 중인 저장을 기억한다.
  const inflight = useRef<Promise<number> | null>(null)
  const runSave = useCallback(
    (values: FormValues) => {
      const now = latest()
      const p = save
        .mutateAsync({ answers: toAnswers(now.fields, values, now.answers), version: now.version })
        .then((result) => {
          // 보낸 값을 "저장된 상태"로 삼되, 저장 중에 더 입력한 내용은 그대로 둔다
          reset(values, { keepValues: true })
          setSavedAt(result.savedAt)
          return result.submissionId
        })
        .finally(() => {
          inflight.current = null
        })
      inflight.current = p
      return p
    },
    [latest, reset, save],
  )

  // 파일은 제출 ID가 있어야 올릴 수 있다. 처음 들어온 요청이면 지금 값으로 임시 저장부터 한다.
  // 여러 파일을 한꺼번에 올려도 확인과 저장은 한 번만 하도록 진행 중인 작업을 공유한다
  const creating = useRef<Promise<number> | null>(null)
  const ensureSubmissionId = useCallback(() => {
    creating.current ??= (async () => {
      if (inflight.current) await inflight.current.catch(() => undefined)
      const id = latest().submissionId
      if (id) return id
      if (!(await trigger())) throw new UploadError('FORM_INVALID')
      try {
        return await runSave(getValues())
      } catch (error) {
        showFieldErrors(error)
        throw error
      }
    })().finally(() => {
      creating.current = null
    })
    return creating.current
  }, [latest, trigger, runSave, getValues, showFieldErrors])

  const onBusyChange = useCallback(
    (fieldKey: string, busy: boolean) => setBusyFields((list) => (busy ? [...new Set([...list, fieldKey])] : list.filter((k) => k !== fieldKey))),
    [],
  )

  const fileHandlers: FileHandlers = {
    upload: async (fieldKey, file, onProgress, signal, onFileId) => {
      const submissionId = await ensureSubmissionId()
      const uploaded = await fileActions.upload({ submissionId, fieldKey, file, onProgress, signal, onFileId })
      clearErrors(fieldKey)
      return uploaded
    },
    remove: async (fileId) => {
      const stalled = form.stalledFiles.find((f) => f.id === fileId)
      const latest = await fileActions.remove(fileId)
      // 그 칸의 멈춘 파일을 다 지웠으면 "지우세요" 오류도 지운다(동시에 지운 경우도 있어 최신 폼으로 본다)
      if (stalled && !latest?.stalledFiles.some((f) => f.fieldKey === stalled.fieldKey)) clearErrors(stalled.fieldKey)
      // 업로드에 실패한 파일을 모두 지웠으면 제출 때 띄운 안내도 닫는다
      if (latest && latest.stalledFiles.length === 0) setNotice((n) => (n?.title === STALLED_NOTICE.title ? null : n))
    },
    onBusyChange,
  }

  const onSave = (e?: BaseSyntheticEvent) => {
    clearUnregistered()
    return handleSubmit((values) => {
      if (inflight.current || submit.isPending) return
      submit.reset() // 이전 제출 오류가 저장 결과를 가리지 않게
      runSave(values).catch(showFieldErrors)
    })(e)
  }

  // 409(다른 곳에서 먼저 저장)일 때만 서버 내용으로 다시 채운다
  const reload = async () => {
    const { data } = await onReload()
    if (!data) return
    save.reset()
    submit.reset()
    reset(toFormValues(data.fields, data.answers))
  }

  // 저장하지 않은 내용이 있을 때 창을 닫거나 새로고침하면 한 번 묻는다
  useEffect(() => {
    if (!formState.isDirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = '' // 예전 Safari·Chrome용
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [formState.isDirty])

  // 화면 안에서 다른 곳으로 옮겨 갈 때도 묻는다(내 할 일, 로고, 로그아웃)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => formState.isDirty && currentLocation.pathname !== nextLocation.pathname)

  // Cmd/Ctrl + S로도 임시 저장. 한글 자판에서도 되도록 글자 대신 키 위치(code)로 확인한다.
  useEffect(() => {
    if (locked) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.code === 'KeyS') {
        e.preventDefault()
        void onSave()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // 제출 전 확인: 형식 검사(handleSubmit) → 올리는 중인 파일 → 빈 필수 항목 → 확인 창
  const onSubmitClick = () => {
    clearUnregistered()
    return handleSubmit(checkBeforeSubmit)()
  }

  function checkBeforeSubmit() {
    setNotice(null)
    if (uploading) {
      setNotice({
        title: '파일을 올리는 중이에요',
        body: '다 올라간 뒤 제출해 주세요.',
      })
      return
    }
    // 올리다 멈춘 파일이 남아 있으면 서버가 제출을 거절한다
    const stalledKeys = [...new Set(form.stalledFiles.map((f) => f.fieldKey))]
    if (stalledKeys.length > 0) {
      // 파일 줄마다 오류 문구가 있어 칸 오류는 따로 달지 않는다(문구 하나만)
      // [파일 첨부]가 없을 수 있어(개수가 찬 칸) 파일 목록으로 옮긴다
      document.getElementById(`f-${stalledKeys[0]}-files`)?.focus()
      setNotice(STALLED_NOTICE)
      return
    }
    const missing = missingRequired(form, getValues())
    if (missing.length > 0) {
      missing.forEach((key, i) => setError(key, { message: '필수 항목이에요.' }, { shouldFocus: i === 0 }))
      // 파일 항목은 폼에 등록되지 않아 위에서 포커스가 가지 않는다. 첫 항목이 파일이면 직접 옮긴다.
      if (form.fields.find((f) => f.fieldKey === missing[0])?.fieldType === 'FILE') document.getElementById(`f-${missing[0]}`)?.focus()
      setNotice({
        title: `빈 필수 항목이 ${missing.length}개 있어요`,
        body: '빨간색으로 표시된 항목을 채운 뒤 제출해 주세요.',
      })
      return
    }
    setConfirming(true)
  }

  const doSubmit = () => {
    setConfirming(false)
    save.reset() // 이전 저장 오류가 제출 결과를 가리지 않게
    if (uploading) {
      setNotice({ title: '파일을 올리는 중이에요', body: '다 올라간 뒤 제출해 주세요.' })
      return
    }
    const values = getValues()
    const all = toAnswers(form.fields, values, form.answers)
    // 보완 후 다시 제출할 때는 보완 요청된 항목만 보낸다(그 밖의 항목이 있으면 서버가 거부)
    const answers = isRevision ? Object.fromEntries(Object.entries(all).filter(([k]) => form.editableFieldKeys.includes(k))) : all
    submit.mutate(
      { answers, version: latest().version, resubmit: isRevision },
      {
        onSuccess: (result) => {
          reset(values)
          setSubmitted(result)
          // 결과 안내가 보이도록 맨 위로 올리고, 화면 낭독기가 읽도록 안내에 포커스
          window.scrollTo({ top: 0 })
          requestAnimationFrame(() => topRef.current?.focus())
        },
        onError: showFieldErrors,
      },
    )
  }

  const rawError = submit.error ?? save.error
  const actionError = rawError instanceof ApiError ? rawError : rawError ? new ApiError(0, { code: 'NETWORK_ERROR', message: '' }) : null
  const submitLabel = isRevision ? '다시 제출하기' : '제출하기'

  return (
    <form onSubmit={onSave} noValidate className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={form.status} />
          {late && <Tag tone="neutral">마감 지남</Tag>}
        </div>
        <PageTitle>{form.request.title}</PageTitle>
        <p className="m-0 text-body text-ink-3 tabular-nums">
          <MetaList
            items={[
              `마감 ${formatDue(form.request.dueAt)}`,
              // 3일 안으로 남았으면 D-n만 주황으로(내 할 일 카드와 같게)
              !locked && (
                <span key="dday" className={cn(!late && dDay <= 3 && 'font-semibold text-warning-text')}>
                  {dDayText(dDay, late)}
                </span>
              ),
            ]}
          />
        </p>
        {/* 요청 안내는 따로 카드를 두지 않고 제목 아래 설명으로 */}
        {form.request.description && <p className="m-0 text-body-long text-ink-2">{form.request.description}</p>}
      </header>

      {/* 보완 요청은 제목 아래 흰 카드로(12/4 나안) */}
      {isRevision && form.revision && <RevisionNote boxed reason={form.revision.reason} hint="'고칠 항목' 표시가 있는 칸만 고칠 수 있어요" />}

      {/* 마감 뒤 제출은 오류가 아니라 받는 일이라 알림 정도로. 보완 중에는 보완 요청이 먼저라 배너를 두지 않고 제출 확인창에서 알린다 */}
      {late && !isRevision && (
        <Banner tone="info" title="마감이 지났어요">
          지금 제출해도 받지만 지연 제출로 표시돼요.
        </Banner>
      )}
      {submitted && (
        <div ref={topRef} tabIndex={-1} className="animate-success-in outline-none">
          <Banner tone="success" drawIcon title={submitted.status === 'RESUBMITTED' ? '다시 제출했어요' : '제출했어요'}>
            {submitted.completionMessage || '검토가 끝나면 내 할 일에서 알려 드려요.'}
          </Banner>
        </div>
      )}
      {!submitted && (form.status === 'SUBMITTED' || form.status === 'RESUBMITTED') && (
        <Banner tone="info" title="검토를 기다리고 있어요">
          결과가 나오면 여기와 내 할 일에서 알려 드려요.
        </Banner>
      )}
      {/* 마감 뒤에는 처음 제출만 막힌다. 낸 제출은 검토와 보완이 이어진다 */}
      {form.request.closed && (form.status === 'NOT_SUBMITTED' || form.status === 'DRAFT') && (
        <Banner tone="info" title="마감된 요청이에요">
          더 이상 제출할 수 없어요.
        </Banner>
      )}
      {form.status === 'CONFIRMED' && (
        <Banner tone="success" title="확인이 끝났어요">
          확인이 끝난 제출은 고칠 수 없어요.
        </Banner>
      )}

      {/* 폼 카드: 칸은 모두 전체 폭 한 줄에 하나, 칸 사이 32(12/4). 안내와 버튼도 카드 안 끝에 */}
      <section aria-labelledby="form-title" className="flex flex-col gap-8 rounded-lg border border-line bg-surface px-6 py-8 md:px-10 md:py-10">
        <h2 id="form-title" className="sr-only">
          제출 내용
        </h2>
        {form.fields.map((field) => {
          const editable = form.editableFieldKeys.includes(field.fieldKey)
          return (
            <FormField
              key={field.fieldKey}
              field={field}
              register={register}
              editable={editable}
              highlight={isRevision && editable}
              error={formState.errors[field.fieldKey]?.message as string | undefined}
              hint={crossCheck(field, watch)}
              value={form.answers[field.fieldKey] ?? null}
              files={form.files.filter((f) => f.fieldKey === field.fieldKey)}
              stalledFiles={form.stalledFiles.filter((f) => f.fieldKey === field.fieldKey)}
              fileHandlers={fileHandlers}
            />
          )
        })}

        {notice && (
          <Banner tone="warning" title={notice.title}>
            {notice.body}
          </Banner>
        )}
        {actionError && (
          <Banner
            tone="danger"
            title={errorTitle(actionError.code, submit.isError)}
            action={
              actionError.code === 'VERSION_CONFLICT' ? (
                <Button size="compact" onClick={() => void reload()}>
                  새로 불러오기
                </Button>
              ) : undefined
            }
          >
            {errorBody(actionError)}
          </Banner>
        )}

        {!locked && (
          // 폼 끝에 둔다(화면에 고정하지 않음). 모바일은 두 버튼이 반씩 전체 폭, PC는 오른쪽 정렬
          <div className="mt-2 flex flex-col gap-3 md:flex-row md:items-center">
            <p className="m-0 inline-flex items-center gap-1.5 text-caption text-ink-3" aria-live="polite">
              {savedAt && !formState.isDirty && (
                <>
                  <Check size={16} strokeWidth={2} aria-hidden />
                  {formatTime(savedAt)} 저장됨
                </>
              )}
              {formState.isDirty && '저장 안 됨'}
            </p>
            <div className="grid grid-cols-2 gap-3 md:ml-auto md:flex">
              <Button busy={save.isPending} type="submit" disabled={save.isPending || submit.isPending}>
                {save.isPending ? '저장하는 중' : '임시 저장'}
              </Button>
              <Button busy={submit.isPending} variant="primary" disabled={save.isPending || submit.isPending} onClick={() => void onSubmitClick()}>
                {submit.isPending ? '제출하는 중' : submitLabel}
              </Button>
            </div>
          </div>
        )}
      </section>
      <ConfirmDialog open={confirming} title={submitLabel} confirmLabel={submitLabel} onConfirm={doSubmit} onCancel={() => setConfirming(false)}>
        {isRevision ? '보완 요청된 항목만 다시 제출돼요. ' : ''}
        제출하면 검토가 끝날 때까지 고칠 수 없어요.
        {late ? ' 마감이 지나 지연 제출로 표시돼요.' : ''}
      </ConfirmDialog>
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="저장하지 않고 나가기"
        confirmLabel="저장하지 않고 나가기"
        onConfirm={() => blocker.proceed?.()}
        onCancel={() => blocker.reset?.()}
      >
        저장하지 않은 내용은 사라져요. 남기려면 취소한 뒤 임시 저장을 눌러 주세요.
      </ConfirmDialog>
    </form>
  )
}

// 서버 값 → 입력칸 값(문자열·체크)
function toFormValues(fields: Field[], answers: Answers): FormValues {
  const values: FormValues = {}
  for (const f of fields) {
    const v = answers[f.fieldKey]
    if (f.fieldType === 'CHECKBOX') values[f.fieldKey] = v === true
    else if (f.fieldType === 'SELECT_MULTI') values[f.fieldKey] = Array.isArray(v) ? v : []
    else if (f.fieldType !== 'FILE') values[f.fieldKey] = v === null || v === undefined ? '' : String(v)
  }
  return values
}

// 입력칸 값 → 서버 값. 수정할 수 없는 항목은 원래 값을 그대로 보낸다.
function toAnswers(fields: Field[], values: FormValues, original: Answers): Answers {
  const answers: Answers = { ...original }
  for (const f of fields) {
    if (f.fieldType === 'FILE' || !(f.fieldKey in values)) continue
    const v = values[f.fieldKey]
    if (f.fieldType === 'NUMBER') {
      const s = String(v).trim()
      answers[f.fieldKey] = s === '' ? null : Number(s)
    } else if (typeof v === 'string') {
      answers[f.fieldKey] = v.trim() === '' ? null : v
    } else {
      answers[f.fieldKey] = v
    }
  }
  return answers
}

// 막지는 않지만 흔한 실수를 알려 준다(성적 제출: 평점이 만점보다 큼)
function crossCheck(field: Field, watch: (key: string) => FormValues[string]) {
  if (field.fieldKey !== 'gpa') return undefined
  const gpa = Number(watch('gpa'))
  const scale = Number(watch('gpa_scale'))
  if (!scale || Number.isNaN(gpa) || gpa <= scale) return undefined
  return `만점 기준(${scale})보다 커요. 평점이나 만점 기준을 확인해 주세요.`
}

// 비어 있는 필수 항목(수정할 수 있는 항목만). 파일은 올린 파일이 있어야 한다.
function missingRequired(form: SubmissionForm, values: FormValues) {
  return form.fields
    .filter((f) => f.required && form.editableFieldKeys.includes(f.fieldKey))
    .filter((f) => {
      if (f.fieldType === 'FILE') return !form.files.some((x) => x.fieldKey === f.fieldKey)
      const v = values[f.fieldKey]
      if (f.fieldType === 'CHECKBOX') return v !== true
      if (Array.isArray(v)) return v.length === 0
      return typeof v !== 'string' || v.trim() === ''
    })
    .map((f) => f.fieldKey)
}

function errorTitle(code: string, submitting: boolean) {
  if (code === 'VERSION_CONFLICT') return '다른 곳에서 먼저 고쳤어요'
  if (code === 'SUBMISSION_LOCKED' || code === 'NOT_IN_REVISION') return submitting ? '제출할 수 없는 상태예요' : '저장할 수 없는 요청이에요'
  if (code === 'DEADLINE_PASSED') return '보완 기한이 지났어요'
  if (code === 'FIELD_NOT_EDITABLE') return '고칠 수 없는 항목이 포함됐어요'
  if (code === 'INVALID_REQUEST' || code === 'VALIDATION_ERROR') return '확인이 필요한 항목이 있어요'
  return submitting ? '제출하지 못했어요' : '저장하지 못했어요'
}

function errorBody(error: ApiError) {
  if (error.code === 'VERSION_CONFLICT') return '다른 탭이나 기기에서 먼저 고쳤어요. 새로 불러온 뒤 다시 입력해 주세요.'
  if (error.code === 'INVALID_REQUEST' || error.code === 'VALIDATION_ERROR') return '빨간색으로 표시된 항목을 고쳐 주세요.'
  const code = errorCode(error)
  // 연결이나 서버 문제면 입력한 내용이 남아 있다는 것도 알린다
  return code === 'NETWORK_ERROR' || code === 'INTERNAL_SERVER_ERROR' ? `${errorText(error)} 입력한 내용은 그대로 있어요.` : errorText(error)
}
