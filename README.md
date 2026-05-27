# Vocab Notebook

개인용 단어장 PWA. 본인이 만난 영단어를 원문 문맥과 함께 기록하고, SRS 기반으로 복습.

## 핵심 가치

- **외부 의존성 0**: 서버·계정·LLM·외부 API 없음. 완전 오프라인
- **개인용**: 본인 한 사람만 사용
- **양 기기 지원**: PC·폰 브라우저에서 PWA로 설치
- **백업·이동**: JSON export/import

## 기술 스택

- Vite + TypeScript
- Dexie.js (IndexedDB 래퍼)
- vite-plugin-pwa (Service Worker, manifest)
- Vitest (테스트)

## 빠른 시작

```bash
npm install
npm run dev          # 로컬 개발 서버
npm run build        # 프로덕션 빌드 → dist/
npm run preview      # 빌드 결과 확인
npm test             # 단위 테스트
```

## 배포 (본인용)

`npm run build` 결과인 `dist/` 폴더를 정적 호스팅에 올린다. 옵션:

- GitHub Pages 비공개 리포 (간단)
- Cloudflare Pages (무료, HTTPS 자동)
- 로컬 파일로 그냥 열기 (`dist/index.html`) — 단, Service Worker는 file:// 에서 동작 안 함 → PWA 설치 불가

## 사용 방법

### 1. 단어 등록

- "단어 추가" → word + sentence는 필수, 나머지는 선택
- **word 입력 시 자동 감지**: 이미 등록된 단어면 "기존 단어에 의미 추가" 모드로 전환됨
- 발음기호가 의미마다 다른 경우(record, lead 등): "이 의미만 다른 발음" 체크박스

### 2. 복습

- 홈에서 "복습 시작" → 모드 선택
- 5종 모드 + MIX(혼합) 중 선택
- 각 문제마다 wrong/hard/good/easy 평가
- 평가 버튼 아래에 "다음 복습 언제" 미리보기 표시됨

### 3. 백업 운영 규약

자동 동기화가 없으므로 본인이 규약을 지켜야 데이터 안전:

1. **한 기기에서 사용 마치면 Export → 다른 기기로 옮길 때 Import**
2. **양 기기에서 같은 날 작업하지 않기** (데이터 손실 위험)
3. **주기적으로 Export 파일을 안전한 곳에 보관** (본인 클라우드 드라이브 등)
4. **Import 직전 자동으로 다운로드되는 스냅샷 파일을 최소 1세대는 보존**

규약이 자주 깨지면 자동 동기화 도입 시점 신호. `docs/future-extensions.md` 참조.

## 문서

- `docs/vocab-pwa-mvp-design.md` — 통합 설계서 (구현 시 참조)
- `docs/future-extensions.md` — 확장 슬롯 활성화 계획
- `CLAUDE.md` — Claude Code 작업 시 운영 지침

## 안 하는 것 (MVP 1차)

- LLM 호출 일체 (단어 보강·채점·분석)
- 자동 동기화 (Google Drive 등)
- 다중 사용자·계정·로그인
- 다국어 학습 (영어만)
- 모바일 네이티브 앱 (PWA로 충분)
- 음성 인식(STT)
- SM-2 / FSRS (고정 규칙 표 사용)

상세는 설계서 §1.7 참조.

## 라이센스

개인용. 배포 안 함.
