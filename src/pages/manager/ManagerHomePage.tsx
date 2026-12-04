import { ChevronRight, Clock } from 'lucide-react'
import { useId } from 'react'
import { Link } from 'react-router'
import { useManagerDashboard, type DashboardRequest, type ManagerDashboard } from '../../api/manager'
import { daysUntil, isPastDue } from '../../api/tasks'
import { buttonClass } from '../../components/ui/buttonClass'
import { MetaList } from '../../components/ui/MetaList'
import { RequestStatusBadge } from '../../components/ui/RequestStatusBadge'
import { RowNote } from '../../components/ui/RowNote'
import { ErrorState, LoadingCards } from '../../components/ui/StateView'
import { cn } from '../../lib/cn'
import { dDayText, formatDue } from '../../lib/format'
import { usePageTitle } from '../../lib/usePageTitle'

// A08 담당자 홈(12/3 시안): 가운데 검토 대기 수와 검토 시작 → 미제출, 보완 필요, 마감 후 제출 칸(각 명단으로) → 처리할 요청 표.
// 처리할 요청은 진행 중 요청과, 마감됐지만 검토나 보완이 남은 요청
export function ManagerHomePage() {
  usePageTitle('홈')
  const query = useManagerDashboard()

  return (
    <div className="flex flex-col gap-12">
      {/* 불러오는 동안과 오류일 때도 화면 제목이 있게(내용이 오면 가운데 문장이 제목) */}
      {!query.data && <h1 className="sr-only">홈</h1>}
      {query.isPending && <LoadingCards count={2} />}
      {query.isError && <ErrorState error={query.error} onRetry={() => query.refetch()} />}
      {query.data && <Dashboard data={query.data} />}
    </div>
  )
}

function Dashboard({ data }: { data: ManagerDashboard }) {
  const id = useId()
  // 마감된 요청도 검토 대기나 보완 필요가 남으면 온다(백엔드 #131). 미제출은 더 낼 수 없으니 진행 중 요청만 센다
  const live = data.requests
  const open = live.filter((r) => r.status !== 'CLOSED')
  // 요청이 하나면 그 요청의 제출 현황으로, 여럿이면 요청 관리로 보낸다
  const listOf = (list: DashboardRequest[], status?: string) =>
    list.length === 1 ? `/manager/requests/${list[0].requestId}${status ? `?status=${status}` : ''}` : '/manager/requests'
  const notSubmitted = open.reduce((n, r) => n + r.notSubmitted, 0)
  const revisionList = live.filter((r) => r.revisionRequired > 0)
  const revision = live.reduce((n, r) => n + r.revisionRequired, 0)
  const lateList = live.filter((r) => (r.late ?? 0) > 0)
  const late = live.reduce((n, r) => n + (r.late ?? 0), 0)
  const waiting = data.review.waiting
  const hasReview = waiting > 0 && data.review.oldestSubmissionId !== null
  // 요청이 둘 이상이면 한 사람이 여러 번 셀 수 있어 사람 수(명)가 아니라 건수로 적는다
  const unit = live.length > 1 ? '건' : '명'

  return (
    <div className="flex animate-fade-in flex-col gap-12">
      {/* 지금 가장 먼저 할 일 하나: 검토. 다시 제출 수는 따로 적지 않는다(12/3) */}
      <section aria-labelledby={`${id}-review`} className="flex flex-col items-center gap-6 pt-4 text-center">
        <h1 id={`${id}-review`} className="m-0 text-title-1">
          {waiting > 0 ? (
            <>
              검토를 기다리는 서류 <span className="text-sprout-text tabular-nums">{waiting}건</span>
            </>
          ) : (
            '검토를 기다리는 서류가 없어요'
          )}
        </h1>
        {hasReview && (
          <Link to={`/manager/submissions/${data.review.oldestSubmissionId}`} className={buttonClass({ variant: 'primary', size: 'cta' })}>
            검토 시작
          </Link>
        )}
      </section>

      <section aria-label="장학생 현황" className="grid gap-4 md:grid-cols-3">
        <CountCard label="미제출" value={notSubmitted} unit={unit} to={listOf(open, 'NOT_SUBMITTED')} />
        <CountCard label="보완 필요" value={revision} unit={unit} to={listOf(revisionList, 'REVISION_REQUIRED')} />
        <CountCard label="마감 후 제출" value={late} unit={unit} to={listOf(lateList)} />
      </section>

      <section aria-labelledby={`${id}-requests`} className="flex flex-col gap-4">
        <h2 id={`${id}-requests`} className="m-0 text-title-2">
          처리할 요청
        </h2>
        {live.length === 0 ? (
          <div className="flex flex-col items-start gap-4 rounded-lg border border-line bg-surface px-6 py-8">
            <p className="m-0 text-ink-3">처리할 요청이 없어요.</p>
            <Link to="/manager/requests/new" className={buttonClass({ size: 'default' })}>
              요청 만들기
            </Link>
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-line bg-surface">
            {/* 열 이름: 넓은 화면만. 숫자 열은 값과 같이 오른쪽 */}
            <div aria-hidden className="hidden h-10 items-center gap-6 border-b border-line px-6 text-caption text-ink-3 md:flex">
              <span className="min-w-0 flex-1">요청</span>
              <span className="w-56 shrink-0">마감</span>
              <span className="w-24 shrink-0 text-right">마감 후 제출</span>
              <span className="w-24 shrink-0 text-right">제출</span>
              <span className="w-5 shrink-0" />
            </div>
            <ul className="m-0 list-none p-0">
              {live.map((r) => (
                <RequestRow key={r.requestId} r={r} />
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  )
}

// 숫자 하나와 명단 링크. 카드 전체가 명단으로 가는 링크(0이면 갈 곳이 없어 링크가 아님)
function CountCard({ label, value, unit, to }: { label: string; value: number; unit: string; to: string }) {
  const body = (
    <>
      <span className="text-label text-ink-2">{label}</span>
      <span className="flex items-end justify-between gap-4">
        <span className={cn('text-number tabular-nums', value === 0 && 'text-ink-3')}>
          {value}
          <span className="ml-1 text-body font-normal text-ink-3">{unit}</span>
        </span>
        {value > 0 && (
          <span className="inline-flex items-center text-caption text-ink-3 group-hover:text-ink">
            명단
            <ChevronRight size={16} strokeWidth={1.75} aria-hidden />
          </span>
        )}
      </span>
    </>
  )
  const cls = 'flex flex-col gap-3 rounded-lg border border-line bg-surface px-6 py-6 text-ink no-underline md:px-8'
  return value > 0 ? (
    <Link to={to} className={cn(cls, 'group transition-colors hover:border-line-hover')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

function Due({ closesAt, closed = false }: { closesAt: string; closed?: boolean }) {
  const dDay = daysUntil(closesAt)
  const overdue = isPastDue(closesAt)
  return (
    <MetaList
      className="tabular-nums"
      items={[
        formatDue(closesAt),
        // 마감된 요청은 제목 옆 배지가 알려 주니 남은 날은 쓰지 않는다. 3일 안이면 D-n만 주황
        !closed && (
          <span key="d" className={cn(!overdue && dDay <= 3 && 'font-semibold text-warning-text')}>
            {dDayText(dDay, overdue)}
          </span>
        ),
      ]}
    />
  )
}

// 요청 한 줄: 제목(마감이면 배지), 마감, 마감 후 제출, 제출 인원. 상태별 숫자는 위 칸과 제출 현황에서 본다
function RequestRow({ r }: { r: DashboardRequest }) {
  const done = r.targetCount - r.notSubmitted
  return (
    <li className="border-b border-line-subtle last:border-b-0">
      <Link
        to={`/manager/requests/${r.requestId}`}
        className="group flex items-center gap-6 px-6 py-4 text-ink no-underline transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus md:min-h-row-h"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-body-strong">{r.title}</span>
            {r.status === 'CLOSED' && <RequestStatusBadge status="CLOSED" />}
          </span>
          {/* 휴대폰: 열 대신 제목 아래 줄로 */}
          <span className="flex flex-wrap items-center gap-x-3 text-caption text-ink-3 tabular-nums md:hidden">
            <Due closesAt={r.closesAt} closed={r.status === 'CLOSED'} />
            <span>
              제출 <span className="text-ink">{done}</span> / {r.targetCount}명
            </span>
            {!!r.late && <RowNote icon={Clock}>{`마감 후 ${r.late}명`}</RowNote>}
          </span>
        </span>
        <span className="hidden w-56 shrink-0 text-ink-2 md:block">
          <span className="sr-only">마감 </span>
          <Due closesAt={r.closesAt} closed={r.status === 'CLOSED'} />
        </span>
        <span className="hidden w-24 shrink-0 text-right text-ink-2 tabular-nums md:block">
          <span className="sr-only">마감 후 제출 </span>
          {r.late ? `${r.late}명` : '–'}
        </span>
        <span className="hidden w-24 shrink-0 text-right text-ink-2 tabular-nums md:block">
          <span className="sr-only">제출 </span>
          <span className="font-semibold text-ink">{done}</span> / {r.targetCount}명
        </span>
        <ChevronRight size={20} strokeWidth={1.75} className="shrink-0 text-ink-3 group-hover:text-ink" aria-hidden />
      </Link>
    </li>
  )
}
