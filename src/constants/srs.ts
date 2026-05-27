// SRS 배수 (hard/good/easy 평가 시 currentInterval에 곱하는 값)
export const SRS_MULTIPLIERS = {
  hard: 1.2,
  good: 2.0,
  easy: 3.0,
} as const;

// 신규 sense(interval=0)의 첫 평가 후 interval 초기값
export const SRS_INITIAL_INTERVALS = {
  wrong: 0,
  hard: 1,
  good: 2,
  easy: 4,
} as const;

// interval 상한 (일 단위)
export const SRS_MAX_INTERVAL = 365;
