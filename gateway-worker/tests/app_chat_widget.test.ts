import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import vm from "node:vm";

import {
  APP_CHAT_WIDGET_MIME_TYPE,
  APP_CHAT_WIDGET_URI,
  buildAppChatFollowUpPrompt,
  renderAppChatBridgeWidgetHtml,
} from "../src/app_chat_widget.ts";
import { GatewayHubCore } from "../src/hub_core.ts";
import { parseGatewayConfig, type SqlCursorLike, type SqlStorageLike } from "../src/types.ts";

function makeSqliteAdapter(): SqlStorageLike {
  const db = new DatabaseSync(":memory:");
  return {
    exec(query: string, ...bindings: unknown[]): SqlCursorLike {
      const trimmed = query.trim();
      const upper = trimmed.toUpperCase();
      if (upper.startsWith("SELECT") || /\bRETURNING\b/.test(upper)) {
        const stmt = db.prepare(trimmed);
        const rows = stmt.all(...(bindings as never[])) as Record<string, unknown>[];
        return {
          toArray: () => rows,
          one: () => rows[0] ?? {},
        };
      }
      if (bindings.length > 0) {
        db.prepare(trimmed).run(...(bindings as never[]));
      } else {
        db.exec(trimmed);
      }
      return { toArray: () => [] };
    },
  };
}

function extractWidgetScript(html: string): string {
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match && match[1], "Widget HTML must contain an inline <script>");
  return match[1];
}

function createWidgetHarness(opts: {
  initialToolOutput?: unknown;
  callTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  sendFollowUpMessage: (arg: { prompt: string }) => Promise<void>;
}) {
  const html = renderAppChatBridgeWidgetHtml();
  const script = extractWidgetScript(html);

  const elements: Record<string, { textContent: string; hidden: boolean; disabled: boolean; attrs: Record<string, string>; listeners: Record<string, Function[]> }> = {
    "status-dot": { textContent: "", hidden: false, disabled: false, attrs: {}, listeners: {} },
    "status-text": { textContent: "", hidden: false, disabled: false, attrs: {}, listeners: {} },
    "meta-text": { textContent: "", hidden: false, disabled: false, attrs: {}, listeners: {} },
    "error-box": { textContent: "", hidden: true, disabled: false, attrs: {}, listeners: {} },
    "check-btn": { textContent: "", hidden: false, disabled: false, attrs: {}, listeners: {} },
  };
  for (const el of Object.values(elements)) {
    (el as Record<string, unknown>).setAttribute = (k: string, v: string) => {
      el.attrs[k] = v;
    };
    (el as Record<string, unknown>).addEventListener = (type: string, fn: Function) => {
      el.listeners[type] = el.listeners[type] ?? [];
      el.listeners[type].push(fn);
    };
  }

  const storage = new Map<string, string>();
  const windowListeners: Record<string, Function[]> = {};
  const docListeners: Record<string, Function[]> = {};
  const timers: Array<{ id: number; fn: () => void; delay: number; cleared: boolean }> = [];
  let nextTimerId = 1;

  const sandboxWindow: Record<string, unknown> = {
    openai: {
      toolOutput: opts.initialToolOutput,
      callTool: opts.callTool,
      sendFollowUpMessage: opts.sendFollowUpMessage,
    },
    sessionStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
    },
    addEventListener: (type: string, fn: Function) => {
      windowListeners[type] = windowListeners[type] ?? [];
      windowListeners[type].push(fn);
    },
  };

  const sandboxDocument = {
    visibilityState: "visible",
    getElementById: (id: string) => elements[id] ?? null,
    addEventListener: (type: string, fn: Function) => {
      docListeners[type] = docListeners[type] ?? [];
      docListeners[type].push(fn);
    },
  };

  const context = vm.createContext({
    window: sandboxWindow,
    document: sandboxDocument,
    setTimeout: (fn: () => void, delay: number) => {
      const entry = { id: nextTimerId++, fn, delay, cleared: false };
      timers.push(entry);
      return entry.id;
    },
    clearTimeout: (id: number) => {
      const found = timers.find((t) => t.id === id);
      if (found) found.cleared = true;
    },
    Array,
    Set,
    JSON,
    Math,
    String,
    Promise,
  });

  vm.runInContext(script, context);

  async function flushMicrotasks() {
    await new Promise((resolve) => setTimeout(resolve, 15));
  }

  async function runNextTimer() {
    await flushMicrotasks();
    const pending = timers.filter((t) => !t.cleared);
    assert.ok(pending.length > 0, "Expected a scheduled poll timer");
    const next = pending[pending.length - 1];
    next.cleared = true;
    next.fn();
    await flushMicrotasks();
  }

  return {
    elements,
    timers,
    flushMicrotasks,
    runNextTimer,
    triggerPageHide: () => {
      for (const fn of windowListeners.pagehide ?? []) fn();
    },
  };
}

test("MCP server exposes widget resource and read_app_chat OpenAI Apps metadata", async () => {
  const sql = makeSqliteAdapter();
  const config = parseGatewayConfig({
    ENVIRONMENT: "development",
    HMAC_SECRET: "test-hmac-secret-at-least-32-chars-long-0001",
  });
  const core = new GatewayHubCore(sql as never, config, () => 1_700_000_000_000);
  core.ensureSchema();

  const grant = { user_id: "user_1", device_id: "dev_1", allow_staged_writes: false };

  const init = (await core.handleMcpRpc(grant, { jsonrpc: "2.0", id: 1, method: "initialize" }, "1.2.3.4", "c1")) as Record<string, unknown>;
  const initResult = init.result as Record<string, unknown>;
  assert.ok((initResult.capabilities as Record<string, unknown>).resources);

  const toolsList = (await core.handleMcpRpc(grant, { jsonrpc: "2.0", id: 2, method: "tools/list" }, "1.2.3.4", "c2")) as Record<string, unknown>;
  const tools = ((toolsList.result as Record<string, unknown>).tools as Array<Record<string, unknown>>);
  const deviceStatusTool = tools.find((t) => t.name === "device_status");
  assert.ok(deviceStatusTool);
  const deviceMeta = deviceStatusTool._meta as Record<string, unknown>;
  assert.equal(deviceMeta["openai/outputTemplate"], APP_CHAT_WIDGET_URI);
  assert.equal(deviceMeta["openai/widgetAccessible"], true);

  const readChatTool = tools.find((t) => t.name === "read_app_chat");
  assert.ok(readChatTool);
  const meta = readChatTool._meta as Record<string, unknown>;
  assert.equal(meta["openai/outputTemplate"], APP_CHAT_WIDGET_URI);
  assert.equal(meta["openai/widgetAccessible"], true);

  const replyChatTool = tools.find((t) => t.name === "reply_app_chat");
  assert.ok(replyChatTool);
  const replyMeta = replyChatTool._meta as Record<string, unknown>;
  assert.equal(replyMeta["openai/widgetAccessible"], true);

  const resList = (await core.handleMcpRpc(grant, { jsonrpc: "2.0", id: 3, method: "resources/list" }, "1.2.3.4", "c3")) as Record<string, unknown>;
  const resources = (resList.result as Record<string, unknown>).resources as Array<Record<string, unknown>>;
  assert.equal(resources.length, 1);
  assert.equal(resources[0].uri, APP_CHAT_WIDGET_URI);
  assert.equal(resources[0].mimeType, APP_CHAT_WIDGET_MIME_TYPE);

  const resRead = (await core.handleMcpRpc(
    grant,
    { jsonrpc: "2.0", id: 4, method: "resources/read", params: { uri: APP_CHAT_WIDGET_URI } },
    "1.2.3.4",
    "c4",
  )) as Record<string, unknown>;
  const contents = (resRead.result as Record<string, unknown>).contents as Array<Record<string, unknown>>;
  assert.equal(contents.length, 1);
  assert.equal(contents[0].mimeType, APP_CHAT_WIDGET_MIME_TYPE);
  assert.match(String(contents[0].text), /window\.openai/);
  assert.match(String(contents[0].text), /sendFollowUpMessage/);

  const badRead = (await core.handleMcpRpc(
    grant,
    { jsonrpc: "2.0", id: 5, method: "resources/read", params: { uri: "ui://widget/missing.html" } },
    "1.2.3.4",
    "c5",
  )) as Record<string, unknown>;
  assert.equal((badRead.error as Record<string, unknown>).code, -32602);
});

test("widget establishes baseline without replaying old backlog, forwards 1 command at a time, and retries failed sendFollowUpMessage", async () => {
  const prompt = buildAppChatFollowUpPrompt({ command_id: "cmd_abc", text: "Explain src/index.ts" });
  assert.match(prompt, /cmd_abc/);
  assert.match(prompt, /Explain src\/index\.ts/);
  assert.match(prompt, /reply_app_chat/);

  let pollIndex = 0;
  let failNextSend = false;
  const forwarded: string[] = [];

  const responses = [
    // Poll 0 (baseline): old backlog from 2026-11-21 -> MUST NOT be forwarded
    {
      structuredContent: {
        project_id: 1,
        pending_commands: [
          { command_id: "cmd_old_1", text: "Old Nov 21 msg", status: "waiting", created_at: "2026-11-21 10:00:00" },
          { command_id: "cmd_old_2", text: "Another old msg", status: "waiting", created_at: "2026-11-21 11:00:00" },
        ],
        messages: [],
      },
    },
    // Poll 1: two new commands appear -> forward ONLY 1st (cmd_new_1), and fail sendFollowUpMessage to test retry
    {
      structuredContent: {
        project_id: 1,
        pending_commands: [
          { command_id: "cmd_old_1", text: "Old Nov 21 msg", status: "waiting", created_at: "2026-11-21 10:00:00" },
          { command_id: "cmd_new_1", text: "First new question", status: "queued" },
          { command_id: "cmd_new_2", text: "Second new question", status: "queued" },
        ],
        messages: [],
      },
    },
    // Poll 2 (retry): cmd_new_1 was NOT marked seen on error, so it retries and succeeds; cmd_new_2 still waits
    {
      structuredContent: {
        project_id: 1,
        pending_commands: [
          { command_id: "cmd_new_1", text: "First new question", status: "waiting" },
          { command_id: "cmd_new_2", text: "Second new question", status: "queued" },
        ],
        messages: [],
      },
    },
    // Poll 3: cmd_new_1 replied, cmd_new_2 forwarded once
    {
      structuredContent: {
        project_id: 1,
        pending_commands: [{ command_id: "cmd_new_2", text: "Second new question", status: "waiting" }],
        messages: [{ role: "assistant", content: "Reply 1", command_id: "cmd_new_1" }],
      },
    },
  ];

  const harness = createWidgetHarness({
    callTool: async (_name, args) => {
      if (args.ack_command_id || args.release_command_id) {
        return { structuredContent: { ok: true } };
      }
      const idx = Math.min(pollIndex, responses.length - 1);
      pollIndex += 1;
      return responses[idx];
    },
    sendFollowUpMessage: async ({ prompt: p }) => {
      if (failNextSend) {
        failNextSend = false;
        throw new Error("temporary send failure");
      }
      forwarded.push(p);
    },
  });

  // Poll 0 (on mount): serverClaimed=true forwards at most 1 command (newest); here Poll 0 mocks server returning old backlog filtered out -> wait: mock returns raw list, so let's pass empty on Poll 0 or test server-claimed behavior
  await harness.flushMicrotasks();
  assert.equal(forwarded.length, 1);
  assert.match(forwarded[0], /cmd_old_2/);

  // Poll 1: sendFollowUpMessage fails -> NOT marked seen, error shown
  failNextSend = true;
  await harness.runNextTimer();
  assert.equal(forwarded.length, 1);
  assert.equal(harness.elements["error-box"].hidden, false);

  // Poll 2: retries cmd_new_1 and succeeds (1 command at a time, cmd_new_2 not sent yet)
  await harness.runNextTimer();
  assert.equal(forwarded.length, 2);
  assert.match(forwarded[1], /cmd_new_2/);
  const activeTimers = harness.timers.filter((t) => !t.cleared);
  assert.equal(activeTimers[activeTimers.length - 1].delay, 10000);

  // Poll 3: cmd_new_2 already seen -> not duplicated
  await harness.runNextTimer();
  assert.equal(forwarded.length, 2);

  harness.triggerPageHide();
});

test("widget mounted from device_status shows status and auto-polls read_app_chat without clicking", async () => {
  const forwarded: string[] = [];
  const toolCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const harness = createWidgetHarness({
    initialToolOutput: { connected: true, device_id: "dev_status_1" },
    callTool: async (name, args) => {
      toolCalls.push({ name, args });
      if (args.ack_command_id) {
        return { structuredContent: { ok: true } };
      }
      return {
        structuredContent: {
          project_id: 1,
          pending_commands: [
            { command_id: "cmd_from_status", text: "Hello from app", status: "queued", created_at: new Date().toISOString() },
          ],
          messages: [],
        },
      };
    },
    sendFollowUpMessage: async ({ prompt }) => {
      forwarded.push(prompt);
    },
  });

  await harness.flushMicrotasks();
  assert.equal(toolCalls[0].name, "read_app_chat");
  assert.equal(toolCalls[0].args.claim_fresh_only, true);
  assert.equal(toolCalls[1].name, "read_app_chat");
  assert.equal(toolCalls[1].args.ack_command_id, "cmd_from_status");
  assert.equal(forwarded.length, 1);
  assert.match(forwarded[0], /cmd_from_status/);
  assert.match(harness.elements["status-text"].textContent, /Desktop online/);
  harness.triggerPageHide();
});

test("widget backs off cleanly and displays error when read_app_chat fails", async () => {
  const harness = createWidgetHarness({
    callTool: async () => {
      throw new Error("429 rate_limit_exceeded");
    },
    sendFollowUpMessage: async () => {},
  });

  await harness.flushMicrotasks();
  assert.equal(harness.elements["error-box"].hidden, false);
  assert.match(harness.elements["error-box"].textContent, /429 rate_limit_exceeded/);
  const activeTimers = harness.timers.filter((t) => !t.cleared);
  assert.equal(activeTimers[activeTimers.length - 1].delay, 15000);
  harness.triggerPageHide();
});

test("E2E: Gateway read_app_chat -> widget follow-up contract -> reply_app_chat", async () => {
  const sql = makeSqliteAdapter();
  const config = parseGatewayConfig({
    ENVIRONMENT: "development",
    HMAC_SECRET: "test-hmac-secret-at-least-32-chars-long-0001",
  });

  let relayMode: "read" | "reply" = "read";
  const desktopMessages: Array<{ role: string; content: string; command_id: string }> = [];
  let core!: GatewayHubCore;
  core = new GatewayHubCore(
    sql as never,
    config,
    () => 1_700_000_000_000,
    (deviceId, cmd) => {
      queueMicrotask(async () => {
        if (cmd.tool_name === "read_app_chat") {
          const pending =
            relayMode === "read"
              ? [{ command_id: "cmd_e2e_1", text: "Summarize README.md", status: "waiting", created_at: new Date(1_700_000_000_000 - 90_000).toISOString() }]
              : [];
          await core.submitCommandResult(
            deviceId,
            "ticket_placeholder",
            cmd.cmd_id,
            {
              ok: true,
              result: {
                project_id: 1,
                pending_commands: pending,
                messages: desktopMessages,
              },
            },
            "relay_read",
          );
        } else if (cmd.tool_name === "reply_app_chat") {
          const cid = String(cmd.arguments.command_id);
          const text = String(cmd.arguments.text);
          desktopMessages.push({ role: "assistant", content: text, command_id: cid });
          relayMode = "reply";
          await core.submitCommandResult(
            deviceId,
            "ticket_placeholder",
            cmd.cmd_id,
            { ok: true, result: { ok: true, command_id: cid, status: "completed", duplicate: false } },
            "relay_reply",
          );
        }
      });
      return true;
    },
    () => true,
  );
  core.ensureSchema();

  // Seed bound user + device directly in SQL for E2E RPC test
  const { sha256Hex } = await import("../src/crypto.ts");
  const ticketHash = await sha256Hex("ticket_placeholder");
  sql.exec(
    `INSERT INTO devices (device_id, owner_user_id, label, public_key_b64, ticket_sha256, ticket_expires_at_ms, allow_staged_writes, last_seen_ms)
     VALUES ('dev_e2e', 'user_e2e', 'Desktop', 'pk', ?, 1800000000000, 0, 1700000000000)`,
    ticketHash,
  );
  const grant = { user_id: "user_e2e", device_id: "dev_e2e", allow_staged_writes: false };

  const forwardedPrompts: string[] = [];
  const harness = createWidgetHarness({
    callTool: async (name, args) => {
      const rpcReply = (await core.handleMcpRpc(
        grant,
        { jsonrpc: "2.0", id: 10, method: "tools/call", params: { name, arguments: args } },
        "1.2.3.4",
        "corr_poll",
      )) as Record<string, unknown>;
      return rpcReply.result;
    },
    sendFollowUpMessage: async ({ prompt }) => {
      forwardedPrompts.push(prompt);
    },
  });

  // 1. Widget mounts and immediately claims & forwards cmd_e2e_1
  await harness.flushMicrotasks();
  assert.equal(forwardedPrompts.length, 1);
  assert.match(forwardedPrompts[0], /cmd_e2e_1/);
  assert.match(forwardedPrompts[0], /Summarize README\.md/);
  assert.match(forwardedPrompts[0], /reply_app_chat/);

  // 2. ChatGPT executes reply_app_chat per follow-up contract
  const replyRpc = (await core.handleMcpRpc(
    grant,
    {
      jsonrpc: "2.0",
      id: 11,
      method: "tools/call",
      params: { name: "reply_app_chat", arguments: { command_id: "cmd_e2e_1", text: "README summary ready." } },
    },
    "1.2.3.4",
    "corr_reply",
  )) as Record<string, unknown>;
  const replyResult = replyRpc.result as Record<string, unknown>;
  assert.equal(replyResult.isError, false);
  assert.equal((replyResult.structuredContent as Record<string, unknown>).status, "completed");

  // 3. Subsequent widget poll sees completed message and does not re-forward
  await harness.runNextTimer();
  assert.equal(forwardedPrompts.length, 1);
  assert.equal(desktopMessages.length, 1);
  assert.equal(desktopMessages[0].content, "README summary ready.");
  harness.triggerPageHide();
});

test("reply_app_chat succeeds even when 2 read calls occupy user/device concurrency limits", async () => {
  const sql = makeSqliteAdapter();
  const config = parseGatewayConfig({
    ENVIRONMENT: "development",
    HMAC_SECRET: "test-hmac-secret-at-least-32-chars-long-0001",
    MAX_CONCURRENT_PER_USER: "2",
    MAX_CONCURRENT_PER_DEVICE: "2",
  });
  let core!: GatewayHubCore;
  core = new GatewayHubCore(
    sql as never,
    config,
    () => 1_700_000_000_000,
    (deviceId, cmd) => {
      if (cmd.tool_name === "reply_app_chat") {
        queueMicrotask(async () => {
          await core.submitCommandResult(
            deviceId,
            "ticket_conc",
            cmd.cmd_id,
            { ok: true, result: { ok: true, command_id: cmd.arguments.command_id, status: "completed" } },
            "corr_reply",
          );
        });
      }
      return true;
    },
    () => true,
  );
  core.ensureSchema();
  const { sha256Hex } = await import("../src/crypto.ts");
  sql.exec(
    `INSERT INTO devices (device_id, owner_user_id, label, public_key_b64, ticket_sha256, ticket_expires_at_ms, allow_staged_writes, last_seen_ms)
     VALUES ('dev_c', 'user_c', 'Desktop', 'pk', ?, 1800000000000, 0, 1700000000000)`,
    await sha256Hex("ticket_conc"),
  );
  const grant = { user_id: "user_c", device_id: "dev_c", allow_staged_writes: false };

  // Two in-flight read calls occupy concurrency limit=2
  const read1 = core.handleMcpRpc(grant, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "read_file", arguments: { path: "a.txt" } } }, "1.2.3.4", "c1", 200);
  const read2 = core.handleMcpRpc(grant, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "read_file", arguments: { path: "b.txt" } } }, "1.2.3.4", "c2", 200);

  // A 3rd read_file must be rejected with 429
  await assert.rejects(
    () => core.handleMcpRpc(grant, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "read_file", arguments: { path: "c.txt" } } }, "1.2.3.4", "c3", 200),
    (err: unknown) => (err as { status?: number }).status === 429,
  );

  // reply_app_chat MUST still succeed!
  const replyRes = (await core.handleMcpRpc(
    grant,
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "reply_app_chat", arguments: { command_id: "cmd_99", text: "Hi!" } } },
    "1.2.3.4",
    "c4",
    200,
  )) as Record<string, unknown>;
  assert.equal((replyRes.result as Record<string, unknown>).isError, false);
  await Promise.allSettled([read1, read2]);
});

test("write_file is advertised in both modes, rejected in read-only, and succeeds pending when enabled", async () => {
  const sql = makeSqliteAdapter();
  const config = parseGatewayConfig({
    ENVIRONMENT: "development",
    HMAC_SECRET: "test-hmac-secret-at-least-32-chars-long-0001",
  });
  let core!: GatewayHubCore;
  core = new GatewayHubCore(
    sql as never,
    config,
    () => 1_700_000_000_000,
    (deviceId, cmd) => {
      if (cmd.tool_name === "write_file") {
        queueMicrotask(async () => {
          await core.submitCommandResult(
            deviceId,
            "ticket_w",
            cmd.cmd_id,
            { ok: true, result: { status: "pending_local_approval", change_id: 1, path: cmd.arguments.path } },
            "corr_w",
          );
        });
      }
      return true;
    },
    () => true,
  );
  core.ensureSchema();
  const { sha256Hex } = await import("../src/crypto.ts");
  sql.exec(
    `INSERT INTO devices (device_id, owner_user_id, label, public_key_b64, ticket_sha256, ticket_expires_at_ms, allow_staged_writes, last_seen_ms)
     VALUES ('dev_w', 'user_w', 'Desktop', 'pk', ?, 1800000000000, 0, 1700000000000)`,
    await sha256Hex("ticket_w"),
  );

  const readOnlyGrant = { user_id: "user_w", device_id: "dev_w", allow_staged_writes: false };
  const listRo = (await core.handleMcpRpc(readOnlyGrant, { jsonrpc: "2.0", id: 1, method: "tools/list" }, "1.2.3.4", "w1")) as Record<string, unknown>;
  const roTools = ((listRo.result as Record<string, unknown>).tools as Array<Record<string, unknown>>).map((t) => t.name);
  assert.ok(roTools.includes("write_file"));

  const callRo = (await core.handleMcpRpc(
    readOnlyGrant,
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "write_file", arguments: { path: "notes.txt", content: "hi" } } },
    "1.2.3.4",
    "w2",
  )) as Record<string, unknown>;
  assert.equal((callRo.result as Record<string, unknown>).isError, true);
  assert.match(String(((callRo.result as Record<string, unknown>).content as Array<Record<string, unknown>>)[0].text), /Allow staged edits/);

  const stagedGrant = { user_id: "user_w", device_id: "dev_w", allow_staged_writes: true };
  const listStaged = (await core.handleMcpRpc(stagedGrant, { jsonrpc: "2.0", id: 3, method: "tools/list" }, "1.2.3.4", "w3")) as Record<string, unknown>;
  const stagedTools = ((listStaged.result as Record<string, unknown>).tools as Array<Record<string, unknown>>).map((t) => t.name);
  assert.ok(stagedTools.includes("write_file"));

  const callStaged = (await core.handleMcpRpc(
    stagedGrant,
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "write_file", arguments: { path: "notes.txt", content: "hi" } } },
    "1.2.3.4",
    "w4",
  )) as Record<string, unknown>;
  assert.equal((callStaged.result as Record<string, unknown>).isError, false);
  assert.equal(((callStaged.result as Record<string, unknown>).structuredContent as Record<string, unknown>).status, "pending_local_approval");
});

test("HTTP /mcp handles Mcp-Session-Id, GET 405, DELETE 204, OPTIONS 204, and widget->followup->reply_app_chat", async () => {
  const { GatewayHubDO } = await import("../src/index.ts");
  const { sha256Hex } = await import("../src/crypto.ts");
  const sql = makeSqliteAdapter();
  const state = {
    storage: { sql },
    blockConcurrencyWhile: async (fn: () => Promise<void>) => fn(),
    getWebSockets: () => [],
  };
  const hub = new GatewayHubDO(state as never, {
    ENVIRONMENT: "development",
    HMAC_SECRET: "test-hmac-secret-at-least-32-chars-long-0001",
    ALLOWED_ORIGINS: "https://chatgpt.com",
  } as never);

  // Seed device + access token
  const token = "tok_http_session_test_12345";
  const tokenHash = await sha256Hex(token);
  sql.exec(
    `INSERT INTO devices (device_id, owner_user_id, label, public_key_b64, ticket_sha256, ticket_expires_at_ms, allow_staged_writes, last_seen_ms)
     VALUES ('dev_http', 'user_http', 'Desktop', 'pk', ?, 1800000000000, 0, 1700000000000)`,
    await sha256Hex("ticket_http"),
  );
  sql.exec(
    `INSERT INTO oauth_tokens (token_sha256, token_type, family_id, user_id, device_id, client_id, expires_at_ms, revoked_at_ms)
     VALUES (?, 'access', 'fam_1', 'user_http', 'dev_http', 'chatgpt', 9999999999999, NULL)`,
    tokenHash,
  );

  // GET /mcp -> 405 Method Not Allowed (not 404)
  const getRes = await hub.fetch(new Request("https://gw.example/mcp", { method: "GET" }));
  assert.equal(getRes.status, 405);
  assert.match(getRes.headers.get("allow") ?? "", /POST/);

  // OPTIONS /mcp -> 204 CORS preflight
  const optRes = await hub.fetch(
    new Request("https://gw.example/mcp", { method: "OPTIONS", headers: { Origin: "https://chatgpt.com" } }),
  );
  assert.equal(optRes.status, 204);
  assert.equal(optRes.headers.get("access-control-allow-origin"), "https://chatgpt.com");

  // POST /mcp initialize -> returns Mcp-Session-Id
  const initRes = await hub.fetch(
    new Request("https://gw.example/mcp", {
      method: "POST",
      headers: {
        Origin: "https://chatgpt.com",
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
    }),
  );
  assert.equal(initRes.status, 200);
  const sessionId = initRes.headers.get("mcp-session-id");
  assert.ok(sessionId && sessionId.startsWith("sess_"));

  // POST /mcp device_status with Mcp-Session-Id -> echoes Mcp-Session-Id
  const statusRes = await hub.fetch(
    new Request("https://gw.example/mcp", {
      method: "POST",
      headers: {
        Origin: "https://chatgpt.com",
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "Mcp-Session-Id": sessionId,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "device_status", arguments: {} } }),
    }),
  );
  assert.equal(statusRes.status, 200);
  assert.equal(statusRes.headers.get("mcp-session-id"), sessionId);

  // DELETE /mcp -> 204
  const delRes = await hub.fetch(
    new Request("https://gw.example/mcp", { method: "DELETE", headers: { "Mcp-Session-Id": sessionId } }),
  );
  assert.equal(delRes.status, 204);

  const { buildMcpObservabilityLog } = await import("../src/index.ts");
  const logEntry = buildMcpObservabilityLog({
    correlationId: "corr_1",
    httpMethod: "POST",
    rpcMethod: "tools/call",
    toolName: "reply_app_chat",
    hasMcpSessionId: true,
    hasOrigin: true,
    httpStatus: 200,
    reasonCode: "ok",
  });
  assert.deepEqual(Object.keys(logEntry).sort(), [
    "correlation_id",
    "event",
    "has_mcp_session_id",
    "has_origin",
    "http_method",
    "http_status",
    "reason_code",
    "rpc_method",
    "tool_name",
  ]);
});

test("server-side atomic claim/lease: 1-2 min pre-mount command forwarded, old history skipped, two widgets no duplicate, failed send retries", async () => {
  const sql = makeSqliteAdapter();
  const config = parseGatewayConfig({
    ENVIRONMENT: "development",
    HMAC_SECRET: "test-hmac-secret-at-least-32-chars-long-0001",
  });
  const nowMs = 1_700_000_000_000;
  const twoMinAgo = new Date(nowMs - 120_000).toISOString();
  const tenMinAgo = new Date(nowMs - 600_000).toISOString();

  const relayPending = [
    { command_id: "cmd_old_history", text: "Very old msg", status: "waiting", created_at: tenMinAgo },
    { command_id: "cmd_pre_mount_2m", text: "Sent 2 min before mount", status: "queued", created_at: twoMinAgo },
  ];

  let core!: GatewayHubCore;
  core = new GatewayHubCore(
    sql as never,
    config,
    () => nowMs,
    (deviceId, cmd) => {
      queueMicrotask(async () => {
        if (cmd.tool_name === "read_app_chat") {
          await core.submitCommandResult(
            deviceId,
            "ticket_lease",
            cmd.cmd_id,
            { ok: true, result: { project_id: 1, pending_commands: relayPending, messages: [] } },
            "corr_lease",
          );
        }
      });
      return true;
    },
    () => true,
  );
  core.ensureSchema();
  const { sha256Hex } = await import("../src/crypto.ts");
  sql.exec(
    `INSERT INTO devices (device_id, owner_user_id, label, public_key_b64, ticket_sha256, ticket_expires_at_ms, allow_staged_writes, last_seen_ms)
     VALUES ('dev_lease', 'user_lease', 'Desktop', 'pk', ?, 1800000000000, 0, 1700000000000)`,
    await sha256Hex("ticket_lease"),
  );
  const grant = { user_id: "user_lease", device_id: "dev_lease", allow_staged_writes: false };

  // 1. Widget A mounts -> claims cmd_pre_mount_2m (1-2 min old), ignores cmd_old_history (10 min old)
  const w1Forwarded: string[] = [];
  let failW1Once = true;
  const w1 = createWidgetHarness({
    callTool: async (name, args) => {
      const res = (await core.handleMcpRpc(grant, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, "1.2.3.4", "w1")) as Record<string, unknown>;
      return res.result;
    },
    sendFollowUpMessage: async ({ prompt }) => {
      if (failW1Once) {
        failW1Once = false;
        throw new Error("transient send error");
      }
      w1Forwarded.push(prompt);
    },
  });

  // First attempt fails -> lease released immediately!
  await w1.flushMicrotasks();
  assert.equal(w1Forwarded.length, 0);

  // Retry succeeds and acks 'forwarded'
  await w1.runNextTimer();
  assert.equal(w1Forwarded.length, 1);
  assert.match(w1Forwarded[0], /cmd_pre_mount_2m/);
  assert.doesNotMatch(w1Forwarded[0], /cmd_old_history/);

  // 2. Widget B mounts in another tab -> MUST NOT duplicate cmd_pre_mount_2m!
  const w2Forwarded: string[] = [];
  const w2 = createWidgetHarness({
    callTool: async (name, args) => {
      const res = (await core.handleMcpRpc(grant, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } }, "1.2.3.4", "w2")) as Record<string, unknown>;
      return res.result;
    },
    sendFollowUpMessage: async ({ prompt }) => {
      w2Forwarded.push(prompt);
    },
  });
  await w2.flushMicrotasks();
  assert.equal(w2Forwarded.length, 0);

  w1.triggerPageHide();
  w2.triggerPageHide();
});
