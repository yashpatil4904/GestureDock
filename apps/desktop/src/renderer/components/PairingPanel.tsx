import { useEffect, useState } from "react";
import QRCode from "qrcode";
import type { DesktopSnapshot } from "../../shared/types";

interface PairingPanelProps {
  snapshot: DesktopSnapshot | null;
  onRotateCode: () => void;
}

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

export function PairingPanel({ snapshot, onRotateCode }: PairingPanelProps) {
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!snapshot?.phoneUrl) {
      setQr("");
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(snapshot.phoneUrl, {
      margin: 1,
      width: 280,
      color: { dark: "#08090f", light: "#f4ffe8" },
    }).then((url) => {
      if (!cancelled) setQr(url);
    });
    return () => {
      cancelled = true;
    };
  }, [snapshot?.phoneUrl]);

  if (!snapshot) {
    return (
      <section className="glass pairing">
        <h2>Pair</h2>
        <p className="muted">Starting bridge…</p>
      </section>
    );
  }

  const markCopied = (key: string) => {
    setCopied(key);
    window.setTimeout(() => setCopied(null), 1200);
  };

  return (
    <section className="glass pairing">
      <div className="panel-head">
        <div>
          <span className="kicker">Pair</span>
          <h2>Drop in</h2>
        </div>
        <span className={`chip ${snapshot.linked ? "on" : ""}`}>
          {snapshot.linked
            ? `P1 ${snapshot.slots[1] ? "on" : "off"} · P2 ${snapshot.slots[2] ? "on" : "off"}`
            : "Waiting"}
        </span>
      </div>

      <div className="pair-hero">
        <div className="qr-frame">
          {qr ? <img src={qr} alt="LAN pairing QR" /> : <div className="qr-skeleton" />}
        </div>
        <button
          type="button"
          className="code-hero"
          onClick={() => {
            void copyText(snapshot.code).then((ok) => {
              if (ok) markCopied("code");
            });
          }}
        >
          <span>Room code</span>
          <strong>{snapshot.code}</strong>
          <em>{copied === "code" ? "Copied" : "Tap to copy"}</em>
        </button>
      </div>

      <div className="pair-chips">
        <button
          type="button"
          className="ghost compact"
          onClick={() => {
            void copyText(snapshot.phoneUrl).then((ok) => {
              if (ok) markCopied("lan");
            });
          }}
        >
          {copied === "lan" ? "LAN copied" : "Copy LAN"}
        </button>
        {snapshot.cloudPhoneUrl ? (
          <button
            type="button"
            className="ghost compact"
            onClick={() => {
              void copyText(snapshot.cloudPhoneUrl).then((ok) => {
                if (ok) markCopied("cloud");
              });
            }}
          >
            {copied === "cloud" ? "Cloud copied" : "Copy cloud"}
          </button>
        ) : null}
        <button type="button" className="ghost compact" onClick={onRotateCode}>
          New code
        </button>
      </div>
      {snapshot.cloudError ? <p className="err">{snapshot.cloudError}</p> : null}
      <p className="muted tiny pair-meta">
        Open on the phone: {snapshot.phoneUrl}
      </p>
      <p className="muted tiny pair-meta">
        LAN {snapshot.lanIp}:{snapshot.cleartextPort}
        {snapshot.phoneHttpsUrl ? ` · iPhone sensors ${snapshot.phoneHttpsUrl}` : ""}
        {snapshot.cloudPhoneUrl
          ? ` · Cloud ${snapshot.cloudLinked ? "linked" : "connecting"}`
          : ""}
        {` · APK ws :${snapshot.cleartextPort}`}
      </p>
    </section>
  );
}
