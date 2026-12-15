// Run in the checkout used by the office laptop. Local state never goes in git.
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  unlink,
  open,
  realpath,
} from "node:fs/promises";
import path from "node:path";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";

export function eligibility(state, now) {
  if (
    !state ||
    state.ownerApproved !== true ||
    state.manualPause !== false ||
    state.driver !== "fallback"
  )
    return "paused or unarmed";
  if (!["ready", "waiting_limit"].includes(state.status))
    return "ineligible state";
  if (!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(state.sessionId))
    return "invalid session";
  if (state.nextEligibleUtc != null) {
    const t = Date.parse(state.nextEligibleUtc);
    if (!Number.isFinite(t) || now < t) return "waiting for eligible time";
  }
  return "eligible";
}
export async function atomicJson(file, value) {
  const tmp = file + "." + randomUUID() + ".tmp";
  await writeFile(tmp, JSON.stringify(value, null, 2) + "\n", {
    mode: 0o600,
    flag: "wx",
  });
  await rename(tmp, file);
}
async function read(file) {
  return JSON.parse(await readFile(file, "utf8"));
}
export async function tick(
  root,
  {
    run = false,
    now = () => Date.now(),
    invoke = launch,
    preflight = verify,
  } = {},
) {
  const local = path.join(root, ".corex-local"),
    file = path.join(local, "recovery.json");
  let s;
  try {
    s = await read(file);
  } catch (e) {
    if (e.code === "ENOENT") return "unarmed";
    throw e;
  }
  const gate = eligibility(s, now());
  if (gate !== "eligible" || !run) return gate;
  const lockPath = path.join(local, "writer.lock");
  let lock;
  try {
    lock = await open(lockPath, "wx", 0o600);
  } catch (e) {
    if (e.code === "EEXIST") return "writer active or lock needs inspection";
    throw e;
  }
  try {
    s = await read(file);
    const gate = eligibility(s, now());
    if (gate !== "eligible") return gate;
    try {
      await preflight(root, s);
      const attempt = randomUUID();
      s = {
        ...s,
        status: "running",
        attempt,
        lastAttemptUtc: new Date(now()).toISOString(),
      };
      await atomicJson(file, s);
      const result = await invoke(root, s);
      // The resumed agent checkpoints the exact bounded increment, including the wrapper's attempt ID.
      const after = await read(file);
      if (after.attempt !== attempt || after.sessionId !== s.sessionId)
        throw Error("Recovery session changed during execution.");
      if (
        after.driver !== "fallback" ||
        after.ownerApproved !== true ||
        after.manualPause !== false ||
        ["blocked", "complete", "awaiting_owner"].includes(after.status)
      )
        return after.status;
      if (result === "limited") {
        const delay = Math.min(6, Math.max(1, (s.backoffHours || 0) * 2));
        const known = Date.parse(after.nextEligibleUtc);
        await atomicJson(file, {
          ...after,
          status: "waiting_limit",
          backoffHours: delay,
          nextEligibleUtc: new Date(
            known > now() ? known : now() + delay * 3600000,
          ).toISOString(),
        });
        return "waiting_limit";
      }
      if (
        result === "ok" &&
        after.status === "ready" &&
        after.checkpointAttempt === attempt
      )
        return "ready";
      throw Error("Missing successful checkpoint or unexpected CLI exit.");
    } catch (e) {
      const latest = await read(file);
      await atomicJson(file, {
        ...latest,
        status: "blocked",
        reason: e.message,
      });
      return "blocked";
    }
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}
export function hasSubscriptionLogin(stdout, stderr) {
  return [stdout, stderr].some(
    (stream) =>
      typeof stream === "string" &&
      stream
        .split(/\r?\n/)
        .some((line) => /^logged in using chatgpt$/i.test(line.trim())),
  );
}
function verify(root, s) {
  if (process.env.OPENAI_API_KEY || process.env.CODEX_API_KEY)
    throw Error("Subscription authentication must be verified.");
  const git = (...args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  if (
    path.resolve(git("rev-parse", "--show-toplevel")) !== path.resolve(root) ||
    git("branch", "--show-current") !== "main" ||
    !/^https:\/\/github\.com\/231AG\/erp-demo-corex(?:\.git)?\/?$/i.test(
      git("remote", "get-url", "origin"),
    )
  )
    throw Error("Checkout, branch, or origin mismatch.");
  const progress = JSON.parse(
    execFileSync("git", ["show", "HEAD:docs/progress/progress.json"], {
      cwd: root,
      encoding: "utf8",
    }),
  );
  if (
    !progress.approvalRecord ||
    ["complete", "blocked", "awaiting_owner"].includes(progress.status)
  )
    throw Error("Verified progress does not permit continuation.");
  if (
    !path.isAbsolute(s.codexExecutable) ||
    (process.platform === "win32" &&
      !s.codexExecutable.toLowerCase().endsWith(".exe"))
  )
    throw Error("Configure the installed native Codex executable.");
  const auth = spawnSync(s.codexExecutable, ["login", "status"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (auth.status !== 0 || !hasSubscriptionLogin(auth.stdout, auth.stderr))
    throw Error("ChatGPT subscription login unverified.");
}
async function launch(root, s) {
  const args = [
    "-a",
    "never",
    "-s",
    "workspace-write",
    "exec",
    "resume",
    "--json",
    s.sessionId,
    "Read AGENTS.md and docs/progress/RESUME.md. Verify approval, checkout, dirty tree and task ownership. The wrapper owns writer.lock. Continue the exact unfinished task, preserve user edits, perform one bounded increment, and checkpoint. In .corex-local/recovery.json persist checkpointAttempt equal to attempt and status ready only on successful checkpoint. Stop on owner blocker or completion with the appropriate status. No spending, bypass, or duplicate work.",
  ];
  return new Promise((resolve, reject) => {
    const cmd = spawn(s.codexExecutable, args, {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    });
    let limited = false,
      tail = "";
    cmd.stdout.setEncoding("utf8");
    cmd.stdout.on("data", (chunk) => {
      tail += chunk;
      const lines = tail.split("\n");
      tail = lines.pop();
      for (const line of lines) {
        try {
          const event = JSON.parse(line);
          if (
            ["error", "turn.failed"].includes(event.type) &&
            /\b(usage_limit_reached|usage limit reached|you.ve hit your usage limit)\b/i.test(
              JSON.stringify(event.error ?? event.message),
            )
          )
            limited = true;
        } catch {
          /* ordinary CLI text does not establish quota */
        }
      }
    });
    cmd.stderr.resume();
    cmd.on("error", reject);
    cmd.on("close", (code) =>
      resolve(limited ? "limited" : code === 0 ? "ok" : "error"),
    );
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const root = await realpath(process.cwd());
  await mkdir(path.join(root, ".corex-local"), {
    recursive: true,
    mode: 0o700,
  });
  console.log(await tick(root, { run: process.argv.includes("--run") }));
}
