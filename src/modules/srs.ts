import type { Rating } from '../types/models';
import { SRS_MULTIPLIERS, SRS_INITIAL_INTERVALS, SRS_MAX_INTERVAL } from '../constants/srs';

function addDays(dateStr: string, days: number): string {
  const parts = dateStr.split('-').map(Number) as [number, number, number];
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setDate(d.getDate() + days);
  const y  = d.getFullYear();
  const m  = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

/**
 * 순수 함수 (§2.4). today는 호출자(review.ts)가 제공.
 * I/O 없음 — Date 연산만.
 */
export function next(
  currentInterval: number,
  rating: Rating,
  today: string, // YYYY-MM-DD
): { interval: number; due: string } {
  let interval: number;

  if (currentInterval === 0) {
    interval = SRS_INITIAL_INTERVALS[rating];
  } else {
    switch (rating) {
      case 'wrong':
        interval = 0;
        break;
      case 'hard':
        interval = Math.max(1, Math.ceil(currentInterval * SRS_MULTIPLIERS.hard));
        break;
      case 'good':
        interval = Math.max(1, Math.ceil(currentInterval * SRS_MULTIPLIERS.good));
        break;
      case 'easy':
        interval = Math.max(1, Math.ceil(currentInterval * SRS_MULTIPLIERS.easy));
        break;
    }
  }

  interval = Math.min(interval, SRS_MAX_INTERVAL);

  return { interval, due: addDays(today, interval) };
}
