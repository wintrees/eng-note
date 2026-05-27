import { navigate } from '../router';
import { showToast } from '../toast';
import {
  detectWord, validateSentence, hasDuplicateMeaning,
  registerNew, addSense, addExampleToSense,
} from '../modules/register';
import { getWordById, getSensesByWordId } from '../modules/storage';
import {
  renderSourceSelectHtml, bindSourceSelects,
  collectSourceValue, ensureNewSources, getAllSources,
} from './sourceSelect';
import type { Word, Sense, Source } from '../types/models';

const POS_OPTIONS = [
  { value: '', label: '품사 선택 (선택)' },
  { value: 'noun',  label: '명사 (noun)' },
  { value: 'verb',  label: '동사 (verb)' },
  { value: 'adj',   label: '형용사 (adj)' },
  { value: 'adv',   label: '부사 (adv)' },
  { value: 'prep',  label: '전치사 (prep)' },
  { value: 'conj',  label: '접속사 (conj)' },
  { value: 'other', label: '기타 (other)' },
];

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function mount(container: HTMLElement, params: Record<string, string>): void {
  const preloadWordId = params['wordId'];
  let sources: Source[] = [];

  container.innerHTML = `
    <div class="screen-header">
      <button class="btn-back" id="btn-back" aria-label="뒤로">←</button>
      <h1 class="screen-title">단어 추가</h1>
    </div>

    <div class="form-group">
      <label class="form-label" for="input-word">단어 <span style="color:var(--error)">*</span></label>
      <input type="text" class="form-input" id="input-word" autocomplete="off" placeholder="예: abandon" />
      <div class="form-error hidden" id="err-word"></div>
    </div>
    <div class="form-group">
      <label class="form-label" for="input-pron">발음기호 (선택)</label>
      <input type="text" class="form-input" id="input-pron" placeholder="예: /əˈbændən/" />
    </div>

    <div id="detect-banner" class="detect-banner hidden" aria-live="polite">
      <div class="detect-banner-label">이미 등록된 단어입니다.</div>
      <div class="detect-senses" id="detect-senses"></div>
    </div>

    <div class="form-row" id="meaning-pos-row">
      <div class="form-group">
        <label class="form-label" for="input-meaning">뜻 (선택)</label>
        <input type="text" class="form-input" id="input-meaning" placeholder="예: 버리다" />
      </div>
      <div class="form-group">
        <label class="form-label" for="input-pos">품사</label>
        <select class="form-select" id="input-pos">
          ${POS_OPTIONS.map(o => `<option value="${o.value}">${o.label}</option>`).join('')}
        </select>
      </div>
    </div>

    <div class="form-group">
      <label class="form-label" for="input-sentence">예문 <span style="color:var(--error)">*</span></label>
      <input type="text" class="form-input" id="input-sentence" placeholder="예: She abandoned the car." />
      <div class="form-error hidden" id="err-sentence"></div>
    </div>
    <div class="form-group">
      <label class="form-label" for="input-trans">예문 번역 (선택)</label>
      <input type="text" class="form-input" id="input-trans" />
    </div>
    <div class="form-group" id="source-group">
      <label class="form-label">출처 (선택)</label>
      <div id="source-select-container"></div>
    </div>
    <div class="form-group" id="note-group">
      <label class="form-label" for="input-note">메모 (선택)</label>
      <input type="text" class="form-input" id="input-note" />
    </div>

    <div id="pron-override-row" class="form-group hidden">
      <div class="checkbox-row">
        <input type="checkbox" id="chk-override" />
        <label for="chk-override">이 의미만 다른 발음 사용 (Sense.pronunciation)</label>
      </div>
    </div>

    <div id="hint-no-meaning"  class="form-hint hidden" aria-live="polite">뜻을 비워두면 일부 복습 모드(객관식·뜻→단어)에서 이 의미가 제외됩니다.</div>
    <div id="hint-dup-meaning" class="form-hint hidden" aria-live="polite">이 단어에 같은 뜻이 이미 등록되어 있습니다. 다른 문맥이라면 그대로 진행하세요.</div>

    <div class="form-actions">
      <button class="btn btn-ghost" id="btn-cancel">취소</button>
      <button class="btn btn-primary" id="btn-save">저장</button>
    </div>
  `;

  // 출처 드롭다운 초기화
  const sourceContainer = container.querySelector<HTMLElement>('#source-select-container')!;
  getAllSources().then(s => {
    sources = s;
    sourceContainer.innerHTML = renderSourceSelectHtml(sources, undefined);
    bindSourceSelects(sourceContainer);
  });

  const wordInput     = container.querySelector<HTMLInputElement>('#input-word')!;
  const pronInput     = container.querySelector<HTMLInputElement>('#input-pron')!;
  const detectBanner  = container.querySelector<HTMLElement>('#detect-banner')!;
  const detectSenses  = container.querySelector<HTMLElement>('#detect-senses')!;
  const meaningInput  = container.querySelector<HTMLInputElement>('#input-meaning')!;
  const sentenceInput = container.querySelector<HTMLInputElement>('#input-sentence')!;
  const transInput    = container.querySelector<HTMLInputElement>('#input-trans')!;
  const sourceInput   = container.querySelector<HTMLInputElement>('#input-source')!;
  const noteInput     = container.querySelector<HTMLInputElement>('#input-note')!;
  const posSelect     = container.querySelector<HTMLSelectElement>('#input-pos')!;
  const chkOverride   = container.querySelector<HTMLInputElement>('#chk-override')!;
  const errWord       = container.querySelector<HTMLElement>('#err-word')!;
  const errSentence   = container.querySelector<HTMLElement>('#err-sentence')!;
  const meaningPosRow = container.querySelector<HTMLElement>('#meaning-pos-row')!;
  const noteGroup     = container.querySelector<HTMLElement>('#note-group')!;
  const pronOverrideRow = container.querySelector<HTMLElement>('#pron-override-row')!;

  let existingWord: Word | null = null;
  let selectedSenseId: string | null = null;
  let detectTimer: ReturnType<typeof setTimeout> | undefined;
  let isComposing = false;

  container.querySelector('#btn-back')  ?.addEventListener('click', () => navigate('words'));
  container.querySelector('#btn-cancel')?.addEventListener('click', () => navigate('words'));

  if (preloadWordId) {
    getWordById(preloadWordId).then(word => {
      if (!word) return;
      wordInput.value = word.word;
      wordInput.readOnly = true;
      pronInput.value = word.pronunciation ?? '';
      setExistingWord(word);
    });
  }

  wordInput.addEventListener('compositionstart', () => { isComposing = true; });
  wordInput.addEventListener('compositionend',   () => { isComposing = false; scheduleDetect(); });
  wordInput.addEventListener('input', () => { if (!isComposing) scheduleDetect(); });

  function scheduleDetect() {
    clearTimeout(detectTimer);
    detectTimer = setTimeout(runDetect, 250);
  }

  async function runDetect() {
    const text = wordInput.value.trim();
    if (!text) { clearDetect(); return; }
    const found = await detectWord(text);
    if (found) setExistingWord(found); else clearDetect();
  }

  async function setExistingWord(word: Word) {
    existingWord = word;
    selectedSenseId = null;
    detectBanner.classList.remove('hidden');
    if (!pronInput.value && word.pronunciation) pronInput.value = word.pronunciation;
    const senses = await getSensesByWordId(word.id);
    renderSenseButtons(senses);
  }

  function renderSenseButtons(senses: Sense[]) {
    let html = '';
    for (const s of senses) {
      const label = (s.pos ? `[${s.pos}] ` : '') + (s.meaning ?? '(뜻 없음)');
      html += `<button type="button" class="sense-pick-btn" data-sense-id="${s.id}">${escHtml(label)}</button>`;
    }
    html += `<button type="button" class="sense-pick-btn sense-pick-new" id="btn-new-sense">+ 새 의미 추가</button>`;
    detectSenses.innerHTML = html;

    detectSenses.querySelectorAll<HTMLElement>('.sense-pick-btn[data-sense-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sense = senses.find(s => s.id === btn.dataset['senseId']);
        if (sense) activateSenseMode(sense);
      });
    });
    detectSenses.querySelector('#btn-new-sense')?.addEventListener('click', activateNewSenseMode);

    activateNewSenseMode();
  }

  function activateSenseMode(sense: Sense) {
    selectedSenseId = sense.id;
    detectSenses.querySelectorAll('.sense-pick-btn').forEach(b => b.classList.remove('active'));
    detectSenses.querySelector(`[data-sense-id="${sense.id}"]`)?.classList.add('active');
    meaningPosRow.classList.add('hidden');
    noteGroup.classList.add('hidden');
    pronOverrideRow.classList.add('hidden');
  }

  function activateNewSenseMode() {
    selectedSenseId = null;
    detectSenses.querySelectorAll('.sense-pick-btn').forEach(b => b.classList.remove('active'));
    detectSenses.querySelector('#btn-new-sense')?.classList.add('active');
    meaningPosRow.classList.remove('hidden');
    noteGroup.classList.remove('hidden');
    pronOverrideRow.classList.remove('hidden');
  }

  function clearDetect() {
    existingWord = null;
    selectedSenseId = null;
    detectBanner.classList.add('hidden');
    meaningPosRow.classList.remove('hidden');
    noteGroup.classList.remove('hidden');
    pronOverrideRow.classList.add('hidden');
  }

  meaningInput.addEventListener('input', async () => {
    const hintEmpty = container.querySelector<HTMLElement>('#hint-no-meaning')!;
    const hintDup   = container.querySelector<HTMLElement>('#hint-dup-meaning')!;
    if (!meaningInput.value.trim()) {
      hintEmpty.classList.remove('hidden');
      hintDup.classList.add('hidden');
    } else {
      hintEmpty.classList.add('hidden');
      if (existingWord) {
        const dup = await hasDuplicateMeaning(existingWord.id, meaningInput.value.trim());
        hintDup.classList.toggle('hidden', !dup);
      }
    }
  });

  container.querySelector('#btn-save')?.addEventListener('click', handleSave);

  async function handleSave() {
    const wordText = wordInput.value.trim();
    const pronText = pronInput.value.trim();
    const meaning  = meaningInput.value.trim();
    const pos      = posSelect.value as '' | 'noun'|'verb'|'adj'|'adv'|'prep'|'conj'|'other';
    const sentence = sentenceInput.value.trim();
    const today    = new Date().toISOString().slice(0, 10);

    let valid = true;
    errWord.classList.add('hidden');
    errSentence.classList.add('hidden');

    if (!wordText) {
      errWord.textContent = '단어를 입력하세요';
      errWord.classList.remove('hidden');
      valid = false;
    }
    if (!sentence) {
      errSentence.textContent = '예문을 입력하세요';
      errSentence.classList.remove('hidden');
      valid = false;
    } else if (wordText) {
      const sentErr = validateSentence(sentence, wordText);
      if (sentErr) {
        errSentence.textContent = sentErr;
        errSentence.classList.remove('hidden');
        valid = false;
      }
    }
    if (!valid) return;

    const sourceValue = collectSourceValue(sourceContainer);
    const example = {
      sentence,
      sentenceTranslation: transInput.value.trim() || undefined,
      source: sourceValue,
    };

    try {
      await ensureNewSources([sourceValue], sources);
      if (selectedSenseId) {
        await addExampleToSense(selectedSenseId, example);
      } else if (existingWord) {
        const senseData = {
          meaning: meaning || undefined,
          pos: (pos || undefined) as 'noun'|'verb'|'adj'|'adv'|'prep'|'conj'|'other'|undefined,
          examples: [example],
          note: noteInput.value.trim() || undefined,
          interval: 0,
          due: today,
        };
        await addSense(existingWord.id, existingWord.pronunciation, senseData, pronText || undefined, chkOverride.checked);
      } else {
        const senseData = {
          meaning: meaning || undefined,
          pos: (pos || undefined) as 'noun'|'verb'|'adj'|'adv'|'prep'|'conj'|'other'|undefined,
          examples: [example],
          note: noteInput.value.trim() || undefined,
          interval: 0,
          due: today,
        };
        await registerNew({ word: wordText, pronunciation: pronText || undefined }, senseData);
      }
      showToast('저장되었습니다', 'success');
      navigate('words');
    } catch (e) {
      console.error(e);
      showToast('저장 실패: ' + String(e), 'error');
    }
  }
}
