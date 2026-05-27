// sync 슬롯 — 1차는 로컬 파일 어댑터만 (backup.ts가 직접 다운로드 처리)
// 향후 Google Drive 등 어댑터로 교체 가능한 확장 지점

export async function upload(_data: string): Promise<void> {
  // noop: backup.ts의 Blob 다운로드가 실질적 동기화 수단
}

export async function download(): Promise<string | null> {
  // noop: 수동 파일 선택으로 대체
  return null;
}
