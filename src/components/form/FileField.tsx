import { CircleCheck, FileText, Paperclip, RotateCw, TriangleAlert, X } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { checkFile, uploadErrorText } from '../../api/files'
import type { FormField as Field, UploadedFile } from '../../api/submissions'
import { cn } from '../../lib/cn'
import { formatBytes } from '../../lib/format'
import { Button } from '../ui/Button'
import { errorCode, errorText } from '../../api/errorText'

// 업로드에 실패한 줄의 X를 눌렀는데 서버에서 지우지 못했을 때(연결 끊김 등) 그 줄에 보이는 문구
const REMOVE_FAILED = '삭제하지 못했어요. 인터넷 연결을 확인해 주세요.'

export type FileHandlers = {
  // onFileId: 주소를 받아 서버에 자리(PENDING)가 생기면 그 번호를 알린다
  upload: (fieldKey: string, file: File, onProgress: (ratio: number) => void, signal: AbortSignal, onFileId: (fileId: number) => void) => Promise<UploadedFile>
  remove: (fileId: number) => Promise<unknown>
  onBusyChange: (fieldKey: string, busy: boolean) => void
}

type Pending = {
  key: string
  file: File
  progress: number
  error: string | null
  controller: AbortController
  fileId?: number // 서버에 생긴 자리 번호. 다시 불러온 멈춘 파일 목록에서 이 파일을 뺄 때 쓴다
}

type Props = {
  id: string
  field: Field
  files: UploadedFile[]
  // 올리다 멈춘 파일(서버 PENDING). 지워야 다시 올리고 제출할 수 있다
  stalled?: UploadedFile[]
  editable: boolean
  invalid: boolean
  describedBy?: string
  handlers?: FileHandlers
}

// 첨부 파일 항목: 올린 파일 목록 + 올리는 중(진행률) + 실패(다시 시도) + 파일 첨부/끌어 놓기
export function FileField({ id, field, files, stalled = [], editable, invalid, describedBy, handlers }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const pickerRef = useRef<HTMLButtonElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const [live, setLive] = useState('') // 화면 낭독기에 알릴 결과
  const [pending, setPending] = useState<Pending[]>([])
  const [removing, setRemoving] = useState<number | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  // 서버에서 지우지 못한 업로드 실패 파일과 그 줄에 보일 문구
  const deleting = useRef(new Set<number>())
  const [removeError, setRemoveError] = useState<Record<number, string>>({})
  const clearRemoveError = (id: number) =>
    setRemoveError((m) => {
      const { [id]: _, ...rest } = m
      return rest
    })
  // 연결 끊김이면 그 줄 문구를, 그 밖의 이유면 서버가 알려 준 이유를 보여 주고 화면 낭독기에도 알린다
  const failRemove = (id: number, name: string, err: unknown) => {
    setRemoveError((m) => ({ ...m, [id]: errorCode(err) === 'NETWORK_ERROR' ? REMOVE_FAILED : errorText(err) }))
    setLive(`${name}을(를) 삭제하지 못했어요.`)
  }
  const [dragOver, setDragOver] = useState(false)
  // 이번에 올린 파일: 완료 표시(체크)를 보여 준다
  const [justUploaded, setJustUploaded] = useState<number[]>([])

  const rule = field.validation
  const maxFiles = rule?.maxFiles ?? 1
  const busy = pending.some((p) => !p.error)
  // 이 화면에서 올리는 중인 파일도 서버에는 PENDING이라, 올리는 중에 다시 불러오면 멈춘 파일 목록에 들어올 수 있다. 그 번호만 뺀다
  const mine = new Set(pending.flatMap((p) => (p.fileId ? [p.fileId] : [])))
  const stuck = stalled.filter((f) => !mine.has(f.id))
  const used = files.length + stuck.length + pending.length
  const full = used >= maxFiles
  const accept = rule?.allowedExtensions?.flatMap((e) => (e.toLowerCase() === 'jpg' ? ['.jpg', '.jpeg'] : [`.${e}`])).join(',')
  const ruleText = [rule?.allowedExtensions?.join(', ').toUpperCase(), rule?.maxSizeMb && `${rule.maxSizeMb}MB 이하`].filter(Boolean).join(', ')

  // 올리는 중이면 제출을 막도록 부모에게 알린다
  const { onBusyChange } = handlers ?? {}
  useEffect(() => {
    onBusyChange?.(field.fieldKey, busy)
  }, [busy, field.fieldKey, onBusyChange])

  // 화면을 떠나면 올리던 요청을 멈춘다
  const pendingRef = useRef(pending)
  useEffect(() => {
    pendingRef.current = pending
  }, [pending])
  useEffect(() => () => pendingRef.current.forEach((p) => p.controller.abort()), [])

  // 누른 버튼이 사라지면 포커스를 잃으므로 "파일 첨부"(없으면 항목 전체)로 옮긴다
  const refocus = () => requestAnimationFrame(() => (pickerRef.current ?? rootRef.current)?.focus())

  // 영역 밖에 파일을 놓으면 브라우저가 그 파일을 열어 버리므로 막는다
  useEffect(() => {
    if (!editable) return
    const stop = (e: globalThis.DragEvent) => e.preventDefault()
    window.addEventListener('dragover', stop)
    window.addEventListener('drop', stop)
    return () => {
      window.removeEventListener('dragover', stop)
      window.removeEventListener('drop', stop)
    }
  }, [editable])

  const patch = (key: string, next: Partial<Pending>) => setPending((list) => list.map((p) => (p.key === key ? { ...p, ...next } : p)))
  const drop = (key: string) => setPending((list) => list.filter((p) => p.key !== key))

  async function start(item: Pending) {
    if (!handlers) return
    try {
      const uploaded = await handlers.upload(
        field.fieldKey,
        item.file,
        (progress) => patch(item.key, { progress }),
        item.controller.signal,
        (fileId) => patch(item.key, { fileId }),
      )
      setJustUploaded((ids) => [...ids, uploaded.id])
      drop(item.key)
      setLive(`${item.file.name}을(를) 올렸어요.`)
    } catch (error) {
      // 취소: 저장소 업로드(XHR) 중이면 ABORTED, 주소 발급·완료 처리(fetch) 중이면 AbortError
      if (item.controller.signal.aborted || (error as { name?: string }).name === 'AbortError') {
        drop(item.key)
        setLive(`${item.file.name} 올리기를 취소했어요.`)
        refocus()
        return
      }
      patch(item.key, { error: uploadErrorText(error) })
      setLive(`${item.file.name} 업로드에 실패했어요.`)
    }
  }

  function add(list: FileList | null) {
    setMessage(null)
    if (!list?.length) return
    const room = maxFiles - used
    const picked = Array.from(list)
    if (picked.length > room) {
      setMessage(room <= 0 ? '더 올릴 수 없어요. 기존 파일을 지운 뒤 올려 주세요.' : `${room}개만 더 올릴 수 있어요.`)
      return
    }
    for (const file of picked) {
      const problem = checkFile(file, rule)
      if (problem) {
        setMessage(problem)
        return
      }
    }
    const items = picked.map((file) => ({
      key: `${file.name}-${file.size}-${Math.random()}`,
      file,
      progress: 0,
      error: null,
      controller: new AbortController(),
    }))
    setPending((p) => [...p, ...items])
    items.forEach((item) => void start(item))
  }

  // 실패한 뒤 자동 삭제도 못 해서 서버에 자리가 남은 파일인지(업로드 실패 목록에 들어와 있음)
  const leftover = (item: Pending) => (item.fileId && stalled.some((f) => f.id === item.fileId) ? item.fileId : null)

  // 서버에 남은 자리를 지운다. 못 지우면 안내하고 false
  async function clearLeftover(item: Pending) {
    const fileId = leftover(item)
    if (!fileId || !handlers) return true
    // 빨리 두 번 눌러도 삭제 요청은 한 번만
    if (deleting.current.has(fileId)) return false
    deleting.current.add(fileId)
    setMessage(null)
    setRemoving(fileId)
    try {
      await handlers.remove(fileId)
      clearRemoveError(fileId)
      return true
    } catch (err) {
      failRemove(fileId, item.file.name, err)
      return false
    } finally {
      deleting.current.delete(fileId)
      setRemoving(null)
    }
  }

  async function dismiss(item: Pending) {
    if (!(await clearLeftover(item))) return
    drop(item.key)
    refocus()
  }

  async function retry(item: Pending) {
    if (!(await clearLeftover(item))) return
    const next = {
      ...item,
      progress: 0,
      error: null,
      controller: new AbortController(),
      fileId: undefined,
    }
    patch(item.key, next)
    void start(next)
    refocus()
  }

  async function removeUploaded(file: UploadedFile) {
    if (!handlers) return
    setMessage(null)
    setRemoving(file.id)
    const failedUpload = stalled.some((f) => f.id === file.id)
    try {
      await handlers.remove(file.id)
      clearRemoveError(file.id)
      setLive(`${file.originalName}을(를) 지웠어요.`)
      refocus()
    } catch (err) {
      // 업로드 실패 줄은 그 줄 안에서 알린다(줄마다 오류 문구 하나)
      if (failedUpload) failRemove(file.id, file.originalName, err)
      else setMessage(`${file.originalName}을(를) 지우지 못했어요. ${errorText(err)}`)
    } finally {
      setRemoving(null)
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (editable && !full) add(e.dataTransfer.files)
  }

  return (
    <div ref={rootRef} id={`${id}-files`} tabIndex={-1} aria-describedby={describedBy} className="flex flex-col gap-2 outline-none">
      <p className="sr-only" aria-live="polite">
        {live}
      </p>
      {files.map((f) => (
        <div key={f.id} className="flex min-h-control-h items-center gap-2 rounded-md bg-surface-sunken pr-1 pl-4 text-ink-2">
          {justUploaded.includes(f.id) ? (
            <CircleCheck size={16} strokeWidth={2} className="shrink-0 animate-check-pop text-success-text" aria-hidden />
          ) : (
            <FileText size={16} strokeWidth={2} className="shrink-0" aria-hidden />
          )}
          <span className="min-w-0 flex-1 truncate">{f.originalName}</span>
          {f.sizeBytes !== undefined && <span className="shrink-0 text-caption text-ink-3 tabular-nums">{formatBytes(f.sizeBytes)}</span>}
          {editable && handlers && (
            <Button size="compact" variant="ghost" aria-label={`${f.originalName} 지우기`} disabled={removing === f.id} onClick={() => void removeUploaded(f)}>
              <X size={16} strokeWidth={2} aria-hidden />
            </Button>
          )}
        </div>
      ))}

      {/* 업로드에 실패하고 남은 파일. 이 화면에서 올리다 실패한 줄과 같은 모양(빨간 바탕, 아래 오류 문구, X로 지우기) */}
      {stuck.map((f) => (
        <div key={f.id} className="flex flex-col gap-2 rounded-md bg-danger-bg px-4 py-3">
          <div className="flex items-center gap-2">
            <TriangleAlert size={16} strokeWidth={2} className="shrink-0 text-danger-text" aria-hidden />
            <span className="min-w-0 flex-1 truncate text-ink-2">{f.originalName}</span>
            {editable && handlers && (
              <Button
                size="compact"
                variant="ghost"
                aria-label={`업로드에 실패한 ${f.originalName} 지우기`}
                disabled={removing === f.id}
                onClick={() => void removeUploaded(f)}
              >
                <X size={16} strokeWidth={2} aria-hidden />
              </Button>
            )}
          </div>
          <p className="m-0 text-caption text-danger-text">{removeError[f.id] ?? '업로드에 실패했어요. 삭제한 뒤 다시 올려 주세요.'}</p>
        </div>
      ))}

      {pending.map((p) => (
        <div key={p.key} className={cn('flex flex-col gap-2 rounded-md px-4 py-3', p.error ? 'bg-danger-bg' : 'bg-surface-sunken')}>
          <div className="flex items-center gap-2">
            {p.error ? (
              <TriangleAlert size={16} strokeWidth={2} className="shrink-0 text-danger-text" aria-hidden />
            ) : (
              <FileText size={16} strokeWidth={2} className="shrink-0 text-ink-2" aria-hidden />
            )}
            <span className="min-w-0 flex-1 truncate text-ink-2">{p.file.name}</span>
            {!p.error && (
              <span className="shrink-0 text-caption text-ink-3 tabular-nums">{p.progress > 0 ? `${Math.round(p.progress * 100)}%` : '올리는 중'}</span>
            )}
            {p.error && (
              <Button size="compact" variant="ghost" disabled={removing !== null && removing === p.fileId} onClick={() => void retry(p)}>
                <RotateCw size={16} strokeWidth={2} aria-hidden />
                다시 시도
              </Button>
            )}
            <Button
              size="compact"
              variant="ghost"
              aria-label={p.error ? `업로드에 실패한 ${p.file.name} 지우기` : `${p.file.name} 올리기 취소`}
              disabled={removing !== null && removing === p.fileId}
              onClick={() => {
                if (p.error) void dismiss(p)
                else p.controller.abort()
              }}
            >
              <X size={16} strokeWidth={2} aria-hidden />
            </Button>
          </div>
          {p.error ? (
            <p className="m-0 text-caption text-danger-text" role="alert">
              {(p.fileId && removeError[p.fileId]) || p.error}
            </p>
          ) : (
            <div
              role="progressbar"
              aria-label={`${p.file.name} 올리는 중`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(p.progress * 100)}
              className="h-1 overflow-hidden rounded-full bg-line-control"
            >
              {/* 폭 대신 가로 크기(scaleX)를 바꿔 매끄럽게 */}
              <div className="h-full origin-left bg-action transition-transform" style={{ transform: `scaleX(${p.progress})` }} />
            </div>
          )}
        </div>
      ))}

      {editable && handlers && !full && (
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          // 안쪽 버튼 위로 지나갈 때는 영역을 벗어난 게 아니므로 테두리를 유지한다
          onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDragOver(false)}
          onDrop={onDrop}
          // 카드 안에 또 상자를 두지 않는다. 끌어 놓는 동안에만 테두리를 보여 준다
          className={cn('flex flex-wrap items-center gap-3 rounded-md', dragOver && 'outline-2 outline-offset-4 outline-line-control outline-dashed')}
        >
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            multiple={maxFiles > 1}
            tabIndex={-1} // 보이지 않는 칸에 Tab이 멈추지 않게. 키보드는 아래 버튼으로 연다
            aria-hidden
            className="sr-only"
            onChange={(e) => {
              add(e.target.files)
              e.target.value = '' // 같은 파일을 다시 고를 수 있게
            }}
          />
          <Button
            ref={pickerRef}
            id={id}
            size="compact"
            // 점선: 아직 채우지 않은 자리라는 뜻. 입력칸(44px)보다 낮게 해 입력칸으로 보이지 않게 한다
            className={cn('border-dashed', invalid && 'border-danger-line')}
            aria-label={`${field.label} 파일 첨부`}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            onClick={() => inputRef.current?.click()}
          >
            <Paperclip size={16} strokeWidth={2} aria-hidden />
            파일 첨부
          </Button>
          <span className="text-caption text-ink-3">
            <span className="hidden md:inline">여기에 끌어 놓아도 돼요. </span>
            {ruleText}
          </span>
        </div>
      )}

      {editable && full && files.length > 0 && pending.length === 0 && (
        <p className="m-0 text-caption text-ink-3">다른 파일로 바꾸려면 지금 파일을 지운 뒤 올려 주세요.</p>
      )}
      {!editable && files.length === 0 && <div className="flex min-h-control-h items-center rounded-md bg-surface-sunken px-4 text-ink-2">올린 파일 없음</div>}
      {message && (
        <p className="m-0 text-caption text-danger-text" role="alert">
          {message}
        </p>
      )}
    </div>
  )
}
