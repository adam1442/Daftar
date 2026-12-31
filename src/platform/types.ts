export interface RuntimeInfo {
  portable: boolean;
  dataDir: string;
  version: string;
  webview2Version: string | null;
  osBuild: string | null;
  warning: string | null;
}

/** Platform boundary keeps native APIs out of features and lets web/tests stay dependency-free. */
export interface PlatformService {
  readonly isDesktop: boolean;
  runtimeInfo(): Promise<RuntimeInfo | null>;
  showMainWindow(): Promise<void>;
  minimizeWindow(): Promise<void>;
  toggleMaximizeWindow(): Promise<void>;
  closeWindow(): Promise<void>;
  openDataFolder(): Promise<void>;
  /**
   * Hands a file to the user (download / save). The blob is always passed as
   * `application/octet-stream`, so nothing can execute. A native save dialog (Windows) or
   * share sheet (Android) can be implemented here without touching features.
   */
  saveFile(name: string, blob: Blob): Promise<void>;
  /** Whether a PDF can be opened in the platform's own viewer. */
  readonly canOpenDocuments: boolean;
  openDocument(blob: Blob): Promise<void>;
}
