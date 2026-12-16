import { app, BrowserWindow, dialog, ipcMain, Menu, shell, type OpenDialogOptions } from "electron";
import * as path from "path";
import * as fs from "fs";
import { createServer } from "net";
import { spawn, ChildProcess } from "child_process";
import { randomBytes } from "crypto";
import log from "electron-log";
import {
  CommissioningConfig,
  installCommissioningFile,
  loadCommissioningFile,
} from "./commissioning";

// ── logging ───────────────────────────────────────────────────────────────
log.transports.file.level = "info";

// ── constants ─────────────────────────────────────────────────────────────
const SIDECAR_PORT = 8765;
const WORKSTATION_ZOOM_FACTOR = 0.85;
const isDev = !app.isPackaged;
// Keep integration-test data separate from an operator's normal desktop data.
if (isDev && process.env.PETC_DEV_USER_DATA_DIR) {
  app.setPath("userData", path.resolve(process.env.PETC_DEV_USER_DATA_DIR));
}

// electron-updater is only loaded in packaged builds. Loading it during
// `electron .` dev runs trips an internal `app.getVersion()` call before
// the `app` module is fully initialised, which crashes the main process.
let autoUpdater: typeof import("electron-updater").autoUpdater | null = null;
if (!isDev) {
  autoUpdater = require("electron-updater").autoUpdater;
  if (autoUpdater) autoUpdater.logger = log;
}

// ── sidecar lifecycle ─────────────────────────────────────────────────────
let sidecarProcess: ChildProcess | null = null;
let sidecarPort = SIDECAR_PORT;
let commissioningConfig: CommissioningConfig | null = null;
let commissioningFilePath: string | null = null;
// Capability shared only with the context-isolated PETC renderer and its
// localhost sidecar. It prevents arbitrary local web pages from replacing a
// workstation credential through the commissioning endpoints.
const commissioningToken = randomBytes(32).toString("hex");

function applicationIcon(): string {
  if (isDev) {
    return path.join(__dirname, "..", "..", "..", "SoftwareIcon", "PETC.png");
  }
  return path.join(process.resourcesPath, "PETC.ico");
}

function sidecarBinary(): string {
  if (isDev) {
    // In dev: prefer the local venv created for sidecar dependencies.
    const desktopRoot = path.join(__dirname, "..", "..");
    const venvPython = process.platform === "win32"
      ? path.join(desktopRoot, ".venv", "Scripts", "python.exe")
      : path.join(desktopRoot, ".venv", "bin", "python");
    return fs.existsSync(venvPython) ? venvPython : (process.platform === "win32" ? "python" : "python3");
  }
  // In production the FileSet copies the contents of sidecar/dist/petc into
  // resources/petc-sidecar/, so the frozen executable is directly beneath it.
  const exe = process.platform === "win32" ? "petc.exe" : "petc";
  return path.join(process.resourcesPath, "petc-sidecar", exe);
}

function sidecarArgs(): string[] {
  if (isDev) {
    return ["-m", "petc.service"];
  }
  return [];
}

async function allocateSidecarPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const reservation = createServer();
    reservation.once("error", reject);
    reservation.listen(0, "127.0.0.1", () => {
      const address = reservation.address();
      const port = typeof address === "object" && address ? address.port : SIDECAR_PORT;
      reservation.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

function spawnSidecar(): void {
  const bin = sidecarBinary();
  const args = sidecarArgs();
  const cwd = isDev
    ? path.join(__dirname, "..", "..", "sidecar")
    : path.join(process.resourcesPath, "petc-sidecar");

  log.info(`Spawning sidecar on port ${sidecarPort}: ${bin} ${args.join(" ")} (cwd: ${cwd})`);

  sidecarProcess = spawn(bin, args, {
    cwd,
    env: {
      ...process.env,
      PETC_PORT: String(sidecarPort),
      PETC_DATA_DIR: app.getPath("userData"),
      PETC_COMMISSIONING_TOKEN: commissioningToken,
      ...(commissioningConfig ? commissioningEnvironment(commissioningConfig) : {}),
      ...(commissioningFilePath
        ? isDev
          ? { PETC_CONFIG_PATH: commissioningFilePath }
          : { PETC_PACKAGED_CONFIG_PATH: commissioningFilePath }
        : {}),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  sidecarProcess.stdout?.on("data", (d) => log.info("[sidecar]", d.toString().trim()));
  sidecarProcess.stderr?.on("data", (d) => log.warn("[sidecar]", d.toString().trim()));

  sidecarProcess.on("exit", (code, signal) => {
    log.warn(`Sidecar exited code=${code} signal=${signal}`);
    sidecarProcess = null;
    // Restart unless app is quitting
    if (!(app as any).isQuitting) {
      setTimeout(spawnSidecar, 2000);
    }
  });
}

function commissioningEnvironment(config: CommissioningConfig): NodeJS.ProcessEnv {
  return {
    PETC_PROFILE: config.profile,
    ...(config.analyzer ? { PETC_ANALYZER: config.analyzer } : {}),
    ...(config.analyzerPort ? { PETC_ANALYZER_PORT: config.analyzerPort } : {}),
    ...(config.analyzerBaud ? { PETC_ANALYZER_BAUD: config.analyzerBaud } : {}),
    ...(config.camera ? { PETC_CAMERA: config.camera } : {}),
    ...(config.printer ? { PETC_PRINTER: config.printer } : {}),
    ...(config.printerPort ? { PETC_PRINTER_PORT: config.printerPort } : {}),
    ...(config.printerBaud ? { PETC_PRINTER_BAUD: config.printerBaud } : {}),
    ...(config.govMock ? { PETC_GOV_MOCK: config.govMock } : {}),
    ...(config.enforceHardware ? { PETC_ENFORCE_HARDWARE: config.enforceHardware } : {}),
  };
}

async function chooseAndInstallCommissioningFile(): Promise<CommissioningConfig | null> {
  const options: OpenDialogOptions = {
    title: "Select PETC commissioning file",
    properties: ["openFile"],
    filters: [{ name: "PETC properties", extensions: ["properties"] }],
  };
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options);
  if (result.canceled || result.filePaths.length === 0) return null;
  const installedPath = path.join(app.getPath("userData"), "petc.properties");
  const config = installCommissioningFile(result.filePaths[0], app.getPath("userData"), app.isPackaged);
  commissioningFilePath = installedPath;
  return config;
}

type ImportedHardwareUnlockKey = {
  unlockKey: string;
  expiresAt?: string;
  laneId?: string;
  laneNumber?: number;
};

async function chooseHardwareUnlockKeyFile(): Promise<ImportedHardwareUnlockKey | null> {
  const options: OpenDialogOptions = {
    title: "Select DIGIFLASH hardware unlock key file",
    properties: ["openFile"],
    filters: [{ name: "DIGIFLASH unlock key", extensions: ["digiflash-unlock.json"] }, { name: "JSON files", extensions: ["json"] }],
  };
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options);
  if (result.canceled || result.filePaths.length === 0) return null;

  const contents = await fs.promises.readFile(result.filePaths[0], "utf8");
  if (Buffer.byteLength(contents, "utf8") > 8 * 1024) {
    throw new Error("The unlock-key file is too large.");
  }
  const parsed: unknown = JSON.parse(contents);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("The selected file is not a DIGIFLASH hardware unlock key.");
  }
  const file = parsed as Record<string, unknown>;
  const unlockKey = typeof file.unlockKey === "string" ? file.unlockKey.trim() : "";
  if (
    file.format !== "DIGIFLASH_HARDWARE_UNLOCK_KEY"
    || file.version !== 1
    || !/^PETC-UNLOCK-[A-Za-z0-9_-]{20,}$/.test(unlockKey)
  ) {
    throw new Error("The selected file is not a valid DIGIFLASH hardware unlock key.");
  }
  return {
    unlockKey,
    expiresAt: typeof file.expiresAt === "string" ? file.expiresAt : undefined,
    laneId: typeof file.laneId === "string" ? file.laneId : undefined,
    laneNumber: typeof file.laneNumber === "number" ? file.laneNumber : undefined,
  };
}

async function loadOrCommission(): Promise<CommissioningConfig | null> {
  const configuredPath = process.env.PETC_CONFIG_FILE;
  const installedPath = path.join(app.getPath("userData"), "petc.properties");
  const installerPath = app.isPackaged && process.platform === "win32"
    ? path.join(path.dirname(app.getPath("exe")), "petc.properties")
    : "";
  const devPath = path.join(__dirname, "..", "..", "petc.properties");
  const candidate = configuredPath
    || (fs.existsSync(installedPath) ? installedPath : "")
    || (installerPath && fs.existsSync(installerPath) ? installerPath : "")
    || (!app.isPackaged && fs.existsSync(devPath) ? devPath : "");

  if (candidate) {
    commissioningFilePath = path.resolve(candidate);
    return loadCommissioningFile(candidate, app.isPackaged);
  }
  if (!app.isPackaged) return null;

  await dialog.showMessageBox({
    type: "info",
    title: "Commission DIGIFLASH",
    message: "A commissioning file is required",
    detail: "Download the center-specific petc.properties file from the PETC portal, then select it in the next window.",
  });
  return chooseAndInstallCommissioningFile();
}

function killSidecar(): void {
  if (sidecarProcess) {
    sidecarProcess.kill();
    sidecarProcess = null;
  }
}

// ── window ─────────────────────────────────────────────────────────────────
let mainWindow: BrowserWindow | null = null;
// The Windows print chooser belongs above the kiosk window.  The renderer
// enables this only while a CEC PDF preview is open, then restores kiosk focus
// as soon as the preview is closed.
let nativeDialogMode = false;

function setNativeDialogMode(active: boolean): void {
  nativeDialogMode = active;
  if (!mainWindow || !isKioskMode()) return;
  if (active) {
    mainWindow.setAlwaysOnTop(false);
    return;
  }
  mainWindow.setAlwaysOnTop(true, "screen-saver");
  mainWindow.webContents.setZoomFactor(WORKSTATION_ZOOM_FACTOR);
  mainWindow.focus();
}

function isKioskMode(): boolean {
  if (!app.isPackaged || !commissioningConfig) return false;
  const configured = commissioningConfig.desktopKiosk?.trim().toLowerCase();
  if (configured === "true") return true;
  if (configured === "false") return false;
  // Retain the safe default for older production commissioning files.
  return commissioningConfig.profile === "production";
}

function createWindow(): void {
  const kiosk = isKioskMode();
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 640,
    icon: applicationIcon(),
    fullscreen: kiosk,
    kiosk,
    autoHideMenuBar: kiosk,
    minimizable: !kiosk,
    maximizable: !kiosk,
    closable: !kiosk,
    title: "PETC — Emission Testing",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Fits the dense workstation interface while keeping normal browser
      // zoom keyboard controls available for accessibility.
      zoomFactor: WORKSTATION_ZOOM_FACTOR,
    },
  });

  if (isDev) {
    mainWindow.loadURL("http://localhost:5173");
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(app.getAppPath(), "electron", "renderer", "index.html"));
  }

  // Keep the original BrowserWindow scale. Chromium visual-zoom limits change
  // startup rendering on some workstation graphics stacks, so only suppress
  // keyboard zoom shortcuts. Do not suppress the Windows/Meta key by itself.
  mainWindow.webContents.on("before-input-event", (event, input) => {
    const key = input.key.toLowerCase();
    const isZoomKey = key === "+" || key === "=" || key === "-" || key === "_" || key === "0";
    if ((input.control || input.meta) && isZoomKey) event.preventDefault();
  });

  if (kiosk) {
    Menu.setApplicationMenu(null);
    // Keep the testing station above ordinary application windows. Windows
    // still owns Alt+Tab and Task Manager, so those controls must be locked by
    // Assigned Access/Shell Launcher on the workstation image.
    mainWindow.setAlwaysOnTop(true, "screen-saver");
    mainWindow.webContents.on("before-input-event", (event, input) => {
      const key = input.key.toLowerCase();
      const developerShortcut = input.control && input.shift && key === "i";
      const reloadShortcut = (input.control && key === "r") || key === "f5";
      const fullscreenShortcut = key === "f11";
      if (developerShortcut || reloadShortcut || fullscreenShortcut) event.preventDefault();
    });
    mainWindow.on("close", (event) => {
      if (!(app as any).isQuitting) {
        event.preventDefault();
        mainWindow?.focus();
      }
    });
    // Electron cannot register Alt+Tab (Windows reserves it), but a kiosk
    // window should immediately reclaim focus after the operator switches away.
    mainWindow.on("blur", () => {
      setTimeout(() => {
        if (mainWindow && !mainWindow.isFocused() && !nativeDialogMode && !(app as any).isQuitting) {
          mainWindow.focus();
        }
      }, 150);
    });
    mainWindow.on("leave-full-screen", () => mainWindow?.setFullScreen(true));
    mainWindow.on("restore", () => {
      mainWindow?.setFullScreen(true);
      mainWindow?.focus();
    });
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

// ── IPC handlers ───────────────────────────────────────────────────────────

/** Renderer asks for the sidecar base URL */
ipcMain.handle("sidecar:url", () => `http://127.0.0.1:${sidecarPort}`);

/** Renderer asks for the app data directory (for DB file path display) */
ipcMain.handle("app:userData", () => app.getPath("userData"));
ipcMain.handle("commissioning:token", () => commissioningToken);
ipcMain.handle("window:native-dialog-mode", (_event, active: boolean) => {
  setNativeDialogMode(active === true);
});

/** Controlled workstation power actions for an installed PETC kiosk. */
ipcMain.handle("system:power", (_event, action: "restart" | "shutdown") => {
  if (process.platform !== "win32" || !isKioskMode()) {
    throw new Error("Workstation power controls are available only in the installed PETC kiosk.");
  }
  if (action !== "restart" && action !== "shutdown") {
    throw new Error("Unsupported workstation power action.");
  }
  const args = action === "restart"
    ? ["/r", "/t", "5", "/c", "DIGIFLASH requested a restart"]
    : ["/s", "/t", "5", "/c", "DIGIFLASH requested shutdown"];
  const shutdown = spawn("shutdown.exe", args, { detached: true, stdio: "ignore" });
  shutdown.unref();
  return { scheduled: true };
});

/** Renderer asks to open a file in the OS file manager */
ipcMain.handle("shell:openPath", (_e, filePath: string) => shell.openPath(filePath));

/** Renderer reports a fatal error it cannot recover from */
ipcMain.on("renderer:fatal", (_e, msg: string) => {
  log.error("Renderer fatal:", msg);
});

/** Replace the center commissioning file and restart with the new identity. */
ipcMain.handle("commissioning:import", async () => {
  try {
    const imported = await chooseAndInstallCommissioningFile();
    if (!imported) return { imported: false, message: "Import cancelled." };
    setTimeout(() => {
      app.relaunch();
      app.exit(0);
    }, 250);
    return { imported: true, message: "Commissioning updated. Restarting…" };
  } catch (error) {
    log.error("Commissioning import failed", error);
    return {
      imported: false,
      message: error instanceof Error ? error.message : String(error),
    };
  }
});

/** Import a portal-generated one-time unlock key without writing it to disk. */
ipcMain.handle("hardware-lock:import-key", async () => {
  try {
    const key = await chooseHardwareUnlockKeyFile();
    return key ? { imported: true, ...key } : { imported: false, message: "Import cancelled." };
  } catch (error) {
    log.warn("Hardware unlock-key import failed", error);
    return { imported: false, message: error instanceof Error ? error.message : String(error) };
  } finally {
    // Native dialogs can return focus with a browser visual zoom adjustment on
    // some Windows touch/display drivers. Restore the fixed workstation scale.
    mainWindow?.webContents.setZoomFactor(WORKSTATION_ZOOM_FACTOR);
    mainWindow?.focus();
  }
});

// ── auto-updater ───────────────────────────────────────────────────────────
function setupAutoUpdater(): void {
  if (!autoUpdater) return; // disabled in dev
  if (!commissioningConfig?.updateUrl) {
    log.warn("Automatic updates disabled: no update URL is configured");
    return;
  }
  autoUpdater.setFeedURL({ provider: "generic", url: commissioningConfig.updateUrl });
  autoUpdater.checkForUpdatesAndNotify();

  autoUpdater.on("update-available", () => {
    mainWindow?.webContents.send("update:available");
  });
  autoUpdater.on("update-downloaded", () => {
    mainWindow?.webContents.send("update:ready");
  });

  // Renderer can trigger install-and-relaunch
  ipcMain.on("update:install", () => autoUpdater!.quitAndInstall());
}

// ── app lifecycle ──────────────────────────────────────────────────────────
app.whenReady().then(async () => {
  try {
    commissioningConfig = await loadOrCommission();
  } catch (error) {
    log.error("Invalid commissioning configuration", error);
    await dialog.showMessageBox({
      type: "error",
      title: "PETC commissioning error",
      message: error instanceof Error ? error.message : String(error),
      detail: "Replace the commissioning file or set PETC_CONFIG_FILE to a valid file, then restart the application.",
    });
    app.quit();
    return;
  }

  if (app.isPackaged && !commissioningConfig) {
    app.quit();
    return;
  }

  sidecarPort = await allocateSidecarPort();
  spawnSidecar();
  createWindow();

  if (!isDev) {
    setupAutoUpdater();
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("before-quit", () => {
  (app as any).isQuitting = true;
  killSidecar();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
