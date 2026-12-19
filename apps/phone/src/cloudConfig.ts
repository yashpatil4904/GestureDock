/** Baked at Amplify build time; falls back to the live Winter Hacks endpoint. */
export const CLOUD_WS_URL =
  (import.meta.env.VITE_CLOUD_WS as string | undefined)?.trim() ||
  "wss://luybaeccig.execute-api.us-east-1.amazonaws.com/prod";
