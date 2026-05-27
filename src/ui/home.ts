import { navigate } from '../router';
import { getDueSenses } from '../modules/storage';

export function mount(container: HTMLElement, _params: Record<string, string>): void {
  const today = new Date().toISOString().slice(0, 10);

  container.innerHTML = `
    <div class="home-hero">
      <h1>단어장</h1>
      <p class="home-hero-subtitle">개인 오프라인 학습 도구</p>
      <div class="due-badge" id="due-count">…</div>
      <p class="due-label">오늘 복습할 의미</p>
    </div>

    <div class="home-actions">
      <button id="btn-review" class="btn btn-primary btn-block">오늘의 복습</button>
      <button id="btn-register" class="btn btn-ghost btn-block">단어 추가</button>
      <button id="btn-words"    class="btn btn-ghost btn-block">전체 단어</button>
      <button id="btn-backup"   class="btn btn-ghost btn-block">백업 / 복원</button>
    </div>

    <div id="install-area" class="install-hint hidden"></div>
  `;

  // due 수 비동기 로드
  getDueSenses(today).then(senses => {
    const el = container.querySelector<HTMLElement>('#due-count');
    if (el) el.textContent = String(senses.length);
    const reviewBtn = container.querySelector<HTMLButtonElement>('#btn-review');
    if (reviewBtn) reviewBtn.textContent = `오늘의 복습 (${senses.length}개)`;
  }).catch(() => {
    const el = container.querySelector<HTMLElement>('#due-count');
    if (el) el.textContent = '?';
  });

  // 이벤트 바인딩
  container.querySelector('#btn-review')  ?.addEventListener('click', () => navigate('review'));
  container.querySelector('#btn-register')?.addEventListener('click', () => navigate('register'));
  container.querySelector('#btn-words')   ?.addEventListener('click', () => navigate('words'));
  container.querySelector('#btn-backup')  ?.addEventListener('click', () => navigate('backup'));

  // PWA 설치 버튼 (beforeinstallprompt 캡처된 경우)
  const installArea = container.querySelector<HTMLElement>('#install-area');
  if (installArea && window.__vocabInstallPrompt) {
    installArea.classList.remove('hidden');
    installArea.innerHTML = `
      <button class="btn btn-ghost btn-sm" id="btn-install">앱으로 설치</button>
      <p style="margin-top:6px">또는 iOS: Safari 공유 메뉴 → 홈 화면에 추가</p>
    `;
    installArea.querySelector('#btn-install')?.addEventListener('click', async () => {
      const prompt = window.__vocabInstallPrompt;
      if (!prompt) return;
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === 'accepted') {
        installArea.classList.add('hidden');
        window.__vocabInstallPrompt = undefined;
      }
    });
  }
}
