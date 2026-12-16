/**
 * Preload script — runs in the renderer's context but with access to Node IPC.
 * Exposes a minimal, typed API surface via contextBridge so the renderer
 * never needs nodeIntegration=true.
 */
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("petcBridge", {
  // ── sidecar ──────────────────────────────────────────────────────────────
  getSidecarUrl: (): Promise<string> => ipcRenderer.invoke("sidecar:url"),
  getCommissioningToken: (): Promise<string> => ipcRenderer.invoke("commissioning:token"),

  // ── app ──────────────────────────────────────────────────────────────────
  getUserDataPath: (): Promise<string> => ipcRenderer.invoke("app:userData"),
  openPath: (filePath: string): Promise<string> =>
    ipcRenderer.invoke("shell:openPath", filePath),

  importCommissioning: (): Promise<{ imported: boolean; message: string }> =>
    ipcRenderer.invoke("commissioning:import"),
  importHardwareUnlockKey: (): Promise<{ imported: boolean; message?: string; unlockKey?: string; expiresAt?: string; laneId?: string; laneNumber?: number }> =>
    ipcRenderer.invoke("hardware-lock:import-key"),
  setNativeDialogMode: (active: boolean): Promise<void> =>
    ipcRenderer.invoke("window:native-dialog-mode", active),
  requestPower: (action: "restart" | "shutdown"): Promise<{ scheduled: boolean }> =>
    ipcRenderer.invoke("system:power", action),

  // ── auto-updater events (renderer listens, main pushes) ──────────────────
  onUpdateAvailable: (cb: () => void) => {
    ipcRenderer.on("update:available", cb);
    return () => ipcRenderer.removeListener("update:available", cb);
  },
  onUpdateReady: (cb: () => void) => {
    ipcRenderer.on("update:ready", cb);
    return () => ipcRenderer.removeListener("update:ready", cb);
  },
  installUpdate: () => ipcRenderer.send("update:install"),

  // ── error reporting ───────────────────────────────────────────────────────
  reportFatal: (message: string) => ipcRenderer.send("renderer:fatal", message),
});
