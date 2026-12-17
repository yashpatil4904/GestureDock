import { useEffect, useState } from "react";
import QRCode from "qrcode";
import type { DesktopSnapshot } from "../../shared/types";

interface PairingPanelProps {
  snapshot: DesktopSnapshot | null;
  onRotateCode: () => void;
}

export function PairingPanel({ snapshot, onRotateCode }: PairingPanelProps) {
  const [qr, setQr] = useState<string>("");

  useEffect(() => {
    if (!snapshot?.phoneUrl) {
      setQr("");
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(snapshot.phoneUrl, {
      margin: 1,
      width: 220,
      color: { dark: "#041018", light: "#e8f7f4" },
    }).then((url) => {
      if (!cancelled) setQr(url);
    });
    return () => {
      cancelled = true;
    };
  }, [snapshot?.phoneUrl]);

  if (!snapshot) {
    return (
      <aside className="panel">
        <h2>Pairing</h2>
        <p className="muted">Starting bridge…</p>
      </aside>
    );
  }

  return (
    <aside className="panel">
      <div className="panel-head">
        <h2>Pair phone</h2>
        <span className={`link-pill ${snapshot.linked ? "on" : ""}`}>
          {snapshot.linked ? `Linked · ${snapshot.clientCount}` : "Waiting"}
        </span>
      </div>

      <p className="muted">
        Same Wi‑Fi as this laptop. Scan the QR (HTTPS). On iOS Safari: accept the certificate
        warning (Show Details → visit this website), then tap Enable sensors and allow Motion &amp;
        Orientation.
      </p>

      <div className="qr-wrap">
        {qr ? <img src={qr} alt="Pairing QR code" /> : <div className="qr-skeleton" />}
      </div>

      <div className="code-block">
        <span>Code</span>
        <strong>{snapshot.code}</strong>
      </div>

      <div className="meta-block">
        <div>
          <span>LAN HTTPS</span>
          <code>
            {snapshot.lanIp}:{snapshot.port}
          </code>
        </div>
        <div>
          <span>Safari / PWA URL</span>
          <code className="url">{snapshot.phoneUrl}</code>
        </div>
        <div>
          <span>Native app WebSocket</span>
          <code className="url">{snapshot.nativeWsUrl}</code>
        </div>
      </div>

      <button type="button" className="ghost" onClick={onRotateCode}>
        New code
      </button>
    </aside>
  );
}
