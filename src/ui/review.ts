import { navigate } from '../router';
import { showToast } from '../toast';
import { buildQueue, saveSession, loadSession, clearSession } from '../modules/review';
import type { SessionState } from '../modules/review';
import { buildQuestion, gradeQuestion } from '../modules/modes/index';
import {
  getSenseById, getWordById, getAllSenses, getAllWords,
  getDueSenses, recordReviewResult,
} from '../modules/storage';
import { next as srsNext } from '../modules/srs';
import { EXPOSURE_POLICY } from '../constants/modes';
import type { ModeId, Rating, Question, Sense, Word, ModeContext } from '../types/models';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ── 한국어 자모 기반 뜻 강조 ────────────────────────────────────────────────

function decomposeHangul(ch: string): [number, number, number] | null {
  const code = (ch.codePointAt(0) ?? 0) - 0xAC00;
  if (code < 0 || code > 11171) return null;
  return [Math.floor(code / 588), Math.floor((code % 588) / 28), code % 28];
}

function syllableSim(a: string, b: string): number {
  if (a === b) return 1;
  const da = decomposeHangul(a), db = decomposeHangul(b);
  if (!da || !db) return 0;
  return ((da[0] === db[0] ? 1 : 0) + (da[1] === db[1] ? 1 : 0) + (da[2] === db[2] ? 1 : 0)) / 3;
}

function stemOf(word: string): string {
  for (const sfx of ['하다', '이다', '되다', '다']) {
    if (word.endsWith(sfx) && word.length > sfx.length) return word.slice(0, -sfx.length);
  }
  return word;
}

function highlightMeaningInTrans(translation: string, meaning: string): string {
  // 1. 완전 일치
  const ei = translation.indexOf(meaning);
  if (ei !== -1) {
    return esc(translation.slice(0, ei))
      + `<mark class="meaning-highlight">${esc(meaning)}</mark>`
      + esc(translation.slice(ei + meaning.length));
  }
  // 2. 어근 일치 (다/하다/이다 제거)
  const stem = stemOf(meaning);
  if (stem !== meaning && stem.length >= 1) {
    const si = translation.indexOf(stem);
    if (si !== -1) {
      return esc(translation.slice(0, si))
        + `<mark class="meaning-highlight">${esc(translation.slice(si, si + stem.length))}</mark>`
        + esc(translation.slice(si + stem.length));
    }
  }
  // 3. 자모 유사도 — 음절별 초·중·종성 비교, 앞 음절에 가중치
  if (stem.length < 2) return esc(translation);
  const re = /[가-힣]+/g;
  let bestStart = -1, bestEnd = -1, bestScore = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(translation)) !== null) {
    const tok = m[0];
    const len = Math.min(tok.length, stem.length);
    let total = 0, wt = 0;
    for (let i = 0; i < len; i++) {
      const w = 1 / (i + 1);
      wt += w;
      total += w * syllableSim(tok[i]!, stem[i]!);
    }
    const score = wt > 0 ? total / wt : 0;
    if (score > bestScore) { bestScore = score; bestStart = m.index; bestEnd = m.index + tok.length; }
  }
  if (bestScore >= 0.65 && bestStart !== -1) {
    return esc(translation.slice(0, bestStart))
      + `<mark class="meaning-highlight">${esc(translation.slice(bestStart, bestEnd))}</mark>`
      + esc(translation.slice(bestEnd));
  }
  return esc(translation);
}

const POS_KO: Record<string, string> = {
  noun: '명사', verb: '동사', adj: '형용사', adv: '부사',
  prep: '전치사', conj: '접속사', other: '기타',
};

const MODE_LABELS: Record<ModeId | 'MIX', string> = {
  'MIX':                  '무작위 혼합',
  'cloze-with-meaning':   '빈칸 채우기 (뜻 있음)',
  'cloze-blank-only':     '빈칸 채우기 (뜻 없음)',
  'word-to-meaning-mcq':  '단어 → 뜻 고르기',
  'meaning-to-word':      '뜻 → 단어 쓰기',
  'tts-dictation':        '듣고 받아쓰기',
};

const MODE_DESCS: Record<ModeId | 'MIX', string> = {
  'MIX':                  '5가지 모드를 무작위로 섞어 복습합니다',
  'cloze-with-meaning':   '뜻을 보고 예문의 빈칸을 채우세요',
  'cloze-blank-only':     '뜻 없이 예문의 빈칸을 채우세요',
  'word-to-meaning-mcq':  '단어를 보고 올바른 뜻을 고르세요',
  'meaning-to-word':      '뜻을 보고 단어를 입력하세요',
  'tts-dictation':        '예문을 듣고 단어를 받아쓰세요',
};

const RATINGS: Rating[] = ['wrong', 'hard', 'good', 'easy'];

const RATING_LABELS: Record<Rating, string> = {
  wrong: '모름', hard: '어려움', good: '알았음', easy: '쉬움',
};

const RATING_KEYS: Record<string, Rating> = {
  '1': 'wrong', '2': 'hard', '3': 'good', '4': 'easy',
};

type RunResult = {
  senseId:   string;
  mode:      ModeId;
  rating:    Rating;
  isCorrect: boolean;
};

export function mount(container: HTMLElement, _params: Record<string, string>): void {
  const today = new Date().toISOString().slice(0, 10);
  const runResults: RunResult[] = [];
  let keyHandler: ((e: KeyboardEvent) => void) | null = null;

  function attachKey(fn: (e: KeyboardEvent) => void) {
    if (keyHandler) document.removeEventListener('keydown', keyHandler);
    keyHandler = fn;
    document.addEventListener('keydown', fn);
  }

  function detachKey() {
    if (keyHandler) { document.removeEventListener('keydown', keyHandler); keyHandler = null; }
  }

  function go(name: string, params: Record<string, string> = {}) {
    detachKey();
    navigate(name, params);
  }

  function speak(text: string) {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = 'en-US';
    utt.rate = 0.9;
    window.speechSynthesis.speak(utt);
  }

  // ── 세션 복원 확인 ──────────────────────────────────────────────────────────
  const saved = loadSession();
  if (saved && saved.currentIndex < saved.queue.length) {
    showToast(`이전 세션 이어하기 (${saved.currentIndex + 1}/${saved.queue.length}번째)`, 'success');
    runReview(saved);
  } else {
    if (saved) clearSession();
    showModeSelect();
  }

  // ── 모드 선택 화면 ──────────────────────────────────────────────────────────
  function showModeSelect() {
    detachKey();

    const modes: Array<ModeId | 'MIX'> = [
      'MIX', 'cloze-with-meaning', 'word-to-meaning-mcq', 'tts-dictation',
    ];

    container.innerHTML = `
      <div class="screen-header">
        <button class="btn-back" id="btn-back" aria-label="홈으로">←</button>
        <h1 class="screen-title">복습</h1>
      </div>
      <p id="due-info" class="text-muted" style="margin-bottom:16px">…</p>

      <div class="mode-selector" role="radiogroup" aria-label="복습 모드">
        ${modes.map((m, i) => `
          <label class="mode-option">
            <input type="radio" name="mode" value="${m}" ${i === 0 ? 'checked' : ''} />
            <div>
              <div class="mode-option-name">${esc(MODE_LABELS[m])}</div>
              <div class="mode-option-desc">${esc(MODE_DESCS[m])}</div>
            </div>
          </label>
        `).join('')}
      </div>

      <div id="empty-msg" class="empty hidden">오늘 복습할 의미가 없습니다 ✓</div>

      <div class="form-actions">
        <button class="btn btn-ghost" id="btn-home">홈으로</button>
        <button class="btn btn-primary" id="btn-start">시작</button>
      </div>
    `;

    getDueSenses(today).then(senses => {
      const el = container.querySelector('#due-info');
      if (el) el.textContent = `오늘 복습할 의미: ${senses.length}개`;
    }).catch(() => {
      const el = container.querySelector('#due-info');
      if (el) el.textContent = '';
    });

    container.querySelector('#btn-back')?.addEventListener('click', () => go('home'));
    container.querySelector('#btn-home')?.addEventListener('click', () => go('home'));

    container.querySelector('#btn-start')?.addEventListener('click', async () => {
      const checked    = container.querySelector<HTMLInputElement>('input[name="mode"]:checked');
      const selectedMode = (checked?.value ?? 'MIX') as ModeId | 'MIX';
      const startBtn   = container.querySelector<HTMLButtonElement>('#btn-start')!;
      startBtn.disabled  = true;
      startBtn.textContent = '큐 생성 중…';

      try {
        const queue = await buildQueue(today, selectedMode);
        if (queue.length === 0) {
          container.querySelector('#empty-msg')?.classList.remove('hidden');
          container.querySelector('#due-info')?.classList.add('hidden');
          startBtn.disabled  = false;
          startBtn.textContent = '시작';
          return;
        }
        const session: SessionState = {
          queue,
          currentIndex: 0,
          selectedMode,
          startedAt: new Date().toISOString(),
        };
        saveSession(session);
        runReview(session);
      } catch (e) {
        console.error(e);
        showToast('큐 생성 실패: ' + String(e), 'error');
        startBtn.disabled  = false;
        startBtn.textContent = '시작';
      }
    });
  }

  // ── 복습 실행 ──────────────────────────────────────────────────────────────
  async function runReview(initSession: SessionState) {
    let session      = initSession;
    let currentIndex = initSession.currentIndex;

    let allSenses: Sense[];
    let allWords:  Word[];
    try {
      [allSenses, allWords] = await Promise.all([getAllSenses(), getAllWords()]);
    } catch (e) {
      console.error(e);
      showToast('데이터 로드 실패: ' + String(e), 'error');
      go('home');
      return;
    }
    const ctx: ModeContext = { allSenses, allWords, today };

    // ── advance ───────────────────────────────────────────────────────────────
    function advance(result: RunResult) {
      runResults.push(result);
      currentIndex++;
      const updated: SessionState = { ...session, currentIndex };
      session = updated;
      saveSession(updated);

      if (currentIndex >= session.queue.length) {
        clearSession();
        showSummary(session);
      } else {
        showQuestion().catch(e => {
          console.error(e);
          showToast('오류: ' + String(e), 'error');
          go('home');
        });
      }
    }

    // ── quit dialog ───────────────────────────────────────────────────────────
    function showQuitDialog() {
      const backdrop = document.createElement('div');
      backdrop.className = 'dialog-backdrop';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      backdrop.innerHTML = `
        <div class="dialog-box">
          <div class="dialog-title">복습을 그만두시겠습니까?</div>
          <div class="dialog-body">평가하지 않은 항목은 기록되지 않습니다.</div>
          <div class="dialog-actions">
            <button class="btn btn-ghost" id="dlg-cancel">계속하기</button>
            <button class="btn btn-danger" id="dlg-ok">그만두기</button>
          </div>
        </div>
      `;
      container.appendChild(backdrop);
      backdrop.querySelector('#dlg-cancel')?.addEventListener('click', () => backdrop.remove());
      backdrop.querySelector('#dlg-ok')?.addEventListener('click', () => {
        backdrop.remove();
        clearSession();
        go('home');
      });
      (backdrop.querySelector('#dlg-ok') as HTMLElement)?.focus();
    }

    // ── question load ─────────────────────────────────────────────────────────
    async function showQuestion() {
      const item = session.queue[currentIndex];
      if (!item) { clearSession(); showSummary(session); return; }

      const sense = await getSenseById(item.senseId);
      const word  = sense ? await getWordById(sense.wordId) : undefined;

      if (!sense || !word) {
        // sense가 삭제된 경우 → 건너뜀
        currentIndex++;
        const updated: SessionState = { ...session, currentIndex };
        session = updated;
        saveSession(updated);
        if (currentIndex >= session.queue.length) {
          clearSession(); showSummary(session);
        } else {
          await showQuestion();
        }
        return;
      }

      const question = buildQuestion(sense, word, item.mode, ctx);
      renderQuestion(currentIndex, question, sense, word);
    }

    // ── render question ───────────────────────────────────────────────────────
    function renderQuestion(
      idx:      number,
      question: Question,
      sense:    Sense,
      word:     Word,
    ) {
      const policy = EXPOSURE_POLICY[question.mode];
      const total  = session.queue.length;
      const isMcq  = question.mode === 'word-to-meaning-mcq';
      const isTts  = question.mode === 'tts-dictation';
      const pct    = Math.round((idx / total) * 100);

      const vis  = (level: string) => level !== 'immediate' ? 'hidden' : '';
      const pron = sense.pronunciation ?? word.pronunciation;

      // sentence (cloze text or raw sentence)
      let sentenceHtml = '';
      if (policy.sentence !== 'hidden') {
        const text = question.clozeText ?? question.sentence;
        sentenceHtml = `<p id="el-sentence" class="review-sentence ${vis(policy.sentence)}">${esc(text)}</p>`;
      }

      // cloze-with-meaning: 번역에 뜻 강조 표시 (sentenceTranslation = 'immediate')
      const showHighlightedTrans = question.mode === 'cloze-with-meaning'
        && !!question.sentenceTranslation && !!sense.meaning
        && policy.sentenceTranslation === 'immediate';

      // hint / on-reveal translation (다른 모드)
      const hasHint      = !!(question.sentenceTranslation && policy.sentenceTranslation === 'hint');
      const hasRevTrans  = !!(question.sentenceTranslation && policy.sentenceTranslation === 'on-reveal');
      const hintHtml = showHighlightedTrans
        ? `<p class="review-trans-highlight">${highlightMeaningInTrans(question.sentenceTranslation!, sense.meaning!)}</p>`
        : hasHint
          ? `<button class="btn-hint" id="btn-hint">힌트 보기</button>
             <p id="el-trans" class="review-hint-text hidden">${esc(question.sentenceTranslation!)}</p>`
          : hasRevTrans
            ? `<p id="el-trans" class="review-hint-text hidden">${esc(question.sentenceTranslation!)}</p>`
            : '';

      // MCQ options
      const mcqHtml = isMcq && question.mcqOptions ? `
        <div class="mcq-options" id="mcq-options">
          ${question.mcqOptions.map(opt =>
            `<button class="mcq-option" data-meaning="${esc(opt)}">${esc(opt)}</button>`
          ).join('')}
        </div>
      ` : '';

      // text input (all non-MCQ modes)
      const textHtml = !isMcq ? `
        <div class="review-input-row" id="input-row">
          <input type="text" class="form-input" id="answer-input"
            placeholder="${isTts ? '들은 단어를 입력하세요' : '단어를 입력하세요'}"
            autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" />
          <button class="btn btn-primary" id="btn-submit">확인</button>
        </div>
      ` : '';

      // TTS replay button
      const ttsHtml = isTts
        ? `<button class="btn btn-ghost btn-sm" id="btn-tts" style="margin-bottom:14px">🔊 다시 듣기</button>`
        : '';

      // rating buttons with SRS preview
      const ratingHtml = RATINGS.map((r, i) => {
        const { interval } = srsNext(sense.interval, r, today);
        const lbl = interval === 0 ? '오늘' : interval === 1 ? '내일' : `${interval}일 뒤`;
        return `<button class="btn-rating r-${r}" data-rating="${r}">
          ${RATING_LABELS[r]}
          <small>(${i + 1}) ${lbl}</small>
        </button>`;
      }).join('');

      container.innerHTML = `
        <div class="screen-header">
          <span style="flex:1;font-size:0.875rem;color:var(--text-muted)">${idx + 1} / ${total}</span>
          <button class="btn btn-ghost btn-sm" id="btn-quit">그만두기</button>
        </div>
        <div class="review-progress-track" style="margin-bottom:16px">
          <div class="review-progress-fill" style="width:${pct}%"></div>
        </div>
        <div class="mode-badge">${esc(MODE_LABELS[question.mode])}</div>

        <div class="card" style="margin-bottom:14px">
          ${policy.word !== 'hidden'
            ? `<p id="el-word" class="review-word ${vis(policy.word)}">${esc(word.word)}</p>`
            : ''}
          ${policy.pronunciation !== 'hidden' && pron
            ? `<p id="el-pron" class="review-pron ${vis(policy.pronunciation)}">${esc(pron)}</p>`
            : ''}
          ${sense.pos && policy.pos !== 'hidden'
            ? `<span id="el-pos" class="sense-pos ${vis(policy.pos)}" style="margin-bottom:6px;display:inline-block">${esc(POS_KO[sense.pos] ?? sense.pos)}</span>`
            : ''}
          ${sense.meaning && policy.meaning !== 'hidden' && !isMcq && !showHighlightedTrans
            ? `<p id="el-meaning" class="review-pos-meaning ${vis(policy.meaning)}">${esc(sense.meaning)}</p>`
            : ''}
          ${sentenceHtml}
          ${ttsHtml}
          ${hintHtml}
        </div>

        ${mcqHtml}
        ${textHtml}

        <div id="result-area" class="hidden" style="margin:12px 0">
          <div id="result-feedback" class="review-result"></div>
          <p id="result-answer" style="font-size:0.9rem;color:var(--text-muted);margin-bottom:6px"></p>
        </div>

        <div class="rating-buttons hidden" id="rating-buttons">${ratingHtml}</div>
        <p class="shortcut-hint hidden" id="shortcut-hint">1 모름 · 2 어려움 · 3 알았음 · 4 쉬움 · Esc 그만두기</p>
      `;

      // TTS auto-play
      if (isTts && question.sentence) {
        speak(question.sentence);
        container.querySelector('#btn-tts')?.addEventListener('click', () => speak(question.sentence));
      }

      container.querySelector('#btn-quit')?.addEventListener('click', () => showQuitDialog());

      if (hasHint) {
        container.querySelector('#btn-hint')?.addEventListener('click', () => {
          container.querySelector('#el-trans')?.classList.remove('hidden');
          container.querySelector('#btn-hint')?.classList.add('hidden');
        });
      }

      // ── grading ─────────────────────────────────────────────────────────────
      let graded = false;

      function doGrade(isCorrect: boolean) {
        if (graded) return;
        graded = true;
        revealAnswer(isCorrect);
      }

      function submitText() {
        const input = container.querySelector<HTMLInputElement>('#answer-input')!;
        const ok    = gradeQuestion(question, { type: 'text', value: input.value });
        input.disabled = true;
        const submitBtn = container.querySelector<HTMLButtonElement>('#btn-submit');
        if (submitBtn) submitBtn.disabled = true;
        doGrade(ok);
      }

      if (!isMcq) {
        container.querySelector<HTMLInputElement>('#answer-input')?.focus();
        container.querySelector('#btn-submit')?.addEventListener('click', submitText);
      }

      if (isMcq && question.mcqOptions) {
        container.querySelectorAll<HTMLButtonElement>('.mcq-option').forEach(btn => {
          btn.addEventListener('click', () => {
            if (graded) return;
            const chosen  = btn.dataset['meaning'] ?? '';
            const ok      = gradeQuestion(question, { type: 'mcq', selectedMeaning: chosen });
            btn.classList.add(ok ? 'is-correct' : 'is-wrong');
            if (!ok) {
              container.querySelectorAll<HTMLButtonElement>('.mcq-option').forEach(b => {
                if (b.dataset['meaning'] === question.expectedAnswer) b.classList.add('show-correct');
              });
            }
            container.querySelectorAll<HTMLButtonElement>('.mcq-option').forEach(b => { b.disabled = true; });
            doGrade(ok);
          });
        });
      }

      // phase-1 keyboard: Enter submit (text), H hint, Escape quit
      attachKey((e: KeyboardEvent) => {
        if (e.key === 'Escape') { e.preventDefault(); showQuitDialog(); return; }
        if (e.key === 'h' || e.key === 'H') {
          const active = document.activeElement as HTMLElement;
          if (active?.tagName === 'INPUT' || active?.tagName === 'TEXTAREA') return;
          e.preventDefault();
          const hintBtn = container.querySelector<HTMLButtonElement>('#btn-hint');
          if (hintBtn && !hintBtn.classList.contains('hidden')) hintBtn.click();
          return;
        }
        if (!isMcq && e.key === 'Enter') {
          const el = document.activeElement as HTMLElement;
          if (el?.tagName === 'INPUT') { e.preventDefault(); submitText(); }
        }
      });

      // ── reveal answer ────────────────────────────────────────────────────────
      function revealAnswer(isCorrect: boolean) {
        const resultArea = container.querySelector<HTMLElement>('#result-area')!;
        const feedbackEl = container.querySelector<HTMLElement>('#result-feedback')!;
        const answerEl   = container.querySelector<HTMLElement>('#result-answer')!;

        feedbackEl.textContent = isCorrect ? '✓ 정답' : '✗ 오답';
        feedbackEl.className   = `review-result ${isCorrect ? 'correct' : 'incorrect'}`;
        answerEl.textContent   = `정답: ${question.expectedAnswer}`;
        resultArea.classList.remove('hidden');

        // reveal on-reveal elements
        if (policy.word === 'on-reveal')         container.querySelector('#el-word')?.classList.remove('hidden');
        if (policy.pronunciation === 'on-reveal') container.querySelector('#el-pron')?.classList.remove('hidden');
        if (policy.pos === 'on-reveal')           container.querySelector('#el-pos')?.classList.remove('hidden');
        if (policy.meaning === 'on-reveal')       container.querySelector('#el-meaning')?.classList.remove('hidden');
        if (policy.sentence === 'on-reveal')      container.querySelector('#el-sentence')?.classList.remove('hidden');
        if (policy.sentenceTranslation === 'hint' || policy.sentenceTranslation === 'on-reveal') {
          container.querySelector('#el-trans')?.classList.remove('hidden');
          container.querySelector('#btn-hint')?.classList.add('hidden');
        }

        const ratingEl = container.querySelector<HTMLElement>('#rating-buttons')!;
        ratingEl.classList.remove('hidden');
        container.querySelector('#shortcut-hint')?.classList.remove('hidden');
        (ratingEl.querySelector('[data-rating="good"]') as HTMLElement)?.focus();

        let rated = false;

        function handleRating(rating: Rating) {
          if (rated) return;
          rated = true;
          detachKey();
          ratingEl.querySelectorAll<HTMLButtonElement>('[data-rating]').forEach(b => { b.disabled = true; });

          const { interval, due } = srsNext(sense.interval, rating, today);
          recordReviewResult({
            senseId:    sense.id,
            interval,
            due,
            rating,
            isCorrect,
            mode:       question.mode,
            reviewedAt: new Date().toISOString(),
          }).catch(e => {
            console.error(e);
            showToast('기록 실패: ' + String(e), 'error');
          });

          advance({ senseId: sense.id, mode: question.mode, rating, isCorrect });
        }

        ratingEl.querySelectorAll<HTMLButtonElement>('[data-rating]').forEach(btn => {
          btn.addEventListener('click', () => handleRating(btn.dataset['rating'] as Rating));
        });

        // phase-2 keyboard: 1-4 rating, Escape quit
        attachKey((e: KeyboardEvent) => {
          const el = document.activeElement as HTMLElement;
          if (el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA') return;
          if (e.key === 'Escape') { e.preventDefault(); showQuitDialog(); return; }
          const r = RATING_KEYS[e.key];
          if (r) { e.preventDefault(); handleRating(r); }
        });
      }
    }

    await showQuestion();
  }

  // ── 요약 화면 ──────────────────────────────────────────────────────────────
  function showSummary(session: SessionState) {
    detachKey();

    const total   = runResults.length;
    const correct = runResults.filter(r => r.isCorrect).length;
    const pct     = total > 0 ? Math.round((correct / total) * 100) : 0;

    const rCounts: Record<Rating, number> = { wrong: 0, hard: 0, good: 0, easy: 0 };
    const mCounts = new Map<ModeId, number>();
    for (const r of runResults) {
      rCounts[r.rating]++;
      mCounts.set(r.mode, (mCounts.get(r.mode) ?? 0) + 1);
    }

    const modeRows = session.selectedMode === 'MIX'
      ? [...mCounts.entries()]
          .map(([m, c]) => `<div>${esc(MODE_LABELS[m])}: ${c}개</div>`)
          .join('')
      : '';

    container.innerHTML = `
      <div class="screen-header">
        <h1 class="screen-title">복습 완료</h1>
      </div>

      <div class="summary-grid">
        <div class="summary-cell">
          <div class="summary-num">${total}</div>
          <div class="summary-lbl">복습 수</div>
        </div>
        <div class="summary-cell">
          <div class="summary-num">${correct}</div>
          <div class="summary-lbl">정답</div>
        </div>
        <div class="summary-cell">
          <div class="summary-num">${pct}%</div>
          <div class="summary-lbl">정답률</div>
        </div>
      </div>

      <div class="card" style="font-size:0.875rem">
        <span style="color:var(--error)">모름: ${rCounts.wrong}</span> ·
        <span style="color:#f97316">어려움: ${rCounts.hard}</span> ·
        <span style="color:var(--success)">알았음: ${rCounts.good}</span> ·
        <span style="color:var(--accent)">쉬움: ${rCounts.easy}</span>
        ${modeRows ? `<div style="margin-top:10px;color:var(--text-muted)">${modeRows}</div>` : ''}
      </div>

      <div class="form-actions">
        <button class="btn btn-ghost" id="btn-again">다시 복습</button>
        <button class="btn btn-primary" id="btn-home">홈으로</button>
      </div>
    `;

    container.querySelector('#btn-home')?.addEventListener('click',  () => go('home'));
    container.querySelector('#btn-again')?.addEventListener('click', () => { clearSession(); showModeSelect(); });
  }
}
