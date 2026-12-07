# 비우어 (biueo) — Progress Log & Session Handover

> 새 세션 시작 시 반드시 `AGENTS.md` -> `docs/PLAN.md` -> `docs/CONTRACTS.md` -> 본 파일 순으로 읽고, 이미 확정된 설계를 재질문(재그릴링)하지 마십시오.

## Current Status
- **Active Phase**: Phase 0-4(책장) 및 2차 독립 콘텐츠 모듈(`원목 고양이 두더지 상자 /cat`) 구현·검증 완료
- **Repository State**: Phase 0-4 전체 완료 + 2차 콘텐츠 `src/modules/catbox/`(Figma 하이브리드 SVG 골격, 10종 품종[뾰족 귀 7·접힌 귀 2·반접힌 귀 오드아이 이스터에그 1], 2.5D 5구 5발판 원목 상자·과슈 펠트 쥐 5색, 빼꼼/전체 깊이·멀티터치·역반동 물리, 9상태 행동 머신, 목재·솜방망이·28Hz 저주파 골골송 폴리, `/cat`·`/shelf` 라우터 및 직인쇄 전환 탭) 구현 및 데스크톱·모바일 라이브 브라우저 검수 완료. 후속 과제: `?` 도움말 모달 고양이 근거 탭 및 서가 완결 Soft Fork 연결(별도 PR).

## Completed Milestones
- [x] 핵심 컨셉 및 6편 검증 논문 근거 조사 (Holmes 2009/2010, Hobson 2018, Kyeong·김주환·김재진 2017, Cascio 2016, Seligman 2005, Bolier 2013 — 철회 논문 Brooks 2016 제거 및 적용 한계 명시)
- [x] *A Little to the Left* 4장 시각 레퍼런스 분석 및 무외곽선 과슈·리소그래프 스택 확정 (`Rough.js`·`PixiJS`·`ThreeRT`·외부 PNG 에셋 제외)
- [x] 제품 그릴링 완료 (`3×3` 기본 + `5×3` 대형 프리셋 병행, 책당 1페이지 + Vol. 2 완전 동등 확장, 완결 Soft Fork, 무텍스트 순수 감각 보상, `?` 버튼 전용 도움말, 추후 랜덤 옵트인 설정, 모바일 28px 터치 보정, 문 열림 연속 쏟아짐·허공 낙하 물리)
- [x] **Phase 0 구현 및 게이트 통과**: 스캐폴딩, 조합론적 덱, fBm 종이·초크 입자 베이커, 3×3 책장·유리문·걸쇠·리본 렌더러
- [x] **Phase 1 구현 및 검증 완료**: `Matter.js` 밀폐 흔들기·연속 데스크 쏟아짐(`openDoorAndSpill`)·허공 중력 낙하(`desk_drop`), 키네마틱 자석 스냅(`SlotSystem`), `ShelfEngineController`, 책등 ±1.1° 기울기 및 칸 모서리 점묘 음영 보강, 모바일 28px 근접 자석 및 `-48px` 들림 오프셋, `HelpDialog`·`BookPeekDialog`
- [x] **후속 고도화 (Phase 1+)** — 2.5D 스칼라 깊이(`depthZ`) + 쿨롱 마찰 기반 전도/미끄러짐 경쟁 물리 및 쓰러진 책(`fallenDir`) 옆 자유 구간 삽입(`computeCompartmentFreeZones`)
- [x] **후속 고도화 (Phase 1+)** — 16종 리츄얼 프롬프트 풀(`4축 × 4변형`, Murmur3 결정론 배정) 및 무외곽선 직인쇄 UI(`IBM Plex Sans KR` 단일 서체, `.paper-sheet-dialog`)
- [x] **후속 고도화 (Phase 1+)** — 8종 라이트(4)·다크(4) 큐레이션 랜덤 테마(`src/shared/theme/deskThemes.ts`, WCAG AA `>= 4.5:1`, OS `prefers-color-scheme` 동기화, 직전 테마 배제 랜덤)
- [x] **후속 고도화 (Phase 1+)** — 다중 콘텐츠 확장 대비 모듈화(`src/shared/` + `src/modules/bookshelf/`) 및 데드코드 정리
- [x] **후속 고도화 (Phase 1+)** — 하단 버튼(`흔들기`·`문 열기`·`걸쇠 잠그기`) 및 1회성 유령 힌트(`GhostHint.tsx`) 제거, 통합 손 커서(`grab`/`grabbing`), 부분 배치 문 닫기 자유화, 초기 `2.5s` 유휴 글린트 + `36/36` 완결 걸쇠 흔들림, `Enter` 키 문 토글
- [x] **Phase 2 구현 및 검증 완료** — Web Audio 프로시저럴 우드·펠트 폴리(`foleySynth.ts`) 및 Android 점진적 햅틱(음소거 연동, iOS Safari 안전 폴백), 상단 우측 32×32px 직인쇄 스피커 토글(`AppChrome.tsx`), 5종 계층 질서 감지기(`orderDetector.ts`: 엄격 대칭 아치·쓰러진 책 제외·`3 <= written < total` 가드), Tier 0-3 최상위 중심 파스텔 웨이브·별빛 렌더러(`orderCelebration.ts`), 정리 중(`OPEN_TIDYING`) 칸별 실시간 시각 질서 펄스·단음 피드백(`detectLiveCompartmentOrders`: 4권 이상, 색·높이·무늬 3종 한정)
- [x] **Phase 3 구현 및 검증 완료** — `BookNoteDialog.tsx` 1페이지 리츄얼 편집(고정 질문·`16px` 자동 확장 `<textarea>`·배경/Esc 자동 저장·`[저장]`·`[비우기]`·책갈피 리본 재베이킹), `src/storage/db.ts`(`biueo-db` v1·메모리 폴백·첫 기록 시 `persist()` 1회 호출), `src/storage/backup.ts`(JSON v1 내보내기/엄격 검증/인라인 확인 복원), Vol. 2 다중 서가 동등 전환(`NewVolumeDialog.tsx`·`shelfEngine.ts` `loadVolume` 캐시 초기화), `HelpDialog.tsx` 4탭(`소개`/`사용법`/`연구 근거`/`데이터`), 전 UI `>= 14px` 및 8종 테마 WCAG AA 고대비 시맨틱 토큰, `/humanize` 기반 담백한 해요체 윤문

- [x] **Phase 4 구현 및 검증 완료** — 키보드 책 선택·이동·메모 접근성(`src/modules/bookshelf/accessibility/keyboardNav.ts`, `shelfEngine.ts`, `ShelfStage.tsx`, `HelpDialog.tsx`), `vite-plugin-pwa`(`autoUpdate` 동일 출처 앱 셸 프리캐시, `scripts/generate-pwa-icons.mjs` 5종 아이콘, `src/main.tsx` SW 등록, 동적 `meta[name="theme-color"]`), `firebase.json` PWA 캐시·CSP 헤더 보강, 중복 `.github/workflows/ci.yml` 제거, `scripts/pwaConfig.test.ts` 회귀 테스트 추가
- [x] **2차 콘텐츠 모듈 구현 (`원목 고양이 두더지 상자`, `/cat`)** — `src/shared/router/moduleRouter.ts` & `AppChrome.tsx` 직인쇄 전환 탭(`책장 · 고양이`), Figma `3:2`+`2:2` 하이브리드 SVG 골격(`catSkeleton.ts`, 뾰족 귀 뿌리 매립·접힌 귀 `back` 제거), 10종 품종(`catBreeds.ts`, 이스터에그 반접힌 귀 오드아이 `~6%`), 2.5D 원목 5구 5발판 레이아웃·베이커(`boxLayout.ts`, `boxBaker.ts`, `catBaker.ts`, 상자 뒷벽 어깨 은폐+동적 곡선 앞다리·발바닥 도장), 깊이 조절·역반동 물리(`leverPhysics.ts`), 9상태 행동 머신(`catStateMachine.ts`, 매복·혼란·허당·12초 자동/수동 잠듦), Web Audio 폴리(`catFoleySynth.ts`), `CatBoxStage.tsx`

## Latest Verification Evidence (2차 고양이 모듈 구현 완료 기준)
- `npx tsc --noEmit`: 0 errors
- `npm run build` (Vite 8.3.8 + `vite-plugin-pwa` 2.0.0): built in `313ms` (`dist/assets/index-DgkywUbD.js` `504.26 kB`, `dist/assets/index-Ba7Nybt-.css` `20.14 kB`, `dist/manifest.webmanifest` `0.59 kB`, `precache 14 entries / 533.14 KiB`)
- `npx vitest run`: **19 files, 89 tests passed** (기존 책장·공용·PWA 13파일 71테스트 + 신규 6파일 18테스트: `moduleRouter.test.ts` 3, `catBreeds.test.ts` 2, `boxLayout.test.ts` 3, `leverPhysics.test.ts` 3, `catStateMachine.test.ts` 5, `catFoleySynth.test.ts` 2)
- Live Browser Check (`http://localhost:5175/cat` 및 `/shelf`, console errors 0, page errors 0, failed network requests 0):
  - 데스크톱 `1440×900`: `/cat` 발판 홀드 시 펠트 쥐 상승 및 고양이 하향 타격 동작, 키보드 `2`/`4` 입력 및 하단 안내 숨김, `'다른 고양이'` 품종 전환(`샴` -> `올블랙 코숏` 등), `'책장'` <-> `'고양이'` 전환 후 서가 정상 렌더링 확인
  - 모바일 `390×844`: `fix(ui)` 이후 상단 크롬 1줄 정렬(`/cat` 간격 `46.11px`, `/shelf` 간격 `45.55px`, 우측 끝 `382px`, 겹침/잘림 0건) 및 5구 5발판·측면 걸쇠 화면 내 완전 수용 확인
  - **수동 확인 권장 항목**: Web Audio 실사운드(목재·톡음·28Hz 골골송) 청취 및 터치스크린 실기기 멀티터치 감도는 로컬 자동 브라우저가 아닌 사용자 기기에서 최종 확인 필요

## Phase 0 Visual Gate Verdict
- **Status**: PASS (Phase 3 반영 완료)

## Phase Checklist
- [x] **Phase 0**: 프로젝트 스캐폴딩 + 1화면 과슈·리소그래프 시각 더미 Spike (**PASS**)
- [x] **Phase 1 (+ 고도화·모듈화)**: 2.5D 전도-미끄러짐 물리 + 쓰러진 책 옆 자유 삽입 + 부분 배치 문 닫기 + `3×3`/`5×3` 프리셋 + 모바일 터치 보정 + 8종 라이트/다크 랜덤 테마 + 무외곽선 직인쇄 UI + `src/shared`·`src/modules/bookshelf` 모듈화 (**PASS**)
- [x] **Phase 2**: Web Audio 프로시저럴 폴리(`src/modules/bookshelf/audio/foleySynth.ts`) + 안드로이드 점진적 햅틱(`navigator.vibrate`, iOS Safari 미지원 한계 반영) + 5종 질서 감지기(`src/modules/bookshelf/order/orderDetector.ts`) + Tier 0-3 파스텔 웨이브·화음(**PASS**)
- [x] **Phase 3**: `<dialog>` 1페이지 로컬 리츄얼 편집(`src/modules/bookshelf/components/BookNoteDialog.tsx`) + 책갈피 리본 + `IndexedDB`(`src/storage/`) + Vol. 2 동등 확장 + JSON 백업 + 4탭 `HelpDialog` + `>= 14px` 가독성·고대비 토큰 (**PASS**)
- [x] **Phase 4**: 키보드 책 선택·이동 접근성 + PWA 오프라인 + 정적 배포 검증 (**PASS**)
- [x] **2차 콘텐츠 (`catbox` / `/cat`)**: 원목 고양이 두더지 상자 핵심 모듈·10종 품종·9상태 행동·Web Audio 폴리·전환 탭 구현 및 라이브 검수 (**PASS**)
- [ ] **후속 PR (선택)**: `?` 모달 내 고양이 근거(`Nittono et al., 2012`)·사용법 탭 추가 및 서가 완결 Soft Fork 연동
