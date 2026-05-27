let toastTimer: ReturnType<typeof setTimeout> | undefined;

export function showToast(
  message: string,
  type: 'success' | 'error' = 'success',
  durationMs = 3000,
): void {
  const el = document.getElementById('toast');
  if (!el) return;

  clearTimeout(toastTimer);
  el.textContent = message;
  el.className = `toast toast-${type}`;
  el.removeAttribute('hidden');

  toastTimer = setTimeout(() => el.setAttribute('hidden', ''), durationMs);
}
