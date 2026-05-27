import type { ReviewMode } from '../../types/models';
import { compare } from '../slots/grader';
import { pickExample } from './utils';

export const meaningToWord: ReviewMode = {
  id: 'meaning-to-word',

  isEligible(sense) {
    return !!sense.meaning;
  },

  buildQuestion(sense, word) {
    const ex = pickExample(sense);
    return {
      senseId:             sense.id,
      wordId:              word.id,
      mode:                'meaning-to-word',
      sentence:            ex.sentence,
      sentenceTranslation: ex.sentenceTranslation,
      expectedAnswer:      word.word,
    };
  },

  grade(question, userInput) {
    if (userInput.type !== 'text') return false;
    return compare(userInput.value, question.expectedAnswer);
  },
};
