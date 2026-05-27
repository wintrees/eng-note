import type { Sense } from '../../types/models';

// enricher 슬롯 — 1차 noop. 향후 LLM 보강으로 교체 가능한 확장 지점
export async function enrich(sense: Partial<Sense>): Promise<Partial<Sense>> {
  return sense;
}
