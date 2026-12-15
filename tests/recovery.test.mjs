import { expect, it, beforeEach, afterEach } from "vitest";
import {
  mkdtemp,
  mkdir,
  rm,
  readFile,
  writeFile,
  access,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  tick,
  atomicJson,
  eligibility,
  hasSubscriptionLogin,
} from "../automation/recovery.mjs";
let root, file, now;
const base = {
  ownerApproved: true,
  manualPause: false,
  driver: "fallback",
  status: "ready",
  sessionId: "12345678-1234-1234-1234-123456789012",
};
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "corex-test-"));
  await mkdir(path.join(root, ".corex-local"));
  file = path.join(root, ".corex-local", "recovery.json");
  now = Date.parse("2026-12-15T12:00:00Z");
});
afterEach(() => rm(root, { recursive: true, force: true }));
const save = (s) => atomicJson(file, s);
const load = async () => JSON.parse(await readFile(file, "utf8"));
const run = (invoke) =>
  tick(root, { run: true, now: () => now, preflight: async () => {}, invoke });
it("skips unarmed, check-only, paused and terminal work", async () => {
  expect(
    await run(() => {
      throw Error();
    }),
  ).toBe("unarmed");
  await save(base);
  expect(await tick(root)).toBe("eligible");
  expect((await load()).status).toBe("ready");
  for (const status of ["blocked", "complete", "awaiting_owner", "running"])
    expect(eligibility({ ...base, status }, now)).toBe("ineligible state");
  expect(eligibility({ ...base, manualPause: true }, now)).toBe(
    "paused or unarmed",
  );
  expect(eligibility({ ...base, sessionId: "--last" }, now)).toBe(
    "invalid session",
  );
});
it("resumes two bounded increments and prevents overlapping invocations", async () => {
  await save({ ...base, nextTask: 1 });
  async function invoke(_, s) {
    expect(
      await run(() => {
        throw Error("must skip");
      }),
    ).toBe("ineligible state");
    await save({
      ...s,
      status: s.nextTask === 2 ? "complete" : "ready",
      checkpointAttempt: s.attempt,
      nextTask: s.nextTask + 1,
    });
    return "ok";
  }
  expect(await run(invoke)).toBe("ready");
  expect(await run(invoke)).toBe("complete");
  expect((await load()).nextTask).toBe(3);
});
it("waits for quota eligibility then doubles unknown retry interval", async () => {
  await save(base);
  expect(await run(() => "limited")).toBe("waiting_limit");
  expect((await load()).backoffHours).toBe(1);
  expect(await run(() => "limited")).toBe("waiting for eligible time");
  now += 3600000;
  expect(await run(() => "limited")).toBe("waiting_limit");
  expect((await load()).backoffHours).toBe(2);
});
it("fails closed on unknown result or stale lock", async () => {
  await save(base);
  await writeFile(path.join(root, ".corex-local", "writer.lock"), "");
  expect(await run(() => "ok")).toMatch(/writer/);
  await rm(path.join(root, ".corex-local", "writer.lock"));
  expect(await run(() => "ok")).toBe("blocked");
  expect((await load()).reason).toMatch(/checkpoint/);
  await expect(
    access(path.join(root, ".corex-local", "writer.lock")),
  ).rejects.toThrow();
});

it("recognizes subscription status on either stream and rejects ambiguous login text", () => {
  expect(hasSubscriptionLogin("", "Logged in using ChatGPT\n")).toBe(true);
  expect(hasSubscriptionLogin("Logged in using ChatGPT", "")).toBe(true);
  expect(hasSubscriptionLogin("Not logged in using ChatGPT", "")).toBe(false);
});
