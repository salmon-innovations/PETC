import { createRef } from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CameraStream, type CameraStreamHandle } from "./CameraStream";

const originalGetContext = HTMLCanvasElement.prototype.getContext;
const originalToBlob = HTMLCanvasElement.prototype.toBlob;
const originalPlay = HTMLVideoElement.prototype.play;
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const originalMediaDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
const originalVideoWidth = Object.getOwnPropertyDescriptor(HTMLVideoElement.prototype, "videoWidth");
const originalVideoHeight = Object.getOwnPropertyDescriptor(HTMLVideoElement.prototype, "videoHeight");

function restore(target: object, name: string, descriptor?: PropertyDescriptor) {
  if (descriptor) Object.defineProperty(target, name, descriptor);
  else Reflect.deleteProperty(target, name);
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  HTMLCanvasElement.prototype.getContext = originalGetContext;
  HTMLCanvasElement.prototype.toBlob = originalToBlob;
  HTMLVideoElement.prototype.play = originalPlay;
  restore(globalThis, "localStorage", originalStorage);
  restore(navigator, "mediaDevices", originalMediaDevices);
  restore(HTMLVideoElement.prototype, "videoWidth", originalVideoWidth);
  restore(HTMLVideoElement.prototype, "videoHeight", originalVideoHeight);
});

it("captures four progressively wider views at 1,500 ms intervals but returns one visible photo", async () => {
  const stored = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => { stored.set(key, value); },
  } });
  const contexts: Array<{ drawImage: ReturnType<typeof vi.fn> }> = [];
  const visibleCaptureDrawCounts: number[] = [];
  HTMLCanvasElement.prototype.getContext = (() => {
    const context = {
      drawImage: vi.fn(), fillRect: vi.fn(), fillText: vi.fn(),
      fillStyle: "", font: "",
    };
    contexts.push(context);
    return context;
  }) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.toBlob = function (callback) {
    if (this.width === 960) visibleCaptureDrawCounts.push(contexts[0].drawImage.mock.calls.length);
    callback(new Blob(["jpeg"], { type: "image/jpeg" }));
  };
  HTMLVideoElement.prototype.play = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1280 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 720 });

  const stream = { active: true, getTracks: () => [{ stop: vi.fn() }] };
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn().mockResolvedValue(stream),
      enumerateDevices: vi.fn().mockResolvedValue([{ kind: "videoinput", deviceId: "camera-1", label: "Camera" }]),
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
    },
  });
  localStorage.setItem("petc.camera.deviceId", "camera-1");
  const ref = createRef<CameraStreamHandle>();
  render(<CameraStream ref={ref} showDevicePicker={false} />);
  await waitFor(() => expect(ref.current).not.toBeNull());
  vi.useFakeTimers();
  const timer = vi.spyOn(globalThis, "setTimeout");
  const capture = ref.current!.captureVerificationSet();
  await vi.runAllTimersAsync();
  const captured = await capture;

  expect(captured?.visible.type).toBe("image/jpeg");
  expect(captured?.composite.type).toBe("image/jpeg");
  expect(visibleCaptureDrawCounts).toEqual([4]);
  expect(contexts[0].drawImage).toHaveBeenCalledTimes(4);
  expect(contexts[1].drawImage).toHaveBeenCalledTimes(4);
  expect(timer.mock.calls.filter((call) => call[1] === 1500)).toHaveLength(3);
  const cropWidths = contexts[0].drawImage.mock.calls.map((call) => call[3] as number);
  expect(cropWidths[0]).toBe(640);
  expect(cropWidths[0]).toBeLessThan(cropWidths[1]);
  expect(cropWidths[1]).toBeLessThan(cropWidths[2]);
  expect(cropWidths[2]).toBeLessThan(cropWidths[3]);
  expect(cropWidths[3]).toBe(1280);
});
