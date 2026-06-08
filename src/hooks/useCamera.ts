import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isValidVideoDevice, sanitizeCameraDeviceId } from "../security/validation";

export type CameraStatus = "idle" | "requesting" | "ready" | "denied" | "error";

export const useCamera = (enabled: boolean) => {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      return;
    }

    const nextDevices = (await navigator.mediaDevices.enumerateDevices()).filter(isValidVideoDevice);
    setDevices(nextDevices);
  }, []);

  const startCamera = useCallback(
    async (deviceId?: string | null) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("error");
        setError("Camera access is not supported in this browser.");
        return;
      }

      const sanitizedDeviceId = sanitizeCameraDeviceId(deviceId);

      setStatus("requesting");
      setError(null);
      stopCamera();

      try {
        const constraints: MediaStreamConstraints = {
          audio: false,
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30, max: 60 },
            ...(sanitizedDeviceId
              ? { deviceId: { exact: sanitizedDeviceId } }
              : { facingMode: { ideal: "user" } }),
          },
        };
        const nextStream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = nextStream;
        setStream(nextStream);
        setSelectedDeviceId(sanitizedDeviceId ?? sanitizeCameraDeviceId(nextStream.getVideoTracks()[0]?.getSettings().deviceId) ?? null);
        setStatus("ready");
        await refreshDevices();
      } catch (caught) {
        const cameraError = caught instanceof Error ? caught : new Error("Unable to start camera.");
        setStatus(cameraError.name === "NotAllowedError" ? "denied" : "error");
        setError(cameraError.message);
      }
    },
    [refreshDevices, stopCamera],
  );

  const switchCamera = useCallback(async () => {
    if (devices.length < 2) {
      await startCamera(null);
      return;
    }

    const currentIndex = devices.findIndex((device) => device.deviceId === selectedDeviceId);
    const nextDevice = devices[(currentIndex + 1 + devices.length) % devices.length] ?? devices[0];
    await startCamera(nextDevice.deviceId);
  }, [devices, selectedDeviceId, startCamera]);

  useEffect(() => {
    if (!enabled) {
      stopCamera();
      setStatus("idle");
      return;
    }

    void startCamera(null);

    return () => {
      stopCamera();
    };
  }, [enabled, startCamera, stopCamera]);

  useEffect(() => {
    navigator.mediaDevices?.addEventListener?.("devicechange", refreshDevices);
    return () => {
      navigator.mediaDevices?.removeEventListener?.("devicechange", refreshDevices);
    };
  }, [refreshDevices]);

  return useMemo(
    () => ({
      stream,
      devices,
      selectedDeviceId,
      status,
      error,
      startCamera,
      stopCamera,
      switchCamera,
      hasMultipleCameras: devices.length > 1,
    }),
    [devices, error, selectedDeviceId, startCamera, status, stopCamera, stream, switchCamera],
  );
};
