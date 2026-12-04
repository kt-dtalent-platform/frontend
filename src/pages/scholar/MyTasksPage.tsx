import { useState, type ReactNode } from 'react'
import { ChevronRight, Inbox } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { useMySubmissionHistory, useMyTasks, type MyTask, type SubmissionHistory } from '../../api/tasks'
import { FilterChips } from '../../components/ui/FilterChips'
import { MetaList } from '../../components/ui/MetaList'
import { RevisionNote } from '../../components/ui/RevisionNote'
import { Dinjae } from '../../components/brand/Dinjae'
import { EmptyState, ErrorState, LoadingCards } from '../../components/ui/StateView'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Tag } from '../../components/ui/Tag'
import { cn } from '../../lib/cn'
import { dDayText, formatDue } from '../../lib/format'
import { usePageTitle } from '../../lib/usePageTitle'

const views = [
  { key: 'TODO', label: '해야 할 일' },
  { key: 'DONE', label: '끝난 일' },
] as const

// S01 내 할 일
export function MyTasksPage() {
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'done' ? 'DONE' : 'TODO'
  // 카드가 차례로 나타나는 모션은 화면에 처음 들어올 때만. 칩을 바꾸면 목록 전체가 한 번에 바뀐 걸 보이게(담당자 목록과 같은 list-in)
  const [firstView] = useState(view)
  const [switched, setSwitched] = useState(false)
  if (!switched && view !== firstView) setSwitched(true)
  const tasks = useMyTasks()
  // 끝난 일은 내 제출 이력에서 가져온다(마감된 요청도 포함). 해야 할 일에 있는 요청은 뺀다(보완 필요)
  const history = useMySubmissionHistory()
  usePageTitle('내 할 일')
  const todo = tasks.data?.filter((t) => !t.done) ?? []
  const todoIds = new Set(todo.map((t) => t.requestId))
  const done = tasks.data && history.data ? history.data.filter((h) => !todoIds.has(h.requestId)) : undefined
  const doneCount = done?.length
  const counts = { TODO: tasks.data ? todo.length : undefined }
  const loading = tasks.isPending || (view === 'DONE' && history.isPending)
  const failed = tasks.error ?? (view === 'DONE' ? history.error : null)
  const empty = !failed && (view === 'DONE' ? doneCount === 0 : tasks.data && todo.length === 0)

  return (
    <div className="flex flex-col gap-8">
      {/* 제목은 화면 이름, 그 아래 남은 일의 수(12/4). 남은 일이 없으면 수 대신 아래 빈 화면이 알린다 */}
      <div className="flex flex-col items-center gap-6">
        <div className="flex flex-col items-center gap-2">
          <h1 className="m-0 text-title-1">내 할 일</h1>
          {!!counts.TODO && (
            <p className="m-0 text-ink-2">
              남은 할 일 <span className="font-semibold text-sprout-text tabular-nums">{counts.TODO}개</span>
            </p>
          )}
        </div>
        <FilterChips
          label="할 일 나누기"
          items={views.map((v) => ({ value: v.key, label: v.label }))}
          value={view}
          onChange={(key) => setParams(key === 'DONE' ? { view: 'done' } : {}, { replace: true })}
        />
      </div>

      {/* 목록, 불러오는 중, 빈 화면 모두 같은 자리에서 시작한다(첫 카드 위 캐릭터 자리 mt-8) */}
      {loading && !failed && (
        <div className="mt-8">
          <LoadingCards />
        </div>
      )}
      {failed && (
        <div className="mt-8">
          <ErrorState error={failed} onRetry={() => (void tasks.refetch(), void history.refetch())} />
        </div>
      )}
      {empty && (
        <div className="mt-8">
          <EmptyState
            title={view === 'TODO' ? '지금 해야 할 일이 없어요' : '아직 끝낸 일이 없어요'}
            icon={view === 'TODO' ? <Dinjae pose="front" className="mb-2 w-dinjae-front" /> : <Inbox size={24} strokeWidth={1.75} />}
          >
            {view === 'TODO' ? '새 요청이 열리면 여기에 보여요.' : '제출하면 여기에서 결과를 볼 수 있어요.'}
          </EmptyState>
        </div>
      )}
      {!failed && view === 'TODO' && todo.length > 0 && (
        <ul key={view} className={cn('m-0 mt-8 flex list-none flex-col gap-3 p-0', switched ? 'animate-list-in' : 'stagger-in')}>
          {todo.map((task, i) => (
            <li key={task.requestId} className="relative">
              <TaskCard task={task} />
              {/* 첫 카드 위 테두리에 디인재 캐릭터가 손을 걸친다. 카드보다 뒤에 두어 카드 위에 그려지게 */}
              {i === 0 && (
                <Dinjae pose="peek" className="pointer-events-none absolute right-8 bottom-[calc(100%-2px)] w-dinjae-peek-sm md:right-16 md:w-dinjae-peek" />
              )}
            </li>
          ))}
        </ul>
      )}
      {!failed && view === 'DONE' && done && done.length > 0 && (
        <ul key={view} className={cn('m-0 mt-8 flex list-none flex-col gap-3 p-0', switched ? 'animate-list-in' : 'stagger-in')}>
          {done.map((h) => (
            <li key={h.requestId}>
              <DoneCard item={h} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// 카드 전체가 링크다(버튼을 따로 두지 않음, 12/4). 넓은 화면은 제목 오른쪽에 마감, 좁은 화면은 제목 아래
const cardClass =
  'group block rounded-lg border border-line bg-surface px-6 py-6 text-ink no-underline transition-colors hover:border-line-hover md:px-10 md:py-8'

function TaskCard({ task }: { task: MyTask }) {
  const { done } = task
  const late = !done && task.overdue
  const soon = !done && !task.overdue && task.dDay <= 3

  return (
    <Link to={`/tasks/${task.requestId}`} className={cardClass}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={task.status} />
          {late && <Tag tone="neutral">마감 지남</Tag>}
        </div>
        <CardRow
          title={task.title}
          meta={
            <>
              <span>마감 {formatDue(task.dueAt)}</span>
              {/* 3일 안으로 남았으면 D-n만 주황으로 */}
              {!done && <span className={cn(soon && 'font-semibold text-warning-text')}>{dDayText(task.dDay, task.overdue)}</span>}
            </>
          }
        />
      </div>
      {task.revisionReason && (
        <div className="mt-6 border-t border-line-subtle pt-5">
          <RevisionNote reason={task.revisionReason} />
        </div>
      )}
    </Link>
  )
}

// 끝난 일: 마감 대신 제출한 때와 확인된 때를 보여 준다
function DoneCard({ item }: { item: SubmissionHistory }) {
  return (
    <Link to={`/tasks/${item.requestId}`} className={cardClass}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={item.status} />
          {item.purged && <Tag tone="neutral">서류 보관 기간 지남</Tag>}
        </div>
        <CardRow
          title={item.title}
          meta={<MetaList items={[`제출 ${formatDue(item.submittedAt)}`, item.confirmedAt && `확인 ${formatDue(item.confirmedAt)}`]} />}
        />
      </div>
    </Link>
  )
}

// 제목, 마감(또는 제출 때), 화살표. 넓은 화면은 한 줄, 좁은 화면은 마감이 제목 아래로
function CardRow({ title, meta }: { title: string; meta: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 md:grid-cols-[minmax(0,1fr)_auto_auto] md:gap-x-6">
      <h2 className="m-0 text-title-2">{title}</h2>
      <p className="col-start-1 row-start-2 m-0 flex flex-wrap items-center gap-x-3 text-caption text-ink-3 tabular-nums md:col-start-2 md:row-start-1 md:text-body">
        {meta}
      </p>
      <ChevronRight size={20} strokeWidth={1.75} className="col-start-2 row-start-1 shrink-0 text-ink-3 group-hover:text-ink md:col-start-3" aria-hidden />
    </div>
  )
}
