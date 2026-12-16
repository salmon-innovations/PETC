/** Type declarations for window.petcBridge — consumed by the renderer. */
interface PetcBridge {
  getSidecarUrl(): Promise<string>;
  getCommissioningToken(): Promise<string>;
  getUserDataPath(): Promise<string>;
  openPath(filePath: string): Promise<string>;
  importCommissioning(): Promise<{ imported: boolean; message: string }>;
  importHardwareUnlockKey(): Promise<{ imported: boolean; message?: string; unlockKey?: string; expiresAt?: string; laneId?: string; laneNumber?: number }>;
  setNativeDialogMode(active: boolean): Promise<void>;
  requestPower(action: "restart" | "shutdown"): Promise<{ scheduled: boolean }>;
  onUpdateAvailable(cb: () => void): () => void;
  onUpdateReady(cb: () => void): () => void;
  installUpdate(): void;
  reportFatal(message: string): void;
}

declare global {
  interface Window {
    petcBridge: PetcBridge;
  }
}

export {};
