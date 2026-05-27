import type { Snapshot } from '../types/models';
import { exportAll, importAll } from './storage';

const CURRENT_VERSION = 5;

// ── Snapshot 마이그레이션 ──────────────────────────────────────────────────────

type AnyRecord = Record<string, unknown>;

function migrateV1toV2(raw: AnyRecord): AnyRecord {
  const logs = (raw['reviewLogs'] as AnyRecord[]) ?? [];
  return {
    ...raw,
    schemaVersion: 2,
    reviewLogs: logs.map(log =>
      log['mode'] === 'cloze' ? { ...log, mode: 'cloze-with-meaning' } : log,
    ),
  };
}

const SENSE_FIELDS = new Set([
  'meaning', 'pos', 'sentence', 'sentenceTranslation',
  'source', 'note', 'interval', 'due',
]);

function migrateV2toV3(raw: AnyRecord): AnyRecord {
  const words = (raw['words'] as AnyRecord[]) ?? [];
  const logs  = (raw['reviewLogs'] as AnyRecord[]) ?? [];

  const senses: AnyRecord[] = [];
  const wordIdToSenseId = new Map<string, string>();

  const cleanWords = words.map(w => {
    const senseId = crypto.randomUUID();
    wordIdToSenseId.set(w['id'] as string, senseId);
    senses.push({
      id:                  senseId,
      wordId:              w['id'],
      meaning:             w['meaning'],
      pos:                 w['pos'],
      sentence:            (w['sentence'] as string | undefined) ?? '',
      sentenceTranslation: w['sentenceTranslation'],
      source:              w['source'],
      note:                w['note'],
      interval:            (w['interval'] as number | undefined) ?? 0,
      due:                 (w['due'] as string | undefined) ?? new Date().toISOString().slice(0, 10),
      createdAt:           w['createdAt'],
      updatedAt:           w['updatedAt'],
    });
    return Object.fromEntries(Object.entries(w).filter(([k]) => !SENSE_FIELDS.has(k)));
  });

  const migratedLogs = logs.map(log => {
    const senseId = wordIdToSenseId.get(log['wordId'] as string);
    if (senseId === undefined) return log;
    const { wordId: _wordId, ...rest } = log;
    return { ...rest, senseId };
  });

  return {
    ...raw,
    schemaVersion: 3,
    words: cleanWords,
    senses,
    reviewLogs: migratedLogs,
  };
}

function migrateV4toV5(raw: AnyRecord): AnyRecord {
  return {
    ...raw,
    schemaVersion: 5,
    sources: Array.isArray(raw['sources']) ? raw['sources'] : [],
  };
}

function migrateV3toV4(raw: AnyRecord): AnyRecord {
  const senses = (raw['senses'] as AnyRecord[]) ?? [];
  return {
    ...raw,
    schemaVersion: 4,
    senses: senses.map(s => {
      if (Array.isArray(s['examples'])) return s;
      const { sentence, sentenceTranslation, source, ...rest } = s;
      return {
        ...rest,
        examples: [{
          sentence:            (sentence as string | undefined) ?? '',
          sentenceTranslation: sentenceTranslation as string | undefined,
          source:              source as string | undefined,
        }],
      };
    }),
  };
}

/**
 * Snapshot JSON을 현재 schemaVersion(4)으로 마이그레이션한다.
 * 파싱·검증 없이 구조 변환만 수행.
 */
export function migrateSnapshot(raw: unknown): Snapshot {
  let current = raw as AnyRecord;
  let version = Number(current['schemaVersion'] ?? 0);

  if (version < 2) { current = migrateV1toV2(current); version = 2; }
  if (version < 3) { current = migrateV2toV3(current); version = 3; }
  if (version < 4) { current = migrateV3toV4(current); version = 4; }
  if (version < 5) { current = migrateV4toV5(current); }

  return current as unknown as Snapshot;
}

// ── 참조 무결성 검증 ───────────────────────────────────────────────────────────

const VALID_MODES  = new Set(['cloze-with-meaning', 'cloze-blank-only', 'word-to-meaning-mcq', 'meaning-to-word', 'tts-dictation']);
const VALID_POS    = new Set(['noun', 'verb', 'adj', 'adv', 'prep', 'conj', 'other']);
const VALID_RATING = new Set(['wrong', 'hard', 'good', 'easy']);

export function checkIntegrity(snapshot: Snapshot): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const wordIds  = new Set(snapshot.words.map(w => w.id));
  const senseIds = new Set(snapshot.senses.map(s => s.id));

  for (const sense of snapshot.senses) {
    if (!wordIds.has(sense.wordId)) {
      errors.push(`Sense ${sense.id}: wordId '${sense.wordId}' not found in words`);
    }
    if (sense.pos !== undefined && !VALID_POS.has(sense.pos)) {
      errors.push(`Sense ${sense.id}: invalid pos '${sense.pos}'`);
    }
  }

  for (const log of snapshot.reviewLogs) {
    if (!senseIds.has(log.senseId)) {
      errors.push(`ReviewLog ${log.id}: senseId '${log.senseId}' not found in senses`);
    }
    if (!VALID_MODES.has(log.mode)) {
      errors.push(`ReviewLog ${log.id}: invalid mode '${log.mode}'`);
    }
    if (!VALID_RATING.has(log.rating)) {
      errors.push(`ReviewLog ${log.id}: invalid rating '${log.rating}'`);
    }
  }

  return { valid: errors.length === 0, errors };
}

// ── 파싱 + 마이그레이션 + 검증 ────────────────────────────────────────────────

/**
 * 백업 파일의 raw JSON 문자열을 파싱하고, 마이그레이션 후 무결성을 검증한다.
 * 문제가 있으면 Error를 throw한다.
 */
export function parseAndValidate(raw: string): Snapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('JSON 파싱 실패: 올바른 백업 파일이 아닙니다');
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('백업 파일 형식 오류: 객체가 아닙니다');
  }

  const obj = parsed as AnyRecord;
  if (!('schemaVersion' in obj))    throw new Error('schemaVersion 필드가 없습니다');
  if (!('exportedAt' in obj))       throw new Error('exportedAt 필드가 없습니다');
  if (!Array.isArray(obj['words'])) throw new Error('words 배열이 없습니다');
  if (!Array.isArray(obj['reviewLogs'])) throw new Error('reviewLogs 배열이 없습니다');

  const migrated = migrateSnapshot(parsed);

  if (!Array.isArray(migrated.senses)) {
    throw new Error('senses 배열이 없습니다 (마이그레이션 실패)');
  }

  const { valid, errors } = checkIntegrity(migrated);
  if (!valid) {
    throw new Error(`참조 무결성 오류:\n${errors.join('\n')}`);
  }

  return migrated;
}

// ── Export ────────────────────────────────────────────────────────────────────

export async function createExportFile(): Promise<{ blob: Blob; filename: string }> {
  const data = await exportAll();
  const snapshot: Snapshot = {
    schemaVersion: CURRENT_VERSION,
    exportedAt:    new Date().toISOString(),
    ...data,
  };
  const json = JSON.stringify(snapshot, null, 2);
  const blob = new Blob([json], { type: 'application/json' });

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const filename = `vocab-backup-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.json`;

  return { blob, filename };
}

// ── Import ────────────────────────────────────────────────────────────────────

export async function applyImport(snapshot: Snapshot): Promise<void> {
  await importAll({
    words:      snapshot.words,
    senses:     snapshot.senses,
    reviewLogs: snapshot.reviewLogs,
    sources:    snapshot.sources,
  });
}
