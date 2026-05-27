import { loadSession, clearSession } from './modules/review';

type Mounter = (container: HTMLElement, params: Record<string, string>) => void;

const registry = new Map<string, Mounter>();
let appEl: HTMLElement;

// 세션 진행 중 진입 시 경고가 필요한 화면
const SESSION_GUARD_SCREENS = new Set(['register', 'words', 'edit', 'backup']);

export function initRouter(container: HTMLElement): void {
  appEl = container;
}

export function registerScreen(name: string, mounter: Mounter): void {
  registry.set(name, mounter);
}

export function navigate(name: string, params: Record<string, string> = {}): void {
  const session = loadSession();
  if (session && session.currentIndex < session.queue.length && SESSION_GUARD_SCREENS.has(name)) {
    showSessionGuard(() => doNavigate(name, params));
    return;
  }
  doNavigate(name, params);
}

function doNavigate(name: string, params: Record<string, string>): void {
  appEl.innerHTML = '';
  const mounter = registry.get(name);
  if (mounter) {
    mounter(appEl, params);
  } else {
    appEl.textContent = `알 수 없는 화면: ${name}`;
  }
}

function showSessionGuard(onConfirm: () => void): void {
  const backdrop = document.createElement('div');
  backdrop.className = 'dialog-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.innerHTML = `
    <div class="dialog-box">
      <div class="dialog-title">복습 세션 진행 중</div>
      <div class="dialog-body">이 화면으로 이동하면 현재 복습 세션이 폐기됩니다. 계속하시겠습니까?</div>
      <div class="dialog-actions">
        <button class="btn btn-ghost" id="dlg-cancel">계속 복습</button>
        <button class="btn btn-danger" id="dlg-ok">세션 종료 후 이동</button>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);
  backdrop.querySelector('#dlg-cancel')?.addEventListener('click', () => backdrop.remove());
  backdrop.querySelector('#dlg-ok')?.addEventListener('click', () => {
    backdrop.remove();
    clearSession();
    onConfirm();
  });
  (backdrop.querySelector('#dlg-ok') as HTMLElement)?.focus();
}
