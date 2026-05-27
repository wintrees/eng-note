import type { ReviewMode } from '../../types/models';
import { compare } from '../slots/grader';
import { pickExample } from './utils';

const BLANK = '_____';

function makeClozeText(sentence: string, wordText: string): string {
  const escaped = wordText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return sentence.replace(new RegExp(`\\b${escaped}\\w*\\b`, 'gi'), BLANK);
}

export const clozeWithMeaning: ReviewMode = {
  id: 'cloze-with-meaning',

  isEligible(sense) {
    return !!sense.meaning;
  },

  buildQuestion(sense, word) {
    const ex = pickExample(sense);
    return {
      senseId:             sense.id,
      wordId:              word.id,
      mode:                'cloze-with-meaning',
      sentence:            ex.sentence,
      sentenceTranslation: ex.sentenceTranslation,
      clozeText:           makeClozeText(ex.sentence, word.word),
      expectedAnswer:      word.word,
    };
  },

  grade(question, userInput) {
    if (userInput.type !== 'text') return false;
    return compare(userInput.value, question.expectedAnswer);
  },
};
