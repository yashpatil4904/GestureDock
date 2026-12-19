import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { parsePairingQr, type PairingFromQr } from "./pairingQr";

interface QrScanOverlayProps {
  onResult: (result: PairingFromQr) => void;
  onCancel: () => void;
}

type DetectorLike = {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
};

export function QrScanOverlay({ onResult, onCancel }: QrScanOverlayProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onResultRef = useRef(onResult);
  const [error, setError] = useState("");
  const stoppedRef = useRef(false);

  onResultRef.current = onResult;

  useEffect(() => {
    stoppedRef.current = false;
    let stream: MediaStream | null = null;
    let raf = 0;
    let detector: DetectorLike | null = null;

    async function start() {
      if (!window.isSecureContext && location.hostname !== "localhost") {
        setError("Camera needs HTTPS — use the Amplify link or desktop QR page.");
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Camera API not available in this browser.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
      } catch (err) {
        const name = err instanceof DOMException ? err.name : "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          setError(
            "Camera blocked — allow Camera in Android Settings → Apps → GestureDock → Permissions, then try again.",
          );
        } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
          setError("No camera found on this device.");
        } else {
          setError("Camera permission denied or unavailable.");
        }
        return;
      }

      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play().catch(() => undefined);

      const BD = (window as unknown as { BarcodeDetector?: new (o?: { formats?: string[] }) => DetectorLike })
        .BarcodeDetector;
      if (BD) {
        try {
          detector = new BD({ formats: ["qr_code"] });
        } catch {
          detector = null;
        }
      }

      const tick = async () => {
        if (stoppedRef.current) return;
        const v = videoRef.current;
        const canvas = canvasRef.current;
        if (!v || !canvas || v.readyState < 2) {
          raf = requestAnimationFrame(() => void tick());
          return;
        }

        const w = v.videoWidth;
        const h = v.videoHeight;
        if (w < 8 || h < 8) {
          raf = requestAnimationFrame(() => void tick());
          return;
        }

        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          raf = requestAnimationFrame(() => void tick());
          return;
        }
        ctx.drawImage(v, 0, 0, w, h);

        let text = "";
        if (detector) {
          try {
            const codes = await detector.detect(canvas);
            text = codes[0]?.rawValue?.trim() ?? "";
          } catch {
            // jsqr fallback
          }
        }
        if (!text) {
          const image = ctx.getImageData(0, 0, w, h);
          const code = jsQR(image.data, image.width, image.height, {
            inversionAttempts: "attemptBoth",
          });
          text = code?.data?.trim() ?? "";
        }

        if (text) {
          const parsed = parsePairingQr(text);
          if (parsed && (parsed.code || parsed.ws)) {
            stoppedRef.current = true;
            onResultRef.current(parsed);
            return;
          }
        }

        raf = requestAnimationFrame(() => void tick());
      };

      raf = requestAnimationFrame(() => void tick());
    }

    void start();

    return () => {
      stoppedRef.current = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="qr-overlay" role="dialog" aria-label="Scan pairing QR">
      <div className="qr-sheet">
        <div className="qr-head">
          <h2>Scan desktop QR</h2>
          <button type="button" className="secondary" onClick={onCancel}>
            Close
          </button>
        </div>
        {error ? (
          <p className="warn">{error}</p>
        ) : (
          <p className="hint">Point at the GestureDock QR on your PC.</p>
        )}
        <div className="qr-viewport">
          <video ref={videoRef} playsInline muted autoPlay />
          <div className="qr-frame" aria-hidden />
        </div>
        <canvas ref={canvasRef} className="qr-canvas" />
      </div>
    </div>
  );
}
