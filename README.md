# KT디지털인재장학생 통합 운영 플랫폼 Frontend

미리보기: https://kt-dtalent-platform.github.io/frontend/ (main에 머지할 때마다 자동으로 올라가는 목업 화면)

장학생은 서류를 내고, 담당자는 제출물을 검토하는 웹 서비스의 프론트엔드입니다.

처음 맡았다면 [인수인계 문서](./docs/README.md)부터 봅니다. 서비스 구성, 화면 목록, 배포, 문제 해결, 결정 기록이 있습니다.

## 시작하기

Node 22.22.0 이상이 필요합니다(react-router 기준). 팀은 Node 24를 씁니다.

```bash
npm install
cp .env.example .env   # 처음 한 번
npm run dev            # http://localhost:5173
```

개발 서버는 기본으로 목업 응답(MSW)을 씁니다. 백엔드 없이도 화면이 돌아갑니다.
로컬 백엔드와 붙일 때는 백엔드를 `localhost:8080`에 띄운 뒤 `.env`에서 `VITE_USE_MOCK=false`로 바꾸고 개발 서버를 다시 켭니다. 개발 서버가 `/v1` 요청을 백엔드로 넘겨 주므로(프록시) CORS 설정이 필요 없습니다. 백엔드 주소가 다르면 `VITE_BACKEND_ORIGIN`을 바꿉니다.

| 명령 | 하는 일 |
| --- | --- |
| `npm run dev` | 개발 서버 |
| `npm run build` | 타입 검사 후 배포용 빌드 |
| `npm run lint` | 코드 검사(oxlint) |
| `npm run tokens` | `design/tokens.json`에서 `src/styles/tokens.css` 생성 |

### 환경 변수(`.env`)

| 이름 | 기본값 | 뜻 |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `/v1` | API 경로 앞부분 |
| `VITE_USE_MOCK` | `true` | 개발 서버에서 목업(MSW)을 쓸지 |
| `VITE_BACKEND_ORIGIN` | `http://localhost:8080` | 목업을 끄거나 일부만 실제 서버로 보낼 때 개발 서버가 넘겨 줄 백엔드 주소 |
| `VITE_LIVE_API` | 비움 | 목업을 켠 채 일부 API만 실제 서버로. 묶음 이름을 쉼표로(auth, scholars, tasks, requests, review, all) |

배포 빌드는 목업을 끄고 같은 주소의 `/v1`을 부릅니다. 서버 주소를 빌드에 넣지 않습니다.

## 배포

main에 머지하면 저절로 배포됩니다. 따로 할 일은 없습니다.

| 워크플로 | 하는 일 |
| --- | --- |
| CI | 린트, 토큰 동기화, 타입 검사와 빌드. PR마다 돌아감 |
| 배포 | 실제 서비스. S3에 올리고 CloudFront 캐시를 비움 |
| 미리보기 사이트 | 목업으로 도는 GitHub Pages |

필요한 저장소 변수와 CloudFront 규칙은 [배포와 운영](./docs/operations.md)에 있습니다.

## 스택

React 19, TypeScript, Vite, React Router, Tailwind CSS 4, TanStack Query, React Hook Form + Zod, MSW, Pretendard, lucide-react

## 폴더

```
docs/                  인수인계 문서 (구성, 화면 목록, 배포, 문제 해결, 결정 기록)
design/tokens.json     디자인 토큰 원본 (디자인 시스템과 같은 파일)
scripts/               토큰 변환 스크립트
src/
  app/                 라우터, 공통 Provider, 레이아웃
  pages/               화면 단위 (scholar/, manager/)
  components/ui/       버튼, 상태 배지 같은 공통 컴포넌트
  api/                 API 호출과 Query 훅 (기능별 파일)
  mocks/               MSW 목업 핸들러
  lib/                 작은 도구 함수
  styles/tokens.css    자동 생성. 직접 고치지 않습니다.
```

## 디자인 토큰

색, 글자 크기, 모서리, 높이는 `design/tokens.json` 한 곳에서 정합니다. 값을 바꾸려면 이 파일을 고치고 `npm run tokens`를 실행합니다. 화면 코드에는 색 값(#161616)을 직접 쓰지 않고 `text-ink`, `bg-canvas`, `h-control-h` 같은 토큰 이름을 씁니다. Tailwind 기본 색(blue-500 등)은 꺼 두었습니다.

## KT 서체

상단 바 글자(Light)와 로그인 제목(Medium)은 재단이 준 KT 서체를 씁니다. 재단 자료라 공개 레포에 올리지 않고 `public/fonts/kt/`는 `.gitignore`에 있습니다.

- 파일이 없으면 같은 굵기의 Pretendard로 보입니다(목업 미리보기 사이트도 그렇습니다).
- 개발 환경에서 보려면 담당자에게 `KTfont-Light.woff2`, `KTfont-Medium.woff2`를 받아 `public/fonts/kt/`에 둡니다.
- Medium은 로그인 제목 '디지털인재장학생' 여덟 글자만 담았습니다(4KB). 다른 글자에 Medium을 쓰려면 파일을 다시 만들어야 합니다.
- 배포 서버는 S3 버킷의 `fonts/kt/`에 같은 파일을 한 번 올려 둡니다. 배포 워크플로는 이 폴더를 지우지 않습니다.

작업 방식과 커밋 규칙은 [CONTRIBUTING.md](./CONTRIBUTING.md)에 있습니다.
