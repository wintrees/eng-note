/**
 * 출처 선택 위젯 공유 헬퍼.
 * register.ts / edit.ts 양쪽에서 사용한다.
 */
import { getAllSources, createSource } from '../modules/storage';
import type { Source } from '../types/models';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * 출처 `<select>` + 새 출처 입력 `<input>`을 감싼 HTML 문자열을 반환한다.
 * @param currentValue 현재 저장된 source 이름 (undefined = 없음)
 * @param sources      DB에서 불러온 Source 목록
 */
export function renderSourceSelectHtml(sources: Source[], currentValue: string | undefined): string {
  const val = currentValue ?? '';
  const inCatalog = !val || sources.some(s => s.name === val);
  let opts = `<option value="">없음</option>`;
  if (!inCatalog && val) {
    opts += `<option value="${esc(val)}" selected>${esc(val)}</option>`;
  }
  for (const s of sources) {
    opts += `<option value="${esc(s.name)}"${s.name === val ? ' selected' : ''}>${esc(s.name)}</option>`;
  }
  opts += `<option value="__new__">+ 새 출처 추가…</option>`;

  return `
    <div class="source-select-wrap">
      <select class="form-select example-source-select">${opts}</select>
      <input type="text" class="form-input example-source-new hidden"
             placeholder="출처 이름" style="margin-top:4px" />
    </div>
  `;
}

/** select 변경 이벤트를 바인딩한다. container 내 모든 source-select-wrap에 적용. */
export function bindSourceSelects(container: Element): void {
  container.querySelectorAll<HTMLSelectElement>('.example-source-select').forEach(sel => {
    sel.addEventListener('change', () => {
      const wrap = sel.closest<HTMLElement>('.source-select-wrap')!;
      const newInput = wrap.querySelector<HTMLInputElement>('.example-source-new')!;
      const isNew = sel.value === '__new__';
      newInput.classList.toggle('hidden', !isNew);
      if (isNew) newInput.focus();
    });
  });
}

/**
 * 블록(예문 하나)에서 source 값을 읽는다.
 * __new__ 선택 시 새 출처 입력값을 반환.
 */
export function collectSourceValue(block: Element): string | undefined {
  const sel = block.querySelector<HTMLSelectElement>('.example-source-select');
  if (!sel) return undefined;
  if (sel.value === '__new__') {
    return block.querySelector<HTMLInputElement>('.example-source-new')?.value.trim() || undefined;
  }
  return sel.value || undefined;
}

/**
 * 저장 전에 새 출처를 DB에 등록한다.
 * 이미 sources 목록에 있는 이름은 건너뛴다.
 */
export async function ensureNewSources(
  sourceValues: (string | undefined)[],
  existingSources: Source[],
): Promise<void> {
  const existingNames = new Set(existingSources.map(s => s.name));
  for (const name of sourceValues) {
    if (name && !existingNames.has(name)) {
      await createSource(name);
      existingNames.add(name);
    }
  }
}

export { getAllSources };
