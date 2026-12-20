// Demo runner: `npm run demo`, `npm run demo:reset`, `npm run demo:down`.
// See docs/DEMO.md.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { connect } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// .env.demo wins over the shell, so the demo can't hit another database.
const env = {
  ...process.env,
  ...parseEnv(readFileSync(join(root, ".env.demo"), "utf8")),
};
const COMPOSE = ["compose", "-f", "docker-compose.demo.yml"];
const MAILPIT = "http://localhost:8025";

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { cwd: root, stdio: "inherit", ...opts });
  if (res.status !== 0) {
    console.error(`\nDemo failed at: ${cmd} ${args.join(" ")}`);
    process.exit(res.status ?? 1);
  }
}

function listening(port, host) {
  return new Promise((resolve) => {
    const socket = connect({ port, host });
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
  });
}

async function assertPortsFree() {
  for (const port of [3000, 3001]) {
    if ((await listening(port, "127.0.0.1")) || (await listening(port, "::1"))) {
      console.error(`Port ${port} is taken. Stop \`npm run dev\` (or the other app) first.`);
      process.exit(1);
    }
  }
}

async function reset() {
  const db = { cwd: join(root, "packages/db"), env };
  run("npx", ["prisma", "db", "push"], db);
  run("npx", ["tsx", "prisma/demo-seed.ts"], db);
  const res = await fetch(`${MAILPIT}/api/v1/messages`, { method: "DELETE" });
  if (!res.ok) throw new Error(`Could not clear the Mailpit inbox (${res.status})`);
}

async function waitForApi() {
  for (let i = 0; i < 60; i++) {
    const ok = await fetch("http://localhost:3000/api/health").then((r) => r.ok, () => false);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("The app did not start within 30s");
}

async function start() {
  await assertPortsFree();
  run("docker", [...COMPOSE, "up", "-d", "--wait"]);
  run("npm", ["run", "build"]);
  await reset();

  const children = [
    spawn("node", ["dist/main.js"], { cwd: join(root, "apps/backend"), env, stdio: "inherit" }),
    spawn("npx", ["vite", "preview", "--port", "3000", "--strictPort"], {
      cwd: join(root, "apps/frontend"),
      env,
      stdio: "inherit",
    }),
  ];
  let stopping = false;
  const stop = (code) => {
    if (stopping) return;
    stopping = true;
    for (const child of children) child.kill("SIGTERM");
    process.exitCode = code;
  };
  for (const child of children) child.once("exit", (code) => stop(code ?? 0));
  process.once("SIGINT", () => stop(0));
  process.once("SIGTERM", () => stop(0));

  try {
    await waitForApi();
  } catch (err) {
    stop(1);
    throw err;
  }
  if (stopping) return;
  console.log(`
  Demo ready
    Dashboard  http://localhost:3000
    Inbox      ${MAILPIT}

  Fresh data:  npm run demo:reset   (in another terminal)
  Stop:        Ctrl+C, then npm run demo:down
`);
}

const command = process.argv[2] ?? "start";
if (command === "start") await start();
else if (command === "reset") await reset();
else if (command === "down") run("docker", [...COMPOSE, "down", "-v"]);
else {
  console.error(`Unknown command "${command}" (start, reset, down)`);
  process.exit(1);
}
