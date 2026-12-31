type DownloadHandler = (name: string, blob: Blob) => void;

let override: DownloadHandler | null = null;

/** Native platforms without anchor downloads (Android) route every download through this. */
export function setDownloadHandler(handler: DownloadHandler | null): void {
  override = handler;
}

export function downloadBlob(name: string, blob: Blob): void {
  if (override) {
    override(name, blob);
    return;
  }
  anchorDownload(name, blob);
}

export function anchorDownload(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
