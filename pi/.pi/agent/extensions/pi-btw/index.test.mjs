import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { test } from "node:test";

const install = join(homedir(), ".pi", "agent", "install");
const packageDir = process.env.PI_TEST_PACKAGE_DIR ?? join(install, "releases",
  readFileSync(join(install, "current-version"), "utf8").trim(),
  "node_modules", "@earendil-works", "pi-coding-agent");
const requirePi = createRequire(join(packageDir, "package.json"));
const { createJiti } = requirePi("jiti");
const jiti = createJiti(import.meta.url, {
  alias: {
    "@earendil-works/pi-coding-agent": join(packageDir, "dist", "index.js"),
    "@earendil-works/pi-tui": requirePi.resolve("@earendil-works/pi-tui"),
  },
});
const { default: extension } = await jiti.import("./index.ts");

function fixture() {
  const commands = new Map();
  const events = new Map();
  const requests = [];
  const widgets = new Map();
  const inputListeners = new Set();
  const messages = [{ role: "user", content: "Please refactor the parser.", timestamp: 1 }];
  extension({
    registerCommand: (name, command) => commands.set(name, command),
    on: (name, handler) => events.set(name, handler),
  });
  const ctx = {
    mode: "tui",
    model: { id: "test-model" },
    signal: new AbortController().signal,
    sessionManager: { buildSessionProjection: () => ({ messages }) },
    modelRegistry: { streamSimple(model, context, options) {
      const { promise, resolve, reject } = Promise.withResolvers();
      requests.push({ model, context, options, resolve, reject });
      return { result: () => promise };
    } },
    ui: {
      notify: () => {},
      onTerminalInput(listener) {
        inputListeners.add(listener);
        return () => inputListeners.delete(listener);
      },
      setWidget: (key, lines) => lines === undefined ? widgets.delete(key) : widgets.set(key, lines),
    },
  };
  return {
    ctx, requests, messages,
    widget: () => widgets.get("btw")?.join("\n"),
    key: data => [...inputListeners].some(listener => listener(data)?.consume),
    ask: question => commands.get("btw").handler(question, ctx),
    shutdown: () => events.get("session_shutdown")({}, ctx),
  };
}

function answer(text) {
  return { stopReason: "stop", content: [{ type: "text", text }] };
}

test("the command returns while the side request runs, then shows an answer without writing to the session", { timeout: 1000 }, async () => {
  const f = fixture();
  await f.ask("Why this parser?");
  assert.equal(f.requests.length, 1);
  assert.match(f.widget(), /asking/i);
  const { model, context, options, resolve } = f.requests[0];
  assert.equal(model, f.ctx.model);
  assert.ok(!context.tools?.length);
  assert.notEqual(options.signal, f.ctx.signal);
  assert.match(context.messages[0].content, /Please refactor the parser/);
  assert.match(context.messages[0].content, /Why this parser\?/);
  f.messages.push({ role: "user", content: "Not visible to the side request", timestamp: 2 });
  assert.doesNotMatch(context.messages[0].content, /Not visible/);
  resolve(answer("Because it handles escapes."));
  await setImmediate();
  assert.match(f.widget(), /Because it handles escapes\./);
  assert.equal(f.messages.length, 2);
});

test("a new question replaces the previous one; session shutdown also cancels", async () => {
  const f = fixture();
  await f.ask("First?");
  await f.ask("Second?");
  assert.equal(f.requests[0].options.signal.aborted, true);
  f.requests[0].resolve(answer("stale"));
  await setImmediate();
  assert.match(f.widget(), /asking/i);
  await f.shutdown();
  assert.equal(f.requests[1].options.signal.aborted, true);
  assert.equal(f.widget(), undefined);
});

test("Escape dismisses a completed answer and otherwise passes through to Pi", async () => {
  const f = fixture();
  assert.equal(f.key("\x1b"), false);
  await f.ask("Why?");
  f.requests[0].resolve(answer("Because."));
  await setImmediate();
  assert.equal(f.key("a"), false);
  assert.match(f.widget(), /Because/);
  assert.equal(f.key("\x1b"), true);
  assert.equal(f.widget(), undefined);
  assert.equal(f.key("\x1b"), false);
});

test("Escape cancels only the pending side request", async () => {
  const f = fixture();
  await f.ask("Why?");
  assert.equal(f.key("\x1b"), true);
  assert.equal(f.requests[0].options.signal.aborted, true);
  assert.equal(f.ctx.signal.aborted, false);
  f.requests[0].resolve(answer("Too late."));
  await setImmediate();
  assert.equal(f.widget(), undefined);
});

test("a provider rejection turns the waiting panel into an error", async () => {
  const f = fixture();
  await f.ask("Why?");
  f.requests[0].reject(new Error("rate limited"));
  await setImmediate();
  assert.match(f.widget(), /could not answer/i);
});
