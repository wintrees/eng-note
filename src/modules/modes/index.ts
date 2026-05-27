import type { Sense, Word, ModeContext, ModeId, ReviewMode, Question, UserInput } from '../../types/models';
import { FALLBACK_CHAIN } from '../../constants/modes';
import { clozeWithMeaning }  from './clozeWithMeaning';
import { clozeBlankOnly }    from './clozeBlankOnly';
import { wordToMeaningMcq }  from './wordToMeaningMcq';
import { meaningToWord }     from './meaningToWord';
import { ttsDictation }      from './ttsDictation';

const REGISTRY: Record<ModeId, ReviewMode> = {
  'cloze-with-meaning':  clozeWithMeaning,
  'cloze-blank-only':    clozeBlankOnly,
  'word-to-meaning-mcq': wordToMeaningMcq,
  'meaning-to-word':     meaningToWord,
  'tts-dictation':       ttsDictation,
};

/**
 * primaryMode에서 시작해 FALLBACK_CHAIN을 따라가며 자격 있는 최초 모드 반환.
 * cloze-blank-only가 항상 자격 있으므로 null 반환은 방어 코드용.
 */
export function resolveEligibility(
  sense: Sense,
  primaryMode: ModeId,
  ctx: ModeContext,
): ModeId | null {
  const chain: ModeId[] = [primaryMode, ...FALLBACK_CHAIN[primaryMode]];
  for (const id of chain) {
    if (REGISTRY[id].isEligible(sense, ctx)) return id;
  }
  return null;
}

export function buildQuestion(
  sense: Sense,
  word: Word,
  modeId: ModeId,
  ctx: ModeContext,
): Question {
  return REGISTRY[modeId].buildQuestion(sense, word, ctx);
}

export function gradeQuestion(question: Question, userInput: UserInput): boolean {
  return REGISTRY[question.mode].grade(question, userInput);
}
