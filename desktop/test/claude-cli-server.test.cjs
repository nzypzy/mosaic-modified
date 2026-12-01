const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { PassThrough } = require("node:stream");
const test = require("node:test");
const { ClaudeCliServer, CLAUDE_MODELS } = require("../src/claude-cli-server.cjs");

// A stand-in for the Claude Code process: records how it was started and lets the test
// write stream-json lines to its stdout.
function fakeSpawn(calls) {
  return (executable, args, options) => {
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.stdin = new PassThrough();
    child.stdinText = "";
    child.stdin.on("data", (chunk) => { child.stdinText += chunk; });
    child.killed = false;
    child.kill = () => { child.killed = true; setImmediate(() => child.emit("exit", null, "SIGTERM")); return true; };
    child.finish = (lines, code = 0) => {
      for (const line of lines) child.stdout.write(`${JSON.stringify(line)}\n`);
      setImmediate(() => child.emit("exit", code, null));
    };
    calls.push({ executable, args, options, child });
    return child;
  };
}

function makeServer(calls, events) {
  return new ClaudeCliServer((event) => events.push(event), () => "http://127.0.0.1:1234", {
    findExecutable: () => "C:\\fake\\claude.exe",
    spawnProcess: fakeSpawn(calls),
    scratchDirectory: fs.mkdtempSync(path.join(os.tmpdir(), "mosaic-claude-test-")),
  });
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

test("offers Sonnet, Opus and Haiku with Sonnet first", async () => {
  const server = makeServer([], []);
  assert.deepEqual((await server.listModels()).map((model) => model.model), ["sonnet", "opus", "haiku"]);
  assert.equal(CLAUDE_MODELS[0].model, "sonnet");
});

test("chat turns are limited to reading and writing inside Outputs, and stream text back", async () => {
  const calls = [];
  const events = [];
  const server = makeServer(calls, events);
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "mosaic-claude-workspace-"));
  const process_ = process.env;
  process.env = { ...process_, ANTHROPIC_API_KEY: "should-not-be-passed" };
  try {
    const { threadId } = await server.startThread(workspace);
    await server.sendMessage("What did I do today?", "sonnet");
  } finally {
    process.env = process_;
  }

  const { args, options, child } = calls[0];
  const flag = (name) => args[args.indexOf(name) + 1];
  assert.equal(flag("--model"), "sonnet");
  assert.equal(flag("--tools"), "Read,Glob,Grep,Write,Edit");
  assert.equal(flag("--allowedTools"), "Edit(./Outputs/**)");
  assert.equal(flag("--permission-prompts"), "none");
  assert.equal(flag("--permission-mode"), "default");
  assert.ok(args.includes("--session-id"), "first turn creates the session");
  assert.equal(options.cwd, fs.realpathSync.native(workspace), "short Windows path names are expanded");
  assert.equal(options.env.ANTHROPIC_API_KEY, undefined, "never bills an API key");
  await flush();
  assert.equal(child.stdinText, "What did I do today?");

  child.finish([
    { type: "system", subtype: "init", session_id: "s" },
    { type: "stream_event", event: { type: "content_block_start", content_block: { type: "text" } } },
    { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "Hello" } } },
    { type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "Read", input: { file_path: "Notebook/day.json" } }] } },
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1" }] } },
    { type: "stream_event", event: { type: "content_block_start", content_block: { type: "text" } } },
    { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "Done" } } },
    { type: "result", subtype: "success", is_error: false, result: "Hello\n\nDone" },
  ]);
  await flush(); await flush();

  const text = events.filter((event) => event.type === "item/agentMessage/delta").map((event) => event.delta).join("");
  assert.equal(text, "Hello\n\nDone");
  assert.ok(events.some((event) => event.type === "item/started" && event.params.item.tool === "Read"));
  assert.ok(events.some((event) => event.type === "item/completed" && event.params.item.id === "t1"));
  const completed = events.find((event) => event.type === "turn/completed");
  assert.equal(completed.params.turn.status, "completed");

  await server.sendMessage("And yesterday?", "haiku");
  assert.ok(calls[1].args.includes("--resume"), "later turns resume the same session");
  assert.equal(calls[1].args[calls[1].args.indexOf("--model") + 1], "haiku");
  calls[1].child.finish([{ type: "result", subtype: "success", is_error: false, result: "ok" }]);
  await flush(); await flush();
});

test("interrupting a chat turn stops Claude and reports it as interrupted", async () => {
  const calls = [];
  const events = [];
  const server = makeServer(calls, events);
  await server.startThread(fs.mkdtempSync(path.join(os.tmpdir(), "mosaic-claude-workspace-")));
  await server.sendMessage("Long task", "opus");
  assert.equal(await server.interruptTurn(), true);
  await flush(); await flush();
  assert.equal(calls[0].child.killed, true);
  assert.equal(events.find((event) => event.type === "turn/completed").params.turn.status, "interrupted");
});

test("one-shot requests run without tools or saved sessions and return the text result", async () => {
  const calls = [];
  const server = makeServer(calls, []);
  const pending = server.runOnce("Return JSON {\"ok\":true}", "haiku");
  const { args, child } = calls[0];
  assert.equal(args[args.indexOf("--tools") + 1], "");
  assert.ok(args.includes("--no-session-persistence"));
  assert.equal(args[args.indexOf("--model") + 1], "haiku");
  child.finish([{ type: "result", subtype: "success", is_error: false, result: "{\"ok\":true}" }]);
  assert.equal(await pending, "{\"ok\":true}");
});

test("one-shot errors explain a missing Claude sign-in", async () => {
  const calls = [];
  const server = makeServer(calls, []);
  const pending = server.runOnce("Summarize", "sonnet");
  calls[0].child.finish([{ type: "result", subtype: "success", is_error: true, result: "Not logged in · Please run /login" }], 1);
  await assert.rejects(pending, /not signed in/);
});

test("rejects models other than the Claude aliases", async () => {
  const server = makeServer([], []);
  await assert.rejects(server.runOnce("Hi", "gpt-6"), /Choose Claude Sonnet, Opus or Haiku/);
});

test("Claude Code terminal: install runs the official installer in a visible window", () => {
  const { openClaudeTerminal, terminalScript } = require("../src/claude-cli-server.cjs");
  const calls = [];
  const spawnProcess = (command, args, options) => { calls.push({ command, args, options }); return { unref() {} }; };
  assert.equal(openClaudeTerminal("install", { spawnProcess, findExecutable: () => null }), true);
  assert.equal(calls[0].command, "powershell.exe");
  assert.equal(calls[0].options.windowsHide, false);
  assert.equal(calls[0].options.detached, true);
  assert.match(calls[0].args.at(-1), /irm https:\/\/claude\.ai\/install\.ps1 \| iex/);
  assert.ok(!Object.keys(calls[0].options.env).some((name) => /^ANTHROPIC_/i.test(name)));
  assert.ok(terminalScript("sign-in", "C:/Tools/O'Neil/claude.exe").includes("& 'C:/Tools/O''Neil/claude.exe' auth login --claudeai"));
  assert.throws(() => terminalScript("sign-in", null), /not found/);
  assert.throws(() => terminalScript("logout", "claude.exe"), /Unknown/);
});

test("Claude Code sign-out runs `claude auth logout` and waits for running requests", async () => {
  const calls = [];
  const server = new ClaudeCliServer(() => {}, () => null, {
    findExecutable: () => "C:/Tools/claude.exe",
    execFileProcess: (file, args, options, callback) => { calls.push({ file, args, options }); callback(null, "", ""); },
  });
  assert.deepEqual(await server.signOut(), { account: null });
  assert.equal(calls[0].file, "C:/Tools/claude.exe");
  assert.deepEqual(calls[0].args, ["auth", "logout"]);
  assert.ok(!Object.keys(calls[0].options.env).some((name) => /^ANTHROPIC_/i.test(name)));
  server.oneShots.add({});
  await assert.rejects(() => server.signOut(), /Wait for the current Claude request/);
});

test("Echo gets today's date and the next 7 days, so relative dates resolve correctly", () => {
  const { todayLine } = require("../src/claude-cli-server.cjs");
  const line = todayLine(new Date(2026, 11, 1, 10, 0));
  assert.match(line, /^Today is Tuesday, 2026-12-01\. The next 7 days: Wed 2026-12-02, Thu 2026-12-03, Fri 2026-12-04, Sat 2026-12-05, Sun 2026-12-06, Mon 2026-12-07, Tue 2026-12-08\.$/);
});

test("plan usage: rate-limit events are read from one-shot requests (stream-json) and from chat", async () => {
  const { parseRateLimit } = require("../src/claude-cli-server.cjs");
  const event = { type: "rate_limit_event", rate_limit_info: { status: "allowed", rateLimitType: "five_hour", unifiedWindows: { five_hour: { utilization: 0.15, resetsAt: 1796103000 }, seven_day: { utilization: 0.21, resetsAt: 1796230800 } } } };
  assert.deepEqual({ ...parseRateLimit(event), observedAt: 0 }, { status: "allowed", limitType: "five_hour", fiveHour: { utilization: 0.15, resetsAt: 1796103000000 }, sevenDay: { utilization: 0.21, resetsAt: 1796230800000 }, observedAt: 0 });
  assert.equal(parseRateLimit({ type: "rate_limit_event" }), null);
  assert.equal(parseRateLimit({ rate_limit_info: { unifiedWindows: {} } }), null);

  const calls = [];
  const limits = [];
  const server = new ClaudeCliServer(() => {}, () => null, {
    findExecutable: () => "C:\fake\claude.exe",
    spawnProcess: fakeSpawn(calls),
    scratchDirectory: fs.mkdtempSync(path.join(os.tmpdir(), "mosaic-claude-test-")),
    onRateLimit: (value) => limits.push(value),
  });
  const pending = server.runOnce("Summarize", "haiku");
  await flush();
  const args = calls[0].args;
  assert.equal(args[args.indexOf("--output-format") + 1], "stream-json");
  assert.ok(args.includes("--verbose"));
  calls[0].child.finish([{ type: "system", subtype: "init" }, event, { type: "result", subtype: "success", is_error: false, result: "Done." }]);
  assert.equal(await pending, "Done.");
  assert.equal(limits.length, 1);
  assert.equal(limits[0].fiveHour.utilization, 0.15);
});

test("usage log: each finished request reports its feature, model, tokens and API-equivalent cost", async () => {
  const { usageEntry } = require("../src/claude-cli-server.cjs");
  const result = { type: "result", subtype: "success", is_error: false, result: "ok", total_cost_usd: 0.0123, duration_ms: 2100, usage: { input_tokens: 10, output_tokens: 58, cache_read_input_tokens: 200, cache_creation_input_tokens: 30344 }, modelUsage: { "claude-haiku-4-5": {} } };
  assert.deepEqual({ ...usageEntry(result, "Meeting details", "haiku"), at: 0 }, { at: 0, feature: "Meeting details", model: "claude-haiku-4-5", inputTokens: 10, outputTokens: 58, cacheReadTokens: 200, cacheWriteTokens: 30344, costUsd: 0.0123, durationMs: 2100, ok: true });
  assert.equal(usageEntry({ type: "assistant" }, "x", "haiku"), null);

  const calls = [];
  const entries = [];
  const server = new ClaudeCliServer(() => {}, () => null, {
    findExecutable: () => "C:\fake\claude.exe",
    spawnProcess: fakeSpawn(calls),
    scratchDirectory: fs.mkdtempSync(path.join(os.tmpdir(), "mosaic-claude-test-")),
    onUsage: (entry) => entries.push(entry),
  });
  const pending = server.runOnce("Summarize", "sonnet", { feature: "Meeting minutes" });
  await flush();
  calls[0].child.finish([result]);
  await pending;
  assert.equal(entries.length, 1);
  assert.equal(entries[0].feature, "Meeting minutes");
  assert.equal(entries[0].costUsd, 0.0123);
});
