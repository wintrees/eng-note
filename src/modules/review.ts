import type { ModeId, ModeContext } from '../types/models';
import { MODE_LIST } from '../constants/modes';
import { getDueSenses, getAllSenses, getAllWords } from './storage';
import { resolveEligibility } from './modes/index';

export type QueueItem = {
  senseId: string;
  mode:    ModeId;
};

export type SessionState = {
  queue:         QueueItem[];
  currentIndex:  number;
  selectedMode:  ModeId | 'MIX';
  startedAt:     string;
};

const SESSION_KEY = 'review-session';

// ── 큐 생성 ──────────────────────────────────────────────────────────────────

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function pickMode(selectedMode: ModeId | 'MIX'): ModeId {
  if (selectedMode !== 'MIX') return selectedMode;
  return MODE_LIST[Math.floor(Math.random() * MODE_LIST.length)]!;
}

/**
 * due ≤ today 인 sense들로 셔플된 큐를 빌드.
 * MIX 모드: sense마다 MODE_LIST에서 무작위 선택 → eligibility/폴백 적용.
 */
export async function buildQueue(
  today: string,
  selectedMode: ModeId | 'MIX',
): Promise<QueueItem[]> {
  const [dueSenses, allSenses, allWords] = await Promise.all([
    getDueSenses(today),
    getAllSenses(),
    getAllWords(),
  ]);

  const ctx: ModeContext = { allSenses, allWords, today };
  const queue: QueueItem[] = [];

  for (const sense of dueSenses) {
    const primary   = pickMode(selectedMode);
    const finalMode = resolveEligibility(sense, primary, ctx);
    if (finalMode !== null) {
      queue.push({ senseId: sense.id, mode: finalMode });
    }
  }

  return shuffle(queue);
}

// ── 세션 상태 (sessionStorage) ────────────────────────────────────────────────

function hasSessionStorage(): boolean {
  try {
    return typeof sessionStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function saveSession(state: SessionState): void {
  if (!hasSessionStorage()) return;
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(state));
}

export function loadSession(): SessionState | null {
  if (!hasSessionStorage()) return null;
  const raw = sessionStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SessionState;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  if (!hasSessionStorage()) return;
  sessionStorage.removeItem(SESSION_KEY);
}
