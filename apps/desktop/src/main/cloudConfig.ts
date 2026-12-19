/** Live Winter Hacks room relay (API Gateway WebSocket). */
export const DEFAULT_CLOUD_WS =
  process.env.GESTUREDOCK_CLOUD_WS?.trim() ||
  "wss://luybaeccig.execute-api.us-east-1.amazonaws.com/prod";

/** Public Amplify phone UI — HTTPS + cloud join by room code. */
export const DEFAULT_CLOUD_PHONE_UI =
  process.env.GESTUREDOCK_CLOUD_PHONE_UI?.trim() ||
  "https://main.duunjfmqs2wdv.amplifyapp.com";

export function cloudPhoneUrl(code: string): string {
  const base = DEFAULT_CLOUD_PHONE_UI.replace(/\/$/, "");
  return `${base}/?code=${encodeURIComponent(code)}`;
}
