export interface RuntimeInfo {
  portable: boolean;
  dataDir: string;
  version: string;
  webview2Version: string | null;
  osBuild: string | null;
  warning: string | null;
}

/** `windows` covers every desktop Tauri build (Windows is the only one released). */
export type PlatformKind = 'web' | 'windows' | 'android';

/** Platform boundary keeps native APIs out of features and lets web/tests stay dependency-free. */
export interface PlatformService {
  readonly kind: PlatformKind;
  /** True only for the desktop app: custom titlebar, window controls, data folder. */
  readonly isDesktop: boolean;
  runtimeInfo(): Promise<RuntimeInfo | null>;
  showMainWindow(): Promise<void>;
  minimizeWindow(): Promise<void>;
  toggleMaximizeWindow(): Promise<void>;
  closeWindow(): Promise<void>;
  openDataFolder(): Promise<void>;
  /**
   * Hands a file to the user (download / save). The blob is never given an executable type.
   * Android shows the system "save as" picker; cancelling it is not an error.
   */
  saveFile(name: string, blob: Blob): Promise<void>;
  /** Whether the system share sheet is available for files. */
  readonly canShareFiles: boolean;
  shareFile(name: string, blob: Blob): Promise<void>;
  /** Whether a file can be handed to another app for viewing (Android). */
  readonly canOpenFiles: boolean;
  openFile(name: string, blob: Blob): Promise<void>;
  /** Whether a PDF can be opened in the platform's own viewer. */
  readonly canOpenDocuments: boolean;
  openDocument(blob: Blob): Promise<void>;
  /** Android hardware/gesture back button. Resolves to an unsubscribe function. */
  onBackButton(handler: () => void): Promise<() => void>;
  exitApp(): Promise<void>;
}
