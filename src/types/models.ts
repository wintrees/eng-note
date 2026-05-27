export type POS = 'noun' | 'verb' | 'adj' | 'adv' | 'prep' | 'conj' | 'other';

export type Word = {
  id: string;            // uuid v4
  word: string;          // 단어 텍스트 (소문자 비교로 unique)
  pronunciation?: string;
  createdAt: string;     // ISO datetime
  updatedAt: string;
};

export type SentenceExample = {
  sentence: string;
  sentenceTranslation?: string;
  source?: string;
};

export type Sense = {
  id: string;
  wordId: string;        // FK → Word.id
  meaning?: string;
  pos?: POS;
  pronunciation?: string; // 의미별 발음 override (없으면 Word.pronunciation 사용)
  examples: SentenceExample[]; // 예문 목록 (복수 지원)
  note?: string;
  createdAt: string;
  updatedAt: string;
  // SRS 상태
  interval: number;      // 일 단위, 0 이상
  due: string;           // ISO date (YYYY-MM-DD)
};

export type ModeId =
  | 'cloze-with-meaning'
  | 'cloze-blank-only'
  | 'word-to-meaning-mcq'
  | 'meaning-to-word'
  | 'tts-dictation';

export type Rating = 'wrong' | 'hard' | 'good' | 'easy';

export type ReviewLog = {
  id: string;
  senseId: string;       // FK → Sense.id (cascade 삭제)
  reviewedAt: string;
  rating: Rating;
  isCorrect: boolean;
  mode: ModeId;
};

export type Source = {
  id: string;
  name: string;
  createdAt: string;
};

export type Snapshot = {
  schemaVersion: number; // 현재 = 5
  exportedAt: string;
  words: Word[];
  senses: Sense[];
  reviewLogs: ReviewLog[];
  sources: Source[];
};

// 복습 모드 모듈 공통 인터페이스
export type ModeContext = {
  allWords: Word[];
  allSenses: Sense[];
  today: string; // YYYY-MM-DD
};

export type Question = {
  senseId: string;
  wordId: string;
  mode: ModeId;
  sentence: string;              // 선택된 예문
  sentenceTranslation?: string;  // 선택된 예문의 번역
  clozeText?: string;            // cloze 모드: 빈칸 처리된 sentence
  mcqOptions?: string[];         // MCQ 모드: 셔플된 선택지 [정답 포함]
  expectedAnswer: string;        // grade 시 비교 대상 (text 모드: word.word, MCQ: sense.meaning)
};

export type UserInput =
  | { type: 'text'; value: string }
  | { type: 'mcq'; selectedMeaning: string };

export type ReviewMode = {
  id: ModeId;
  isEligible(sense: Sense, ctx: ModeContext): boolean;
  buildQuestion(sense: Sense, word: Word, ctx: ModeContext): Question;
  grade(question: Question, userInput: UserInput): boolean;
};
