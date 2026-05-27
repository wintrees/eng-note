import { initRouter, registerScreen, navigate } from './router';
import { mount as mountHome }     from './ui/home';
import { mount as mountRegister } from './ui/register';
import { mount as mountReview }   from './ui/review';
import { mount as mountWords }    from './ui/words';
import { mount as mountEdit }     from './ui/edit';
import { mount as mountBackup }   from './ui/backup';
import { mount as mountSources }  from './ui/sources';
import { loadSession }             from './modules/review';

// ── 라우터 초기화 ──────────────────────────────────────────────────────────────
const app = document.getElementById('app');
if (!app) throw new Error('#app element not found');

initRouter(app);
registerScreen('home',     mountHome);
registerScreen('register', mountRegister);
registerScreen('review',   mountReview);
registerScreen('words',    mountWords);
registerScreen('edit',     mountEdit);
registerScreen('backup',   mountBackup);
registerScreen('sources',  mountSources);

// ── 오프라인 배너 ──────────────────────────────────────────────────────────────
const banner = document.getElementById('offline-banner') as HTMLElement;
function updateOnline() {
  banner.hidden = navigator.onLine;
}
updateOnline();
window.addEventListener('online',  updateOnline);
window.addEventListener('offline', updateOnline);

// ── PWA 설치 프롬프트 캡처 ───────────────────────────────────────────────────
declare global {
  interface Window {
    __vocabInstallPrompt?: BeforeInstallPromptEvent;
  }
  interface BeforeInstallPromptEvent extends Event {
    prompt(): Promise<void>;
    readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
  }
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__vocabInstallPrompt = e as BeforeInstallPromptEvent;
});

window.addEventListener('appinstalled', () => {
  window.__vocabInstallPrompt = undefined;
});

// ── 진입 ──────────────────────────────────────────────────────────────────────
if (loadSession()) {
  navigate('review');
} else {
  navigate('home');
}
