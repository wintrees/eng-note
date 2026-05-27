import { describe, expect, it } from 'vitest';
import { next } from '../src/modules/srs';

const TODAY = '2024-06-01';

// ── 신규 sense (interval = 0) ────────────────────────────────────────────────

describe('신규 sense (interval=0)', () => {
  it('wrong → interval 0, due = today', () => {
    const r = next(0, 'wrong', TODAY);
    expect(r.interval).toBe(0);
    expect(r.due).toBe('2024-06-01');
  });

  it('hard → interval 1, due = today+1', () => {
    const r = next(0, 'hard', TODAY);
    expect(r.interval).toBe(1);
    expect(r.due).toBe('2024-06-02');
  });

  it('good → interval 2, due = today+2', () => {
    const r = next(0, 'good', TODAY);
    expect(r.interval).toBe(2);
    expect(r.due).toBe('2024-06-03');
  });

  it('easy → interval 4, due = today+4', () => {
    const r = next(0, 'easy', TODAY);
    expect(r.interval).toBe(4);
    expect(r.due).toBe('2024-06-05');
  });
});

// ── 기존 sense × 여러 interval ────────────────────────────────────────────────

describe('기존 sense — wrong (항상 0)', () => {
  it.each([1, 3, 10, 100])('interval=%i → 0, due=today', (iv) => {
    const r = next(iv, 'wrong', TODAY);
    expect(r.interval).toBe(0);
    expect(r.due).toBe(TODAY);
  });
});

describe('기존 sense — hard (×1.2, min 1, ceil)', () => {
  it('interval=1 → ceil(1.2)=2', () => expect(next(1, 'hard', TODAY).interval).toBe(2));
  it('interval=2 → ceil(2.4)=3', () => expect(next(2, 'hard', TODAY).interval).toBe(3));
  it('interval=3 → ceil(3.6)=4', () => expect(next(3, 'hard', TODAY).interval).toBe(4));
  it('interval=10 → ceil(12)=12', () => expect(next(10, 'hard', TODAY).interval).toBe(12));
});

describe('기존 sense — good (×2.0, min 1, ceil)', () => {
  it('interval=1 → 2', () => expect(next(1, 'good', TODAY).interval).toBe(2));
  it('interval=3 → 6', () => expect(next(3, 'good', TODAY).interval).toBe(6));
  it('interval=7 → 14', () => expect(next(7, 'good', TODAY).interval).toBe(14));
});

describe('기존 sense — easy (×3.0, min 1, ceil)', () => {
  it('interval=1 → 3', () => expect(next(1, 'easy', TODAY).interval).toBe(3));
  it('interval=3 → 9', () => expect(next(3, 'easy', TODAY).interval).toBe(9));
  it('interval=10 → 30', () => expect(next(10, 'easy', TODAY).interval).toBe(30));
});

// ── 상한 (365일) ──────────────────────────────────────────────────────────────

describe('interval 상한 365일', () => {
  it('easy × 큰 interval → 365 이하', () => {
    const r = next(200, 'easy', TODAY);
    expect(r.interval).toBe(365);
  });

  it('good × 큰 interval → 365 이하', () => {
    const r = next(300, 'good', TODAY);
    expect(r.interval).toBe(365);
  });
});

// ── due 날짜 계산 ─────────────────────────────────────────────────────────────

describe('due 날짜 계산', () => {
  it('월말 경계: 2024-01-30 + 3 = 2024-02-02', () => {
    const r = next(3, 'good', '2024-01-30');
    expect(r.due).toBe('2024-02-05'); // good: 3×2=6 → 2024-01-30+6=2024-02-05
  });

  it('연말 경계: 2024-12-30 + 4 = 2025-01-03', () => {
    const r = next(0, 'easy', '2024-12-30');
    expect(r.due).toBe('2025-01-03');
  });
});
