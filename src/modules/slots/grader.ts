// 텍스트 채점 슬롯 — 단순 문자열 정규화 비교 (§2.5)
// 향후 LLM 채점으로 교체 가능한 확장 지점

export function normalize(s: string): string {
  return s.trim().toLowerCase();
}

export function compare(userInput: string, expected: string): boolean {
  const u = normalize(userInput);
  const e = normalize(expected);
  if (u === e) return true;
  // cloze 빈칸은 abandon\w* 패턴으로 생성되므로 활용형(abandoned, abandoning 등)도 정답으로 인정
  return u.startsWith(e) && /^\w*$/.test(u.slice(e.length));
}
