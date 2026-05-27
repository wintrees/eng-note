import { navigate } from '../router';
import { showToast } from '../toast';
import { updateSenseContent, updateWordText, getWordForEdit } from '../modules/edit';
import {
  deleteWordWithCascade, deleteSenseWithCascade,
  countLogsBySenseId, countSensesByWordId,
  getSenseById,
} from '../modules/storage';
import {
  renderSourceSelectHtml, bindSourceSelects,
  collectSourceValue, ensureNewSources, getAllSources,
} from './sourceSelect';
import type { Sense, Word, SentenceExample, Source } from '../types/models';

const POS_OPTIONS = [
  { value: '', label: '품사 선택 (선택)' },
  { value: 'noun', label: '명사 (noun)' }, { value: 'verb', label: '동사 (verb)' },
  { value: 'adj',  label: '형용사 (adj)' }, { value: 'adv',  label: '부사 (adv)' },
  { value: 'prep', label: '전치사 (prep)' },{ value: 'conj', label: '접속사 (conj)' },
  { value: 'other',label: '기타 (other)' },
];

function esc(s: string): string {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

export function mount(container: HTMLElement, params: Record<string, string>): void {
  const { type, id, action } = params;

  if (action === 'delete') {
    mountDelete(container, type!, id!);
  } else if (type === 'sense') {
    mountEditSense(container, id!);
  } else if (type === 'word') {
    mountEditWord(container, id!);
  } else if (type === 'add-sense') {
    navigate('register', { wordId: id! });
  } else {
    container.textContent = '잘못된 편집 요청';
  }
}

// ── Sense 편집 ────────────────────────────────────────────────────────────────

async function mountEditSense(container: HTMLElement, senseId: string) {
  const sense = await getSenseById(senseId);
  if (!sense) { container.textContent = '의미를 찾을 수 없습니다'; return; }

  const wordData = await getWordForEdit(sense.wordId);
  const wordText = wordData?.word.word ?? '';
  let sources: Source[] = await getAllSources();

  function renderExamples(examples: SentenceExample[]): string {
    return examples.map((ex, i) => `
      <div class="example-block" data-idx="${i}">
        <div class="example-block-header">
          <span class="example-block-num">예문 ${i + 1}</span>
          ${examples.length > 1
            ? `<button type="button" class="btn btn-ghost btn-sm example-del" data-idx="${i}">삭제</button>`
            : ''}
        </div>
        <input type="text" class="form-input example-sentence" placeholder="예문 *"
          value="${esc(ex.sentence)}" style="margin-bottom:6px" />
        <div class="form-error hidden example-err"></div>
        <input type="text" class="form-input example-trans" placeholder="예문 번역 (선택)"
          value="${esc(ex.sentenceTranslation ?? '')}" style="margin-bottom:6px" />
        <div class="form-group" style="margin-bottom:4px">
          <label class="form-label" style="font-size:0.8125rem;margin-bottom:4px">출처 (선택)</label>
          ${renderSourceSelectHtml(sources, ex.source)}
        </div>
      </div>
    `).join('');
  }

  container.innerHTML = `
    <div class="screen-header">
      <button class="btn-back" id="btn-back" aria-label="뒤로">←</button>
      <h1 class="screen-title">의미 편집</h1>
    </div>
    <p class="text-muted" style="margin-bottom:16px">단어: <strong>${esc(wordText)}</strong></p>

    <div class="form-group">
      <label class="form-label" for="edit-meaning">뜻</label>
      <input type="text" class="form-input" id="edit-meaning" value="${esc(sense.meaning ?? '')}" />
    </div>
    <div class="form-group">
      <label class="form-label" for="edit-pos">품사</label>
      <select class="form-select" id="edit-pos">
        ${POS_OPTIONS.map(o => `<option value="${o.value}" ${sense.pos === o.value ? 'selected' : ''}>${o.label}</option>`).join('')}
      </select>
    </div>

    <div class="form-group">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <label class="form-label" style="margin-bottom:0">예문 <span style="color:var(--error)">*</span></label>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-add-example">+ 예문 추가</button>
      </div>
      <div id="examples-list" class="examples-list">${renderExamples(sense.examples)}</div>
      <div class="form-error hidden" id="err-examples"></div>
    </div>

    <div class="form-group">
      <label class="form-label" for="edit-note">메모</label>
      <input type="text" class="form-input" id="edit-note" value="${esc(sense.note ?? '')}" />
    </div>
    <div class="form-group">
      <label class="form-label" for="edit-pron">발음기호 (이 의미만)</label>
      <input type="text" class="form-input" id="edit-pron" value="${esc(sense.pronunciation ?? '')}" />
    </div>
    <p class="form-hint">※ SRS 상태(interval, due)는 편집에서 변경되지 않습니다.</p>

    <div class="form-actions">
      <button class="btn btn-ghost" id="btn-cancel">취소</button>
      <button class="btn btn-primary" id="btn-save">저장</button>
    </div>
  `;

  container.querySelector('#btn-back')  ?.addEventListener('click', () => navigate('words'));
  container.querySelector('#btn-cancel')?.addEventListener('click', () => navigate('words'));

  // 초기 source select 바인딩
  bindSourceSelects(container.querySelector<HTMLElement>('.examples-list')!);

  // 예문 추가
  container.querySelector('#btn-add-example')?.addEventListener('click', () => {
    const listEl = container.querySelector<HTMLElement>('#examples-list')!;
    const count  = listEl.querySelectorAll('.example-block').length;
    const newBlock = document.createElement('div');
    newBlock.className = 'example-block';
    newBlock.dataset['idx'] = String(count);
    newBlock.innerHTML = `
      <div class="example-block-header">
        <span class="example-block-num">예문 ${count + 1}</span>
        <button type="button" class="btn btn-ghost btn-sm example-del" data-idx="${count}">삭제</button>
      </div>
      <input type="text" class="form-input example-sentence" placeholder="예문 *" style="margin-bottom:6px" />
      <div class="form-error hidden example-err"></div>
      <input type="text" class="form-input example-trans" placeholder="예문 번역 (선택)" style="margin-bottom:6px" />
      <div class="form-group" style="margin-bottom:4px">
        <label class="form-label" style="font-size:0.8125rem;margin-bottom:4px">출처 (선택)</label>
        ${renderSourceSelectHtml(sources, undefined)}
      </div>
    `;
    listEl.appendChild(newBlock);
    bindSourceSelects(newBlock);
    rebindDelButtons();
    refreshExampleNums();
    newBlock.querySelector<HTMLInputElement>('.example-sentence')?.focus();
  });

  function rebindDelButtons() {
    container.querySelectorAll<HTMLButtonElement>('.example-del').forEach(btn => {
      btn.onclick = () => {
        const idx  = Number(btn.dataset['idx']);
        const blocks = container.querySelectorAll('.example-block');
        if (blocks.length <= 1) return;
        blocks[idx]?.remove();
        refreshExampleNums();
      };
    });
  }

  function refreshExampleNums() {
    container.querySelectorAll('.example-block').forEach((block, i) => {
      const numEl = block.querySelector('.example-block-num');
      if (numEl) numEl.textContent = `예문 ${i + 1}`;
      (block as HTMLElement).dataset['idx'] = String(i);
      const delBtn = block.querySelector<HTMLButtonElement>('.example-del');
      if (delBtn) delBtn.dataset['idx'] = String(i);
      const allBlocks = container.querySelectorAll('.example-block');
      if (delBtn) delBtn.style.display = allBlocks.length > 1 ? '' : 'none';
    });
  }

  rebindDelButtons();

  container.querySelector('#btn-save')?.addEventListener('click', async () => {
    const errEl = container.querySelector<HTMLElement>('#err-examples')!;
    errEl.classList.add('hidden');

    // 모든 예문 수집
    const examples: SentenceExample[] = [];
    let hasError = false;
    container.querySelectorAll('.example-block').forEach(block => {
      const sentEl = block.querySelector<HTMLInputElement>('.example-sentence')!;
      const exErrEl = block.querySelector<HTMLElement>('.example-err')!;
      exErrEl.classList.add('hidden');
      const sentence = sentEl.value.trim();
      if (!sentence) {
        exErrEl.textContent = '예문을 입력하세요';
        exErrEl.classList.remove('hidden');
        hasError = true;
        return;
      }
      examples.push({
        sentence,
        sentenceTranslation: block.querySelector<HTMLInputElement>('.example-trans')!.value.trim() || undefined,
        source:              collectSourceValue(block),
      });
    });
    if (hasError || examples.length === 0) return;

    await ensureNewSources(examples.map(e => e.source), sources);

    const patch: Partial<Omit<Sense,'id'|'wordId'|'createdAt'|'updatedAt'|'interval'|'due'>> = {
      meaning:       container.querySelector<HTMLInputElement>('#edit-meaning')!.value.trim() || undefined,
      pos:           (container.querySelector<HTMLSelectElement>('#edit-pos')!.value || undefined) as Sense['pos'],
      examples,
      note:          container.querySelector<HTMLInputElement>('#edit-note')!.value.trim()  || undefined,
      pronunciation: container.querySelector<HTMLInputElement>('#edit-pron')!.value.trim()  || undefined,
    };

    try {
      await updateSenseContent(senseId, patch, wordText);
      showToast('저장되었습니다', 'success');
      navigate('words');
    } catch (e) {
      errEl.textContent = String(e); errEl.classList.remove('hidden');
    }
  });
}

// ── Word 편집 ─────────────────────────────────────────────────────────────────

async function mountEditWord(container: HTMLElement, wordId: string) {
  const data = await getWordForEdit(wordId);
  if (!data) { container.textContent = '단어를 찾을 수 없습니다'; return; }
  const { word } = data;

  container.innerHTML = `
    <div class="screen-header">
      <button class="btn-back" id="btn-back" aria-label="뒤로">←</button>
      <h1 class="screen-title">단어 편집</h1>
    </div>

    <div class="form-group">
      <label class="form-label" for="edit-word">단어 <span style="color:var(--error)">*</span></label>
      <input type="text" class="form-input" id="edit-word" value="${esc(word.word)}" />
      <div class="form-error hidden" id="err-word"></div>
    </div>
    <div class="form-group">
      <label class="form-label" for="edit-pron">기본 발음기호</label>
      <input type="text" class="form-input" id="edit-pron" value="${esc(word.pronunciation ?? '')}" />
    </div>
    <div id="sentence-conflicts" class="form-hint hidden" aria-live="polite"></div>

    <div class="form-actions">
      <button class="btn btn-ghost" id="btn-cancel">취소</button>
      <button class="btn btn-primary" id="btn-save">저장</button>
    </div>
  `;

  container.querySelector('#btn-back')  ?.addEventListener('click', () => navigate('words'));
  container.querySelector('#btn-cancel')?.addEventListener('click', () => navigate('words'));
  container.querySelector('#btn-save')  ?.addEventListener('click', async () => {
    const newWord = container.querySelector<HTMLInputElement>('#edit-word')!.value.trim();
    const newPron = container.querySelector<HTMLInputElement>('#edit-pron')!.value.trim();
    const errEl   = container.querySelector<HTMLElement>('#err-word')!;
    const conflEl = container.querySelector<HTMLElement>('#sentence-conflicts')!;
    errEl.classList.add('hidden');
    conflEl.classList.add('hidden');

    if (!newWord) {
      errEl.textContent = '단어를 입력하세요'; errEl.classList.remove('hidden'); return;
    }

    try {
      await updateWordText(wordId, {
        word: newWord !== word.word ? newWord : undefined,
        pronunciation: newPron !== (word.pronunciation ?? '') ? newPron || undefined : undefined,
      });
      showToast('저장되었습니다', 'success');
      navigate('words');
    } catch (e) {
      const msg = String(e);
      if (msg.includes('예문')) {
        conflEl.innerHTML = msg.replace(/\n/g, '<br>');
        conflEl.classList.remove('hidden');
      } else {
        errEl.textContent = msg; errEl.classList.remove('hidden');
      }
    }
  });
}

// ── 삭제 ─────────────────────────────────────────────────────────────────────

async function mountDelete(container: HTMLElement, type: string, id: string) {
  if (type === 'sense') {
    await mountDeleteSense(container, id);
  } else if (type === 'word') {
    await mountDeleteWord(container, id);
  }
}

async function mountDeleteSense(container: HTMLElement, senseId: string) {
  const sense = await getSenseById(senseId);
  if (!sense) { container.textContent = '의미를 찾을 수 없습니다'; return; }
  const logCount = await countLogsBySenseId(senseId);

  showDeleteDialog(
    container,
    '의미 삭제',
    `"${sense.meaning ?? '(뜻 없음)'}" 의미와 관련 복습 기록 ${logCount}개가 삭제됩니다.`,
    async () => {
      try {
        await deleteSenseWithCascade(senseId);
        // 남은 sense가 0이면 Word 삭제 제안
        const remaining = await countSensesByWordId(sense.wordId);
        if (remaining === 0) {
          showDeleteWordAfterLastSenseDialog(container, sense.wordId);
        } else {
          showToast('삭제되었습니다', 'success');
          navigate('words');
        }
      } catch (e) {
        console.error(e);
        showToast('삭제 실패: ' + String(e), 'error');
        navigate('words');
      }
    },
    () => navigate('words'),
  );
}

async function mountDeleteWord(container: HTMLElement, wordId: string) {
  const data = await getWordForEdit(wordId);
  if (!data) { container.textContent = '단어를 찾을 수 없습니다'; return; }
  const { word, senses } = data;
  const totalLogs = (await Promise.all(senses.map(s => countLogsBySenseId(s.id)))).reduce((a, b) => a + b, 0);

  showDeleteDialog(
    container,
    '단어 삭제',
    `"${word.word}" 단어와 그 모든 의미 ${senses.length}개, 관련 복습 기록 ${totalLogs}개가 삭제됩니다.`,
    async () => {
      try {
        await deleteWordWithCascade(wordId);
        showToast('삭제되었습니다', 'success');
        navigate('words');
      } catch (e) {
        console.error(e);
        showToast('삭제 실패: ' + String(e), 'error');
        navigate('words');
      }
    },
    () => navigate('words'),
  );
}

function showDeleteWordAfterLastSenseDialog(container: HTMLElement, wordId: string) {
  showDeleteDialog(
    container,
    '단어도 삭제하시겠어요?',
    '이 단어에 남은 의미가 없습니다. 단어도 함께 삭제하시겠습니까?',
    async () => {
      await deleteWordWithCascade(wordId);
      showToast('삭제되었습니다', 'success');
      navigate('words');
    },
    () => { showToast('의미가 삭제되었습니다', 'success'); navigate('words'); },
    '삭제',
    '단어 유지',
  );
}

function showDeleteDialog(
  container: HTMLElement,
  title: string,
  body: string,
  onConfirm: () => void,
  onCancel: () => void,
  confirmLabel = '삭제',
  cancelLabel  = '취소',
): void {
  container.innerHTML = `
    <div class="dialog-backdrop" role="dialog" aria-modal="true">
      <div class="dialog-box">
        <div class="dialog-title">${esc(title)}</div>
        <div class="dialog-body">${esc(body)}</div>
        <div class="dialog-actions">
          <button class="btn btn-ghost" id="dlg-cancel">${esc(cancelLabel)}</button>
          <button class="btn btn-danger" id="dlg-ok">${esc(confirmLabel)}</button>
        </div>
      </div>
    </div>
  `;
  container.querySelector('#dlg-cancel')?.addEventListener('click', onCancel);
  container.querySelector('#dlg-ok')    ?.addEventListener('click', onConfirm);
  (container.querySelector('#dlg-ok') as HTMLElement)?.focus();
}

// ── 공통 확인 다이얼로그 (backup.ts와 동일한 패턴) ──────────────────────────
// (backup.ts에 중복이지만, 순환 의존 없이 각 UI 파일에서 자급)
