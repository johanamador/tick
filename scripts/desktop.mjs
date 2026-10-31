import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

const cargo = join(homedir(), ".cargo", "bin");
const env = {
  ...process.env,
  PATH: `${cargo}${delimiter}${process.env.PATH ?? ""}`,
  CARGO_BUILD_JOBS: process.env.CARGO_BUILD_JOBS ?? "2",
};
const command = process.argv[2] ?? "dev";
if (!["dev", "build"].includes(command))
  throw new Error("Use desktop dev or build.");
const cli = join("node_modules", "@tauri-apps", "cli", "tauri.js");
if (!existsSync(cli)) throw new Error("Run npm ci first.");
const child = spawn(
  process.execPath,
  [cli, command, ...process.argv.slice(3)],
  { stdio: "inherit", env },
);
child.on("exit", (code) => process.exit(code ?? 1));
child.on("error", (error) => {
  console.error(error.message);
  process.exit(1);
});
