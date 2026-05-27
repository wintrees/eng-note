import type { ReviewMode, Sense, ModeContext } from '../../types/models';
import { compare } from '../slots/grader';
import { pickExample } from './utils';

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function getCandidates(sense: Sense, ctx: ModeContext): Sense[] {
  return ctx.allSenses.filter(
    s =>
      s.id !== sense.id &&
      s.wordId !== sense.wordId && // 자가 충돌 방지
      !!s.meaning &&
      s.meaning !== sense.meaning,
  );
}

export const wordToMeaningMcq: ReviewMode = {
  id: 'word-to-meaning-mcq',

  isEligible(sense, ctx) {
    if (!sense.meaning) return false;
    return getCandidates(sense, ctx).length >= 3;
  },

  buildQuestion(sense, word, ctx) {
    const ex = pickExample(sense);
    const distractors = shuffle(getCandidates(sense, ctx))
      .slice(0, 3)
      .map(s => s.meaning as string);
    const options = shuffle([sense.meaning as string, ...distractors]);

    return {
      senseId:             sense.id,
      wordId:              word.id,
      mode:                'word-to-meaning-mcq',
      sentence:            ex.sentence,
      sentenceTranslation: ex.sentenceTranslation,
      mcqOptions:          options,
      expectedAnswer:      sense.meaning as string,
    };
  },

  grade(question, userInput) {
    if (userInput.type !== 'mcq') return false;
    return compare(userInput.selectedMeaning, question.expectedAnswer);
  },
};
