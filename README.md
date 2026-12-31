# 비우어 (biueo)

[![CI & Deploy](https://github.com/mmmphyun/biueo/actions/workflows/ci-deploy.yml/badge.svg)](https://github.com/mmmphyun/biueo/actions/workflows/ci-deploy.yml)

로그인과 서버 저장 없이 브라우저에서 바로 생각을 정돈하는 100% Local-First 이완 웹앱입니다.
배포 주소: [https://biueo.web.app](https://biueo.web.app)

## 프로젝트 소개 및 설계 원칙

비우어는 상단 직인쇄 탭(`책장 · 고양이`)으로 전환하는 두 가지 독립 이완 공간을 제공합니다.
라우팅은 0-의존성 History API 라우터(`src/shared/router/moduleRouter.ts`)가 담당하며, 루트(`/`) 진입 시 로컬 설정에 저장된 `lastActiveModuleId`를 복원합니다.

- **100% Local-First 저장**: 책 배치, 한 줄 메모, 볼륨·기본 설정은 브라우저 `IndexedDB`(`biueo-db` v1)에 저장합니다. 수동 라이트·다크 모드(`biueo:color-mode`), 직전 테마(`biueo:last-theme`), 음소거(`biueo:audio-enabled`), 고양이 안내 확인 여부(`biueo:cat-hint-seen`)는 `localStorage`에 별도로 저장하며, 백업과 복원은 JSON v1 파일로 직접 수행합니다.
- **제한된 네트워크 경계**: `firebase.json`이 `connect-src 'self'`, `script-src 'self'`, `frame-ancestors 'none'` 헤더를 적용합니다(`style-src`의 `'unsafe-inline'`, `font-src`의 `data:`, `img-src`의 `data: blob:` 허용). 외부 요청은 `fonts.googleapis.com`, `fonts.gstatic.com`, `cdn.jsdelivr.net`에서 `IBM Plex Sans KR`·`Pretendard` 웹폰트를 불러오는 범위로 한정됩니다.
- **무실패·무압박 UX**: 로그인, 점수, 타이머, 스트릭, 오답 버저, 텍스트 축하 팝업, 첫 접속 자동 모달을 두지 않습니다.
- **프로시저럴 그래픽·사운드**: Canvas 2D 무외곽선 과슈·리소그래프 질감을 실시간으로 베이킹합니다. 외부 일러스트 PNG나 오디오 파일은 사용하지 않으며, 정적 아이콘은 `scripts/generate-pwa-icons.mjs`가 생성한 `favicon.svg` 1종과 PNG 4종(매니페스트 등록 3종 + Apple 터치 아이콘 1종)만 포함합니다.

> [!NOTE]
> 비우어는 공개된 인지신경과학·긍정심리학 논문(`Bolier et al., 2013` 등)을 참고해 일상 속 짧은 정돈을 돕는 도구입니다. 의학적 진단이나 임상 치료를 대신하지 않습니다.

## 주요 공간 및 기능

### 책장 (`/shelf`)

- **닫힌 유리문 흔들기**: 책장 프레임 드래그, `Space` 길게 누르기, 모바일 `DeviceMotionEvent`로 책장을 흔들 수 있습니다. `src/modules/bookshelf/physics/chaosWorld.ts`가 `WALL_THICKNESS = 140`(CSS px 1:1 매핑), 고정 서브스텝 `1/120s`, 최대 속도 `28`, 2.5D 깊이(`depthZ`) 기반 전도·미끄러짐 경쟁 물리를 계산합니다.
- **유리문 열림 분기**: 황동 걸쇠 클릭 또는 `Enter` 키로 문을 열고 닫습니다. 흔든 뒤 열면 이탈한 책들이 데스크 여백으로 쏟아지고(`desk_spill`), 정돈 상태에서 열면 제자리에 머뭅니다. 미배치 책이 남아 있어도 문을 닫을 수 있으며, 유효한 칸 밖에 놓은 책은 중력 낙하(`desk_drop`)로 정지합니다.
- **키네마틱 자석 스냅**: `slotSystem.ts`(`src/modules/bookshelf/physics/slotSystem.ts`)가 동적 칸 수용 폭(`sum(widths) + (n - 1) * 0.012 <= 0.94`)과 쓰러진 책 옆 자유 구간 삽입을 판정합니다. 터치 입력에는 반경 `28px` 근접 자석 선택과 `-48px` 수직 들림 오프셋을 적용합니다.
- **격자 프리셋과 다중 서가**: 기본 `3×3`(9칸, 36권)과 대형 `5×3`(15칸, 60권) 프리셋을 지원합니다. 세로 화면(`width / height < 1.1`)에서는 `5×3`을 시각적으로 `3×5`로 전치합니다. 모든 책에 메모를 채우면 상단 `+ 새 서가` 버튼이 열리며, `?` 안내 모달의 `데이터` 탭에서는 언제든 `Vol. N+1` 새 서가를 추가할 수 있습니다. 이전 서가도 읽기 전용으로 잠기지 않고 동일하게 흔들기·정리·편집할 수 있습니다.
- **5종 계층 질서 감지와 순수 감각 보상**: `orderDetector.ts`가 칸·행·전체 범위에서 `hue`, `height`(단조 또는 대칭 아치), `thickness`, `motif` 질서를, 칸(`compartment`) 범위에서 `written`(`3 <= written < total` 가드) 질서를 판별합니다. 보상은 텍스트 없이 전달합니다. Tier 0(자유 완결)은 크림빛 숨결 효과를 재생하고, Tier 1-3은 파스텔 웨이브·별빛(`orderCelebration.ts`), Web Audio 화음(`foleySynth.ts`), 지원 기기(Android) 점진적 햅틱을 재생합니다.
- **1페이지 로컬 리츄얼 메모**: 문이 열린 상태에서 책을 짧게 누르면(마우스 `< 6px`·`< 220ms`, 터치 `< 14px`·`< 360ms`) 네이티브 `<dialog>`(`BookNoteDialog.tsx`)가 열립니다. 4축×4변형 16문항(`강점 회고`, `오늘의 행동`, `자기격려`, `작은 감사`) 중 책 시드에 맞는 질문 1개를 고정 배정하며 최대 280자까지 저장할 수 있습니다. 글을 남기면 책갈피 리본을 다시 베이킹하고, 내용을 비우면 기록(`null`)을 삭제합니다.

### 원목 고양이 두더지 상자 (`/cat`)

- **2.5D 원목 5구·5발판 상자**: 자작나무 원목 상자(`boxLayout.ts`, `boxBaker.ts`)와 5색 과슈 펠트 쥐(`coral`, `butter`, `sage`, `slate`, `oat`)를 제공합니다.
- **발판 깊이와 역반동 물리**: `leverPhysics.ts`가 짧게 누를 때 빼꼼(`0.36`), `240ms` 이상 누르거나 아래로 `22px` 이상 끌 때 완전 상승(`1.0`)을 처리합니다. 멀티터치와 숫자 키 `1`-`5` 동시 입력을 지원하며, 고양이 앞발 타격 시 발판이 위로 튕겨 올라오는 역반동을 전달합니다.
- **10종 품종**: `catBreeds.ts`에 뾰족 귀 7종, 접힌 귀 스코티시 폴드 2종, 희귀 이스터에그(`반접힌 귀 오드아이`, `6%` 확률) 1종이 담겨 있습니다. 상단 `다른 고양이` 버튼으로 직전 품종을 제외한 다른 고양이를 부릅니다.
- **9상태 행동 머신**: `catStateMachine.ts`가 `WATCHING_IDLE`, `PEEK_CURIOUS`, `AMBUSH_WAIT`, `CONFUSED_DUAL`, `WINDUP_POUNCE`, `BAT_STRIKE`(발바닥 도장 잔상 포함), `MISS_LOOK_IN_HOLE`, `DROWSY_BLINK`, `SLEEPING_ON_BOX` 상태를 전환합니다. 12초 동안 입력이 없으면 `DROWSY_BLINK`(약 1.9초)를 거쳐 스스로 잠들며, 고양이 머리 클릭이나 `Space`/`Enter`로 수면 상태를 전환할 수 있습니다(수동 전환 시 약 0.85초).
- **프로시저럴 폴리 사운드**: `catFoleySynth.ts`가 나무 발판 딸깍음, 솜방망이 톡음, 잠들 때의 26Hz 저주파 골골송을 합성합니다. 합성 야옹 소리는 의도적으로 제외했습니다.

### 공통 테마 · 저장 · PWA

- **8종 큐레이션 테마**: 라이트 4종(`세이지`, `슬레이트`, `라벤더`, `미스트`)과 다크 4종(`차콜`, `파인`, `더스크`, `엄버`)이 WCAG AA(`>= 4.5:1`) 대비를 만족합니다. OS `prefers-color-scheme`와 동기화되며, 색을 바꿀 때 직전 테마를 제외하고 랜덤 선택합니다. `meta[name="theme-color"]`도 함께 갱신합니다.
- **IndexedDB와 JSON v1 백업**: `src/storage/db.ts`는 `biueo-db` v1(`volumes`, `preferences` 스토어)에 상태를 저장하며, IndexedDB를 쓸 수 없는 환경에서는 메모리 폴백으로 전환합니다. 첫 메모 저장 시 세션당 1회 `navigator.storage.persist()`를 요청합니다. `src/storage/backup.ts`는 스키마를 엄격히 검증하고 요약 미리보기 확인 뒤 전체 데이터를 교체합니다.
- **오프라인 PWA**: `vite-plugin-pwa`(`autoUpdate`, `runtimeCaching: []`)로 동일 출처 앱 셸을 프리캐시해 오프라인에서도 열립니다.

## 조작 방법 및 키보드 단축키

| 공간 | 동작 | 입력 |
| :--- | :--- | :--- |
| 책장 (`/shelf`) | 책장 흔들기 | 프레임 드래그, `Space` 홀드, 휴대폰 흔들기 |
| 책장 (`/shelf`) | 유리문 열기·닫기 | 황동 걸쇠 클릭, `Enter` |
| 책장 (`/shelf`) | 책 선택·이동 | 드래그 앤 드롭, 방향키, `Home`/`End` |
| 책장 (`/shelf`) | 책 집기·꽂기 | `Space` |
| 책장 (`/shelf`) | 1페이지 메모 열기 | 책 짧은 탭, `M` |
| 책장 (`/shelf`) | 책상에 내려놓기 | `Backspace`, `Delete` |
| 책장 (`/shelf`) | 메모 저장 / 창 닫기 | `Ctrl / Cmd + Enter` / `Esc` |
| 고양이 (`/cat`) | 펠트 쥐 빼꼼·상승 | 발판 누르기·끌기, 캔버스 포커스 시 `1`-`5` |
| 고양이 (`/cat`) | 재우기·깨우기 | 고양이 머리 클릭, 캔버스 포커스 시 `Space`/`Enter` |

## 시스템 아키텍처

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {
  'lineColor': '#94a3b8',
  'edgeLabelBackground': '#334155',
  'clusterBkg': '#f1f5f9',
  'clusterBorder': '#94a3b8',
  'titleColor': '#0f172a'
}}}%%
flowchart TB
    subgraph shellTier["UI 셸 · 라우팅"]
        appChrome["AppChrome 직인쇄 UI"]
        router["History 라우터 (/shelf, /cat)"]
        dialogs["네이티브 dialog (도움말 · 메모)"]
    end

    subgraph moduleTier["독립 캔버스 엔진"]
        shelfEngine["Bookshelf (Matter.js · slotSystem)"]
        catEngine["CatBox (leverPhysics · 9상태 AI)"]
        foley["Web Audio 폴리 합성기"]
    end

    subgraph persistTier["로컬 저장"]
        idb[("IndexedDB biueo-db")]
        backup["JSON v1 백업 검증"]
        localStore[("localStorage (테마 · 음소거)")]
    end

    router --> shelfEngine
    router --> catEngine
    appChrome --> foley
    shelfEngine --> idb
    dialogs --> backup
    appChrome --> localStore

    classDef shellNode fill:#dbeafe,stroke:#2563eb,color:#1e3a8a,stroke-width:1.5px
    classDef engineNode fill:#dcfce7,stroke:#059669,color:#064e3b,stroke-width:1.5px
    classDef storeNode fill:#fef3c7,stroke:#d97706,color:#78350f,stroke-width:1.5px

    class appChrome,router,dialogs shellNode
    class shelfEngine,catEngine,foley engineNode
    class idb,backup,localStore storeNode

    style shellTier fill:#eff6ff,stroke:#60a5fa,color:#1e3a8a
    style moduleTier fill:#ecfdf5,stroke:#34d399,color:#064e3b
    style persistTier fill:#fffbeb,stroke:#fbbf24,color:#78350f
```

### 디렉토리 구조

```text
src/
├── components/           # 공용 도움말·연구 근거·데이터 관리 모달 (HelpDialog)
├── modules/
│   ├── bookshelf/        # 책장 엔진(Matter.js, slotSystem, 질서 감지, 폴리, 키보드)
│   └── catbox/           # 고양이 상자 엔진(10품종, 9상태 AI, 지렛대 물리, 골골송 폴리)
├── shared/               # 8종 테마, History 라우터, 과슈 캔버스 유틸, 직인쇄 UI 셸
├── storage/              # IndexedDB(biueo-db v1) 및 JSON v1 백업 검증기
└── types/                # 동결된 도메인·저장소·엔진 계약 타입 (contracts.ts)
scripts/                  # PWA 아이콘 생성기 및 PWA 설정 회귀 테스트
docs/                     # 제품 계획(PLAN), 계약서(CONTRACTS), 진행 로그(PROGRESS)
.github/workflows/        # Keyless OIDC 기반 CI 및 Firebase Hosting 배포
firebase.json             # 캐시·CSP·보안 헤더 및 SPA 리라이트 설정
```

## 기술 스택 및 배포·보안 파이프라인

| 영역 | 구성 | 역할 |
| :--- | :--- | :--- |
| 프론트엔드 | React 19, TypeScript, Tailwind CSS v4, Canvas 2D | 직인쇄 최소 UI 및 과슈 질감 캔버스 |
| 물리·오디오 | Matter.js, Web Audio API | 강체·지렛대 물리 및 실시간 폴리 합성 |
| 저장·PWA | IndexedDB, `vite-plugin-pwa` | 로컬 영속화 및 동일 출처 오프라인 캐시 |
| 빌드·테스트 | Vite 8, Vitest | 번들 빌드 및 19개 파일(89개) 단위 테스트 |
| 배포·보안 | GitHub Actions (OIDC), Firebase Hosting | Keyless 배포 및 CSP·보안 헤더 적용 |

`.github/workflows/ci-deploy.yml`은 Node.js 22 환경에서 `verify` 잡(`npx tsc --noEmit` -> `npx vitest run` -> `npm run build` -> `npm audit --omit=dev --audit-level=high`)을 실행합니다.
PR은 `pr-<번호>` 프리뷰 채널(7일 만료)에, `main` 푸시와 `workflow_dispatch` 수동 실행은 `staging` 채널(7일 만료)에 GCP Workload Identity Federation(Keyless OIDC)으로 배포하며, `production` 환경 수동 승인 후 `https://biueo.web.app` 라이브 채널에 반영합니다.

## 로컬 실행 및 검증

Node.js 22 환경을 권장합니다(`.github/workflows/ci-deploy.yml` 기준).

```bash
npm ci
npm run dev
```

| 명령어 | 실행 내용 |
| :--- | :--- |
| `npm run dev` | Vite 로컬 개발 서버 실행 |
| `npm run typecheck` | `tsc --noEmit` 타입 검사 |
| `npm test` | `vitest run` 단위 테스트 실행 |
| `npm run build` | 타입 검사 후 프로덕션 번들 빌드 |
| `npm run preview` | 빌드 결과물(`dist/`) 로컬 미리보기 |

## 참고 연구 및 내부 문서

<details>
<summary>참고 연구 근거 (6편)</summary>

- **Holmes et al. (2009, 2010)** — 시공간 과제와 시각 잔상 감소 (언어 과제와 비교). *PLoS ONE*, 4(1), e4153 / 5(11), e13706. DOI: [`10.1371/journal.pone.0004153`](https://doi.org/10.1371/journal.pone.0004153), [`10.1371/journal.pone.0013706`](https://doi.org/10.1371/journal.pone.0013706)
- **Hobson et al. (2018)** — 의례(Ritual)의 주의 고정과 정서 조절 통합 종설. *Personality and Social Psychology Review*, 22(3), 260-284. DOI: [`10.1177/1088868317734944`](https://doi.org/10.1177/1088868317734944)
- **경성현·김주환·김재진 외 (2017)** — 감사 명상 중 심박수 감소 및 뇌-심장 연결성 변화. *Scientific Reports*, 7, 5058. DOI: [`10.1038/s41598-017-05520-9`](https://doi.org/10.1038/s41598-017-05520-9)
- **Cascio, Falk et al. (2016)** — 자기확언과 미래지향 성찰의 보상 회로 활성. *Social Cognitive and Affective Neuroscience*, 11(4), 621-629. DOI: [`10.1093/scan/nsv136`](https://doi.org/10.1093/scan/nsv136)
- **Seligman et al. (2005)** — 강점 활용, Three Good Things, 감사 기록의 무작위 대조 검증. *American Psychologist*, 60(5), 410-421. DOI: [`10.1037/0003-066X.60.5.410`](https://doi.org/10.1037/0003-066X.60.5.410)
- **Bolier et al. (2013)** — 긍정 심리 개입 39편 메타분석(안녕감 g = 0.20-0.34, 우울 증상 g = 0.23) 및 효과 크기 한계. *BMC Public Health*, 13, 119. DOI: [`10.1186/1471-2458-13-119`](https://doi.org/10.1186/1471-2458-13-119)

</details>

- [`docs/PLAN.md`](docs/PLAN.md): 제품 철학, 확정 결정, 명시적 비목표(Non-Goals), Phase 0-4 로드맵
- [`docs/CONTRACTS.md`](docs/CONTRACTS.md): 동결된 TypeScript 타입, IndexedDB·JSON v1 스키마, 정규화 좌표, 질서 감지 규칙
- [`docs/PROGRESS.md`](docs/PROGRESS.md): 단계별 완료 현황 및 검증 기록
