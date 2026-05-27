import type { ModeId } from '../types/models';

// 모드 선택 화면에 노출되는 모드 목록 (폴백 전용 모드는 제외)
export const MODE_LIST: ModeId[] = [
  'cloze-with-meaning',
  'word-to-meaning-mcq',
  'tts-dictation',
];

// 폴백에서만 사용 가능한 모드 (synonym 검증 불가 등의 이유로 직접 선택 제외)
export const FALLBACK_ONLY_MODES = new Set<ModeId>([
  'cloze-blank-only',
  'meaning-to-word',
]);

// 폴백 체인: 모드 자격 미달 시 순서대로 시도. cloze-blank-only가 종착지 (모든 sense 자격 있음)
export const FALLBACK_CHAIN: Record<ModeId, ModeId[]> = {
  'cloze-with-meaning':   ['cloze-blank-only'],
  'cloze-blank-only':     [],
  'word-to-meaning-mcq':  ['meaning-to-word', 'cloze-with-meaning', 'cloze-blank-only'],
  'meaning-to-word':      ['cloze-with-meaning', 'cloze-blank-only'],
  'tts-dictation':        ['cloze-blank-only'],
};

// 노출 정책: 각 요소가 언제 사용자에게 보이는가
// 'immediate' = 문제 화면부터 즉시 | 'on-reveal' = 정답 공개 후 | 'hint' = 힌트 버튼 또는 정답 공개 시 | 'hidden' = 비공개
export type ExposureLevel = 'immediate' | 'on-reveal' | 'hint' | 'hidden';

export type ExposureSpec = {
  word: ExposureLevel;
  pronunciation: ExposureLevel;
  pos: ExposureLevel;
  meaning: ExposureLevel;
  sentence: ExposureLevel;
  sentenceTranslation: ExposureLevel;
};

export const EXPOSURE_POLICY: Record<ModeId, ExposureSpec> = {
  'cloze-with-meaning': {
    word:                'on-reveal',
    pronunciation:       'on-reveal',
    pos:                 'on-reveal',
    meaning:             'immediate',
    sentence:            'immediate',  // 빈칸 처리된 문장
    sentenceTranslation: 'immediate',  // 번역에 뜻 강조 표시
  },
  'cloze-blank-only': {
    word:                'on-reveal',
    pronunciation:       'on-reveal',
    pos:                 'on-reveal',
    meaning:             'on-reveal',
    sentence:            'immediate',  // 빈칸 처리된 문장
    sentenceTranslation: 'hint',
  },
  'word-to-meaning-mcq': {
    word:                'immediate',
    pronunciation:       'immediate',
    pos:                 'immediate',
    meaning:             'immediate',  // MCQ 선택지로 전체 노출
    sentence:            'immediate',
    sentenceTranslation: 'hint',
  },
  'meaning-to-word': {
    word:                'on-reveal',
    pronunciation:       'on-reveal',
    pos:                 'immediate',  // meaning과 함께 즉시 노출
    meaning:             'immediate',
    sentence:            'hidden',     // 비공개
    sentenceTranslation: 'hidden',
  },
  'tts-dictation': {
    word:                'on-reveal',
    pronunciation:       'on-reveal',
    pos:                 'on-reveal',
    meaning:             'on-reveal',
    sentence:            'on-reveal',  // 문제 중 숨김, 정답 공개 후 스크립트 표시
    sentenceTranslation: 'on-reveal',  // 문제 중 숨김, 정답 공개 후 번역 표시
  },
};
