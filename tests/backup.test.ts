/**
 * backup.ts 단위 테스트
 * 커버 범위:
 *  - migrateSnapshot: v1→v4, v2→v4, v3→v4, v4 passthrough
 *  - checkIntegrity: 유효/무효 케이스
 *  - parseAndValidate: JSON 파싱·필드 검증·에러 케이스
 */
import { describe, expect, it } from 'vitest';
import { migrateSnapshot, checkIntegrity, parseAndValidate } from '../src/modules/backup';
import type { Snapshot } from '../src/types/models';

// ── 픽스처 헬퍼 ───────────────────────────────────────────────────────────────

function makeV4Snapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    schemaVersion: 5,
    sources: [],
    exportedAt:    '2024-01-01T00:00:00.000Z',
    words: [{
      id: 'w1', word: 'abandon', pronunciation: '/əˈbændən/',
      createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z',
    }],
    senses: [{
      id: 's1', wordId: 'w1',
      meaning: '버리다', pos: 'verb',
      examples: [{ sentence: 'She abandoned the car.' }],
      interval: 0, due: '2024-01-01',
      createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z',
    }],
    reviewLogs: [{
      id: 'l1', senseId: 's1',
      reviewedAt: '2024-01-01T00:00:00.000Z',
      rating: 'good', isCorrect: true, mode: 'cloze-with-meaning',
    }],
    ...overrides,
  };
}

// ── migrateSnapshot: v4 passthrough ──────────────────────────────────────────

describe('migrateSnapshot v5 passthrough', () => {
  it('v5 스냅샷은 변경 없이 반환된다', () => {
    const input = makeV4Snapshot();
    const result = migrateSnapshot(input);

    expect(result.schemaVersion).toBe(5);
    expect(result.words).toHaveLength(1);
    expect(result.senses).toHaveLength(1);
    expect(result.reviewLogs).toHaveLength(1);
    expect(result.senses[0]?.wordId).toBe('w1');
    expect(result.reviewLogs[0]?.senseId).toBe('s1');
    expect(result.senses[0]?.examples[0]?.sentence).toBe('She abandoned the car.');
  });
});

// ── migrateSnapshot: v3 → v4 ─────────────────────────────────────────────────

describe('migrateSnapshot v3 → v4', () => {
  const v3Input = {
    schemaVersion: 3,
    exportedAt: '2024-01-01T00:00:00.000Z',
    words: [{
      id: 'w1', word: 'abandon', pronunciation: '/əˈbændən/',
      createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z',
    }],
    senses: [{
      id: 's1', wordId: 'w1',
      meaning: '버리다', pos: 'verb',
      sentence: 'She abandoned the car.',
      sentenceTranslation: '그녀는 차를 버렸다.',
      source: 'NYT',
      interval: 0, due: '2024-01-01',
      createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z',
    }],
    reviewLogs: [{
      id: 'l1', senseId: 's1',
      reviewedAt: '2024-01-01T00:00:00.000Z',
      rating: 'good', isCorrect: true, mode: 'cloze-with-meaning',
    }],
  };

  it('schemaVersion이 5로 변환된다', () => {
    expect(migrateSnapshot(v3Input).schemaVersion).toBe(5);
  });

  it('sentence 필드가 examples[0].sentence로 이동된다', () => {
    const result = migrateSnapshot(v3Input);
    const s = result.senses[0] as Record<string, unknown>;
    expect(s['sentence']).toBeUndefined();
    expect(result.senses[0]?.examples[0]?.sentence).toBe('She abandoned the car.');
  });

  it('sentenceTranslation이 examples[0].sentenceTranslation으로 이동된다', () => {
    const result = migrateSnapshot(v3Input);
    const s = result.senses[0] as Record<string, unknown>;
    expect(s['sentenceTranslation']).toBeUndefined();
    expect(result.senses[0]?.examples[0]?.sentenceTranslation).toBe('그녀는 차를 버렸다.');
  });

  it('source가 examples[0].source로 이동된다', () => {
    const result = migrateSnapshot(v3Input);
    const s = result.senses[0] as Record<string, unknown>;
    expect(s['source']).toBeUndefined();
    expect(result.senses[0]?.examples[0]?.source).toBe('NYT');
  });
});

// ── migrateSnapshot: v2 → v4 ─────────────────────────────────────────────────

describe('migrateSnapshot v2 → v4', () => {
  const v2Input = {
    schemaVersion: 2,
    exportedAt: '2024-01-01T00:00:00.000Z',
    words: [{
      id: 'w1', word: 'novel', pronunciation: '/ˈnɒv.əl/',
      meaning: '소설', pos: 'noun',
      sentence: 'She wrote a novel.',
      sentenceTranslation: '그녀는 소설을 썼다.',
      source: 'NYT',
      interval: 3, due: '2024-01-04',
      createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z',
    }],
    reviewLogs: [{
      id: 'l1', wordId: 'w1',
      mode: 'cloze-with-meaning', reviewedAt: '2024-01-01T00:00:00.000Z',
      rating: 'good', isCorrect: true,
    }],
  };

  it('schemaVersion이 5로 변환된다', () => {
    expect(migrateSnapshot(v2Input).schemaVersion).toBe(5);
  });

  it('Word에서 sense 전용 필드가 제거된다', () => {
    const result = migrateSnapshot(v2Input);
    const w = result.words[0] as Record<string, unknown>;
    expect(w['meaning']).toBeUndefined();
    expect(w['sentence']).toBeUndefined();
    expect(w['pos']).toBeUndefined();
    expect(w['interval']).toBeUndefined();
    expect(w['due']).toBeUndefined();
  });

  it('Sense 레코드가 새로 생성되고 examples 배열을 갖는다', () => {
    const result = migrateSnapshot(v2Input);
    expect(result.senses).toHaveLength(1);
    const s = result.senses[0]!;
    expect(s.wordId).toBe('w1');
    expect(s.meaning).toBe('소설');
    expect(s.examples[0]?.sentence).toBe('She wrote a novel.');
    expect(s.interval).toBe(3);
    expect(s.due).toBe('2024-01-04');
  });

  it('reviewLog.wordId가 senseId로 교체된다', () => {
    const result = migrateSnapshot(v2Input);
    const log = result.reviewLogs[0] as Record<string, unknown>;
    expect(log['wordId']).toBeUndefined();
    expect(typeof log['senseId']).toBe('string');
    expect(log['senseId']).toBe(result.senses[0]!.id);
  });
});

// ── migrateSnapshot: v1 → v4 ─────────────────────────────────────────────────

describe('migrateSnapshot v1 → v4', () => {
  const v1Input = {
    schemaVersion: 1,
    exportedAt: '2024-01-01T00:00:00.000Z',
    words: [{
      id: 'w1', word: 'test',
      meaning: '테스트', sentence: 'This is a test.',
      interval: 0, due: '2024-01-01',
      createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z',
    }],
    reviewLogs: [{
      id: 'l1', wordId: 'w1',
      mode: 'cloze',
      reviewedAt: '2024-01-01T00:00:00.000Z', rating: 'good', isCorrect: true,
    }],
  };

  it('mode cloze → cloze-with-meaning (v1→v2) 후 v2→v5 적용된다', () => {
    const result = migrateSnapshot(v1Input);
    expect(result.schemaVersion).toBe(5);
    expect(result.senses).toHaveLength(1);
    expect(result.reviewLogs[0]?.mode).toBe('cloze-with-meaning');
  });

  it('Sense의 wordId와 reviewLog의 senseId가 일치한다', () => {
    const result = migrateSnapshot(v1Input);
    const senseId = result.senses[0]!.id;
    const log = result.reviewLogs[0] as Record<string, unknown>;
    expect(log['senseId']).toBe(senseId);
  });

  it('Sense가 examples 배열을 갖는다', () => {
    const result = migrateSnapshot(v1Input);
    expect(result.senses[0]?.examples[0]?.sentence).toBe('This is a test.');
  });
});

// ── checkIntegrity: 유효 케이스 ───────────────────────────────────────────────

describe('checkIntegrity 유효 케이스', () => {
  it('정상 스냅샷은 valid: true, errors: []', () => {
    const { valid, errors } = checkIntegrity(makeV4Snapshot());
    expect(valid).toBe(true);
    expect(errors).toHaveLength(0);
  });

  it('senses와 logs가 비어있어도 유효하다', () => {
    const snap = makeV4Snapshot({ senses: [], reviewLogs: [] });
    const { valid } = checkIntegrity(snap);
    expect(valid).toBe(true);
  });
});

// ── checkIntegrity: 무효 케이스 ───────────────────────────────────────────────

describe('checkIntegrity 무효 케이스', () => {
  it('senses.wordId가 words에 없으면 오류', () => {
    const snap = makeV4Snapshot({
      senses: [{ ...makeV4Snapshot().senses[0]!, wordId: 'nonexistent' }],
    });
    const { valid, errors } = checkIntegrity(snap);
    expect(valid).toBe(false);
    expect(errors.some(e => e.includes('wordId'))).toBe(true);
  });

  it('reviewLogs.senseId가 senses에 없으면 오류', () => {
    const snap = makeV4Snapshot({
      reviewLogs: [{ ...makeV4Snapshot().reviewLogs[0]!, senseId: 'nonexistent' }],
    });
    const { valid, errors } = checkIntegrity(snap);
    expect(valid).toBe(false);
    expect(errors.some(e => e.includes('senseId'))).toBe(true);
  });

  it('reviewLogs.mode가 유효하지 않으면 오류', () => {
    const snap = makeV4Snapshot({
      reviewLogs: [{ ...makeV4Snapshot().reviewLogs[0]!, mode: 'invalid-mode' as never }],
    });
    const { valid, errors } = checkIntegrity(snap);
    expect(valid).toBe(false);
    expect(errors.some(e => e.includes('mode'))).toBe(true);
  });

  it('reviewLogs.rating이 유효하지 않으면 오류', () => {
    const snap = makeV4Snapshot({
      reviewLogs: [{ ...makeV4Snapshot().reviewLogs[0]!, rating: 'excellent' as never }],
    });
    const { valid, errors } = checkIntegrity(snap);
    expect(valid).toBe(false);
    expect(errors.some(e => e.includes('rating'))).toBe(true);
  });

  it('senses.pos가 유효하지 않으면 오류', () => {
    const snap = makeV4Snapshot({
      senses: [{ ...makeV4Snapshot().senses[0]!, pos: 'pronoun' as never }],
    });
    const { valid, errors } = checkIntegrity(snap);
    expect(valid).toBe(false);
    expect(errors.some(e => e.includes('pos'))).toBe(true);
  });

  it('오류가 여러 개면 모두 수집된다', () => {
    const snap = makeV4Snapshot({
      senses:     [{ ...makeV4Snapshot().senses[0]!, wordId: 'bad' }],
      reviewLogs: [{ ...makeV4Snapshot().reviewLogs[0]!, senseId: 'bad' }],
    });
    const { errors } = checkIntegrity(snap);
    expect(errors.length).toBeGreaterThanOrEqual(2);
  });
});

// ── parseAndValidate ──────────────────────────────────────────────────────────

describe('parseAndValidate', () => {
  it('유효한 v5 JSON을 파싱한다', () => {
    const snap = makeV4Snapshot();
    const result = parseAndValidate(JSON.stringify(snap));
    expect(result.schemaVersion).toBe(5);
    expect(result.words).toHaveLength(1);
  });

  it('v2 JSON을 파싱하면 v5으로 마이그레이션된다', () => {
    const v2 = {
      schemaVersion: 2, exportedAt: '2024-01-01T00:00:00.000Z',
      words: [{ id: 'w1', word: 'test', meaning: '테스트', sentence: 'A test.', interval: 0, due: '2024-01-01', createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z' }],
      reviewLogs: [],
    };
    const result = parseAndValidate(JSON.stringify(v2));
    expect(result.schemaVersion).toBe(5);
    expect(result.senses).toHaveLength(1);
    expect(result.senses[0]?.examples[0]?.sentence).toBe('A test.');
  });

  it('v3 JSON을 파싱하면 v5으로 마이그레이션된다', () => {
    const v3 = {
      schemaVersion: 3, exportedAt: '2024-01-01T00:00:00.000Z',
      words: [{ id: 'w1', word: 'test', createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z' }],
      senses: [{ id: 's1', wordId: 'w1', sentence: 'A test.', interval: 0, due: '2024-01-01', createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z' }],
      reviewLogs: [],
    };
    const result = parseAndValidate(JSON.stringify(v3));
    expect(result.schemaVersion).toBe(5);
    expect(result.senses[0]?.examples[0]?.sentence).toBe('A test.');
  });

  it('JSON이 아니면 throw', () => {
    expect(() => parseAndValidate('not json')).toThrow();
  });

  it('schemaVersion 없으면 throw', () => {
    const bad = { exportedAt: '2024-01-01T00:00:00.000Z', words: [], senses: [], reviewLogs: [] };
    expect(() => parseAndValidate(JSON.stringify(bad))).toThrow(/schemaVersion/);
  });

  it('exportedAt 없으면 throw', () => {
    const bad = { schemaVersion: 5, words: [], senses: [], reviewLogs: [], sources: [] };
    expect(() => parseAndValidate(JSON.stringify(bad))).toThrow(/exportedAt/);
  });

  it('words가 배열이 아니면 throw', () => {
    const bad = { schemaVersion: 5, exportedAt: '2024-01-01T00:00:00.000Z', words: null, senses: [], reviewLogs: [], sources: [] };
    expect(() => parseAndValidate(JSON.stringify(bad))).toThrow(/words/);
  });

  it('참조 무결성 실패 시 throw', () => {
    const snap = makeV4Snapshot({
      reviewLogs: [{ ...makeV4Snapshot().reviewLogs[0]!, senseId: 'nonexistent' }],
    });
    expect(() => parseAndValidate(JSON.stringify(snap))).toThrow(/무결성/);
  });
});
