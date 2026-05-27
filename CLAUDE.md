# CLAUDE.md

이 파일은 Claude Code가 본 프로젝트에서 작업할 때 **항상** 따르는 운영 지침이다. 상세 설계는 `docs/vocab-pwa-mvp-design.md` 참조.

## 프로젝트 정체성

- **무엇**: 개인용 단어장 PWA. 한 사람이 본인 페이스로 사용하는 오프라인 학습 도구
- **핵심 가치**: 외부 의존성 0. 서버·계정·LLM·외부 API 없이 동작
- **단위**: 학습의 단위는 **Sense** (한 단어의 한 의미). 같은 word 텍스트는 1개의 Word로 묶이고, 그 안에 여러 Sense를 가짐

## 작업 시작 전 필독

1. `docs/vocab-pwa-mvp-design.md`의 해당 섹션을 먼저 읽는다 (요청이 어느 섹션과 관련 있는지 사용자가 알려줌)
2. 기존 코드의 영향 받는 파일을 view로 확인한다
3. 변경이 데이터 모델·schemaVersion에 영향 주면 §3.6.5의 마이그레이션 3종 세트를 함께 처리한다

## 절대 금지 (MVP 1차 동안)

- ❌ **외부 네트워크 호출 추가 금지** (Web Speech API만 예외 — 브라우저 내장)
- ❌ **LLM·외부 API·SDK 의존 금지** (Anthropic, OpenAI, Google 등)
- ❌ **자동 동기화 구현 금지** (수동 export/import만)
- ❌ **사용자 설정 UI 추가 금지** (배수·임계값은 `src/constants/` 상수)
- ❌ **계정·로그인·서버 코드 금지**
- ❌ **localStorage 사용 금지** (IndexedDB만, Dexie 경유)
- ❌ **storage.ts 우회한 IndexedDB 직접 접근 금지**

위 중 하나라도 필요해 보이면 → 작업을 멈추고 사용자에게 확인을 받는다.

## 모듈 책임 경계

| 모듈 | 책임 | 금지 |
|---|---|---|
| `storage.ts` | IndexedDB CRUD, 트랜잭션, 마이그레이션, `findWordByText` | 비즈니스 로직 (큐 생성·SRS 계산 등) |
| `srs.ts` | `next(currentInterval, rating) → {interval, due}` **순수 함수** | I/O, Date.now() 외 부수 효과 |
| `review.ts` | 큐 생성·세션 흐름·평가 처리 | DB 직접 접근 (storage 경유) |
| `register.ts` | 등록 폼·자동 감지·sense 추가·발음 override | DB 직접 접근 |
| `edit.ts` | 편집·삭제·cascade·참조 무결성 재검증 | DB 직접 접근 |
| `backup.ts` | export/import·schemaVersion 마이그레이션·참조 무결성 검증 | DB 직접 접근 |
| `modes/index.ts` | 모드 레지스트리, `isEligible`, `FALLBACK_CHAIN`, `EXPOSURE_POLICY` | 출제 화면 렌더 |
| `modes/<id>.ts` | 모드별 `buildQuestion`, 채점 위임 | DB 접근, UI 렌더 |
| `slots/*` | 확장 슬롯 (1차는 noop/단순). 인터페이스 유지 | 시그니처 변경 (변경 시 설계서 갱신 동반) |
| `ui/*` | 뷰·이벤트 바인딩만 | 비즈니스 로직 (review/register/edit 호출) |

## 변경 규칙

### 데이터 모델 변경 시 (Word/Sense/ReviewLog/Snapshot)

**3종 세트를 동시에 처리한다:**

1. `schemaVersion` bump (`src/constants/` 또는 `models.ts`)
2. Dexie `db.version(N).upgrade(tx => {...})` 마이그레이션 (로컬 DB)
3. `backup.ts`의 Snapshot 마이그레이션 함수 (Import 파일)

이 셋 중 하나라도 빠지면 데이터 손상 위험. PR/커밋 단위에서 셋이 함께 변경되어야 한다.

### 모드 추가·변경 시

- `modes/<id>.ts` 파일 추가/수정
- `modes/index.ts`의 `MODE_LIST`, `FALLBACK_CHAIN`, `EXPOSURE_POLICY`, 레지스트리 동시 갱신
- `ReviewLog.mode` 타입 (`ModeId`) 갱신
- 설계서 §2.5 갱신

### 확장 슬롯 시그니처 변경 시

`slots/enricher.ts`, `slots/grader.ts`, `slots/sync.ts`의 시그니처는 안정성 보장. 변경하려면:
1. 변경 영향 설명을 사용자에게 먼저 보고
2. 설계서 §3.5의 인터페이스 시그니처 갱신
3. 그 후 코드 변경

## 코딩 스타일

- **TypeScript strict 모드.** any 회피
- **순수 함수 우선** (특히 `srs.ts`, `modes/*`의 `buildQuestion`)
- **Dexie 트랜잭션**으로 다중 write 묶기 (복습 평가, cascade 삭제, import bulkPut)
- **상수는 `src/constants/`** — SRS 배수·임계값·MODE_LIST·FALLBACK_CHAIN·EXPOSURE_POLICY
- **에러는 console.error + 사용자 토스트** 둘 다
- **DB 변경 후 UI 재렌더**는 명시적 호출 (자동 구독·반응형은 1차 미도입)

## 테스트

| 대상 | 방식 |
|---|---|
| `srs.ts` | 단위 테스트 필수 (모든 rating × 여러 interval × 신규(0) 케이스) |
| `modes/*.ts` | 단위 테스트 — `isEligible`, `buildQuestion`, `grade` |
| `storage.ts` 마이그레이션 | 단위 테스트 — v1→v2, v2→v3, v1→v3 |
| `backup.ts` | 단위 테스트 — Snapshot 마이그레이션 + 참조 무결성 검증 |
| UI | 수동 테스트 (설계서 §6.1 DoD 체크리스트 기반) |

테스트 도구는 Vitest 권장 (Vite와 자연스럽게 통합).

## 빌드·배포

- `npm run dev` — 로컬 개발 서버
- `npm run build` — 프로덕션 빌드 → `dist/`
- `npm run preview` — 빌드 결과 로컬 확인
- 배포: 사용자가 직접 (GitHub Pages 비공개 리포 또는 정적 호스팅). 본 프로젝트는 배포 스크립트 자동화 하지 않음

## 작업 호출 규약

사용자가 작업을 요청할 때 보통 설계서 섹션 번호를 짚어준다 (예: "§2.7 편집·삭제 플로우 구현해줘"). 그 섹션을 먼저 읽고, 의존하는 다른 섹션도 짚어가며 작업한다.

새 기능 요청이 설계서에 없으면 → **임의 구현하지 말고** 사용자에게 "설계서 갱신이 필요해 보입니다. 현재 설계서의 X와 충돌하는데 어떻게 처리할까요?" 라고 묻는다.

## 의심스러우면

- 설계서 §1.7 (의도적 배제)을 확인 — 그 항목이 거기 있다면 구현하지 않는다
- 설계서 §6.2 (의사결정 기록)을 확인 — 그 결정의 근거가 있다
- 그래도 모호하면 사용자에게 묻는다
