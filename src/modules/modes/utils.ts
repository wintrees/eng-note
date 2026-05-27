import type { Sense, SentenceExample } from '../../types/models';

/** sense.examples 중 하나를 무작위로 선택. examples가 비어있으면 빈 예문 반환. */
export function pickExample(sense: Sense): SentenceExample {
  if (sense.examples.length === 0) return { sentence: '' };
  const idx = Math.floor(Math.random() * sense.examples.length);
  return sense.examples[idx]!;
}
