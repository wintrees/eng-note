/**
 * storage.ts 단위 테스트
 * 커버 범위:
 *  - CRUD / 트랜잭션 묶음 함수
 *  - v1→v2, v2→v3, v1→v3 마이그레이션 (§3.6.5)
 */
import { beforeEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import {
  findWordByText, getAllWords, getAllSenses, getWordById,
  updateWord,
  getSensesByWordId, getDueSenses, countSensesByWordId, countLogsBySenseId,
  updateSense,
  createWordWithSense, addSenseToWord, recordReviewResult,
  deleteWordWithCascade, deleteSenseWithCascade,
  exportAll, importAll,
} from '../src/modules/storage';

// fake-indexeddb는 tests/setup.ts에서 자동 설치됨

// 각 테스트 전에 DB를 리셋한다
beforeEach(async () => {
  await Dexie.delete('vocab-pwa');
});

// ── 헬퍼 ──────────────────────────────────────────────────────────────────────

async function seedWordAndSense(opts: {
  word?: string;
  meaning?: string;
  sentence?: string;
  due?: string;
} = {}) {
  return createWordWithSense(
    { word: opts.word ?? 'abandon', pronunciation: '/əˈbændən/' },
    {
      meaning:  opts.meaning ?? '버리다',
      pos:      'verb',
      examples: [{ sentence: opts.sentence ?? 'She abandoned the car.' }],
      interval: 0,
      due:      opts.due ?? '2024-01-01',
    },
  );
}

// ── createWordWithSense ────────────────────────────────────────────────────────

describe('createWordWithSense', () => {
  it('Word와 Sense를 원자적으로 생성한다', async () => {
    const { wordId, senseId } = await seedWordAndSense();

    const word  = await getWordById(wordId);
    const [sense] = await getSensesByWordId(wordId);

    expect(word?.word).toBe('abandon');
    expect(sense?.id).toBe(senseId);
    expect(sense?.wordId).toBe(wordId);
    expect(sense?.meaning).toBe('버리다');
  });

  it('createdAt, updatedAt을 자동 설정한다', async () => {
    const { wordId } = await seedWordAndSense();
    const word = await getWordById(wordId);
    expect(word?.createdAt).toBeTruthy();
    expect(word?.updatedAt).toBeTruthy();
  });
});

// ── findWordByText ─────────────────────────────────────────────────────────────

describe('findWordByText', () => {
  it('대소문자 무관하게 단어를 찾는다', async () => {
    await seedWordAndSense({ word: 'Abandon' });

    const found = await findWordByText('abandon');
    expect(found?.word).toBe('Abandon');

    const foundUpper = await findWordByText('ABANDON');
    expect(foundUpper?.word).toBe('Abandon');
  });

  it('없는 단어는 undefined를 반환한다', async () => {
    expect(await findWordByText('notexist')).toBeUndefined();
  });
});

// ── addSenseToWord ─────────────────────────────────────────────────────────────

describe('addSenseToWord', () => {
  it('기존 Word에 Sense를 추가한다', async () => {
    const { wordId } = await seedWordAndSense();

    await addSenseToWord(wordId, {
      meaning: '방종', pos: 'noun',
      examples: [{ sentence: 'He danced with abandon.' }], interval: 0, due: '2024-01-01',
    });

    const senses = await getSensesByWordId(wordId);
    expect(senses).toHaveLength(2);
  });

  it('wordPronunciationUpdate가 있으면 Word.pronunciation을 갱신한다', async () => {
    const { wordId } = await seedWordAndSense();

    await addSenseToWord(
      wordId,
      { examples: [{ sentence: 'He danced with abandon.' }], interval: 0, due: '2024-01-01' },
      '/new-pron/',
    );

    const word = await getWordById(wordId);
    expect(word?.pronunciation).toBe('/new-pron/');
  });
});

// ── getDueSenses ───────────────────────────────────────────────────────────────

describe('getDueSenses', () => {
  it('today 이하의 due를 가진 sense만 반환한다', async () => {
    await seedWordAndSense({ word: 'abandon', due: '2024-01-01' });
    await seedWordAndSense({ word: 'novel',   due: '2099-12-31' });

    const due = await getDueSenses('2024-06-01');
    expect(due).toHaveLength(1);
    expect(due[0]?.due).toBe('2024-01-01');
  });

  it('today와 같은 due도 포함한다', async () => {
    await seedWordAndSense({ due: '2024-06-01' });
    const due = await getDueSenses('2024-06-01');
    expect(due).toHaveLength(1);
  });
});

// ── updateSense ────────────────────────────────────────────────────────────────

describe('updateSense', () => {
  it('SRS 상태를 갱신한다', async () => {
    const { wordId, senseId } = await seedWordAndSense();
    await updateSense(senseId, { interval: 4, due: '2024-01-05' });

    const [updated] = await getSensesByWordId(wordId);
    expect(updated?.interval).toBe(4);
    expect(updated?.due).toBe('2024-01-05');
  });
});

// ── recordReviewResult ────────────────────────────────────────────────────────

describe('recordReviewResult', () => {
  it('SRS 갱신과 ReviewLog 추가를 원자적으로 처리한다', async () => {
    const { senseId } = await seedWordAndSense();

    await recordReviewResult({
      senseId, interval: 2, due: '2024-01-03',
      rating: 'good', isCorrect: true,
      mode: 'cloze-with-meaning', reviewedAt: new Date().toISOString(),
    });

    const word = await findWordByText('abandon');
    const [sense] = await getSensesByWordId(word!.id);
    expect(sense?.interval).toBe(2);
    expect(sense?.due).toBe('2024-01-03');

    expect(await countLogsBySenseId(senseId)).toBe(1);
  });
});

// ── deleteWordWithCascade ──────────────────────────────────────────────────────

describe('deleteWordWithCascade', () => {
  it('Word + 모든 Sense + 모든 ReviewLog를 삭제한다', async () => {
    const { wordId, senseId } = await seedWordAndSense();
    await addSenseToWord(wordId, {
      examples: [{ sentence: 'He danced with abandon.' }], interval: 0, due: '2024-01-01',
    });
    await recordReviewResult({
      senseId, interval: 1, due: '2024-01-02',
      rating: 'hard', isCorrect: false,
      mode: 'cloze-blank-only', reviewedAt: new Date().toISOString(),
    });

    const result = await deleteWordWithCascade(wordId);

    expect(result.sensesDeleted).toBe(2);
    expect(result.logsDeleted).toBe(1);
    expect(await getWordById(wordId)).toBeUndefined();
    expect(await getSensesByWordId(wordId)).toHaveLength(0);
  });
});

// ── deleteSenseWithCascade ────────────────────────────────────────────────────

describe('deleteSenseWithCascade', () => {
  it('Sense와 연결된 ReviewLog를 삭제한다. Word는 남는다', async () => {
    const { wordId, senseId } = await seedWordAndSense();
    await recordReviewResult({
      senseId, interval: 1, due: '2024-01-02',
      rating: 'good', isCorrect: true,
      mode: 'cloze-with-meaning', reviewedAt: new Date().toISOString(),
    });

    const result = await deleteSenseWithCascade(senseId);

    expect(result.logsDeleted).toBe(1);
    expect(await getSensesByWordId(wordId)).toHaveLength(0);
    expect(await getWordById(wordId)).not.toBeUndefined(); // Word 보존
  });
});

// ── getAllSenses ──────────────────────────────────────────────────────────────

describe('getAllSenses', () => {
  it('모든 Sense를 반환한다', async () => {
    const { wordId } = await seedWordAndSense({ word: 'novel' });
    await addSenseToWord(wordId, { meaning: '새로운', pos: 'adj', examples: [{ sentence: 'a novel idea' }], interval: 0, due: '2024-01-01' });
    await seedWordAndSense({ word: 'record' });

    const all = await getAllSenses();
    expect(all).toHaveLength(3);
  });
});

// ── exportAll / importAll ─────────────────────────────────────────────────────

describe('exportAll / importAll', () => {
  it('export 후 import하면 동일 데이터가 복원된다', async () => {
    const { wordId, senseId } = await seedWordAndSense();
    await recordReviewResult({
      senseId, interval: 1, due: '2024-01-02',
      rating: 'easy', isCorrect: true,
      mode: 'meaning-to-word', reviewedAt: new Date().toISOString(),
    });

    const snapshot = await exportAll();

    // DB 초기화 후 import
    await Dexie.delete('vocab-pwa');
    await importAll(snapshot);

    const words  = await getAllWords();
    const senses = await getSensesByWordId(wordId);
    expect(words).toHaveLength(1);
    expect(senses).toHaveLength(1);
    expect(await countLogsBySenseId(senseId)).toBe(1);
  });

  it('import는 기존 데이터를 완전히 덮어쓴다', async () => {
    await seedWordAndSense({ word: 'old-word' });
    const snapshot = await exportAll();

    await seedWordAndSense({ word: 'extra-word' });
    expect(await getAllWords()).toHaveLength(2);

    await importAll(snapshot);
    const words = await getAllWords();
    expect(words).toHaveLength(1);
    expect(words[0]?.word).toBe('old-word');
  });
});

// ── 마이그레이션 v1 → v2 ───────────────────────────────────────────────────────

describe('migration v1 → v2', () => {
  it("reviewLog.mode 'cloze'를 'cloze-with-meaning'으로 변환한다", async () => {
    // v1 DB를 수동으로 만든다
    const v1 = new Dexie('vocab-pwa');
    v1.version(1).stores({
      words:      '&id, word, updatedAt',
      reviewLogs: '&id, wordId, reviewedAt, mode',
    });
    await v1.open();
    const wordId  = crypto.randomUUID();
    const logId   = crypto.randomUUID();
    await v1.table('words').add({
      id: wordId, word: 'test', createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    });
    await v1.table('reviewLogs').add({
      id: logId, wordId, mode: 'cloze', reviewedAt: '2024-01-01T00:00:00.000Z',
      rating: 'good', isCorrect: true,
    });
    await v1.close();

    // storage.ts의 VocabDB를 열면 v1→v3 업그레이드 실행됨
    await getAllWords();

    // 새 DB 열어서 로그 확인
    const db4 = new Dexie('vocab-pwa');
    db4.version(4).stores({
      words:      '&id, word, updatedAt',
      senses:     '&id, wordId, due, updatedAt',
      reviewLogs: '&id, senseId, reviewedAt, mode',
    });
    await db4.open();
    const logs = await db4.table('reviewLogs').toArray();
    await db4.close();

    // v1→v3까지 마이그레이션되므로 mode가 변환되어있어야 함
    const migratedLog = logs.find((l: { id: string }) => l.id === logId);
    expect((migratedLog as { mode?: string } | undefined)?.mode)
      .toBe('cloze-with-meaning');
  });
});

// ── 마이그레이션 v2 → v3 ───────────────────────────────────────────────────────

describe('migration v2 → v3', () => {
  it('v2 Word의 sense 필드로 Sense 레코드를 생성한다', async () => {
    const v2 = new Dexie('vocab-pwa');
    v2.version(2).stores({
      words:      '&id, word, updatedAt',
      reviewLogs: '&id, wordId, reviewedAt, mode',
    });
    await v2.open();

    const wordId = crypto.randomUUID();
    const logId  = crypto.randomUUID();
    await v2.table('words').add({
      id: wordId, word: 'novel', pronunciation: '/ˈnɒv.əl/',
      meaning: '소설', pos: 'noun',
      sentence: 'She wrote a novel.',
      sentenceTranslation: '그녀는 소설을 썼다.',
      source: 'NYT',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
      interval: 3, due: '2024-01-04',
    });
    await v2.table('reviewLogs').add({
      id: logId, wordId, mode: 'cloze-with-meaning',
      reviewedAt: '2024-01-01T00:00:00.000Z', rating: 'good', isCorrect: true,
    });
    await v2.close();

    // storage.ts VocabDB 열기 → v2→v4 마이그레이션 실행
    await getAllWords();

    const words  = await getAllWords();
    const senses = await getSensesByWordId(wordId);

    // Word는 sense 전용 필드 없이 존재해야 함
    expect(words).toHaveLength(1);
    const w = words[0]!;
    expect((w as unknown as Record<string, unknown>)['meaning']).toBeUndefined();
    expect((w as unknown as Record<string, unknown>)['sentence']).toBeUndefined();

    // Sense가 생성되어야 함
    expect(senses).toHaveLength(1);
    expect(senses[0]?.meaning).toBe('소설');
    expect(senses[0]?.examples[0]?.sentence).toBe('She wrote a novel.');
    expect(senses[0]?.interval).toBe(3);
    expect(senses[0]?.due).toBe('2024-01-04');

    // reviewLog.wordId → senseId로 변환되어야 함
    const logs = await countLogsBySenseId(senses[0]!.id);
    expect(logs).toBe(1);
  });
});
