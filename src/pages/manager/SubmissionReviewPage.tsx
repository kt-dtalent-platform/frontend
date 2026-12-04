import { Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Clock, ExternalLink, FileWarning, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  useConfirm,
  useFileUrl,
  useRequestRevision,
  useRequestSubmissions,
  useSubmissionDetail,
  useTargetDeadline,
  type Comparison,
  type SubmissionDetail,
  type SubmissionRow,
} from '../../api/review'
import { fieldBase, fieldBorder, fieldControl } from '../../components/form/fieldClass'
import { RequiredMark } from '../../components/form/LabeledField'
import { ApiError } from '../../api/client'
import { Banner } from '../../components/ui/Banner'
import { Button } from '../../components/ui/Button'
import { buttonClass } from '../../components/ui/buttonClass'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { FormDialog } from '../../components/ui/FormDialog'
import { PageTitle } from '../../components/ui/PageTitle'
import { ErrorState, LoadingCards } from '../../components/ui/StateView'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { RowNote } from '../../components/ui/RowNote'
import { Tag } from '../../components/ui/Tag'
import { cn } from '../../lib/cn'
import { formatBytes, formatDue } from '../../lib/format'
import { kstToUtc, kstToday } from '../../lib/time'
import { usePageTitle } from '../../lib/usePageTitle'
import { MetaList } from '../../components/ui/MetaList'
import { Checkbox } from '../../components/form/Checkbox'
import { useToast } from '../../components/ui/useToast'
import { errorCode, errorText } from '../../api/errorText'

// A02 개별 검토(12/4 작업 공간): 위 막대(뒤로, 검토 순서, 처리) + 왼쪽 판단(비교, 이력) + 오른쪽 서류 원본 → 확인 완료 또는 보완 요청. 끝나면 같은 요청의 다음 검토 대기로
export function SubmissionReviewPage() {
  const submissionId = Number(useParams().submissionId)
  const query = useSubmissionDetail(submissionId)
  const d = query.data
  usePageTitle(d ? `${d.scholar.name} 검토` : '검토')

  return (
    <div className="mx-auto flex w-full max-w-page-form flex-col gap-6 lg:max-w-none">
      {query.isPending && <LoadingCards count={2} />}
      {query.isError && <ErrorState error={query.error} onRetry={() => query.refetch()} />}
      {/* key: 다음 제출로 넘어가면 대화상자·안내 상태를 새로 시작한다 */}
      {/* 불러오는 모양에서 내용으로 바뀔 때 0.16초 페이드 */}
      {d && (
        <div className="flex animate-fade-in flex-col gap-6">
          <Review key={d.id} d={d} />
        </div>
      )}
    </div>
  )
}

function Review({ d }: { d: SubmissionDetail }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [openedStatus] = useState(d.status)

  // 검토 순서: 같은 요청의 검토 대기 전체(이전·다음). 한 요청 대상은 수백 명 안이라 한 번에 받는다
  const queue = useRequestSubmissions(d.requestId, { status: 'WAITING', keyword: '', page: 1, pageSize: 500 })
  const ids = (queue.data?.items ?? []).map((r) => r.submissionId!).filter(Boolean)
  const pos = ids.indexOf(d.id)
  const prev = pos > 0 ? ids[pos - 1] : null
  const next = pos >= 0 && pos < ids.length - 1 ? ids[pos + 1] : null

  const confirm = useConfirm(d.id)
  const revision = useRequestRevision(d.id)
  const [confirming, setConfirming] = useState(false)
  const [revising, setRevising] = useState(false)
  const [revisionRound, setRevisionRound] = useState(0)
  // 서버가 보완 기한을 받지 않은 이유(창 안 기한 칸에 보인다)
  const [dueError, setDueError] = useState<string | null>(null)
  const waiting = d.status === 'SUBMITTED' || d.status === 'RESUBMITTED'
  // 다름은 고칠 항목 후보, 읽지 못함은 서류를 직접 봐야 하는 항목(값이 틀렸다는 뜻이 아님)
  const mismatched = (d.analysis?.comparisons ?? []).filter((c) => c.result === 'MISMATCH')
  const unreadable = (d.analysis?.comparisons ?? []).filter((c) => c.result === 'UNREADABLE')

  // 처리한 뒤: 남은 검토 대기가 있으면 다음 사람으로, 없으면 제출 현황으로
  const afterAction = (message: string) => {
    // 다음이 없으면 남은 검토 대기 중 아무나(순서 목록을 못 받았거나 지금 건이 목록에 없을 때도)
    const nextId = next ?? ids.find((id) => id !== d.id) ?? null
    // 순서 목록을 받았고 남은 게 없으면 한 문장으로 마무리를 알린다
    toast(!nextId && queue.isSuccess ? '검토 대기를 모두 처리했어요' : message)
    if (nextId) navigate(`/manager/submissions/${nextId}`, { replace: true })
    else navigate(`/manager/requests/${d.requestId}?status=WAITING`, { replace: true })
  }

  const onConfirm = () =>
    // 다른 처리의 지난 오류가 이번 오류를 가리지 않게 지운다
    (
      revision.reset(),
      confirm.mutate(
        { version: d.version },
        {
          onSuccess: () => {
            setConfirming(false)
            afterAction(`${d.scholar.name} 님 제출을 확인했어요`)
          },
          onError: () => setConfirming(false),
        },
      )
    )

  // 서버는 보완 이력을 최신 것부터 준다
  const lastRevision = d.status === 'REVISION_REQUIRED' ? d.revisions[0] : undefined
  const revisionNotice = lastRevision && (
    <Banner tone="warning" title="보완 요청 중이에요">
      {lastRevision.reason} ({labelsOf(d, lastRevision.fieldKeys)})
    </Banner>
  )

  // 연결이 끊긴 실패(ApiError 아님)도 보여 준다
  const actionError = confirm.error ?? revision.error

  // 위 막대가 상단 바 아래에 붙었는지: 막대 바로 위 보이지 않는 줄이 화면 위(상단 바 아래)로 사라지면 붙은 것
  const barSentinel = useRef<HTMLDivElement>(null)
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    const el = barSentinel.current
    if (!el) return
    const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--spacing-header-h')) || 0
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting), { rootMargin: `-${header + 1}px 0px 0px 0px` })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const openRevision = () => (setRevisionRound((n) => n + 1), setDueError(null), setRevising(true))

  return (
    <>
      {/* 위 막대(12/4 작업 공간): 뒤로, 검토 순서, 처리 버튼을 한 줄에. 스크롤해도 상단 바 아래에 붙어 있다.
          처음에는 바탕 없이 초록 바탕과 이어지고, 붙었을 때만 화면 양끝까지 흐린 바탕과 아래 선(아래 내용이 비쳐 겹치지 않게, 띠가 본문 폭에서 끊겨 떠 보이지 않게).
          좁은 화면은 처리 버튼을 비교 아래에 둔다(막대가 두 줄이 되지 않게) */}
      <div ref={barSentinel} aria-hidden className="-mb-6 h-0" />
      <div
        data-stuck={stuck || undefined}
        className="sticky top-header-h z-(--z-sticky) -mx-5 flex min-h-review-bar-h items-center gap-4 px-5 before:absolute before:inset-y-0 before:left-1/2 before:-z-10 before:w-screen before:-translate-x-1/2 before:border-b before:border-transparent before:transition-colors md:-mx-8 md:px-8 data-stuck:before:border-line data-stuck:before:bg-canvas/90 data-stuck:before:backdrop-blur-lg"
      >
        <Link
          to={`/manager/requests/${d.requestId}`}
          className="inline-flex min-w-0 items-center gap-1 text-label text-ink-3 no-underline hover:text-ink"
          title={d.requestTitle}
        >
          <ChevronLeft size={16} strokeWidth={2} className="shrink-0" aria-hidden />
          <span className="truncate">{d.requestTitle}</span>
        </Link>
        {/* 처리하면 다음 검토 대기로 넘어간다. 건너뛰거나 다른 사람으로 갈 때만 쓰는 이동. 가운데 순서를 누르면 검토 대기 목록이 펼쳐진다 */}
        {waiting && ids.length > 0 && pos >= 0 && (
          <nav aria-label="검토 순서" className="ml-auto flex shrink-0 items-center gap-1 text-caption text-ink-3 tabular-nums">
            <Button size="compact" variant="ghost" aria-label="이전 제출" disabled={!prev} onClick={() => prev && navigate(`/manager/submissions/${prev}`)}>
              <ChevronLeft size={16} strokeWidth={2} aria-hidden />
            </Button>
            <ReviewQueue items={queue.data?.items ?? []} currentId={d.id} pos={pos} total={ids.length} />
            <Button size="compact" variant="ghost" aria-label="다음 제출" disabled={!next} onClick={() => next && navigate(`/manager/submissions/${next}`)}>
              <ChevronRight size={16} strokeWidth={2} aria-hidden />
            </Button>
          </nav>
        )}
        {waiting && (
          <>
            <span aria-hidden className={cn('hidden h-5 w-px shrink-0 bg-line lg:block', !(ids.length > 0 && pos >= 0) && 'ml-auto')} />
            <div className="hidden shrink-0 gap-2 lg:flex">
              <Button disabled={confirm.isPending || revision.isPending} onClick={openRevision}>
                보완 요청
              </Button>
              <Button busy={confirm.isPending} variant="primary" disabled={confirm.isPending || revision.isPending} onClick={() => setConfirming(true)}>
                {confirm.isPending ? '처리하는 중' : '확인 완료'}
              </Button>
            </div>
          </>
        )}
      </div>

      {/* 넓은 화면: 왼쪽은 판단할 내용(5칸), 오른쪽은 서류(7칸, 화면 높이 가득, 따라 내려옴). 좁은 화면: 누구인지 → 입력값 확인과 처리 → 서류 → 이력(12/4: 판단할 것을 먼저). 화면 낭독기와 Tab 순서도 같게 코드 순서를 맞춘다 */}
      <div className="grid gap-6 lg:grid-cols-12 lg:grid-rows-[auto_auto_1fr] lg:items-start lg:gap-x-8">
        <div className="flex min-w-0 flex-col gap-3 lg:col-span-5">
          <div className="flex flex-wrap items-center gap-2">
            {/* 확인 완료나 보완 요청으로 상태가 바뀌면 배지가 살짝 커지며 바뀐다. 처음 열 때는 그대로 */}
            <StatusBadge key={d.status} status={d.status} className={d.status !== openedStatus ? 'animate-status-pop' : undefined} />
            {d.late && <Tag tone="neutral">마감 후</Tag>}
          </div>
          <PageTitle
            description={
              (d.scholar.cohortName || d.submittedAt) && <MetaList items={[d.scholar.cohortName, d.submittedAt && `${formatDue(d.submittedAt)} 제출`]} />
            }
          >
            {d.scholar.name}
          </PageTitle>
        </div>
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-5 lg:row-start-2">
          <section aria-label="입력값 확인과 처리" className="flex flex-col gap-4">
            {revisionNotice}
            <CompareCard d={d} />
            {actionError && (
              <Banner tone="danger" title={errorCode(actionError) === 'VERSION_CONFLICT' ? '그사이 제출 내용이 바뀌었어요' : '처리하지 못했어요'}>
                {['VERSION_CONFLICT', 'INVALID_STATE_TRANSITION', 'SUBMISSION_NOT_REVIEWABLE'].includes(errorCode(actionError))
                  ? '최신 내용을 다시 불러왔어요. 내용을 확인한 뒤 다시 처리해 주세요.'
                  : errorText(actionError)}
              </Banner>
            )}
            {waiting && (
              <div className="grid grid-cols-2 gap-3 lg:hidden">
                <Button disabled={confirm.isPending || revision.isPending} onClick={openRevision}>
                  보완 요청
                </Button>
                <Button busy={confirm.isPending} variant="primary" disabled={confirm.isPending || revision.isPending} onClick={() => setConfirming(true)}>
                  {confirm.isPending ? '처리하는 중' : '확인 완료'}
                </Button>
              </div>
            )}
            {d.status === 'CONFIRMED' && <p className="m-0 text-caption text-ink-3">확인 완료한 제출이라 더 처리할 일이 없어요.</p>}
          </section>
        </div>
        <div className="min-w-0 lg:sticky lg:top-review-sticky-top lg:col-span-7 lg:col-start-6 lg:row-span-3 lg:row-start-1">
          <DocumentViewer d={d} />
        </div>
        <div className="min-w-0 lg:col-span-5 lg:row-start-3">
          <section aria-labelledby="history" className="flex flex-col gap-3 rounded-lg border border-line bg-surface px-6 py-6 md:px-8">
            <h2 id="history" className="m-0 text-title-2">
              처리 이력
            </h2>
            <ol className="m-0 flex list-none flex-col gap-2 p-0">
              {[...d.history].reverse().map((h, i) => (
                <li key={i} className="flex items-baseline justify-between gap-4 text-body">
                  <MetaList items={[h.actorType === 'SCHOLAR' ? '장학생' : '담당자', historyLabel(h.to)]} />
                  <span className="shrink-0 text-caption text-ink-3 tabular-nums">{formatDue(h.changedAt)}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        busy={confirm.isPending}
        title="확인 완료할까요?"
        confirmLabel="확인 완료"
        onConfirm={onConfirm}
        onCancel={() => setConfirming(false)}
      >
        {confirmText(mismatched, unreadable)}
      </ConfirmDialog>

      <RevisionDialog
        // 다시 열 때마다 고른 항목·사유·오류 표시를 처음부터
        key={revisionRound}
        open={revising}
        d={d}
        preselect={mismatched.map((c) => c.field)}
        busy={revision.isPending}
        dueError={dueError}
        onDueChange={() => setDueError(null)}
        onCancel={() => setRevising(false)}
        onSubmit={(fieldKeys, reason, dueAt) => (
          confirm.reset(),
          setDueError(null),
          revision.mutate(
            { fieldKeys, reason, dueAt, version: d.version },
            {
              onSuccess: () => {
                setRevising(false)
                afterAction(`${d.scholar.name} 님에게 보완 요청을 보냈어요`)
              },
              // 기한 칸 때문이면 창을 닫지 않고 그 칸에 알린다(마감이 지났는데 기한이 없거나 지난 기한, 백엔드 #103)
              onError: (err) =>
                isDueError(err) ? (revision.reset(), setDueError(dueAt ? '지금보다 뒤로 골라 주세요.' : '기한을 골라 주세요.')) : setRevising(false),
            },
          )
        )}
      />
    </>
  )
}

// 입력값 확인(12/4 다시 그림). 기록되는 값은 장학생 입력값이고(정책), 서류에서 읽은 값은 확인용이다.
// 세 칸 표 대신 항목마다 한 줄: 이름, 장학생 입력(크게), 오른쪽에 서류 값과 맞음/다름 표시.
// 판단 문장은 카드 위에 한 번만(무엇이 / 할 일 두 줄). 행에는 같은 말을 되풀이하지 않고 표시 하나만 둔다
function CompareCard({ d }: { d: SubmissionDetail }) {
  const compared = new Set(d.analysis?.comparisons.map((c) => c.field))
  // 비교하지 않은 입력(전달할 내용 등). 파일은 원본으로 본다
  const others = d.fields.filter((f) => f.fieldType !== 'FILE' && !compared.has(f.fieldKey) && !isEmpty(d.answers[f.fieldKey]))
  const list = d.analysis?.comparisons ?? []
  // 서버는 서류를 읽었는데 요청 학기가 없으면 '다름'에 읽은 값을 비워 보낸다(백엔드 AnswerComparator).
  // 이유가 안 보이면 담당자가 왜 다른지 모른다(QA KTQA-24)
  const otherSemester = (c: Comparison) => c.result === 'MISMATCH' && c.extracted == null
  const semesterMissing = list.some(otherSemester)
  const off = list.filter((c) => c.result !== 'MATCH').length
  const unreadable = list.filter((c) => c.result === 'UNREADABLE').length
  const verdict: { tone: 'ok' | 'bad'; title: string; hint?: string } | null = !d.analysis
    ? null
    : semesterMissing
      ? { tone: 'bad', title: '서류에서 요청한 학기를 찾지 못했어요', hint: '다른 학기 성적증명서인지 원본을 확인해 주세요.' }
      : off === 0
        ? { tone: 'ok', title: `${list.length}개 모두 서류와 같아요` }
        : unreadable === off
          ? { tone: 'bad', title: `서류에서 ${off}개를 읽지 못했어요`, hint: '원본에서 직접 확인해 주세요.' }
          : { tone: 'bad', title: `${list.length}개 중 ${off}개가 서류와 달라요`, hint: '다르면 보완 요청으로 장학생에게 고쳐 달라고 할 수 있어요.' }

  return (
    <section aria-labelledby="compare" className="flex flex-col gap-6 rounded-lg border border-line bg-surface py-7">
      <div className="flex flex-col gap-3 px-6 md:px-8">
        <h2 id="compare" className="m-0 text-title-2">
          입력값 확인
        </h2>
        {verdict ? (
          <div className="flex items-start gap-2">
            {verdict.tone === 'ok' ? (
              <CircleCheck size={20} strokeWidth={1.75} className="mt-px shrink-0 text-success-text" aria-hidden />
            ) : (
              <CircleAlert size={20} strokeWidth={1.75} className="mt-px shrink-0 text-danger-text" aria-hidden />
            )}
            <div className="flex flex-col gap-1">
              <p className={cn('m-0 text-body-strong', verdict.tone === 'ok' ? 'text-success-text' : 'text-danger-text')}>{verdict.title}</p>
              {verdict.hint && <p className="m-0 text-body-long text-ink-2">{verdict.hint}</p>}
            </div>
          </div>
        ) : (
          <p className="m-0 text-body-long text-ink-2">자동 비교를 하지 못했어요. 원본을 보고 입력값이 맞는지 확인해 주세요.</p>
        )}
      </div>

      {list.length > 0 && (
        <dl className="m-0 flex flex-col border-y border-line-subtle">
          {list.map((c) => {
            const ok = c.result === 'MATCH'
            const missing = otherSemester(c) || c.result === 'UNREADABLE'
            return (
              <div
                key={c.field}
                className={cn('flex items-center gap-4 border-b border-line-subtle px-6 py-4 last:border-b-0 md:px-8', !ok && 'bg-danger-bg/50')}
              >
                <dt className="w-20 shrink-0 text-ink-2">{c.label}</dt>
                <dd className="m-0 flex min-w-0 flex-1 items-center justify-between gap-4">
                  <span className="text-title-2 tabular-nums">{c.entered}</span>
                  <span className={cn('inline-flex items-center gap-1.5 text-body tabular-nums', ok ? 'text-ink-3' : 'text-danger-text')}>
                    <span className="sr-only">서류 </span>
                    <span aria-hidden className="text-caption text-ink-3">
                      서류
                    </span>
                    {missing ? '–' : c.extracted}
                    {ok ? (
                      <Check size={16} strokeWidth={2.25} className="text-success-text" role="img" aria-label="일치" />
                    ) : (
                      <CircleAlert size={16} strokeWidth={2} role="img" aria-label={c.result === 'UNREADABLE' ? '읽지 못함' : '다름'} />
                    )}
                  </span>
                </dd>
              </div>
            )
          })}
        </dl>
      )}

      {/* 장학생이 남긴 말(재수강 포함 등)은 판단에 영향을 줘서 비교 바로 아래에 둔다 */}
      {others.length > 0 && (
        <dl className="m-0 flex flex-col gap-4 px-6 md:px-8">
          {others.map((f) => (
            <div key={f.fieldKey} className="flex flex-col gap-2">
              <dt className="text-caption text-ink-3">{f.label}</dt>
              <dd className="m-0 rounded-md bg-surface-sunken px-4 py-3 text-body-long whitespace-pre-wrap">{show(d.answers[f.fieldKey])}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="m-0 px-6 text-caption text-ink-3 md:px-8">확인 완료하면 장학생 입력값으로 기록돼요.</p>
    </section>
  )
}

// 검토 대기 목록(펼침). 위 막대 가운데 순서를 누르면 같은 요청의 검토 대기 전원이 보여 바로 다른 사람으로 갈 수 있다.
// 마감 후, 서류와 다름 표시를 함께 보여 어느 사람부터 볼지 고를 수 있게 한다
function ReviewQueue({ items, currentId, pos, total }: { items: SubmissionRow[]; currentId: number; pos: number; total: number }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (!open) return
    // 지금 보는 사람이 목록 안에 보이게, 초점도 그 사람에게
    const current = listRef.current?.querySelector<HTMLAnchorElement>('[aria-current="page"]')
    current?.scrollIntoView({ block: 'nearest' })
    current?.focus()
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (setOpen(false), root.current?.querySelector('button')?.focus())
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const rows = items.filter((r) => r.submissionId)
  const toggle = useRef<HTMLButtonElement>(null)
  return (
    // Tab으로 목록 밖으로 나가면 닫는다
    <div ref={root} className="relative" onBlur={(e) => !root.current?.contains(e.relatedTarget as Node | null) && setOpen(false)}>
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-control-compact cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-2 whitespace-nowrap text-ink-2 hover:bg-control-tonal-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        검토 대기 {pos + 1} / {total}
        <ChevronDown size={16} strokeWidth={2} aria-hidden className={cn('transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul
          ref={listRef}
          id={id}
          aria-label="검토 대기 목록"
          className="absolute top-full right-0 z-(--z-popover) m-0 mt-1 max-h-queue-list-h w-queue-list-w animate-pop-down list-none overflow-y-auto rounded-md bg-surface p-1 shadow-2"
        >
          {rows.map((r, i) => (
            <li key={r.submissionId}>
              <Link
                to={`/manager/submissions/${r.submissionId}`}
                aria-current={r.submissionId === currentId ? 'page' : undefined}
                // 지금 보는 사람을 누르면 화면이 그대로라 초점이 사라지지 않게 버튼으로 돌려준다
                onClick={() => (setOpen(false), r.submissionId === currentId && toggle.current?.focus())}
                className="flex items-center gap-3 rounded-sm px-3 py-2.5 text-ink no-underline outline-none hover:bg-control-tonal-hover focus-visible:bg-control-tonal-hover aria-[current=page]:bg-control-tonal"
              >
                <span className="w-6 shrink-0 text-right text-caption text-ink-3 tabular-nums">{i + 1}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-label">{r.scholarName}</span>
                  {r.cohortName && <span className="truncate text-caption text-ink-3">{r.cohortName}</span>}
                </span>
                <span className="flex shrink-0 flex-col items-end gap-0.5">
                  {r.hasInputError && (
                    <RowNote icon={FileWarning} tone="warning">
                      서류와 다름
                    </RowNote>
                  )}
                  {r.late && <RowNote icon={Clock}>마감 후</RowNote>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// 올린 서류 원본. 사진은 확대·축소, PDF는 브라우저 기본 보기. 새 탭에서 크게 볼 수 있다
// 처음에는 한 쪽 전체가 보이게(전체), 그다음 폭에 맞춰, 그 이상은 폭의 배수로 키운다
const ZOOM = [
  { label: '전체', width: null },
  { label: '폭 맞춤', width: 1 },
  { label: '150%', width: 1.5 },
  { label: '200%', width: 2 },
] as const

function DocumentViewer({ d }: { d: SubmissionDetail }) {
  const [activeId, setActiveId] = useState<number | null>(d.files[0]?.id ?? null)
  const file = d.files.find((f) => f.id === activeId) ?? null
  const url = useFileUrl(d.id, file?.id ?? null)
  const [zoomStep, setZoomStep] = useState(0)
  const zoom = ZOOM[zoomStep]
  // 확대하면 가로 가운데를 보여 준다. 마우스로 끌어서 옮길 수 있다
  const boxRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  const center = () => {
    const box = boxRef.current
    if (box) box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2
  }
  // 확대 단계나 보는 파일이 바뀌면 가운데로. 그림이 늦게 뜨면 onLoad에서 한 번 더
  useEffect(center, [zoomStep, url.data?.url])
  const isImage = !!file?.contentType.startsWith('image/')
  const isPdf = file?.contentType === 'application/pdf'
  const label = file ? (d.fields.find((f) => f.fieldKey === file.fieldKey)?.label ?? '제출 서류') : '제출 서류'

  return (
    <section aria-labelledby="doc" className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="doc" className="m-0 text-title-2">
            {label} 원본
          </h2>
          {file && <MetaList oneLine items={[formatBytes(file.sizeBytes), file.originalName]} className="flex text-caption text-ink-3 tabular-nums" />}
        </div>
        {file && url.data && (
          <div className="flex items-center gap-1">
            {isImage && (
              <>
                <Button size="compact" variant="ghost" aria-label="축소" disabled={zoomStep === 0} onClick={() => setZoomStep((z) => z - 1)}>
                  <ZoomOut size={16} strokeWidth={2} aria-hidden />
                </Button>
                <span className="w-14 text-center text-caption text-ink-3 tabular-nums" aria-live="polite">
                  {zoom.label}
                </span>
                <Button size="compact" variant="ghost" aria-label="확대" disabled={zoomStep === ZOOM.length - 1} onClick={() => setZoomStep((z) => z + 1)}>
                  <ZoomIn size={16} strokeWidth={2} aria-hidden />
                </Button>
              </>
            )}
            <a href={url.data.url} target="_blank" rel="noreferrer" className={buttonClass({ size: 'compact' })}>
              <ExternalLink size={16} strokeWidth={2} aria-hidden />
              크게 보기
            </a>
          </div>
        )}
      </div>

      {d.files.length > 1 && (
        <div role="tablist" aria-label="올린 파일" className="flex gap-2 overflow-x-auto px-6 pb-3">
          {d.files.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={f.id === activeId}
              onClick={() => (setActiveId(f.id), setZoomStep(0))}
              className={cn(buttonClass({ size: 'compact', variant: f.id === activeId ? 'primary' : 'secondary' }), 'max-w-full truncate')}
            >
              {f.originalName}
            </button>
          ))}
        </div>
      )}

      <div
        ref={boxRef}
        className={cn(
          'flex h-viewer-h-m overflow-auto bg-surface-sunken lg:h-viewer-h',
          isImage && zoom.width === null && 'items-center justify-center p-4',
          isImage && zoom.width !== null && 'cursor-grab active:cursor-grabbing',
        )}
        onPointerDown={(e) => {
          if (!isImage || zoom.width === null || e.pointerType !== 'mouse') return
          const box = e.currentTarget
          drag.current = { x: e.clientX, y: e.clientY, left: box.scrollLeft, top: box.scrollTop }
          box.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const start = drag.current
          if (!start) return
          e.currentTarget.scrollLeft = start.left - (e.clientX - start.x)
          e.currentTarget.scrollTop = start.top - (e.clientY - start.y)
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        {!file ? (
          <p className="m-auto text-ink-3">올린 파일이 없어요.</p>
        ) : url.isPending ? (
          <p className="m-auto text-ink-3">원본을 불러오는 중</p>
        ) : url.isError ? (
          <div className="m-auto flex flex-col items-center gap-3 text-ink-3">
            <p className="m-0">원본을 불러오지 못했어요.</p>
            <Button size="compact" onClick={() => url.refetch()}>
              다시 불러오기
            </Button>
          </div>
        ) : isImage ? (
          zoom.width === null ? (
            <img src={url.data.url} alt={`${d.scholar.name} ${label}`} draggable={false} className="block max-h-full max-w-full object-contain shadow-3" />
          ) : (
            // 확대 단계는 사용자가 고르는 값이라 폭을 비율로 준다
            <img
              src={url.data.url}
              alt={`${d.scholar.name} ${label}`}
              draggable={false}
              onLoad={center}
              className="mx-auto block max-w-none shrink-0 self-start select-none"
              style={{ width: `${zoom.width * 100}%` }}
            />
          )
        ) : isPdf ? (
          <iframe src={url.data.url} title={`${d.scholar.name} ${label}`} className="size-full border-0" />
        ) : (
          <p className="m-auto text-ink-3">이 형식은 미리 볼 수 없어요. 크게 보기로 열어 주세요.</p>
        )}
      </div>
    </section>
  )
}

// 400 INVALID_REQUEST의 details에 dueAt이 있으면 기한 칸 문제
const isDueError = (err: unknown) => err instanceof ApiError && err.code === 'INVALID_REQUEST' && Array.isArray(err.details) && err.details.includes('dueAt')

function RevisionDialog({
  open,
  d,
  preselect,
  busy,
  dueError,
  onDueChange,
  onCancel,
  onSubmit,
}: {
  open: boolean
  d: SubmissionDetail
  preselect: string[]
  busy: boolean
  dueError: string | null
  onDueChange: () => void
  onCancel: () => void
  onSubmit: (fieldKeys: string[], reason: string, dueAt: string | null) => void
}) {
  const [keys, setKeys] = useState<string[]>(preselect)
  const [reason, setReason] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('23:59')
  const [tried, setTried] = useState(false)
  // 기한 칸 오류는 보낼 때 정한다(그때의 시각 기준). 날짜나 시각을 바꾸면 지운다
  const [dueCheck, setDueCheck] = useState<string | null>(null)
  const reasonId = useId()
  const dueId = useId()
  const dateRef = useRef<HTMLInputElement>(null)
  // 이 장학생의 지금 마감(연장했으면 그 마감). 지났으면 다시 낼 기한을 꼭 받는다
  const deadline = useTargetDeadline(d.requestId, open ? d.scholar.id : null)
  const current = deadline.data?.dueAt ?? null
  // 창을 연 시각 기준으로 필수 표시를 정한다(창은 열 때마다 새로 만든다)
  const [openedAt] = useState(() => Date.now())
  const passed = current !== null && Date.parse(current) <= openedAt
  const dueAt = date ? kstToUtc(date, time || '23:59') : null
  const keysError = tried && keys.length === 0 ? '보완할 항목을 하나 이상 골라 주세요.' : null
  const reasonError = tried && !reason.trim() ? '보완 사유를 입력해 주세요.' : null
  const dateError = dueCheck ?? dueError
  const changeDue = (set: () => void) => (set(), setDueCheck(null), onDueChange())

  return (
    <FormDialog
      open={open}
      title="보완 요청 보내기"
      submitLabel="보완 요청 보내기"
      // 지금 마감을 확인하는 동안에도 보내지 않는다
      busy={busy || deadline.isPending}
      onCancel={onCancel}
      onSubmit={() => {
        setTried(true)
        const now = Date.now()
        const check = passed && !dueAt ? '기한을 골라 주세요.' : dueAt && Date.parse(dueAt) <= now ? '지금보다 뒤로 골라 주세요.' : null
        setDueCheck(check)
        if (check) dateRef.current?.focus()
        if (keys.length && reason.trim() && !check) onSubmit(keys, reason.trim(), dueAt)
      }}
    >
      <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
        <legend className="mb-1 p-0 text-label">다시 받을 항목</legend>
        {d.fields.map((f) => (
          <label key={f.fieldKey} className="flex min-h-control-default items-center gap-3">
            <Checkbox
              checked={keys.includes(f.fieldKey)}
              aria-invalid={!!keysError}
              onChange={(e) => setKeys((k) => (e.target.checked ? [...k, f.fieldKey] : k.filter((x) => x !== f.fieldKey)))}
            />
            {f.label}
          </label>
        ))}
        {keysError && <p className="m-0 text-caption text-danger-text">{keysError}</p>}
      </fieldset>
      <div className="flex flex-col gap-2">
        <label htmlFor={reasonId} className="text-label">
          보완 사유
        </label>
        <textarea
          id={reasonId}
          rows={3}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-invalid={!!reasonError}
          aria-describedby={`${reasonId}-help`}
          className={cn(fieldBase, 'resize-y py-3 text-input-touch md:pointer-fine:text-body-long', fieldBorder(!!reasonError))}
        />
        <p id={`${reasonId}-help`} className={cn('m-0 text-caption', reasonError ? 'text-danger-text' : 'text-ink-3')}>
          {reasonError ?? '장학생에게 그대로 보여요.'}
        </p>
      </div>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1 p-0 text-label">다시 낼 기한{passed && <RequiredMark />}</legend>
        <p className="m-0 text-caption text-ink-3">
          {deadline.isPending
            ? '지금 마감 확인 중'
            : !current
              ? '지금 마감을 불러오지 못했어요. 기한을 고르면 그때까지 다시 낼 수 있어요.'
              : passed
                ? `마감(${formatDue(current)})이 지났어요. 기한을 골라야 장학생이 다시 낼 수 있어요.`
                : `비워 두면 지금 마감(${formatDue(current)})까지 다시 낼 수 있어요. 지금 마감보다 이른 날짜를 골라도 마감은 줄지 않아요.`}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <input
            ref={dateRef}
            type="date"
            aria-label="기한 날짜"
            min={kstToday()}
            value={date}
            onChange={(e) => changeDue(() => setDate(e.target.value))}
            aria-invalid={!!dateError}
            aria-describedby={dateError ? dueId : undefined}
            className={cn(fieldControl, fieldBorder(!!dateError))}
          />
          <input
            type="time"
            aria-label="기한 시각"
            value={time}
            onChange={(e) => changeDue(() => setTime(e.target.value))}
            aria-invalid={!!dateError}
            aria-describedby={dateError ? dueId : undefined}
            className={cn(fieldControl, fieldBorder(!!dateError))}
          />
        </div>
        {dateError && (
          <p id={dueId} role="alert" className="m-0 text-caption text-danger-text">
            {dateError}
          </p>
        )}
      </fieldset>
    </FormDialog>
  )
}

const isEmpty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)
const show = (v: SubmissionDetail['answers'][string]) =>
  isEmpty(v)
    ? '입력하지 않음'
    : Array.isArray(v)
      ? v.join(', ')
      : typeof v === 'number'
        ? v.toLocaleString()
        : typeof v === 'boolean'
          ? v
            ? '예'
            : '아니요'
          : String(v)
const labelsOf = (d: SubmissionDetail, keys: string[]) => keys.map((k) => d.fields.find((f) => f.fieldKey === k)?.label ?? k).join(', ')
const historyLabel = (to: string) =>
  ({ SUBMITTED: '제출', RESUBMITTED: '다시 제출', REVISION_REQUIRED: '보완 요청', CONFIRMED: '확인 완료', DRAFT: '작성' })[to] ?? to

// 확인 완료 대화상자 본문. 다시 볼 항목을 한 줄에 하나씩 먼저, 되돌릴 수 없는 결과는 버튼 바로 위에(대화상자 본문이 p라 줄은 block span으로 나눈다)
function confirmText(mismatched: Comparison[], unreadable: Comparison[]) {
  const labels = (list: Comparison[]) => list.map((c) => c.label).join(', ')
  const rows = [
    mismatched.length > 0 && { key: 'mismatch', name: '서류 값과 다름', value: labels(mismatched) },
    unreadable.length > 0 && { key: 'unreadable', name: '서류에서 못 읽음', value: labels(unreadable) },
  ].filter((r) => r !== false)
  if (rows.length === 0) return '장학생에게 결과가 보이고, 더 고칠 수 없어요.'
  return (
    <>
      {rows.map((r) => (
        <span key={r.key} className="flex gap-3">
          <span className="w-28 shrink-0 text-ink-3">{r.name}</span>
          <span className="font-semibold text-ink">{r.value}</span>
        </span>
      ))}
      <span className="mt-3 block">장학생이 입력한 값으로 기록되고, 더 고칠 수 없어요.</span>
    </>
  )
}
