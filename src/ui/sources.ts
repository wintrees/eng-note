import { navigate } from '../router';
import { showToast } from '../toast';
import { getAllSources, createSource, updateSource, deleteSource } from '../modules/storage';
import type { Source } from '../types/models';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function mount(container: HTMLElement, _params: Record<string, string>): void {
  container.innerHTML = `
    <div class="screen-header">
      <button class="btn-back" id="btn-back" aria-label="뒤로">←</button>
      <h1 class="screen-title">출처 관리</h1>
    </div>

    <div class="form-group" style="display:flex;gap:8px;align-items:flex-start">
      <input type="text" class="form-input" id="new-source-input" placeholder="새 출처 이름" style="flex:1" />
      <button class="btn btn-primary" id="btn-add-source">추가</button>
    </div>

    <div id="source-list" class="loading">불러오는 중…</div>
  `;

  container.querySelector('#btn-back')?.addEventListener('click', () => navigate('words'));

  const newInput = container.querySelector<HTMLInputElement>('#new-source-input')!;
  container.querySelector('#btn-add-source')?.addEventListener('click', handleAdd);
  newInput.addEventListener('keydown', e => { if (e.key === 'Enter') handleAdd(); });

  load();

  async function load() {
    const sources = await getAllSources();
    render(sources);
  }

  function render(sources: Source[]) {
    const listEl = container.querySelector<HTMLElement>('#source-list')!;

    if (sources.length === 0) {
      listEl.innerHTML = '<div class="empty">등록된 출처가 없습니다</div>';
      return;
    }

    listEl.innerHTML = sources.map(s => `
      <div class="source-item" data-id="${esc(s.id)}">
        <span class="source-item-name" data-id="${esc(s.id)}">${esc(s.name)}</span>
        <input type="text" class="form-input source-item-input hidden" value="${esc(s.name)}" style="flex:1" />
        <div class="source-item-actions">
          <button class="btn btn-ghost btn-sm source-btn-edit" data-id="${esc(s.id)}">편집</button>
          <button class="btn btn-ghost btn-sm source-btn-save hidden" data-id="${esc(s.id)}">저장</button>
          <button class="btn btn-ghost btn-sm source-btn-cancel hidden" data-id="${esc(s.id)}">취소</button>
          <button class="btn btn-danger btn-sm source-btn-del" data-id="${esc(s.id)}">삭제</button>
        </div>
      </div>
    `).join('');

    listEl.querySelectorAll<HTMLButtonElement>('.source-btn-edit').forEach(btn => {
      btn.addEventListener('click', () => startEdit(btn.dataset['id']!));
    });
    listEl.querySelectorAll<HTMLButtonElement>('.source-btn-save').forEach(btn => {
      btn.addEventListener('click', () => commitEdit(btn.dataset['id']!));
    });
    listEl.querySelectorAll<HTMLButtonElement>('.source-btn-cancel').forEach(btn => {
      btn.addEventListener('click', () => cancelEdit(btn.dataset['id']!));
    });
    listEl.querySelectorAll<HTMLButtonElement>('.source-btn-del').forEach(btn => {
      btn.addEventListener('click', () => handleDelete(btn.dataset['id']!));
    });
    listEl.querySelectorAll<HTMLInputElement>('.source-item-input').forEach(input => {
      const id = (input.closest('.source-item') as HTMLElement).dataset['id']!;
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') commitEdit(id);
        if (e.key === 'Escape') cancelEdit(id);
      });
    });
  }

  function startEdit(id: string) {
    const item = container.querySelector<HTMLElement>(`.source-item[data-id="${id}"]`)!;
    item.querySelector('.source-item-name')!.classList.add('hidden');
    item.querySelector('.source-item-input')!.classList.remove('hidden');
    item.querySelector('.source-btn-edit')!.classList.add('hidden');
    item.querySelector('.source-btn-del')!.classList.add('hidden');
    item.querySelector('.source-btn-save')!.classList.remove('hidden');
    item.querySelector('.source-btn-cancel')!.classList.remove('hidden');
    (item.querySelector<HTMLInputElement>('.source-item-input'))?.focus();
  }

  function cancelEdit(id: string) {
    const item = container.querySelector<HTMLElement>(`.source-item[data-id="${id}"]`)!;
    item.querySelector('.source-item-name')!.classList.remove('hidden');
    item.querySelector('.source-item-input')!.classList.add('hidden');
    item.querySelector('.source-btn-edit')!.classList.remove('hidden');
    item.querySelector('.source-btn-del')!.classList.remove('hidden');
    item.querySelector('.source-btn-save')!.classList.add('hidden');
    item.querySelector('.source-btn-cancel')!.classList.add('hidden');
  }

  async function commitEdit(id: string) {
    const item = container.querySelector<HTMLElement>(`.source-item[data-id="${id}"]`)!;
    const input = item.querySelector<HTMLInputElement>('.source-item-input')!;
    const name = input.value.trim();
    if (!name) { showToast('이름을 입력하세요', 'error'); return; }
    try {
      await updateSource(id, name);
      showToast('저장되었습니다', 'success');
      load();
    } catch (e) {
      showToast('저장 실패: ' + String(e), 'error');
    }
  }

  async function handleAdd() {
    const name = newInput.value.trim();
    if (!name) return;
    try {
      await createSource(name);
      newInput.value = '';
      load();
    } catch (e) {
      showToast('추가 실패: ' + String(e), 'error');
    }
  }

  async function handleDelete(id: string) {
    const item = container.querySelector<HTMLElement>(`.source-item[data-id="${id}"]`)!;
    const name = item.querySelector('.source-item-name')?.textContent ?? '';
    if (!confirm(`"${name}" 출처를 삭제하시겠습니까?\n기존 예문의 출처 표시는 유지됩니다.`)) return;
    try {
      await deleteSource(id);
      load();
    } catch (e) {
      showToast('삭제 실패: ' + String(e), 'error');
    }
  }
}
