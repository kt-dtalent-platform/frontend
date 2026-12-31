# 화면 목록

화면마다 주소, 파일, 부르는 API입니다. 2027-01-01 main 코드에서 뽑았습니다. API 앞에는 모두 `/v1`이 붙습니다.
화면 ID는 팀 노션 화면 목록과 같습니다. `src/app/router.tsx` 주석에도 대부분 적혀 있습니다.

## 공통

| ID | 화면 | 주소 | 파일 | API |
| --- | --- | --- | --- | --- |
| C01 | 로그인 | `/login` | `pages/LoginPage.tsx` | `POST /auth/login` |
| C01 | 첫 로그인 비밀번호 변경 | `/password` | `pages/PasswordChangePage.tsx` | `PATCH /auth/password`, `GET /me` |
| - | 로그아웃 | `/logout` | `pages/LogoutPage.tsx` | `POST /auth/logout` |
| - | 첫 주소 | `/` | `app/RequireAuth.tsx` (`RootRedirect`) | 로그인한 역할에 맞는 첫 화면으로 보냄 |
| - | 없는 주소 | 그 밖 | `pages/NotFoundPage.tsx` | - |

모든 화면 공통: 로그인하지 않았으면 `/login`으로 보냅니다(`RequireAuth`). 401이면 `POST /auth/refresh`로 한 번 재발급합니다(`api/client.ts`).

## 장학생

| ID | 화면 | 주소 | 파일 | API |
| --- | --- | --- | --- | --- |
| S01 | 내 할 일 | `/tasks` | `pages/scholar/MyTasksPage.tsx` | `GET /me/tasks`, `GET /me/submissions`(끝난 일) |
| S02 | 제출 | `/tasks/:requestId` | `pages/scholar/SubmissionPage.tsx` | `GET /me/submissions/:requestId`, `PUT .../draft`, `POST .../submit`, `POST .../resubmit` |
| S02 | 제출: 파일 | (제출 화면 안) | `api/files.ts`, `components/form/FileField.tsx` | `POST /submissions/:id/files/presign` → S3에 PUT → `POST .../files/:fileId/complete`, `DELETE /files/:fileId`, `POST .../files/:fileId/analysis` |
| S04 | 내 정보 | `/me` | `pages/scholar/MyInfoPage.tsx` | `GET /me`, `GET /me/bank-account` |
| S04 | 비밀번호 변경 | `/me/password` | `pages/scholar/MyPasswordPage.tsx` | `PATCH /auth/password`, `GET /me` |
| S04 | 장학금 받을 계좌 | `/me/bank-account` | `pages/scholar/MyBankAccountPage.tsx` | `GET`, `PATCH /me/bank-account` |

## 담당자

| ID | 화면 | 주소 | 파일 | API |
| --- | --- | --- | --- | --- |
| A08 | 홈 | `/manager` | `pages/manager/ManagerHomePage.tsx` | `GET /dashboard/manager` |
| A04 | 요청 관리 | `/manager/requests` | `pages/manager/RequestsPage.tsx` | `GET /requests` |
| A03 | 요청 만들기 | `/manager/requests/new` | `pages/manager/RequestCreatePage.tsx` | `GET /request-templates`, `GET /programs/:id/cohorts`, `POST /requests`, `POST /requests/:id/publish` |
| A03 | 작성 중 요청 고치기 | `/manager/requests/:requestId/edit` | `pages/manager/RequestEditPage.tsx` | `GET`, `PATCH /requests/:id`, `POST .../publish` |
| A01 | 제출 현황 | `/manager/requests/:requestId` | `pages/manager/RequestSubmissionsPage.tsx` | `GET /requests/:id/submissions`, `GET /requests/:id/export`(엑셀), `POST .../close`(마감), `POST .../targets/sync`(대상 다시 맞추기), `GET`, `PATCH .../targets/:scholarId/deadline`(마감 연장) |
| A02 | 개별 검토 | `/manager/submissions/:submissionId` | `pages/manager/SubmissionReviewPage.tsx` | `GET /submissions/:id`, `GET .../files/:fileId/url`(원본), `POST .../confirm`, `POST .../revision`, `GET /requests/:id/submissions`(이전과 다음), `GET /requests/:id/targets/:scholarId/deadline` |
| A05 | 장학생 | `/manager/scholars` | `pages/manager/ScholarsPage.tsx` | `GET /scholars`, `PATCH /scholars/status`(여러 명), `GET /scholars/export`(엑셀), `GET /programs/:id/cohorts` |
| A05 | 장학생 상세 | `/manager/scholars/:scholarId` | `pages/manager/ScholarDetailPage.tsx` | `GET`, `PATCH /scholars/:id`, `PATCH /scholars/:id/status`, `GET /schools`, `GET /scholars/login-notices` |
| A06 | 장학생 등록 | `/manager/scholars/new` | `pages/manager/ScholarCreatePage.tsx` | `POST /scholars`, `GET /schools`(학교 검색), `GET`, `POST /programs/:id/cohorts`(기수, 새 기수), `GET /scholars/login-notices` |
| A07 | 장학생 일괄 등록(엑셀) | `/manager/scholars/import` | `pages/manager/ScholarImportPage.tsx` | `POST /scholars/bulk`, `GET`, `POST /programs/:id/cohorts`(기수, 새 기수), `GET /scholars/login-notices`. 엑셀은 브라우저가 읽음(`lib/readXlsx.ts`) |
| - | 로그인 안내 보내기 | (장학생 목록, 상세, 등록 결과에서 여는 다이얼로그) | `pages/manager/LoginNoticeDialog.tsx` | `POST /scholars/login-notices`, `GET`, `PUT /scholars/login-notices/sender` |

`/manager/submissions`는 예전 주소라 요청 관리로 보냅니다.

## 목업과 실제 서버

- 목업 응답은 `src/mocks/handlers.ts`에 모여 있습니다. 위 API마다 목업이 있습니다.
- 실제 서버로 보낼 API는 `.env`의 `VITE_LIVE_API`로 묶음 단위로 고릅니다. 묶음과 경로는 `src/mocks/live.ts`의 `groups`에 있습니다.
