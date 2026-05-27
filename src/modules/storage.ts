import Dexie, { type Table } from 'dexie';
import type { Word, Sense, ReviewLog, Rating, ModeId, Source } from '../types/models';

// ── helpers ──────────────────────────────────────────────────────────────────

function nowIso(): string {
  return new Date().toISOString();
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

// ── DB class & migrations ─────────────────────────────────────────────────────

class VocabDB extends Dexie {
  words!:      Table<Word>;
  senses!:     Table<Sense>;
  reviewLogs!: Table<ReviewLog>;
  sources!:    Table<Source>;

  constructor() {
    super('vocab-pwa');

    // v1: 단일 테이블 모델 (Word가 meaning·sentence 등을 직접 보유)
    this.version(1).stores({
      words:      '&id, word, updatedAt',
      reviewLogs: '&id, wordId, reviewedAt, mode',
    });

    // v2: reviewLogs.mode 'cloze' → 'cloze-with-meaning'
    this.version(2)
      .stores({
        words:      '&id, word, updatedAt',
        reviewLogs: '&id, wordId, reviewedAt, mode',
      })
      .upgrade(async tx => {
        await tx
          .table('reviewLogs')
          .where('mode').equals('cloze')
          .modify({ mode: 'cloze-with-meaning' });
      });

    // v3: Word/Sense 분리. reviewLogs는 wordId → senseId
    this.version(3)
      .stores({
        words:      '&id, word, updatedAt',
        senses:     '&id, wordId, due, updatedAt',
        reviewLogs: '&id, senseId, reviewedAt, mode',
      })
      .upgrade(async tx => {
        const ts = nowIso();
        const d  = todayIso();

        // v2 Word 타입: 스키마에 없지만 실제 저장된 필드들
        type V2Word = {
          id: string; word: string; pronunciation?: string;
          createdAt: string; updatedAt: string;
          meaning?: string; pos?: string;
          sentence?: string; sentenceTranslation?: string;
          source?: string; note?: string;
          interval?: number; due?: string;
        };

        const v2Words = (await tx.table('words').toArray()) as V2Word[];
        const wordIdToSenseId = new Map<string, string>();

        const sensesToAdd: Sense[] = [];
        for (const w of v2Words) {
          if (!w.sentence) continue;
          const senseId = crypto.randomUUID();
          wordIdToSenseId.set(w.id, senseId);
          sensesToAdd.push({
            id:                  senseId,
            wordId:              w.id,
            meaning:             w.meaning,
            pos:                 w.pos as Sense['pos'],
            pronunciation:       undefined,
            examples:            [{ sentence: w.sentence ?? '', sentenceTranslation: w.sentenceTranslation, source: w.source }],
            note:                w.note,
            createdAt:           w.createdAt ?? ts,
            updatedAt:           w.updatedAt ?? ts,
            interval:            w.interval ?? 0,
            due:                 w.due ?? d,
          });
        }

        if (sensesToAdd.length > 0) {
          await tx.table('senses').bulkAdd(sensesToAdd);
        }

        // reviewLogs: wordId → senseId
        await tx.table('reviewLogs').toCollection().modify((log: Record<string, unknown>) => {
          const wordId = log['wordId'] as string | undefined;
          if (wordId) {
            const senseId = wordIdToSenseId.get(wordId);
            if (senseId) log['senseId'] = senseId;
            delete log['wordId'];
          }
        });

        // words: v2 전용 필드 제거
        await tx.table('words').toCollection().modify((w: Record<string, unknown>) => {
          for (const k of ['meaning', 'pos', 'sentence', 'sentenceTranslation',
                           'source', 'note', 'interval', 'due']) {
            delete w[k];
          }
        });
      });

    // v4: Sense.sentence/sentenceTranslation/source → Sense.examples[]
    this.version(4)
      .stores({
        words:      '&id, word, updatedAt',
        senses:     '&id, wordId, due, updatedAt',
        reviewLogs: '&id, senseId, reviewedAt, mode',
      })
      .upgrade(async tx => {
        await tx.table('senses').toCollection().modify((s: Record<string, unknown>) => {
          if (!Array.isArray(s['examples'])) {
            s['examples'] = [{
              sentence:            s['sentence'] ?? '',
              sentenceTranslation: s['sentenceTranslation'],
              source:              s['source'],
            }];
          }
          delete s['sentence'];
          delete s['sentenceTranslation'];
          delete s['source'];
        });
      });

    // v5: sources 테이블 추가. 기존 examples의 source 문자열로 카탈로그 초기화.
    this.version(5)
      .stores({
        words:      '&id, word, updatedAt',
        senses:     '&id, wordId, due, updatedAt',
        reviewLogs: '&id, senseId, reviewedAt, mode',
        sources:    '&id, name',
      })
      .upgrade(async tx => {
        const ts = nowIso();
        const senses = (await tx.table('senses').toArray()) as Array<{ examples?: Array<{ source?: string }> }>;
        const seen = new Set<string>();
        const toAdd: Source[] = [];
        for (const sense of senses) {
          for (const ex of sense.examples ?? []) {
            const name = ex.source?.trim();
            if (name && !seen.has(name)) {
              seen.add(name);
              toAdd.push({ id: crypto.randomUUID(), name, createdAt: ts });
            }
          }
        }
        if (toAdd.length > 0) {
          await tx.table('sources').bulkAdd(toAdd);
        }
      });
  }
}

const db = new VocabDB();

// ── Word 조회 ─────────────────────────────────────────────────────────────────

export async function findWordByText(wordText: string): Promise<Word | undefined> {
  return db.words.where('word').equalsIgnoreCase(wordText).first();
}

export async function getAllWords(): Promise<Word[]> {
  return db.words.orderBy('updatedAt').reverse().toArray();
}

export async function getAllSenses(): Promise<Sense[]> {
  return db.senses.toArray();
}

export async function getWordById(id: string): Promise<Word | undefined> {
  return db.words.get(id);
}

export async function getSenseById(id: string): Promise<Sense | undefined> {
  return db.senses.get(id);
}

// ── Word 쓰기 ─────────────────────────────────────────────────────────────────

export async function updateWord(
  id: string,
  patch: Partial<Pick<Word, 'word' | 'pronunciation'>>,
): Promise<void> {
  await db.words.update(id, { ...patch, updatedAt: nowIso() });
}

// ── Sense 조회 ────────────────────────────────────────────────────────────────

export async function getSensesByWordId(wordId: string): Promise<Sense[]> {
  return db.senses.where('wordId').equals(wordId).toArray();
}

export async function getDueSenses(today: string): Promise<Sense[]> {
  // due 인덱스: ISO 날짜 문자열은 사전순 = 시간순이므로 belowOrEqual 가능
  return db.senses.where('due').belowOrEqual(today).toArray();
}

export async function countSensesByWordId(wordId: string): Promise<number> {
  return db.senses.where('wordId').equals(wordId).count();
}

export async function countLogsBySenseId(senseId: string): Promise<number> {
  return db.reviewLogs.where('senseId').equals(senseId).count();
}

// ── Sense 쓰기 ────────────────────────────────────────────────────────────────

export async function updateSense(
  id: string,
  patch: Partial<Omit<Sense, 'id' | 'wordId' | 'createdAt'>>,
): Promise<void> {
  await db.senses.update(id, { ...patch, updatedAt: nowIso() });
}

// ── 트랜잭션 묶음 ─────────────────────────────────────────────────────────────

export async function createWordWithSense(
  wordData: Omit<Word, 'id' | 'createdAt' | 'updatedAt'>,
  senseData: Omit<Sense, 'id' | 'wordId' | 'createdAt' | 'updatedAt'>,
): Promise<{ wordId: string; senseId: string }> {
  const wordId  = crypto.randomUUID();
  const senseId = crypto.randomUUID();
  const ts      = nowIso();

  await db.transaction('rw', db.words, db.senses, async () => {
    await db.words.add({  ...wordData,  id: wordId,  createdAt: ts, updatedAt: ts });
    await db.senses.add({ ...senseData, id: senseId, wordId,        createdAt: ts, updatedAt: ts });
  });

  return { wordId, senseId };
}

export async function addSenseToWord(
  wordId: string,
  senseData: Omit<Sense, 'id' | 'wordId' | 'createdAt' | 'updatedAt'>,
  wordPronunciationUpdate?: string,
): Promise<string> {
  const senseId = crypto.randomUUID();
  const ts      = nowIso();

  await db.transaction('rw', db.words, db.senses, async () => {
    if (wordPronunciationUpdate !== undefined) {
      await db.words.update(wordId, { pronunciation: wordPronunciationUpdate, updatedAt: ts });
    }
    await db.senses.add({ ...senseData, id: senseId, wordId, createdAt: ts, updatedAt: ts });
  });

  return senseId;
}

export async function recordReviewResult(params: {
  senseId:    string;
  interval:   number;
  due:        string;
  rating:     Rating;
  isCorrect:  boolean;
  mode:       ModeId;
  reviewedAt: string;
}): Promise<void> {
  const ts = nowIso();

  await db.transaction('rw', db.senses, db.reviewLogs, async () => {
    await db.senses.update(params.senseId, {
      interval:  params.interval,
      due:       params.due,
      updatedAt: ts,
    });
    await db.reviewLogs.add({
      id:         crypto.randomUUID(),
      senseId:    params.senseId,
      reviewedAt: params.reviewedAt,
      rating:     params.rating,
      isCorrect:  params.isCorrect,
      mode:       params.mode,
    });
  });
}

export async function deleteWordWithCascade(
  wordId: string,
): Promise<{ sensesDeleted: number; logsDeleted: number }> {
  let sensesDeleted = 0;
  let logsDeleted   = 0;

  await db.transaction('rw', db.words, db.senses, db.reviewLogs, async () => {
    const senseIds = (await db.senses
      .where('wordId').equals(wordId)
      .primaryKeys()) as string[];

    sensesDeleted = senseIds.length;

    if (senseIds.length > 0) {
      logsDeleted = await db.reviewLogs.where('senseId').anyOf(senseIds).count();
      await db.reviewLogs.where('senseId').anyOf(senseIds).delete();
      await db.senses.where('wordId').equals(wordId).delete();
    }

    await db.words.delete(wordId);
  });

  return { sensesDeleted, logsDeleted };
}

export async function deleteSenseWithCascade(
  senseId: string,
): Promise<{ logsDeleted: number }> {
  let logsDeleted = 0;

  await db.transaction('rw', db.senses, db.reviewLogs, async () => {
    logsDeleted = await db.reviewLogs.where('senseId').equals(senseId).count();
    await db.reviewLogs.where('senseId').equals(senseId).delete();
    await db.senses.delete(senseId);
  });

  return { logsDeleted };
}

// ── Source CRUD ───────────────────────────────────────────────────────────────

export async function getAllSources(): Promise<Source[]> {
  return db.sources.orderBy('name').toArray();
}

export async function createSource(name: string): Promise<string> {
  const id = crypto.randomUUID();
  await db.sources.add({ id, name: name.trim(), createdAt: nowIso() });
  return id;
}

export async function updateSource(id: string, name: string): Promise<void> {
  await db.sources.update(id, { name: name.trim() });
}

export async function deleteSource(id: string): Promise<void> {
  await db.sources.delete(id);
}

// ── 백업 ─────────────────────────────────────────────────────────────────────

export async function exportAll(): Promise<{
  words: Word[];
  senses: Sense[];
  reviewLogs: ReviewLog[];
  sources: Source[];
}> {
  const [words, senses, reviewLogs, sources] = await Promise.all([
    db.words.toArray(),
    db.senses.toArray(),
    db.reviewLogs.toArray(),
    db.sources.toArray(),
  ]);
  return { words, senses, reviewLogs, sources };
}

export async function importAll(data: {
  words:      Word[];
  senses:     Sense[];
  reviewLogs: ReviewLog[];
  sources:    Source[];
}): Promise<void> {
  await db.transaction('rw', db.words, db.senses, db.reviewLogs, db.sources, async () => {
    await db.words.clear();
    await db.senses.clear();
    await db.reviewLogs.clear();
    await db.sources.clear();
    await db.words.bulkPut(data.words);
    await db.senses.bulkPut(data.senses);
    await db.reviewLogs.bulkPut(data.reviewLogs);
    await db.sources.bulkPut(data.sources);
  });
}
