import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import selfsigned from "selfsigned";

export interface TlsMaterial {
  key: string | Buffer;
  cert: string | Buffer;
}

/**
 * Dev TLS material so iOS Safari can use DeviceOrientation (requires HTTPS).
 * Cert is cached under `dir` and regenerated when the LAN IP changes.
 */
export async function loadOrCreateDevCerts(dir: string, lanIp: string): Promise<TlsMaterial> {
  mkdirSync(dir, { recursive: true });
  const keyPath = join(dir, "dev-key.pem");
  const certPath = join(dir, "dev-cert.pem");
  const metaPath = join(dir, "dev-cert.meta.json");

  const meta = existsSync(metaPath)
    ? (JSON.parse(readFileSync(metaPath, "utf8")) as { lanIp?: string })
    : {};

  if (existsSync(keyPath) && existsSync(certPath) && meta.lanIp === lanIp) {
    return {
      key: readFileSync(keyPath),
      cert: readFileSync(certPath),
    };
  }

  const options = {
    days: 365,
    keySize: 2048,
    algorithm: "sha256",
    extensions: [
      {
        name: "subjectAltName",
        altNames: [
          { type: 2, value: "localhost" },
          { type: 7, ip: "127.0.0.1" },
          { type: 7, ip: lanIp },
        ],
      },
    ],
  };
  const pems = await selfsigned.generate(
    [{ name: "commonName", value: "GestureDock Local" }],
    options as never,
  );

  writeFileSync(keyPath, pems.private);
  writeFileSync(certPath, pems.cert);
  writeFileSync(metaPath, JSON.stringify({ lanIp }, null, 2));

  return { key: pems.private, cert: pems.cert };
}
