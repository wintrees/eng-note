import { navigate } from '../router';
import { showToast } from '../toast';
import { parseAndValidate, createExportFile, applyImport } from '../modules/backup';
import { exportAll } from '../modules/storage';
import type { Snapshot } from '../types/models';

export function mount(container: HTMLElement, _params: Record<string, string>): void {
  container.innerHTML = `
    <div class="screen-header">
      <button class="btn-back" id="btn-back" aria-label="홈으로">←</button>
      <h1 class="screen-title">백업 / 복원</h1>
    </div>

    <div class="card">
      <h2 style="font-size:1rem;font-weight:600;margin-bottom:8px">내보내기 (Export)</h2>
      <p class="text-muted" style="font-size:0.875rem;margin-bottom:12px">
        모든 단어·의미·복습 기록을 JSON 파일로 저장합니다.
      </p>
      <button class="btn btn-primary" id="btn-export">백업 파일 다운로드</button>
    </div>

    <div class="card">
      <h2 style="font-size:1rem;font-weight:600;margin-bottom:8px">가져오기 (Import)</h2>
      <p class="text-muted" style="font-size:0.875rem;margin-bottom:12px">
        백업 파일을 불러오면 현재 데이터가 완전히 교체됩니다.<br>
        가져오기 전 현재 데이터를 자동으로 백업 다운로드합니다.
      </p>
      <input type="file" id="file-input" accept=".json" style="display:none" aria-label="JSON 파일 선택" />
      <button class="btn btn-ghost" id="btn-import-pick">파일 선택…</button>
      <div id="import-status" class="mt-sm text-muted" style="font-size:0.875rem" aria-live="polite"></div>
    </div>
  `;

  container.querySelector('#btn-back')?.addEventListener('click', () => navigate('home'));

  // Export
  container.querySelector('#btn-export')?.addEventListener('click', async () => {
    try {
      const { blob, filename } = await createExportFile();
      downloadBlob(blob, filename);
      showToast('백업 파일이 다운로드되었습니다', 'success');
    } catch (e) {
      console.error(e);
      showToast('내보내기 실패: ' + String(e), 'error');
    }
  });

  // Import — file picker
  const fileInput = container.querySelector<HTMLInputElement>('#file-input')!;
  container.querySelector('#btn-import-pick')?.addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    fileInput.value = '';

    const status = container.querySelector<HTMLElement>('#import-status')!;
    status.textContent = '파일 분석 중…';

    let raw: string;
    try {
      raw = await file.text();
    } catch {
      status.textContent = '파일 읽기 실패';
      return;
    }

    let snapshot: Snapshot;
    try {
      snapshot = parseAndValidate(raw);
    } catch (e) {
      status.textContent = String(e);
      showToast('파일 검증 실패', 'error');
      return;
    }

    status.textContent = `검증 완료 — 단어 ${snapshot.words.length}개, 의미 ${snapshot.senses.length}개`;

    const exportedAt = new Date(snapshot.exportedAt).toLocaleString('ko-KR');
    showConfirmDialog(
      container,
      '가져오기 확인',
      `파일 날짜: ${exportedAt}\n\n현재 데이터가 삭제되고 파일 내용으로 교체됩니다.\n계속하시겠습니까?`,
      async () => {
        try {
          // 현재 DB를 먼저 롤백용으로 다운로드
          const currentData = await exportAll();
          const currentSnap: Snapshot = {
            schemaVersion: 3,
            exportedAt: new Date().toISOString(),
            ...currentData,
          };
          const blob = new Blob([JSON.stringify(currentSnap, null, 2)], { type: 'application/json' });
          const now = new Date();
          const pad = (n: number) => String(n).padStart(2, '0');
          const fname = `vocab-before-import-${now.getFullYear()}${pad(now.getMonth()+1)}${pad(now.getDate())}.json`;
          downloadBlob(blob, fname);

          await applyImport(snapshot);
          showToast('가져오기 완료', 'success');
          navigate('home');
        } catch (e) {
          console.error(e);
          showToast('가져오기 실패: ' + String(e), 'error');
        }
      },
    );
  });
}

// ── 유틸 ─────────────────────────────────────────────────────────────────────

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a   = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function showConfirmDialog(
  container: HTMLElement,
  title: string,
  body: string,
  onConfirm: () => void,
): void {
  const backdrop = document.createElement('div');
  backdrop.className = 'dialog-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.innerHTML = `
    <div class="dialog-box">
      <div class="dialog-title">${esc(title)}</div>
      <div class="dialog-body" style="white-space:pre-wrap">${esc(body)}</div>
      <div class="dialog-actions">
        <button class="btn btn-ghost" id="dlg-cancel">취소</button>
        <button class="btn btn-primary" id="dlg-ok">확인</button>
      </div>
    </div>
  `;
  container.appendChild(backdrop);
  backdrop.querySelector('#dlg-cancel')?.addEventListener('click', () => backdrop.remove());
  backdrop.querySelector('#dlg-ok')?.addEventListener('click', () => { backdrop.remove(); onConfirm(); });
  (backdrop.querySelector('#dlg-ok') as HTMLElement)?.focus();
}
