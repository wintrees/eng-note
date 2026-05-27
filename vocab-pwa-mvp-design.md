# 단어장 PWA — MVP 통합 설계서 (v3)

> Claude Code 구현 시 참조하는 계획서. 본 문서는 **MVP 1차** 범위에 한정되며, 향후 확장은 "확장 슬롯" 절에 명시된 지점에 한해 가능하다.
>
> **v3 변경 요약**: 데이터 모델을 Word ↔ Sense로 분리. 발음기호·품사·문장 뜻(번역) 필드 도입. 한 단어의 여러 의미가 각각 독립된 학습 단위(SRS·기록)로 관리됨. 단어 등록 시 기존 단어 자동 감지 및 의미 추가 플로우. 편집·삭제 기능 신설. `schemaVersion = 3` + v1/v2→v3 마이그레이션.

---

## 1. 작업 컨텍스트

### 1.1 배경

말해보카 류의 학습 앱이 "단어를 등장한 문맥과 함께 기억"한다는 점에 영감을 받음. 다만 외부 서비스에 의존하지 않고, 본인이 직접 보고 만난 단어만, 본인의 페이스로 복습하기 위한 **개인용** 도구가 필요함.

### 1.2 목적

**모르는 단어를 원문 문장 문맥으로, 의미별로, 다양한 모드로 복습하는 개인용 PWA**를 구축한다.

- 같은 단어의 여러 의미를 **각각 독립된 학습 단위(Sense)** 로 관리
- 등록 시 단어·발음기호·뜻·품사·원문·문장 뜻을 함께 보관
- 5종 복습 모드 (사용자가 세션별 모드 선택 또는 혼합)
- **wrong / hard / good / easy** 4단계 평가로 다음 복습 간격을 조정
- **JSON export/import**로 기기 간 이동 및 백업
- 네트워크·서버·외부 API·계정·로그인 없이 동작

### 1.3 범위 (In-Scope)

| 항목 | 내용 |
|------|------|
| 단어 등록 | Word 입력 (word, pronunciation) + 그 단어의 한 의미(Sense) 입력 (meaning, pos, sentence, sentenceTranslation, source, note) |
| 기존 단어 자동 감지 | word 텍스트 입력 시 같은 word가 이미 등록되어 있으면 자동 감지 → "기존 단어에 의미 추가" 모드로 전환, 발음기호 기본값 자동 채움 |
| 의미 추가 | 한 단어에 여러 Sense 추가 가능 (각 Sense는 독립 SRS 상태) |
| 발음기호 | Word 단위 기본값 + Sense 단위 override (의미에 따라 발음이 달라지는 단어 처리: record, lead, content 등) |
| 편집·삭제 | Word·Sense 각각 편집·삭제. Word 삭제 시 senses cascade. Sense 삭제 시 reviewLogs cascade |
| 복습 모드 | 5종 (§2.5): cloze-with-meaning / cloze-blank-only / word-to-meaning-mcq / meaning-to-word / tts-dictation |
| 모드 선택 | 세션 시작 시 1개 모드 선택 또는 "혼합(MIX)" 옵션 |
| 채점 | 텍스트 입력: 단순 문자열 정규화 비교 / MCQ: 선택지 일치 |
| SRS | 고정 규칙 표 기반 interval·due 갱신 (Sense 단위) |
| 오늘의 복습 | `due ≤ 오늘`인 Sense 큐 자동 생성, 모드 자격 검사 + 폴백 |
| 학습 기록 | 모든 복습 결과(rating, isCorrect, mode, 시각)를 senseId 기준 append-only로 누적 |
| 힌트 | 복습 중 "문장 뜻 보기" 버튼으로 sentenceTranslation 노출 |
| 백업 / 복원 | JSON 파일 export(다운로드) / import(단순 덮어쓰기 + 사전 자동 스냅샷) |
| 운영 | PWA 설치 가능, 완전 오프라인 동작 |

### 1.4 입출력 정의

**시스템 입력:**
- 단어·의미 등록/편집 폼 입력
- 복습 응답 (텍스트 또는 MCQ 선택지) + rating
- Import 시 JSON 파일

**시스템 출력:**
- 화면 (등록·복습·세션 요약·단어 목록·편집)
- Export JSON 파일
- TTS 음성 (Web Speech API)

### 1.5 제약 조건

- 항상 켜져 있는 서버 가정 없음 → 백엔드 없음
- 비용 발생 없음 → 유료 API 사용 금지 (Web Speech API는 브라우저 내장)
- 개인용 → 다중 사용자·권한·계정 없음
- 양 기기에서 사용하되 "주로 한쪽, 가끔 옮김" 패턴 → 자동 동기화 미구현
- 배포 없음 → 로컬 빌드 후 본인이 호스팅

### 1.6 용어

| 용어 | 정의 |
|------|------|
| **Word** | 등록된 단어 1개. 단어 텍스트와 기본 발음기호를 가짐. 같은 word 텍스트는 1개의 Word로만 존재 |
| **Sense** | 한 Word가 가진 하나의 의미. 뜻·품사·원문 문장·문장 뜻·SRS 상태·기록을 가짐. 복습의 단위 |
| **Pronunciation** | 발음기호. 자유 텍스트(IPA 비강제). Word에 기본값을 두고, 의미별로 발음이 다른 경우 Sense에서 override |
| **POS (Part of Speech)** | 품사. `noun / verb / adj / adv / prep / conj / other` 중 선택 (선택 필드) |
| **SentenceTranslation** | 원문 문장의 번역(뜻). 평소 숨김, 사용자가 힌트 버튼으로 노출하거나 정답 공개 시 자동 노출 |
| **Sentence (원문 문장)** | 사용자가 단어를 만났을 때의 원래 문맥. cloze·MCQ에서 사용 |
| **Cloze (빈칸)** | sentence 내 word 위치를 `_____`로 치환한 문제 |
| **MCQ** | 4지선다 객관식. 정답 1개 + 무작위 오답 3개 (오답은 다른 Word의 sense.meaning에서 추출) |
| **Distractor** | MCQ 오답 선택지 |
| **Mode** | 복습 출제 방식. 1차는 5종 |
| **Eligibility (모드 자격)** | 특정 Sense가 특정 모드로 출제 가능한지 |
| **Fallback (폴백)** | 자격 미달 시 다른 모드로 대체 |
| **Rating** | 복습 평가. `wrong / hard / good / easy` |
| **Interval / Due** | Sense별 다음 복습까지의 일 수 / 다음 복습 예정일 |
| **ReviewLog** | 복습 1회 결과 (senseId 기준 append-only) |
| **Snapshot** | export/import JSON 직렬화 형태 |

### 1.7 의도적 배제 (Out-of-Scope) — 1차 MVP

| 배제 항목 | 이유 |
|----------|------|
| **LLM 호출 일체** (단어/품사/번역 보강, 채점, 분석) | 외부 API·비용·온라인 의존 제거. 1차 가치는 LLM 없이 입증 가능 |
| **발음기호 자동 생성** | 사전 API·LLM 필요. 1차는 사용자 수동 입력 |
| **품사 자동 추론** | 동일 — `enricher` 슬롯에서 향후 자동 보강 |
| **문장 뜻 자동 번역** | 동일 |
| **동음이의어 분리 등록** | 같은 word 텍스트는 무조건 같은 Word로 묶음. 'bank(은행) vs bank(강둑)'을 명시적으로 분리하려면 사용자가 word 텍스트를 살짝 다르게 등록(예: "bank (river)"). 자동 분리 처리는 미구현 |
| **Phrasal verb / 다단어 표현** | `give up`, `look after` 같은 표현. word 필드에 공백 포함 등록은 되지만, cloze 빈칸 처리는 단일 토큰 단어 경계 기준 → 다단어는 완전히 가려지지 않을 수 있음. 한계로 명시. 향후 정규식 개선 시 지원 |
| **약점 분석 리포트** | 로그만 누적. 분석 UI는 추후 (Sense 단위 분석 가능하도록 데이터는 준비됨) |
| **자동 동기화 / Google Drive** | "주로 한쪽, 가끔 옮김" 패턴에 수동 export/import로 충분 |
| **SM-2 / FSRS** | 고정 규칙 표로 MVP 충분. 알고리즘 교체는 srs 모듈 격리 |
| **사용자 설정 UI** | 배수·임계값 등은 코드 상수. settings UI 회피 |
| **MCQ 오답의 의미 유사도 기반 선정** | 임베딩/LLM 필요. 무작위로 충분 |
| **음성 인식(STT)** | dictation 모드도 텍스트 입력 |
| **사용자 정의 모드 / 모드 가중치** | 5종 + 혼합으로 충분 |
| **병합(merge) Import 로직** | 자동 동기화 도입 시 함께. 그 전까지 단순 덮어쓰기 + 운영 규약 |
| **서버 / 로그인 / 계정 / 다국어 / 공유 / 소셜** | 개인용·제약 |

---

## 2. 워크플로우

본 PWA는 사용자 트리거 기반 4개 플로우로 구성. 런타임 에이전트 없음. 모든 단계는 결정론적 클라이언트 코드.

### 2.1 워크플로우 도식

```
┌─────────────────────────────────────────────────────────────────┐
│                          PWA 진입 (홈)                            │
│  [오늘의 복습 N개]  [단어 추가]  [전체 단어]  [백업/복원]            │
└──────┬───────────────┬────────────────┬─────────────────────────┘
       │               │                │
       ▼               ▼                ▼
 ┌──────────┐    ┌──────────┐    ┌────────────────┐
 │ 복습 플로우 │    │ 등록 플로우 │    │ 백업/복원 플로우 │
 └──────────┘    └─────┬────┘    └────────────────┘
                       │
                       ▼ (단어 목록에서)
                  ┌──────────────┐
                  │ 편집/삭제 플로우 │
                  └──────────────┘
```

### 2.2 플로우 A: 단어 등록 (자동 감지 + Sense 추가)

```
[등록 폼 진입]
    ↓
[단어 섹션 입력] word, pronunciation(선택)
    ↓
[word 입력 시 debounce(250ms) 자동 감지]
    storage.findWordByText(word.toLowerCase())
    ├─ 매치 있음 → "기존 단어에 의미 추가" 모드로 전환
    │             - 안내: "이미 등록된 단어입니다. 새 의미를 추가합니다"
    │             - 기존 sense 미리보기 (의미·품사) 인라인 표시
    │             - pronunciation 필드가 비어있으면 기존 Word.pronunciation으로 채움 (수정 가능)
    │             - hint: "이 의미가 다른 발음이면 직접 입력하세요"
    └─ 매치 없음 → "새 단어 등록" 모드
    ↓
[의미 섹션 입력]
    meaning(선택), pos(선택), sentence(필수),
    sentenceTranslation(선택), source(선택), note(선택)
    ↓
[중복 의미 인라인 안내]
    같은 wordId에 같은 meaning이 이미 있으면:
      "이 단어에 같은 뜻이 이미 등록되어 있습니다.
       다른 문맥으로 추가하시려는 거라면 그대로 진행하세요."
    → 등록은 허용 (사용자 판단)
    ↓
[검증]
    word/sentence 비어있지 않음
    sentence가 word를 부분 문자열로 포함 (단어 경계 \b, 대소문자 무시)
    실패 시: 인라인 에러, 폼 유지
    ↓
[meaning 비어있을 때 UX 안내]
    "뜻을 비워두면 일부 복습 모드(객관식·뜻→단어)에서 이 의미가 제외됩니다.
     나중에 추가할 수 있습니다."
    ↓
[저장]
    - 새 단어 모드: Word 생성 (id=uuid) + Sense 생성 (id=uuid, wordId=new)
    - 의미 추가 모드: 기존 wordId 사용. pronunciation이 기존과 다르게 수정되었으면
      Word.pronunciation 업데이트 (Sense.pronunciation override가 아닌 Word 본체 갱신)
      ※ 의미별 발음 차이가 의도된 거라면, 사용자가 명시적으로 Sense.pronunciation 입력
        (등록 화면에서 "이 의미만의 발음으로 저장" 토글 — §2.2.1 참조)
    - Sense: interval=0, due=오늘 (즉시 복습 큐 진입)
    ↓
[등록 완료 안내 → 폼 초기화 또는 홈 복귀]
```

#### 2.2.1 발음기호 입력 UX (의미별 override)

기본 동작은 Word의 기본 발음을 사용. 의미별로 발음이 다른 경우(record, lead 등):

- 의미 추가 모드 발음기호 필드 옆에 체크박스: "이 의미만 다른 발음 사용"
- 체크 시: 입력한 발음은 Sense.pronunciation에 저장 (Word.pronunciation은 미변경)
- 미체크 시 + 입력값이 Word.pronunciation과 다름: Word.pronunciation 자체를 업데이트 (모든 sense에 적용)
- 미체크 시 + 입력값이 같거나 비어있음: 변경 없음

| 항목 | 내용 |
|------|------|
| 입력 | word(필수), pronunciation(선택), meaning/pos/sentenceTranslation/source/note(선택), sentence(필수), sensePronunciationOverride(체크박스) |
| 출력 | words 테이블에 0~1건 추가 + senses 테이블에 1건 추가 |
| 처리 주체 | 클라이언트 스크립트 |
| 성공 기준 | 필수 필드 존재 + sentence가 word 포함 + Dexie 트랜잭션 성공 |
| 검증 방법 | 스키마 + 규칙 (부분 문자열 포함, POS enum) |
| 실패 시 처리 | 자동 재시도 X. 인라인 에러 + 폼 유지 |

> **사람 검토 체크포인트:** 자동 감지 결과("기존 단어에 의미 추가 모드"로 전환됨)를 사용자가 확인하는 것 자체가 약한 게이트.

#### 2.2.2 IME 조합 입력과 debounce 처리

한국어·일본어·중국어 IME 사용 시 브라우저는 조합 문자 확정 전 `compositionstart` → (진행 중) → `compositionend` 이벤트를 발생시킨다. 조합 중 debounce가 발화하면 미완성 문자열로 "기존 단어 감지" 팝업이 깜빡이는 현상이 생긴다.

**규칙: `isComposing` 플래그로 조합 중 debounce 억제**

```ts
let isComposing = false;
wordInput.addEventListener('compositionstart', () => { isComposing = true; });
wordInput.addEventListener('compositionend', () => {
  isComposing = false;
  scheduleDetect(); // 확정 직후 즉시 예약 (250ms 후 실행)
});
wordInput.addEventListener('input', () => {
  if (!isComposing) scheduleDetect(); // 직접 영문 입력은 그대로 debounce
});
```

- Svelte에서는 `on:compositionstart`, `on:compositionend`, `on:input` 디렉티브로 처리
- `compositionend` 발생 시에는 별도 debounce 대기 없이 즉시 감지 예약

### 2.3 플로우 B: 복습 세션

```
[홈에서 "오늘의 복습" 진입]
    ↓
[모드 선택 화면]
    옵션: 5종 + MIX
    ↓
[review.buildQueue(today, selectedMode)]
    1. due ≤ today 인 senses 조회
    2. selectedMode === 'MIX' 면 → 각 sense마다 모드 무작위
       아니면 → 모든 sense에 selectedMode
    3. sense별 eligibility 검사 (§2.5) → 미달 시 폴백
    4. 최종 큐: [{senseId, mode}, ...] 셔플
    ↓
[큐 비어있으면] → "오늘 복습할 의미 없음" → 홈 복귀
    ↓
[큐 각 항목 반복]
    │
    ├─ [문제 생성] mode에 따라 (§2.5)
    │      - 발음기호 표시: sense.pronunciation ?? word.pronunciation
    │      - 품사: sense.pos
    │      - 단서 노출 정책: 모드별 §2.5
    ├─ [화면 표시 + "문장 뜻 보기" 버튼 (sentenceTranslation 있을 때)]
    ├─ [사용자 응답] 텍스트 또는 MCQ 선택
    ├─ [채점] grader.compare
    ├─ [정답 공개]
    │      - 정답 단어 + 발음기호 + 품사 + 의미
    │      - sentenceTranslation 자동 노출 (메타 정보 보존)
    ├─ [평가 버튼] wrong / hard / good / easy
    │      각 버튼 아래에 "다음 due 예측" 표시 (예: "내일", "3일 뒤")
    ├─ [srs.next(sense.interval, rating)] → 새 interval, due
    ├─ [트랜잭션]
    │      storage.updateSense(senseId, {interval, due, updatedAt})
    │      storage.appendLog({senseId, rating, isCorrect, mode, reviewedAt})
    └─ [다음 항목]
    ↓
[큐 종료 → 세션 요약] 정답률, 평가 분포, 모드 분포 → 홈 복귀
```

| 항목 | 내용 |
|------|------|
| 입력 | 오늘 날짜, 선택 모드, IndexedDB의 words/senses/reviewLogs |
| 출력 | 갱신된 senses + 추가된 reviewLogs + 세션 요약 |
| 성공 기준 | 큐 생성 + 평가 수집 + 모든 트랜잭션 성공 |
| 검증 | rating ∈ 4종, mode ∈ 5종, eligibility 규칙 |
| 실패 시 | 트랜잭션 실패 시 1회 재시도 → 실패 시 토스트 + 콘솔. 세션 중단 가능 (이미 처리된 sense는 보존) |

#### 세션 복구 (새로고침·탭 닫기)

세션 진행 상태(큐 배열 + 현재 인덱스)는 **sessionStorage**에 직렬화하여 보관한다.

```ts
// 큐 변경 또는 인덱스 이동마다 갱신
sessionStorage.setItem('review-session', JSON.stringify({
  queue,          // { senseId: string, mode: ModeId }[]
  currentIndex,
  selectedMode,
  startedAt,
}));
// 세션 종료(완료·중단) 시 삭제
sessionStorage.removeItem('review-session');
```

- **탭 내 새로고침**: sessionStorage는 탭 단위 유지 → 큐 복원 후 현재 인덱스부터 재개
- **탭 닫기 / 다른 탭**: sessionStorage 소멸 → 홈에서 새 세션으로 시작 (이미 처리된 sense SRS는 DB에 저장됨)
- 복구 후 현재 인덱스의 sense가 이미 갱신된 경우(새로고침 직전 평가 완료): 자동으로 다음 항목 진행
- sessionStorage 사용은 CLAUDE.md의 localStorage 금지 규정과 무관 (IndexedDB 우회 없음)

> **사람 검토 체크포인트:** 모든 평가는 사용자 본인 판단.

### 2.4 SRS 상태 전이 규칙 (Sense 단위)

복습 후 다음 상태는 순수 함수 `srs.next(currentInterval, rating)`로 계산. **각 Sense가 독립된 SRS 상태**를 가짐.

| rating | 다음 interval | 다음 due |
|--------|--------------|---------|
| wrong  | `0`                                  | 오늘 (다시 큐 진입) |
| hard   | `currentInterval === 0 ? 1 : max(1, ceil(currentInterval × 1.2))` | today + interval |
| good   | `currentInterval === 0 ? 2 : max(1, ceil(currentInterval × 2.0))` | today + interval |
| easy   | `currentInterval === 0 ? 4 : max(1, ceil(currentInterval × 3.0))` | today + interval |

- 신규 sense 초기: `interval = 0, due = today`
- 상한: `interval ≤ 365`
- 신규(`interval === 0`) 첫 평가는 변별을 위해 명시적 값(1/2/4) 사용. 그 이후엔 배수 적용
- 배수·초기값은 **코드 상수**
- **SRS는 mode와 무관.** rating만 본다
- **같은 Word의 여러 Sense는 독립 스케줄.** 한 Sense를 wrong, 다른 Sense를 good으로 평가하면 due가 분리됨

#### 같은 세션에 같은 단어 다중 출현 (의도된 동작)

같은 Word의 Sense 2개가 동시에 due면 둘 다 큐에 포함된다.

예시: `novel`의 `[adj] 새로운`(due=오늘)과 `[noun] 소설`(due=오늘) → 큐에 둘 다 포함되어 같은 세션에서 다른 문맥으로 두 번 출제. 같은 형태가 다른 의미·문맥으로 쓰이는 걸 체감하는 학습 효과로 의도된 동작. 큐 내 순서는 셔플로 결정 (연속해서 나오지 않게 보장하지는 않음).

### 2.5 복습 모드 명세

#### 모드 일람

| Mode ID | 출제 화면 | 응답 | 채점 | Eligibility | 폴백 |
|---------|----------|------|------|-------------|------|
| `cloze-with-meaning` | meaning + 빈칸 처리 sentence | 텍스트 | 문자열 정규화 비교 | sense.meaning 존재 | `cloze-blank-only` |
| `cloze-blank-only` | 빈칸 처리 sentence | 텍스트 | 동일 | 모든 sense | (없음) |
| `word-to-meaning-mcq` | word + pronunciation + pos + sentence | MCQ 클릭 | 선택지 일치 | (a) sense.meaning 존재 (b) `other_word_senses_with_meaning >= 3` (같은 wordId의 다른 sense는 제외) | `meaning-to-word` → `cloze-with-meaning` → `cloze-blank-only` |
| `meaning-to-word` | meaning만 (sentence·번역 비공개) | 텍스트 | 동일 | sense.meaning 존재 | `cloze-with-meaning` → `cloze-blank-only` |
| `tts-dictation` | TTS 재생 버튼 (word 발음). **발음기호는 정답 단서이므로 정답 공개 전까지 숨김** | 텍스트 | 동일 | speechSynthesis 지원 | `cloze-blank-only` |

#### 모드별 노출 정책

| 노출 요소 | cwm | cbo | mcq | m→w | tts |
|----------|-----|-----|-----|-----|-----|
| word | (정답) | (정답) | ✓ | (정답) | (정답, 음성) |
| pronunciation | 정답 공개 시 | 정답 공개 시 | ✓ 즉시 | 정답 공개 시 | **정답 공개 시만** |
| pos | 정답 공개 시 | 정답 공개 시 | ✓ 즉시 | ✓ (meaning과 함께) | 정답 공개 시 |
| meaning | ✓ 즉시 | 정답 공개 시 | (정답) | ✓ 즉시 | 정답 공개 시 |
| sentence | ✓ (빈칸) | ✓ (빈칸) | ✓ | 비공개 | 비공개 |
| sentenceTranslation | 힌트 버튼 / 정답 공개 시 | 힌트 버튼 / 정답 공개 시 | 힌트 버튼 / 정답 공개 시 | (해당 없음, sentence 비공개) | (해당 없음) |

#### 문자열 정규화 (텍스트 입력 모드 공통)

```
normalize(s) = s.trim().toLowerCase()
isCorrect = normalize(userInput) === normalize(expected)
```

유연 채점(부분 일치, 오타 허용, 동의어)은 1차 미구현. `grader` 슬롯 확장 시 도입.

#### MCQ 오답 후보 선정

```
candidates = senses
  .where(x => x.id !== currentSense.id)
  .where(x => x.wordId !== currentSense.wordId)   // 자가 충돌 방지
  .where(x => x.meaning && x.meaning !== currentSense.meaning)
distractors = shuffle(candidates).slice(0, 3).map(x => x.meaning)
options = shuffle([currentSense.meaning, ...distractors])
```

- 후보 3개 미만이면 폴백
- 같은 wordId의 다른 sense는 제외 (예: `novel(소설)`이 정답일 때 `novel(새로운)`이 오답으로 안 나옴)

#### MIX 큐 빌더 의사 코드

```
function buildQueue(today, selectedMode):
    dueSenses = storage.senses.where(due <= today)
    queue = []
    ctx = { allSenses, allWords, today }
    for s in dueSenses:
        primary = (selectedMode == 'MIX') ? random(MODE_LIST) : selectedMode
        finalMode = resolveEligibility(s, primary, ctx)
        if finalMode: queue.push({ senseId: s.id, mode: finalMode })
    return shuffle(queue)
```

`cloze-blank-only`가 폴백 체인의 종착지(모든 sense에 자격 있음) → null 반환은 사실상 발생 안 함 (방어 코드).

#### TTS

- `window.speechSynthesis.speak(new SpeechSynthesisUtterance(word.word))`
- `lang = 'en-US'`, `rate = 0.9`
- 무제한 재생 버튼 제공
- 미지원 브라우저는 모드 자격 false → 폴백

### 2.6 플로우 C: 백업 / 복원

#### Export

```
[홈에서 "백업/복원" → "Export"]
    ↓
[backup.exportAll()]
    words 전체 + senses 전체 + reviewLogs 전체
    → Snapshot {schemaVersion: 3, exportedAt, words, senses, reviewLogs}
    → JSON.stringify → Blob → 다운로드 (vocab-backup-YYYYMMDD-HHmmss.json)
```

#### Import (단순 덮어쓰기 + 안전장치)

```
[홈에서 "백업/복원" → "Import"]
    ↓
[파일 선택]
    ↓
[backup.parseAndValidate(file)]
    JSON 파싱 → 스키마 검증
    schemaVersion에 따라 마이그레이션 적용 (§3.6.5 참조)
    실패 시: 에러 메시지, 중단
    ↓
[현재 DB 마지막 수정 vs 가져올 파일 exportedAt 비교 화면]
    ↓
[사용자 확인 다이얼로그]
    ↓ (취소 시 중단)
[자동 스냅샷] 현재 DB를 백업 JSON으로 다운로드 (롤백용)
    ↓
[Dexie 트랜잭션]
    clearAll(words, senses, reviewLogs)
    → bulkPut(words, senses, reviewLogs)
    ↓
[완료 안내 → 홈 복귀]
```

| 항목 | 내용 |
|------|------|
| 검증 | schemaVersion 호환, 필수 필드, 타입, mode/pos enum, senseId 참조 무결성 (senses.wordId가 words.id에 존재, reviewLogs.senseId가 senses.id에 존재) |
| 실패 처리 | 파싱/검증/참조무결성 실패 → DB 무변경. 트랜잭션 실패 → 롤백 → 토스트 |

### 2.7 플로우 D: 편집 / 삭제

#### Sense 편집

```
[단어 목록 → 단어 카드 → 의미 카드 → "편집"]
    ↓
[편집 폼] meaning, pos, sentence, sentenceTranslation, source, note, pronunciation(override)
    ↓
[검증] sentence가 word 포함 (단어 변경 시 새 word 기준)
    ↓
[저장] senses.update(id, {...patch, updatedAt: now})
    ※ SRS 상태(interval, due)는 편집에서 변경하지 않음 (학습 흐름 보존)
```

#### Word 편집

```
[단어 목록 → 단어 카드 → "단어 정보 편집"]
    ↓
[편집 폼] word 텍스트, pronunciation(기본값)
    ↓
[검증]
    word 텍스트 변경 시: 같은 텍스트의 다른 Word가 존재하지 않을 것 (병합은 1차 미지원)
    소속된 모든 senses의 sentence가 새 word를 포함할 것
    실패 시: 어떤 sense가 문제인지 인라인 표시
    ↓
[저장] words.update(id, {...patch, updatedAt: now})
```

#### Sense 삭제

```
[삭제 확인 다이얼로그] "이 의미와 관련된 복습 기록 N개가 함께 삭제됩니다"
    ↓
[Dexie 트랜잭션]
    reviewLogs.where(senseId === target).delete()  // cascade
    senses.delete(target)
    ↓
[해당 Word의 senses 수 확인]
    0개 남으면 → "이 단어에 남은 의미가 없습니다. 단어도 삭제하시겠어요?" 다이얼로그
    → 동의 시 words.delete(wordId), 거부 시 Word만 유지 (의미 없는 단어 카드로 남음)
```

#### Word 삭제

```
[삭제 확인 다이얼로그] "이 단어와 그 모든 의미(N개), 관련 복습 기록(M개)이 삭제됩니다"
    ↓
[Dexie 트랜잭션]
    senseIds = senses.where(wordId === target).primaryKeys()
    reviewLogs.where(senseId in senseIds).delete()
    senses.where(wordId === target).delete()
    words.delete(target)
```

| 항목 | 내용 |
|------|------|
| 처리 주체 | 클라이언트 스크립트 (트랜잭션) |
| 성공 기준 | 트랜잭션 commit 성공 + UI 재렌더 |
| 검증 | 참조 무결성 (Word 편집 시 sentence-word 포함 재검증), 중복 word 텍스트 방지 |
| 실패 시 | 트랜잭션 롤백 → 에러 토스트, DB 무변경 |

> **사람 검토 체크포인트:** 모든 삭제 작업 전 다이얼로그로 영향 범위(연관 sense·log 수) 명시. cascade는 묵시적이지 않게.

### 2.8 플로우 E: 단어 목록 탐색

단어 목록 화면(`ui/words.*`)에서 Word를 검색·탐색하고 편집/삭제로 진입하는 플로우.

#### 검색

- 상단 검색 입력창 (placeholder: "단어 검색…")
- `word.word` 텍스트 대소문자 무시 substring 매치 (prefix 매치도 포함)
- 검색어 변경 시 즉시 메모리 필터 (DB 조회 없음 — debounce 불필요)
- 검색어 비어있으면 전체 목록 표시

#### 페이지네이션

- 페이지당 Word 50개
- 이전·다음 버튼 + "N / M 페이지" 표시
- 검색어 변경 시 1페이지로 초기화
- 편집·삭제 후 원래 페이지 위치 유지 (wordId 기준 재조회)

#### 정렬

- 기본: 등록일 내림차순 (최근 등록 단어가 상단)
- 1차에서 다른 정렬 옵션 미제공 (사용자 설정 UI 금지 원칙)

#### Word 카드 레이아웃

```
[ abandon  /əˈbændən/ ]                    [편집] [삭제]
  ▼ [v] 버리다     due: 오늘 ●             [편집] [삭제]
  ▼ [n] 방종       due: 3일 후              [편집] [삭제]
```

- Word 행: 단어 텍스트 + 기본 발음기호 + Word 편집·삭제 버튼
- Sense 행(들): 품사 + 뜻 + due 상태(오늘 = 강조 표시) + Sense 편집·삭제 버튼
- 기본 상태: 모든 Sense 펼침. 클릭으로 접기 가능

---

## 3. 구현 스펙

> 본 절은 **구조와 역할 정의** 수준까지. 실제 함수 시그니처·구현은 Claude Code가 구현 시점에 결정.

### 3.1 프로젝트 형태

- **PWA 단일 클라이언트**
- 권장 스택: **Vite + TypeScript + Dexie.js + vite-plugin-pwa**
- 프레임워크: **Vanilla TypeScript** — 외부 런타임 0, 번들 최소, DOM 직접 조작. 반응형 바인딩 없이 명시적 재렌더 패턴 (§코딩 스타일 "DB 변경 후 UI 재렌더는 명시적 호출"과 일치)
- 외부 런타임 의존성 없음 (Web Speech API는 브라우저 내장)

### 3.2 폴더 구조

```
/vocab-pwa
  ├── CLAUDE.md
  ├── package.json
  ├── vite.config.ts
  ├── tsconfig.json
  ├── index.html
  ├── /public
  ├── /src
  │   ├── main.ts
  │   ├── /modules
  │   │   ├── storage.ts               # IndexedDB CRUD (3 테이블), 트랜잭션, 마이그레이션
  │   │   ├── srs.ts                   # 순수 함수: next(interval, rating)
  │   │   ├── review.ts                # 큐 생성, 모드 분기, 평가 처리
  │   │   ├── register.ts              # 등록 폼, word 자동 감지, sense 추가
  │   │   ├── edit.ts                  # word/sense 편집·삭제, cascade 처리
  │   │   ├── backup.ts                # export/import, snapshot 직렬화·마이그레이션·검증
  │   │   ├── /modes
  │   │   │   ├── index.ts             # 모드 레지스트리, eligibility·FALLBACK_CHAIN
  │   │   │   ├── clozeWithMeaning.ts
  │   │   │   ├── clozeBlankOnly.ts
  │   │   │   ├── wordToMeaningMcq.ts
  │   │   │   ├── meaningToWord.ts
  │   │   │   └── ttsDictation.ts
  │   │   └── /slots                   # 확장 슬롯 (1차 noop/단순)
  │   │       ├── enricher.ts          # noop. 인터페이스만
  │   │       ├── grader.ts            # 단순 문자열 비교
  │   │       └── sync.ts              # 파일 어댑터만
  │   ├── /ui
  │   │   ├── home.*
  │   │   ├── register.*               # 자동 감지 + sense 추가 UI 포함
  │   │   ├── edit.*                   # word/sense 편집·삭제
  │   │   ├── review.*                 # 모드 선택 → 세션 → 요약
  │   │   ├── words.*                  # 단어 목록 (Word 카드 안에 Sense 펼침)
  │   │   └── backup.*
  │   ├── /types
  │   │   └── models.ts                # Word, Sense, ReviewLog, Snapshot, Mode, POS 타입
  │   └── /constants
  │       ├── srs.ts                   # 배수·초기값·상한
  │       └── modes.ts                 # MODE_LIST, FALLBACK_CHAIN, EXPOSURE_POLICY
  ├── /docs
  │   ├── vocab-pwa-mvp-design.md      # 본 문서 (v3)
  │   └── future-extensions.md
  └── /tests                           # srs + modes/* + storage 마이그레이션
```

### 3.3 런타임 에이전트 구조

**없음.** LLM 호출 0. CLAUDE.md는 Claude Code 구현 시점 지침.

### 3.4 CLAUDE.md 핵심 섹션 목록

구현 시 작성. 섹션 목록만 명시:

1. 프로젝트 정체성 (개인용 PWA, 외부 의존성 0)
2. 금지 사항: 외부 네트워크 호출 추가 금지(Web Speech 제외), LLM·외부 API 금지, 자동 동기화 금지, 설정 UI 금지
3. 모듈 책임 경계
   - `srs.ts` 순수 함수, I/O 금지
   - 모든 IndexedDB 접근은 `storage.ts` 경유
   - 모드 추가·변경 시 `modes/index.ts` 레지스트리 + EXPOSURE_POLICY + FALLBACK_CHAIN 동시 갱신
   - Word/Sense 모델 변경 시 schemaVersion 증가 + 마이그레이션 + Snapshot 호환성 동시
4. 확장 슬롯 원칙: `slots/` 인터페이스 유지. 시그니처 변경은 본 설계서 갱신 동반
5. 데이터 모델 변경 규칙: schemaVersion bump + Dexie migration + Snapshot migration 3종 세트
6. 테스트: `srs.ts`, `modes/*`, `storage` 마이그레이션 단위 테스트 필수. UI는 수동
7. 빌드·배포 방식

### 3.5 모듈 목록과 역할

| 모듈 | 역할 | 호출자 |
|------|------|--------|
| `storage.ts` | Word/Sense/ReviewLog CRUD, 트랜잭션(cascade 포함), 스키마 마이그레이션, findWordByText | 모든 비즈니스 모듈 |
| `srs.ts` | `next(currentInterval, rating) → {interval, due}` 순수 함수 | review.ts |
| `review.ts` | 큐 생성(모드 분기·eligibility·폴백), 세션 흐름, 평가 처리 | UI 복습 |
| `register.ts` | 등록 폼 검증, word 자동 감지(debounce), sense 추가 분기, pronunciation override 처리 | UI 등록 |
| `edit.ts` | word/sense 편집·삭제, cascade, 참조 무결성 재검증 | UI 편집 |
| `backup.ts` | Snapshot 직렬화/역직렬화, schemaVersion 마이그레이션, 참조 무결성 검증 | UI 백업 |
| `modes/index.ts` | 모드 레지스트리, `isEligible(sense, ctx)`, FALLBACK_CHAIN, EXPOSURE_POLICY | review.ts |
| `modes/<id>.ts` | 모드별 문제 생성, 화면 데이터 구조 반환 | review.ts 경유 |
| `slots/enricher.ts` | noop. 인터페이스만 | register.ts |
| `slots/grader.ts` | 텍스트 채점 (단순 정규화) | modes/*.ts |
| `slots/sync.ts` | 백업 채널 추상화 (로컬 파일만) | backup.ts |

#### 모드 모듈 공통 인터페이스 (개념)

```ts
type ModeContext = {
  allWords: Word[];
  allSenses: Sense[];
  today: string;
};

type ReviewMode = {
  id: ModeId;
  isEligible(sense: Sense, ctx: ModeContext): boolean;
  buildQuestion(sense: Sense, word: Word, ctx: ModeContext): Question;
  grade(question: Question, userInput: UserInput): boolean;
};
```

### 3.6 데이터 모델 (schemaVersion 3)

#### Word

```ts
type Word = {
  id: string;            // uuid v4
  word: string;          // 단어 텍스트 (소문자 비교로 unique)
  pronunciation?: string; // 기본 발음기호 (자유 텍스트)
  createdAt: string;
  updatedAt: string;
};
```

#### Sense

```ts
type POS = 'noun' | 'verb' | 'adj' | 'adv' | 'prep' | 'conj' | 'other';

type Sense = {
  id: string;
  wordId: string;        // FK → Word.id
  meaning?: string;
  pos?: POS;
  pronunciation?: string; // 의미별 발음 override (없으면 Word.pronunciation 사용)
  sentence: string;       // 필수
  sentenceTranslation?: string;
  source?: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
  // SRS 상태
  interval: number;       // 일 단위, 0 이상
  due: string;            // ISO date (YYYY-MM-DD)
};
```

#### ReviewLog

```ts
type ModeId =
  | 'cloze-with-meaning'
  | 'cloze-blank-only'
  | 'word-to-meaning-mcq'
  | 'meaning-to-word'
  | 'tts-dictation';

type ReviewLog = {
  id: string;
  senseId: string;       // FK → Sense.id (cascade 삭제)
  reviewedAt: string;
  rating: 'wrong' | 'hard' | 'good' | 'easy';
  isCorrect: boolean;
  mode: ModeId;
};
```

#### Snapshot

```ts
type Snapshot = {
  schemaVersion: number; // v3 = 3
  exportedAt: string;
  words: Word[];
  senses: Sense[];
  reviewLogs: ReviewLog[];
};
```

#### 3.6.5 마이그레이션

| from → to | 변환 |
|----------|------|
| v1 → v2 | `reviewLogs.mode === 'cloze'` → `'cloze-with-meaning'` |
| v2 → v3 | (a) 기존 Word(meaning, sentence 등 포함) → Word(id, word, pronunciation=undefined) + Sense(id=새uuid, wordId=Word.id, meaning, sentence, interval, due, ...). (b) `reviewLogs.wordId` → `senseId`로 변환 (v2엔 word=sense 1:1이므로 해당 word의 단일 sense id로 매핑) |
| v1 → v3 | v1→v2 후 v2→v3 순차 적용 |

마이그레이션은 두 지점에서 동작:
1. **Dexie 버전 업그레이드** 시 (로컬 DB) — `db.version(3).upgrade(tx => {...})`
2. **Import 시 Snapshot** (외부 파일) — `schemaVersion` 보고 함수형 변환 후 bulkPut

### 3.7 IndexedDB 스키마

Dexie 기준 테이블 3개:

| 테이블 | 인덱스 |
|--------|-------|
| `words` | `&id, word, updatedAt` (`word`로 자동 감지 조회) |
| `senses` | `&id, wordId, due, updatedAt` (`due`로 큐 조회, `wordId`로 단어별 묶음) |
| `reviewLogs` | `&id, senseId, reviewedAt, mode` |

- `word` 인덱스로 `findWordByText` O(log n)
- `due` 인덱스로 오늘 큐 조회 O(log n)
- `wordId` 인덱스로 단어 목록 렌더 시 sense 묶음 조회
- `mode` 인덱스는 향후 모드별 분석 대비

### 3.8 시각 디자인 가이드

#### 다크모드

CSS 커스텀 프로퍼티 2세트로 라이트/다크 분리. 사용자 설정 토글 없음 — `prefers-color-scheme` 미디어 쿼리로 OS 설정 자동 감지.

```css
:root {
  --bg: #ffffff;
  --bg-card: #f8f8f8;
  --text: #1a1a1a;
  --text-muted: #6b7280;
  --border: #e5e7eb;
  --accent: #2563eb;
  --accent-muted: #dbeafe;
  --error: #dc2626;
  --success: #16a34a;
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0f0f0f;
    --bg-card: #1c1c1c;
    --text: #e5e5e5;
    --text-muted: #9ca3af;
    --border: #2d2d2d;
    --accent: #60a5fa;
    --accent-muted: #1e3a5f;
    --error: #f87171;
    --success: #4ade80;
  }
}
```

#### 폰트

- 영어 단어·발음기호·문장: 시스템 sans-serif (별도 웹폰트 로드 금지 — 오프라인 원칙)
- 발음기호: `--text-muted` 색으로 시각적 구분
- 한국어 UI 레이블: `-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`

#### 색상에만 의존하는 상태 표시 금지

색약 사용자 포함한 기본 요건. 색 + 텍스트 레이블 또는 아이콘을 병용한다.

- due 상태: "오늘 ●" 또는 "오늘 [복습]" (색 + 텍스트)
- 정답/오답 피드백: 색 + 아이콘(✓/✗) 또는 텍스트

### 3.9 키보드 조작 및 접근성

#### 복습 세션 단축키

| 키 | 동작 | 활성 조건 |
|----|------|----------|
| `Enter` | 텍스트 답변 제출 / 정답 공개 후 다음 문제 | 항상 |
| `1` | rating: wrong | 평가 버튼 표시 중 (입력창 포커스 아닐 때) |
| `2` | rating: hard | 동일 |
| `3` | rating: good | 동일 |
| `4` | rating: easy | 동일 |
| `H` | 힌트(sentenceTranslation) 토글 | 입력창 포커스 아닐 때 |
| `Escape` | 세션 중단 확인 다이얼로그 | 항상 |

- 텍스트 입력창에 포커스가 있을 때는 1-4·H를 일반 문자로 처리 (단축키 비활성화)
- MCQ 선택지: 방향키로 포커스 이동, Enter로 선택

#### 기본 접근성 규칙

- 모든 인터랙티브 요소는 Tab으로 도달 가능 (`<button>`, `<input>`, `<select>` 네이티브 요소 사용)
- 색 단독 상태 표시 금지 (§3.8 참조)
- 주요 동적 변경 영역에 `aria-live="polite"` (토스트, 자동 감지 결과, 정답 공개 영역)
- 아이콘 전용 버튼에 `aria-label` 부여
- 목표: WCAG 2.1 AA 명도 대비(4.5:1) + 키보드 완전 탐색. 스크린 리더 완전 지원은 1차 목표 밖.

---

## 4. 운영 스펙

### 4.1 멱등성 · 재실행 정책

| 작업 | 멱등성 | 재실행 시 동작 |
|------|--------|---------------|
| 단어 등록 (새 Word) | 비멱등 | 중복 word 텍스트는 자동 감지로 의미 추가 모드 전환 (단순 재실행 시 중복 안 됨) |
| 의미 추가 (기존 Word) | 비멱등 (매번 새 sense id) | 같은 meaning이 있어도 중복 안내 후 추가 가능 — 사용자 판단 |
| 복습 1회 처리 | 비멱등 | 트랜잭션으로 묶음. 실패 시 전체 롤백 |
| 큐 생성 | 멱등 (같은 시점·모드 → 같은 큐, 셔플 제외) | 세션 중단 후 재진입 시 동일 sense 풀에서 재구성 |
| Sense 편집 | 멱등 (같은 patch → 같은 상태) | SRS 상태 미변경 |
| Word 편집 | 멱등 (참조 무결성 재검증 후) | 모든 sense 영향 |
| Sense 삭제 (cascade reviewLogs) | 비멱등이지만 중복 호출 안전 (이미 삭제된 건 영향 없음) | 트랜잭션 |
| Word 삭제 (cascade senses + reviewLogs) | 동일 | 트랜잭션 |
| Export | 멱등 | exportedAt만 다름 |
| Import | 비멱등 (전체 덮어쓰기) | 자동 스냅샷 보존 |
| `srs.next` | 멱등 (순수) | 동일 입력 → 동일 출력 |
| `resolveEligibility` | 멱등 (순수) | 동일 입력 → 동일 출력 |

**복습 세션 중 다른 화면 진입 차단**: 세션 활성 중에는 편집·등록·백업 화면 진입 시 "진행 중 세션이 폐기됩니다. 계속?" 확인 다이얼로그.

### 4.2 관찰 가능성

| 항목 | 위치 / 형식 |
|------|-----------|
| 사용자 행위 로그 | `reviewLogs` (senseId 기준 append-only, mode 포함) |
| 에러 로그 | `console.error` + 사용자 토스트/배너 |
| 디버깅 진입점 | DevTools → IndexedDB / 개발 빌드에서 `window.__vocab` 노출 |
| 상태 점검 | 홈 위젯: "오늘 복습 / 전체 의미 / 누적 복습" + (옵션) "최근 7일 모드 분포" |

### 4.3 비밀 관리

**없음.** 외부 API·서버 호출 없음.

### 4.4 비용 · 토큰 관리

**비용 0.**

- 의미 1건 ≈ 0.7KB, 단어 1건 ≈ 0.2KB, 로그 1건 ≈ 0.2KB
- 단어 1만 + 의미 1.5만 + 로그 15만 ≈ 약 45MB. IndexedDB 한도 충분

### 4.5 백업 · 복구 운영 규약 (README에 명시)

1. 한 기기에서 사용 마치면 Export → 다른 기기 Import
2. 양 기기에서 같은 날 작업하지 않기
3. 주기적 Export 보관
4. Import 직전 자동 스냅샷 최소 1세대 보존

규약이 자주 깨지면 = 자동 동기화 도입 신호.

### 4.6 PWA 운영 디테일

#### Service Worker 업데이트 전략

`vite-plugin-pwa`의 `registerType: 'autoUpdate'` 사용.

```ts
// vite.config.ts
VitePWA({
  registerType: 'autoUpdate',
  workbox: {
    globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
  },
})
```

- 새 빌드 배포 후 기존 열린 탭은 이전 SW를 그대로 사용 (세션 방해 없음)
- 탭 닫고 재방문(또는 새 탭 열기) 시 새 SW 자동 활성화 — 사용자 개입 불필요
- 업데이트 알림 배너 미구현 (개인 도구에서 불필요)

#### 오프라인 표시

- `navigator.onLine` + `online`/`offline` 이벤트 리스닝
- 오프라인 상태: 상단에 작은 배너 "오프라인 — 모든 기능 정상 동작" (정보성, 오류 아님)
- 온라인 복귀 시 배너 자동 소멸

#### 설치 안내

- `beforeinstallprompt` 이벤트 캡처 → 홈 화면에 "앱으로 설치" 버튼 노출 (이벤트 없으면 버튼 숨김)
- iOS Safari: `beforeinstallprompt` 미지원 → "Safari 공유 메뉴 → 홈 화면에 추가" 안내 텍스트 별도 표시
- 설치 완료(`appinstalled` 이벤트) 후 버튼 숨김

---

## 5. 확장 슬롯 (1차 미구현, 향후 활성화)

| 슬롯 | 현재 (MVP v3) | 향후 활성화 시 |
|------|--------------|----------------|
| `enricher` | noop | LLM 호출로 **meaning, pos, pronunciation, sentenceTranslation, 추가 예문** 자동 보강. 신규 등록 시 + 기존 sense 보강 버튼. 동음이의어 분리 등록 자동 판별도 가능 |
| `grader` | 단순 문자열 정규화 비교 | LLM 채점 (오타·동의어·부분 정답 허용) |
| `sync` | 로컬 파일 어댑터 (수동) | Google Drive 등 어댑터 + 병합 로직 (sense 단위 updatedAt 비교) |
| MCQ 오답 선정 | 무작위 | 임베딩 기반 유사 의미 선정 |
| 모드 가중치 / 사용자 선호 | 균등 무작위 (MIX) | 사용자 모드별 비율 설정 |
| 약점 분석 | 미구현 (로그만 누적) | **Sense 단위 분석**: 의미별 오답률, 모드별 오답률, 학습 곡선. 같은 단어의 의미 간 난이도 비교 (예: novel-소설 vs novel-새로운) |
| 설정 UI | 미구현 (코드 상수) | settings 테이블 + 화면 |
| 추가 모드 | 5종 | STT 발음 따라하기, 예문 작성 LLM 채점, 동의어 매칭 등 |
| Phrasal verb 빈칸 | 단일 토큰만 cloze 처리 | 다단어 표현 빈칸 처리 (정규식 일반화 + 토큰화) |
| 동음이의어 분리 | 같은 word 텍스트는 1개 Word로 강제 | 명시적 분리 등록(homonym flag) + LLM 자동 판별 |

향후 확장은 `/docs/future-extensions.md`에서 별도 추적.

---

## 6. 부록

### 6.1 MVP 완료 정의 (Definition of Done)

- [ ] PWA로 설치 가능 (PC·모바일)
- [ ] 오프라인에서 등록·복습·편집·삭제·백업 정상 동작
- [ ] 단어 등록: word + pronunciation + 1개 sense (meaning, pos, sentence, sentenceTranslation, source, note) 입력·저장
- [ ] word 입력 시 debounce(250ms) 자동 감지 → 기존 단어 매치 시 "의미 추가" 모드 전환
- [ ] 의미 추가 모드에서 발음기호 placeholder로 기본값 노출, "이 의미만 다른 발음" 토글 동작
- [ ] meaning 누락 시 인라인 안내
- [ ] 같은 wordId에 같은 meaning 중복 등록 시 인라인 안내 (등록은 허용)
- [ ] 신규 sense는 같은 날 복습 큐 자동 진입
- [ ] 5종 모드 모두 출제·채점·평가 → SRS 갱신
- [ ] 모드별 노출 정책 §2.5 표대로 동작 (특히 tts-dictation에서 pronunciation은 정답 공개 시만)
- [ ] MIX 모드 eligibility·폴백 정상
- [ ] MCQ 오답 후보에서 같은 wordId의 다른 sense 제외 확인
- [ ] MCQ 후보 풀 부족 시 폴백
- [ ] 같은 Word의 여러 sense가 동시 due면 같은 세션에 둘 다 큐 진입
- [ ] "문장 뜻 보기" 힌트 버튼 동작, 정답 공개 시 sentenceTranslation 자동 노출
- [ ] rating 4종 → SRS 규칙 표대로 due 갱신 (sense별 독립)
- [ ] 단어 목록: Word 카드 안에 sense 펼침 표시, sense별 발음/품사/통계
- [ ] Sense 편집: SRS 상태 미변경, sentence 변경 시 word 포함 재검증
- [ ] Word 편집: word 텍스트 변경 시 중복·sense 포함 재검증
- [ ] Sense 삭제 시 reviewLogs cascade, 마지막 sense 삭제 시 Word 삭제 옵션
- [ ] Word 삭제 시 모든 senses + reviewLogs cascade
- [ ] Export JSON → Import 후 동일 데이터 복원 (참조 무결성 검증 통과)
- [ ] v1/v2 → v3 마이그레이션 (로컬 Dexie + Import 양쪽)
- [ ] Import 전 자동 스냅샷 다운로드
- [ ] 세션 활성 중 다른 화면 진입 시 확인 다이얼로그
- [ ] `srs.ts`, `modes/*.ts`, `storage.ts` 마이그레이션 단위 테스트 통과

### 6.2 의사결정 기록

| 결정 | 채택안 | 이유 | 검토 대안 |
|------|-------|------|----------|
| SRS 알고리즘 | 고정 규칙 표 (1.2/2.0/3.0, 신규는 1/2/4) | MVP 단순성, 신규 첫 평가 변별 | SM-2, FSRS |
| SRS 파라미터 노출 | 코드 상수 | settings UI 회피 | 사용자 설정 |
| Import 정책 | 단순 덮어쓰기 + 운영 규약 | "주로 한쪽, 가끔 옮김" 패턴에 충분 | 병합 (updatedAt 기반) |
| 동기화 | 수동 export/import | 자동 동기화는 미래 | Google Drive 자동 |
| LLM | 미사용 | MVP 가치는 LLM 없이 입증 | 보강·채점·분석 부분 활용 |
| 복습 모드 | 5종 + MIX | 다양성 vs 외부 의존성 0 양립 | 단일, 3종, 4종 |
| 모드 선택 방식 | 세션 시작 시 1개 + MIX | 흐름 단순 | 단어마다 즉석 선택 |
| MCQ 오답 선정 | 무작위 (다른 wordId의 sense에서) | LLM·임베딩 없이 가능, 자가 충돌 방지 | 의미 유사도 기반 |
| meaning 필수화 | 선택 필드 + 누락 안내 | "급히 메모, 나중에 보강" | 필수 |
| 데이터 모델 (v3) | **Word ↔ Sense 분리** | 한 단어 여러 의미를 독립 학습 단위로 관리. SRS·기록·MCQ 자가충돌 처리 정확 | 동음이의 별개 등록(A), 한 레코드에 의미 배열(C) |
| 발음기호 모델 (v3) | **Word 기본 + Sense override** | 99%는 같은 발음 (Word 1회 입력). record/lead 등 의미별 발음 다른 경우만 Sense override | Sense 전속(매번 입력), Word 전속(다중 발음 불가) |
| 품사 위치 | Sense | 같은 단어가 명사·동사 둘 다일 수 있음 | Word |
| 문장 뜻(번역) 위치 | Sense | 의미마다 문장이 다르므로 자연스러움 | (없음 — 도입 자체 결정) |
| **프레임워크** | **Vanilla TypeScript** | 외부 런타임 0, 번들 최소. "DB 변경 후 UI 재렌더는 명시적 호출" CLAUDE.md 원칙과 자연스럽게 일치 | Svelte (빌드 타임 반응형), Preact (React 유사) |
| **IME debounce** | **compositionend 후에만 감지** | 조합 중 debounce 발화 시 미완성 문자열로 "기존 단어 감지" 팝업 플리커 방지 | input 이벤트마다 debounce (단순하나 플리커 유발) |
| **세션 복구** | **sessionStorage 큐 스냅샷** | 탭 내 새로고침에서 중단점 복구. IndexedDB 스키마 확장 불필요 | 세션 소멸 재시작(단순), IndexedDB 영속(스키마 확장 필요) |
| **SW 업데이트** | **autoUpdate (다음 방문 시 자동)** | 복습 중 강제 인터럽트 없음. 개인 도구에서 업데이트 배너 불필요 | 배너+수동 새로고침, 즉시 강제 적용 |
| **삭제 undo** | **확인 다이얼로그만** | 개인 도구에서 실수 빈도 낮음. Export로 복구 가능. Undo 구현 복잡도 대비 효용 낮음 | 5초 undo 토스트 |
| **다크모드** | **prefers-color-scheme 자동** | 사용자 설정 UI 금지 원칙. 토글 없이 OS 설정 존중 | 라이트 전용, 다크 전용, 토글 버튼 |
| **키보드 접근성** | **복습 세션 완전 조작 (Enter/1-4/H/Esc) + WCAG 2.1 AA 명도** | 단축키가 복습 속도를 높임. 색 의존 상태 표시 금지는 색약 포함 기본 요건 | Tab만 보장(최소), WCAG 완전 준수(범위 초과) |
| **단어 목록 UX** | **검색(substring 매치) + 페이지네이션(50개/페이지)** | 대규모에서도 특정 단어 빠른 접근. 가상 스크롤보다 구현 단순 | 가상 스크롤(복잡), 검색 없이 페이지네이션만 |
| 문장 뜻 노출 시점 | 힌트 버튼 + 정답 공개 시 자동 | 평소 가려서 학습 효과 보존, 필요 시 사용자가 노출 | 항상 노출, 모드에 따라 노출 |
| 자동 감지 | word 입력 debounce 후 매치 → 의미 추가 모드 | 별도 UX 학습 불필요 | 별도 "의미 추가" 진입로 |
| 동음이의 분리 | 미지원 (같은 word는 1개 Word) | MVP 단순성, 사용자가 텍스트 살짝 다르게 등록 가능 | 명시적 homonym flag |
| 다단어 표현 (phrasal verb) | 한계로 명시, 단일 토큰 cloze만 | 정규식 복잡도 증가 회피 | 토큰화·정규식 일반화 |
| 단어 삭제 정책 | cascade (senses → reviewLogs), 다이얼로그로 영향 명시 | 데이터 정합성, 사용자 명시적 동의 | orphan 허용 |
| 단어당 세션 내 출제 | sense당 1회, 같은 word의 다른 sense는 별개 | SRS sense 단위 보존 + 학습 효과 (같은 형태 다른 문맥) | word당 1회 |
| TTS | Web Speech API | 비용 0, 브라우저 내장 | OpenAI/ElevenLabs |

### 6.3 다음 단계 트리거

| 신호 | 다음 단계 |
|------|----------|
| 양 기기 번갈아 사용 잦아짐, Import 실수 반복 | `sync` 슬롯에 Drive/Dropbox + 병합 (Sense.updatedAt 기준) |
| 발음기호·번역 수동 입력이 귀찮아 등록 줄어듦 | `enricher` 슬롯 LLM 보강 (수동 트리거 버튼) |
| MCQ 오답이 너무 동떨어지거나 우연히 정답스러움 | 임베딩 기반 distractor |
| 같은 단어 반복 오답 → Sense별 약점 파악 필요 | 약점 분석 화면 (sense·모드별 집계) |
| 5종 중 특정 모드 선호·기피 | 모드 가중치 + 설정 UI |
| 텍스트 채점 엄격함 불만 (오타·동의어) | `grader` LLM 채점 |
| `give up`, `come across` 등 phrasal verb 등록 시 빈칸 어색 | 다단어 토큰화 + 정규식 일반화 |
| 'bank(은행) vs bank(강둑)'을 진짜로 분리하고 싶어짐 | homonym flag + 자동 판별 |
