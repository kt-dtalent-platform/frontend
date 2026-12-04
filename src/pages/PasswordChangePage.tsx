import { Link, Navigate, useNavigate } from 'react-router'
import { roleHome, useMe } from '../api/auth'
import { ApiError } from '../api/client'
import { tokenStore } from '../api/token'
import type { Role } from '../api/types'
import { PasswordChangeForm } from '../components/form/PasswordChangeForm'
import { ErrorState, FullPageLoading } from '../components/ui/StateView'
import { usePageTitle } from '../lib/usePageTitle'
import { AuthLayout } from '../app/layouts/AuthLayout'

// C01 첫 로그인 비밀번호 변경: 재단이 준 임시 비밀번호로 처음 로그인하면 여기서 바꾼 뒤 시작한다
export function PasswordChangePage() {
  usePageTitle('비밀번호 변경')
  const me = useMe()
  if (!tokenStore.loggedIn() || (me.error instanceof ApiError && me.error.status === 401)) return <Navigate to="/login" replace />
  if (me.isPending) return <FullPageLoading />
  if (me.isError) {
    return (
      <div className="mx-auto max-w-page-form px-4 py-12">
        <ErrorState error={me.error} onRetry={() => me.refetch()} />
      </div>
    )
  }
  if (me.data && !tokenStore.mustChangePassword()) return <Navigate to={roleHome(me.data.role)} replace />
  return <ChangeForm email={me.data.email} role={me.data.role} />
}

function ChangeForm({ email, role }: { email: string; role: Role }) {
  const navigate = useNavigate()
  return (
    <AuthLayout>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h2 className="m-0 text-title-2">비밀번호 변경</h2>
          <p className="m-0 text-balance text-ink-2">받은 임시 비밀번호를 새 비밀번호로 바꿔 주세요.</p>
        </div>
        <PasswordChangeForm email={email} mode="first" onDone={() => navigate(roleHome(role), { replace: true })} />
        <p className="m-0 text-center text-caption text-ink-3">
          내 계정이 아니라면 <Link to="/logout">로그아웃</Link>
        </p>
      </div>
    </AuthLayout>
  )
}
