/**
 * §2.2 단어 등록 비즈니스 로직
 * UI(ui/register.ts)에서 호출. DB 직접 접근 금지 — storage 경유.
 */
import type { Word, Sense, SentenceExample } from '../types/models';
import {
  findWordByText,
  getSensesByWordId,
  getSenseById,
  createWordWithSense,
  addSenseToWord,
  updateSense,
} from './storage';

// ── 유효성 검사 ───────────────────────────────────────────────────────────────

/**
 * sentence가 wordText(굴절형 포함)를 포함하는지 검사.
 * \b{word}\w*\b 패턴으로 복수형·과거형 등 굴절형도 매치.
 */
export function sentenceContainsWord(sentence: string, wordText: string): boolean {
  const escaped = wordText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\w*\\b`, 'i').test(sentence);
}

// ── 자동 감지 ─────────────────────────────────────────────────────────────────

/** word 입력창 debounce 후 호출. 대소문자 무관 매치. */
export async function detectWord(wordText: string): Promise<Word | undefined> {
  return findWordByText(wordText);
}

// ── 중복 의미 안내 ─────────────────────────────────────────────────────────────

/**
 * 같은 wordId에 같은 meaning이 이미 존재하는지 확인.
 * 등록은 허용 — UI에서 안내용으로만 사용.
 */
export async function hasDuplicateMeaning(
  wordId: string,
  meaning: string,
): Promise<boolean> {
  const senses = await getSensesByWordId(wordId);
  const normalized = meaning.trim().toLowerCase();
  return senses.some(s => (s.meaning ?? '').trim().toLowerCase() === normalized);
}

// ── 등록 ─────────────────────────────────────────────────────────────────────

export type SenseInput = Omit<Sense, 'id' | 'wordId' | 'createdAt' | 'updatedAt'>;

/**
 * 새 Word + Sense를 원자적으로 등록한다.
 * sentence 검증 실패 시 throw.
 */
export async function registerNew(
  wordData: Omit<Word, 'id' | 'createdAt' | 'updatedAt'>,
  senseData: SenseInput,
): Promise<{ wordId: string; senseId: string }> {
  for (const ex of senseData.examples) {
    if (!sentenceContainsWord(ex.sentence, wordData.word)) {
      throw new Error(`예문에 '${wordData.word}'가 포함되어야 합니다`);
    }
  }
  return createWordWithSense(wordData, senseData);
}

/**
 * 기존 Word에 Sense를 추가한다.
 *
 * 발음 처리 규칙 (§2.2.1):
 *  - useSenseOverride = true  → pronunciationInput을 Sense.pronunciation에 저장, Word 미변경
 *  - useSenseOverride = false + pronunciationInput이 currentWordPronunciation과 다름
 *                            → Word.pronunciation 갱신 (addSenseToWord의 3번째 인수)
 *  - useSenseOverride = false + 비어있거나 동일 → 변경 없음
 */
export async function addSense(
  wordId: string,
  currentWordPronunciation: string | undefined,
  senseData: SenseInput,
  pronunciationInput: string | undefined,
  useSenseOverride: boolean,
): Promise<{ senseId: string }> {
  let finalSenseData = senseData;
  let wordPronunciationUpdate: string | undefined;

  const trimmedInput = pronunciationInput?.trim();

  if (useSenseOverride && trimmedInput) {
    // Sense.pronunciation override — wordData는 건드리지 않음
    finalSenseData = { ...senseData, pronunciation: trimmedInput };
  } else if (!useSenseOverride && trimmedInput && trimmedInput !== currentWordPronunciation) {
    // Word.pronunciation 갱신
    wordPronunciationUpdate = trimmedInput;
  }

  const senseId = await addSenseToWord(wordId, finalSenseData, wordPronunciationUpdate);
  return { senseId };
}

/**
 * 기존 Sense의 examples 배열에 새 예문을 추가한다.
 */
export async function addExampleToSense(
  senseId: string,
  example: SentenceExample,
): Promise<void> {
  const sense = await getSenseById(senseId);
  if (!sense) throw new Error('Sense를 찾을 수 없습니다');
  await updateSense(senseId, { examples: [...sense.examples, example] });
}

// ── sentence 검증 (Word 기준) ─────────────────────────────────────────────────

/**
 * sentence가 word를 포함하는지 확인하고, 그렇지 않으면 에러 메시지를 반환한다.
 * 유효하면 null 반환.
 */
export function validateSentence(sentence: string, wordText: string): string | null {
  if (sentence && !sentenceContainsWord(sentence, wordText)) {
    return `예문에 '${wordText}'가 포함되어야 합니다`;
  }
  return null;
}
