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

test("widget polls read_app_chat, deduplicates by command_id, and builds follow-up prompt without loops", async () => {
  const prompt = buildAppChatFollowUpPrompt({ command_id: "cmd_abc", text: "Explain src/index.ts" });
  assert.match(prompt, /cmd_abc/);
  assert.match(prompt, /Explain src\/index\.ts/);
  assert.match(prompt, /reply_app_chat/);

  let pollIndex = 0;
  const forwarded: string[] = [];
  const toolCalls: string[] = [];

  const responses = [
    {
      structuredContent: {
        project_id: 1,
        pending_commands: [
          { command_id: "cmd_1", text: "First question", status: "waiting" },
          { command_id: "cmd_already_replied", text: "Old question", status: "waiting" },
        ],
        messages: [{ role: "assistant", content: "Done", command_id: "cmd_already_replied" }],
      },
    },
    {
      structuredContent: {
        project_id: 1,
        pending_commands: [{ command_id: "cmd_1", text: "First question", status: "waiting" }],
        messages: [],
      },
    },
    {
      structuredContent: {
        project_id: 1,
        pending_commands: [
          { command_id: "cmd_1", text: "First question", status: "waiting" },
          { command_id: "cmd_2", text: "Second question", status: "queued" },
        ],
        messages: [],
      },
    },
  ];

  const harness = createWidgetHarness({
    initialToolOutput: {
      pending_commands: [{ command_id: "cmd_init", text: "Initial message", status: "waiting" }],
      messages: [],
    },
    callTool: async (name) => {
      toolCalls.push(name);
      const idx = Math.min(pollIndex, responses.length - 1);
      pollIndex += 1;
      return responses[idx];
    },
    sendFollowUpMessage: async ({ prompt: p }) => {
      forwarded.push(p);
    },
  });

  await harness.flushMicrotasks();
  assert.equal(forwarded.length, 1);
  assert.match(forwarded[0], /cmd_init/);

  // Poll 1: forwards cmd_1, skips cmd_already_replied
  await harness.runNextTimer();
  assert.deepEqual(toolCalls, ["read_app_chat"]);
  assert.equal(forwarded.length, 2);
  assert.match(forwarded[1], /cmd_1/);

  // Poll 2: cmd_1 still pending -> deduplicated, not sent again
  await harness.runNextTimer();
  assert.equal(forwarded.length, 2);

  // Poll 3: cmd_2 appears -> forwarded once, cmd_1 still skipped
  await harness.runNextTimer();
  assert.equal(forwarded.length, 3);
  assert.match(forwarded[2], /cmd_2/);

  harness.triggerPageHide();
});

test("widget mounted from device_status shows status and auto-polls read_app_chat without clicking", async () => {
  const forwarded: string[] = [];
  const toolCalls: string[] = [];
  const harness = createWidgetHarness({
    initialToolOutput: { connected: true, device_id: "dev_status_1" },
    callTool: async (name) => {
      toolCalls.push(name);
      return {
        structuredContent: {
          project_id: 1,
          pending_commands: [{ command_id: "cmd_from_status", text: "Hello from app", status: "queued" }],
          messages: [],
        },
      };
    },
    sendFollowUpMessage: async ({ prompt }) => {
      forwarded.push(prompt);
    },
  });

  await harness.flushMicrotasks();
  assert.deepEqual(toolCalls, ["read_app_chat"]);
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
              ? [{ command_id: "cmd_e2e_1", text: "Summarize README.md", status: "waiting" }]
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

  // 1. Widget polls read_app_chat immediately on mount via Gateway and triggers follow-up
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
