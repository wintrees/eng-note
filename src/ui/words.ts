import { navigate } from '../router';
import { getAllWords, getSensesByWordId } from '../modules/storage';
import type { Word, Sense } from '../types/models';

const PAGE_SIZE = 50;

const POS_KO: Record<string, string> = {
  noun: '명', verb: '동', adj: '형', adv: '부',
  prep: '전', conj: '접', other: '기타',
};

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatDue(due: string, today: string): { label: string; isToday: boolean } {
  if (due <= today) return { label: '오늘 ●', isToday: true };
  const days = Math.round((new Date(due).getTime() - new Date(today).getTime()) / 86400000);
  return { label: days === 1 ? '내일' : `${days}일 뒤`, isToday: false };
}

export function mount(container: HTMLElement, _params: Record<string, string>): void {
  const today = new Date().toISOString().slice(0, 10);

  container.innerHTML = `
    <div class="screen-header">
      <button class="btn-back" id="btn-back" aria-label="홈으로">←</button>
      <h1 class="screen-title">전체 단어</h1>
      <button class="btn btn-ghost btn-sm" id="btn-sources">출처</button>
      <button class="btn btn-primary btn-sm" id="btn-add">+ 추가</button>
    </div>
    <div class="search-box">
      <input type="search" class="form-input" id="search-input" placeholder="단어 검색…" autocomplete="off" />
    </div>
    <div id="word-list" class="loading">불러오는 중…</div>
    <div id="pagination" class="pagination hidden"></div>
  `;

  container.querySelector('#btn-back')   ?.addEventListener('click', () => navigate('home'));
  container.querySelector('#btn-sources')?.addEventListener('click', () => navigate('sources'));
  container.querySelector('#btn-add')    ?.addEventListener('click', () => navigate('register'));

  // 데이터 로드 후 렌더
  let allWords: Word[] = [];
  let allSenses: Map<string, Sense[]> = new Map();
  let filtered: Word[] = [];
  let page = 0;

  const searchInput = container.querySelector<HTMLInputElement>('#search-input')!;

  getAllWords().then(async words => {
    allWords = words.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    // 모든 sense 병렬 로드
    const senseArrays = await Promise.all(allWords.map(w => getSensesByWordId(w.id)));
    allWords.forEach((w, i) => allSenses.set(w.id, senseArrays[i]!));

    filtered = allWords;
    renderList();
  }).catch(e => {
    container.querySelector<HTMLElement>('#word-list')!.textContent = '불러오기 실패: ' + String(e);
  });

  searchInput.addEventListener('input', () => {
    const q = searchInput.value.trim().toLowerCase();
    filtered = q ? allWords.filter(w => w.word.toLowerCase().includes(q)) : allWords;
    page = 0;
    renderList();
  });

  function renderList() {
    const listEl = container.querySelector<HTMLElement>('#word-list')!;
    const pagEl  = container.querySelector<HTMLElement>('#pagination')!;

    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="empty">단어가 없습니다</div>';
      pagEl.classList.add('hidden');
      return;
    }

    const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
    const slice = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

    listEl.innerHTML = slice.map(w => renderWordCard(w, allSenses.get(w.id) ?? [], today)).join('');

    // 이벤트: word 편집·삭제, sense 편집·삭제
    listEl.addEventListener('click', handleListClick, { once: true });

    // 페이지네이션
    if (totalPages <= 1) {
      pagEl.classList.add('hidden');
    } else {
      pagEl.classList.remove('hidden');
      pagEl.innerHTML = `
        <button class="btn btn-ghost btn-sm" id="pg-prev" ${page === 0 ? 'disabled' : ''}>이전</button>
        <span class="page-info">${page + 1} / ${totalPages}</span>
        <button class="btn btn-ghost btn-sm" id="pg-next" ${page >= totalPages - 1 ? 'disabled' : ''}>다음</button>
      `;
      pagEl.querySelector('#pg-prev')?.addEventListener('click', () => { page--; renderList(); });
      pagEl.querySelector('#pg-next')?.addEventListener('click', () => { page++; renderList(); });
    }
  }

  function handleListClick(e: Event) {
    const target = e.target as HTMLElement;
    const btn = target.closest<HTMLElement>('[data-action]');
    if (!btn) { listEl_reAttach(); return; }

    const action = btn.dataset['action']!;
    const id     = btn.dataset['id']!;
    const type   = btn.dataset['type']!;

    if (action === 'edit') {
      navigate('edit', { type, id });
    } else if (action === 'delete') {
      navigate('edit', { type, id, action: 'delete' });
    }
    // re-attach listener after consumed
  }

  function listEl_reAttach() {
    const listEl = container.querySelector<HTMLElement>('#word-list');
    if (listEl) listEl.addEventListener('click', handleListClick, { once: true });
  }
}

function renderWordCard(word: Word, senses: Sense[], today: string): string {
  const senseRows = senses.map(s => {
    const pos = s.pos ? `<span class="sense-pos">${esc(POS_KO[s.pos] ?? s.pos)}</span>` : '';
    const meaning = s.meaning ? `<span class="sense-meaning">${esc(s.meaning)}</span>` : '<span class="sense-meaning text-muted">뜻 없음</span>';
    const { label, isToday } = formatDue(s.due, today);
    const dueClass = isToday ? 'sense-due is-due' : 'sense-due';
    return `
      <div class="sense-row">
        ${pos}
        ${meaning}
        <span class="${dueClass}">${esc(label)}</span>
        <div class="sense-row-actions">
          <button class="btn btn-ghost btn-sm" data-action="edit"   data-type="sense" data-id="${esc(s.id)}" aria-label="의미 편집">편집</button>
          <button class="btn btn-ghost btn-sm" data-action="delete" data-type="sense" data-id="${esc(s.id)}" aria-label="의미 삭제">삭제</button>
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="card word-card">
      <div class="word-header">
        <span class="word-text">${esc(word.word)}</span>
        <span class="word-pron">${word.pronunciation ? esc(word.pronunciation) : ''}</span>
        <div class="word-header-actions">
          <button class="btn btn-ghost btn-sm" data-action="edit"   data-type="word" data-id="${esc(word.id)}" aria-label="단어 편집">편집</button>
          <button class="btn btn-ghost btn-sm" data-action="delete" data-type="word" data-id="${esc(word.id)}" aria-label="단어 삭제">삭제</button>
        </div>
      </div>
      ${senseRows}
      <div style="margin-top:8px">
        <button class="btn btn-ghost btn-sm" data-action="edit" data-type="add-sense" data-id="${esc(word.id)}" aria-label="의미 추가">+ 의미 추가</button>
      </div>
    </div>
  `;
}
