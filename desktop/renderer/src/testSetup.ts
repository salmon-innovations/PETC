import "@testing-library/jest-dom";

// Stub window.petcBridge so unit tests don't need Electron
window.petcBridge = {
  getSidecarUrl: () => Promise.resolve("http://127.0.0.1:8765"),
  getCommissioningToken: () => Promise.resolve("test-commissioning-token"),
  getUserDataPath: () => Promise.resolve("/tmp/petc-test"),
  openPath: () => Promise.resolve(""),
  importCommissioning: () => Promise.resolve({ imported: false, message: "Import cancelled." }),
  importHardwareUnlockKey: () => Promise.resolve({ imported: false, message: "Import cancelled." }),
  setNativeDialogMode: () => Promise.resolve(),
  requestPower: () => Promise.resolve({ scheduled: true }),
  onUpdateAvailable: () => () => {},
  onUpdateReady: () => () => {},
  installUpdate: () => {},
  reportFatal: () => {},
};
