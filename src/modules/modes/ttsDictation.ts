import type { ReviewMode } from '../../types/models';
import { compare } from '../slots/grader';
import { pickExample } from './utils';

export const ttsDictation: ReviewMode = {
  id: 'tts-dictation',

  isEligible() {
    // 브라우저 speechSynthesis 지원 여부. Node.js(테스트) 환경에서는 false.
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  },

  buildQuestion(sense, word) {
    const ex = pickExample(sense);
    return {
      senseId:             sense.id,
      wordId:              word.id,
      mode:                'tts-dictation',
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
