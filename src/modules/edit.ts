/**
 * §2.7 편집·삭제 비즈니스 로직
 * UI(ui/edit.ts)에서 호출. DB 직접 접근 금지 — storage 경유.
 * cascade 삭제는 storage.deleteWordWithCascade / deleteSenseWithCascade가 처리.
 */
import type { Sense, Word } from '../types/models';
import {
  findWordByText,
  getWordById,
  updateWord,
  updateSense,
  getSensesByWordId,
} from './storage';

// ── 공통 유틸 ─────────────────────────────────────────────────────────────────

function sentenceContainsWord(sentence: string, wordText: string): boolean {
  const escaped = wordText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\w*\\b`, 'i').test(sentence);
}

// ── Sense 편집 ────────────────────────────────────────────────────────────────

export type SensePatch = Partial<Pick<Sense,
  'meaning' | 'pos' | 'examples' | 'note' | 'pronunciation'
>>;

/**
 * Sense 내용을 갱신한다.
 * patch에 sentence가 포함된 경우, wordText(부모 Word.word)를 포함하는지 검증.
 * ※ SRS 상태(interval, due)는 변경하지 않는다 (§2.7).
 *
 * @param wordText  부모 Word.word — sentence 검증에 사용. UI가 전달.
 */
export async function updateSenseContent(
  senseId: string,
  patch: SensePatch,
  wordText: string,
): Promise<void> {
  if (patch.examples !== undefined) {
    for (const ex of patch.examples) {
      if (!sentenceContainsWord(ex.sentence, wordText)) {
        throw new Error(`예문에 '${wordText}'가 포함되어야 합니다: "${ex.sentence}"`);
      }
    }
  }
  await updateSense(senseId, patch);
}

// ── Word 편집 ─────────────────────────────────────────────────────────────────

export type SentenceConflict = { senseId: string; sentence: string };

export type WordPatch = Partial<Pick<Word, 'word' | 'pronunciation'>>;

/**
 * Word 텍스트 변경 전 sentence 포함 여부를 사전 검사한다.
 * 충돌 목록(포함하지 않는 sentence)을 반환. 비어있으면 안전.
 */
export async function checkWordSentenceConflicts(
  wordId: string,
  newWordText: string,
): Promise<SentenceConflict[]> {
  const senses = await getSensesByWordId(wordId);
  const conflicts: SentenceConflict[] = [];
  for (const s of senses) {
    for (const ex of s.examples) {
      if (!sentenceContainsWord(ex.sentence, newWordText)) {
        conflicts.push({ senseId: s.id, sentence: ex.sentence });
      }
    }
  }
  return conflicts;
}

/**
 * Word를 수정한다.
 *
 * patch.word가 있을 때:
 *   1. 같은 텍스트의 다른 Word가 존재하지 않아야 함 (병합 1차 미지원)
 *   2. 소속된 모든 Sense의 sentence가 새 word를 포함해야 함
 *
 * 검증 실패 시 throw.
 * UI에서 사전에 `checkWordSentenceConflicts`로 충돌을 인라인 표시하고,
 * 사용자가 수정 후 저장 시 이 함수를 호출한다.
 */
export async function updateWordText(
  wordId: string,
  patch: WordPatch,
): Promise<void> {
  if (patch.word !== undefined) {
    const newText = patch.word.trim();

    // 중복 텍스트 확인
    const existing = await findWordByText(newText);
    if (existing && existing.id !== wordId) {
      throw new Error(`'${newText}'는 이미 등록된 단어입니다 (병합은 지원하지 않습니다)`);
    }

    // 모든 sentence 포함 여부 확인
    const conflicts = await checkWordSentenceConflicts(wordId, newText);
    if (conflicts.length > 0) {
      const detail = conflicts.map(c => `  • "${c.sentence}"`).join('\n');
      throw new Error(`다음 예문이 '${newText}'를 포함하지 않습니다:\n${detail}`);
    }
  }

  await updateWord(wordId, patch);
}

// ── 편집용 데이터 조회 ─────────────────────────────────────────────────────────

/** 편집 폼 초기값 로드: Word + 소속 Senses */
export async function getWordForEdit(
  wordId: string,
): Promise<{ word: Word; senses: Sense[] } | undefined> {
  const word = await getWordById(wordId);
  if (!word) return undefined;
  const senses = await getSensesByWordId(wordId);
  return { word, senses };
}
