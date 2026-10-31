import { mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

if (process.platform !== "win32")
  throw new Error("Desktop credential storage currently supports Windows.");
const directory = join(process.env.APPDATA, "app.tick.desktop");
const connection = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  username: process.env.ADMIN_USERNAME ?? "",
  loginEmail: process.env.ADMIN_LOGIN_EMAIL ?? "",
};
if (!connection.url || !connection.publishableKey)
  throw new Error("Set your public Supabase URL and key in .env.local first.");
await mkdir(directory, { recursive: true });
const connectionPath = join(directory, "connection.json");
const previous = await readFile(connectionPath, "utf8")
  .then(JSON.parse)
  .catch(() => null);
if (previous && JSON.stringify(previous) !== JSON.stringify(connection))
  await rm(join(directory, "session.vault"), { force: true });
await writeFile(connectionPath, JSON.stringify(connection, null, 2) + "\n");
for (const [slot, value] of [
  ["tmdb", process.env.TMDB_READ_TOKEN],
  ["comicvine", process.env.COMIC_VINE_API_KEY],
]) {
  if (!value) continue;
  // Pass the token through stdin, never as a command-line argument or a source file.
  const script = `Add-Type -AssemblyName System.Security
$value = [Console]::In.ReadToEnd()
$bytes = [System.Text.Encoding]::UTF8.GetBytes($value)
$entropy = [System.Text.Encoding]::UTF8.GetBytes('tick desktop vault v1')
$encrypted = [System.Security.Cryptography.ProtectedData]::Protect($bytes, $entropy, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
[System.IO.File]::WriteAllBytes($env:TICK_VAULT_PATH, $encrypted)`;
  const result = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    {
      input: value,
      encoding: "utf8",
      windowsHide: true,
      env: {
        SystemRoot: process.env.SystemRoot,
        PATH: process.env.PATH,
        TICK_VAULT_PATH: join(directory, `${slot}.vault`),
      },
    },
  );
  if (result.status !== 0)
    throw new Error("Windows could not save the catalog credential.");
}
console.log(
  "Desktop connection configured for your Windows account. No password was copied.",
);
