import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const android = join(root, "android");
const sdk =
  process.env.ANDROID_HOME ||
  process.env.ANDROID_SDK_ROOT ||
  join(process.env.LOCALAPPDATA || "", "Android", "Sdk");
const jbr = join(process.env["ProgramFiles"] || "C:\\Program Files", "Android", "Android Studio", "jbr");

const env = {
  ...process.env,
  ANDROID_HOME: sdk,
  ANDROID_SDK_ROOT: sdk,
  ...(existsSync(jbr) ? { JAVA_HOME: jbr } : {}),
};

const gradlew = process.platform === "win32" ? "gradlew.bat" : "./gradlew";
const result = spawnSync(gradlew, ["assembleDebug", "--no-daemon"], {
  cwd: android,
  env,
  stdio: "inherit",
  shell: true,
});

if (result.status !== 0) {
  process.exit(result.status || 1);
}

const apk = join(android, "app", "build", "outputs", "apk", "debug", "app-debug.apk");
const outDir = join(root, "dist-apk");
mkdirSync(outDir, { recursive: true });
const dest = join(outDir, "GestureDock-debug.apk");
copyFileSync(apk, dest);
console.log(`\nAPK ready:\n  ${apk}\n  ${dest}\n`);
