import { describe, expect, it } from 'vitest';
import type { Word, Sense, ModeContext } from '../src/types/models';
import { resolveEligibility, buildQuestion, gradeQuestion } from '../src/modules/modes/index';
import { clozeWithMeaning }  from '../src/modules/modes/clozeWithMeaning';
import { clozeBlankOnly }    from '../src/modules/modes/clozeBlankOnly';
import { wordToMeaningMcq }  from '../src/modules/modes/wordToMeaningMcq';
import { meaningToWord }     from '../src/modules/modes/meaningToWord';
import { ttsDictation }      from '../src/modules/modes/ttsDictation';

// ── 픽스처 ─────────────────────────────────────────────────────────────────────

function makeWord(overrides: Partial<Word> = {}): Word {
  return {
    id: 'w1', word: 'abandon', pronunciation: '/əˈbændən/',
    createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeSense(overrides: Partial<Sense> = {}): Sense {
  return {
    id: 's1', wordId: 'w1',
    meaning: '버리다', pos: 'verb',
    examples: [{ sentence: 'She abandoned the car.' }],
    interval: 0, due: '2024-01-01',
    createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeCtx(extraSenses: Sense[] = [], extraWords: Word[] = []): ModeContext {
  const word   = makeWord();
  const sense  = makeSense();
  return {
    allWords:  [word, ...extraWords],
    allSenses: [sense, ...extraSenses],
    today:     '2024-06-01',
  };
}

// ── cloze-with-meaning ─────────────────────────────────────────────────────────

describe('clozeWithMeaning', () => {
  it('isEligible: meaning 있으면 true', () => {
    expect(clozeWithMeaning.isEligible(makeSense(), makeCtx())).toBe(true);
  });

  it('isEligible: meaning 없으면 false', () => {
    expect(clozeWithMeaning.isEligible(makeSense({ meaning: undefined }), makeCtx())).toBe(false);
  });

  it('buildQuestion: sentence 내 word를 _____ 로 치환', () => {
    const q = clozeWithMeaning.buildQuestion(makeSense(), makeWord(), makeCtx());
    expect(q.clozeText).toBe('She _____ the car.');
    expect(q.expectedAnswer).toBe('abandon');
  });

  it('buildQuestion: 대소문자 무관 치환', () => {
    const sense = makeSense({ examples: [{ sentence: 'She Abandoned the car.' }] });
    const q = clozeWithMeaning.buildQuestion(sense, makeWord(), makeCtx());
    expect(q.clozeText).toBe('She _____ the car.');
  });

  it('grade: 정답 (trim + lowercase)', () => {
    const q = clozeWithMeaning.buildQuestion(makeSense(), makeWord(), makeCtx());
    expect(gradeQuestion(q, { type: 'text', value: '  Abandon  ' })).toBe(true);
  });

  it('grade: 활용형 (abandoned) 정답 인정', () => {
    const q = clozeWithMeaning.buildQuestion(makeSense(), makeWord(), makeCtx());
    expect(gradeQuestion(q, { type: 'text', value: 'abandoned' })).toBe(true);
    expect(gradeQuestion(q, { type: 'text', value: 'abandoning' })).toBe(true);
  });

  it('grade: 오답', () => {
    const q = clozeWithMeaning.buildQuestion(makeSense(), makeWord(), makeCtx());
    expect(gradeQuestion(q, { type: 'text', value: 'wrong' })).toBe(false);
  });
});

// ── cloze-blank-only ──────────────────────────────────────────────────────────

describe('clozeBlankOnly', () => {
  it('isEligible: 항상 true (meaning 없어도)', () => {
    expect(clozeBlankOnly.isEligible(makeSense({ meaning: undefined }), makeCtx())).toBe(true);
  });

  it('buildQuestion: clozeText 생성', () => {
    const q = clozeBlankOnly.buildQuestion(makeSense(), makeWord(), makeCtx());
    expect(q.clozeText).toBe('She _____ the car.');
  });
});

// ── word-to-meaning-mcq ───────────────────────────────────────────────────────

function make3Distractors(): Sense[] {
  return ['novel', 'resolve', 'obscure'].map((w, i) => makeSense({
    id: `s${i + 2}`, wordId: `w${i + 2}`,
    meaning: `뜻${i + 1}`,
    examples: [{ sentence: `${w} sentence` }],
  }));
}

describe('wordToMeaningMcq', () => {
  it('isEligible: meaning 있고 오답 후보 3개 이상이면 true', () => {
    const ctx = makeCtx(make3Distractors());
    expect(wordToMeaningMcq.isEligible(makeSense(), ctx)).toBe(true);
  });

  it('isEligible: meaning 없으면 false', () => {
    const ctx = makeCtx(make3Distractors());
    expect(wordToMeaningMcq.isEligible(makeSense({ meaning: undefined }), ctx)).toBe(false);
  });

  it('isEligible: 오답 후보 2개면 false', () => {
    const ctx = makeCtx(make3Distractors().slice(0, 2));
    expect(wordToMeaningMcq.isEligible(makeSense(), ctx)).toBe(false);
  });

  it('buildQuestion: mcqOptions 4개, 정답 포함', () => {
    const ctx = makeCtx(make3Distractors());
    const q = wordToMeaningMcq.buildQuestion(makeSense(), makeWord(), ctx);
    expect(q.mcqOptions).toHaveLength(4);
    expect(q.mcqOptions).toContain('버리다');
    expect(q.expectedAnswer).toBe('버리다');
  });

  it('buildQuestion: 같은 wordId sense는 오답 후보에서 제외', () => {
    // 같은 w1의 다른 sense를 추가
    const sameSense = makeSense({ id: 's-same', meaning: '방종' }); // wordId='w1'
    const ctx = makeCtx([sameSense, ...make3Distractors()]);
    for (let i = 0; i < 10; i++) {
      const q = wordToMeaningMcq.buildQuestion(makeSense(), makeWord(), ctx);
      expect(q.mcqOptions).not.toContain('방종');
    }
  });

  it('grade: 정답 선택', () => {
    const ctx = makeCtx(make3Distractors());
    const q = wordToMeaningMcq.buildQuestion(makeSense(), makeWord(), ctx);
    expect(gradeQuestion(q, { type: 'mcq', selectedMeaning: '버리다' })).toBe(true);
  });

  it('grade: 오답 선택', () => {
    const ctx = makeCtx(make3Distractors());
    const q = wordToMeaningMcq.buildQuestion(makeSense(), makeWord(), ctx);
    expect(gradeQuestion(q, { type: 'mcq', selectedMeaning: '뜻1' })).toBe(false);
  });
});

// ── meaning-to-word ───────────────────────────────────────────────────────────

describe('meaningToWord', () => {
  it('isEligible: meaning 있으면 true', () => {
    expect(meaningToWord.isEligible(makeSense(), makeCtx())).toBe(true);
  });

  it('isEligible: meaning 없으면 false', () => {
    expect(meaningToWord.isEligible(makeSense({ meaning: undefined }), makeCtx())).toBe(false);
  });

  it('buildQuestion: expectedAnswer = word.word', () => {
    const q = meaningToWord.buildQuestion(makeSense(), makeWord(), makeCtx());
    expect(q.expectedAnswer).toBe('abandon');
    expect(q.clozeText).toBeUndefined();
  });

  it('grade: 정답', () => {
    const q = meaningToWord.buildQuestion(makeSense(), makeWord(), makeCtx());
    expect(gradeQuestion(q, { type: 'text', value: 'Abandon' })).toBe(true);
  });
});

// ── tts-dictation ─────────────────────────────────────────────────────────────

describe('ttsDictation', () => {
  it('isEligible: Node.js 환경(window 없음)에서 false', () => {
    expect(ttsDictation.isEligible(makeSense(), makeCtx())).toBe(false);
  });

  it('buildQuestion: expectedAnswer = word.word', () => {
    const q = ttsDictation.buildQuestion(makeSense(), makeWord(), makeCtx());
    expect(q.expectedAnswer).toBe('abandon');
  });
});

// ── resolveEligibility (폴백 체인) ────────────────────────────────────────────

describe('resolveEligibility', () => {
  it('자격 있는 모드는 그대로 반환', () => {
    const ctx = makeCtx();
    expect(resolveEligibility(makeSense(), 'cloze-with-meaning', ctx)).toBe('cloze-with-meaning');
  });

  it('meaning 없으면 cloze-with-meaning → cloze-blank-only 폴백', () => {
    const sense = makeSense({ meaning: undefined });
    expect(resolveEligibility(sense, 'cloze-with-meaning', makeCtx())).toBe('cloze-blank-only');
  });

  it('MCQ 오답 부족 → meaning-to-word 폴백', () => {
    // 오답 후보 1개만 있음
    const ctx = makeCtx([makeSense({ id: 's2', wordId: 'w2', meaning: '뜻1', examples: [{ sentence: 'x' }] })]);
    // MCQ 불가 → meaning-to-word
    expect(resolveEligibility(makeSense(), 'word-to-meaning-mcq', ctx)).toBe('meaning-to-word');
  });

  it('MCQ + meaning 없음 → cloze-blank-only까지 내려감', () => {
    const sense = makeSense({ meaning: undefined });
    expect(resolveEligibility(sense, 'word-to-meaning-mcq', makeCtx())).toBe('cloze-blank-only');
  });

  it('tts-dictation → cloze-blank-only 폴백 (Node 환경)', () => {
    expect(resolveEligibility(makeSense(), 'tts-dictation', makeCtx())).toBe('cloze-blank-only');
  });
});
