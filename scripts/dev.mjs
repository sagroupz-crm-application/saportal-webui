import { spawn } from "node:child_process";
import path from "node:path";

const input = process.argv.slice(2);
const args = ["dev"];

for (let index = 0; index < input.length; index += 1) {
  const arg = input[index];

  if (arg === "--host" || arg === "-H" || arg === "--hostname") {
    const value = input[index + 1] && !input[index + 1].startsWith("-")
      ? input[++index]
      : "0.0.0.0";
    args.push("--hostname", value);
    continue;
  }

  if (arg.startsWith("--host=") || arg.startsWith("--hostname=")) {
    args.push("--hostname", arg.slice(arg.indexOf("=") + 1));
    continue;
  }

  args.push(arg);
}

const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
const child = spawn(process.execPath, [nextBin, ...args], {
  stdio: "inherit",
  env: process.env,
});

const forwardSignal = (signal) => {
  if (!child.killed) child.kill(signal);
};

process.on("SIGINT", () => forwardSignal("SIGINT"));
process.on("SIGTERM", () => forwardSignal("SIGTERM"));

child.on("error", (error) => {
  console.error("Unable to start the SA Portal web UI:", error);
  process.exitCode = 1;
});

child.on("exit", (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
