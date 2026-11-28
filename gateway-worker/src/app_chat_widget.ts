export const APP_CHAT_WIDGET_URI = "ui://widget/app-chat-bridge.html";
export const APP_CHAT_WIDGET_MIME_TYPE = "text/html+skybridge";

export interface AppChatPendingCommand {
  command_id: string;
  text: string;
  status?: string;
  created_at?: string;
}

export function buildAppChatFollowUpPrompt(cmd: { command_id: string; text: string }): string {
  const commandId = String(cmd.command_id ?? "").trim();
  const userText = String(cmd.text ?? "").trim();
  return [
    `[MCP Code Desktop · command_id: ${commandId}]`,
    "User message from MCP Code Desktop:",
    '"""',
    userText,
    '"""',
    "",
    `Respond to this message (using local project MCP tools such as list_files or read_file if needed), and deliver your final answer back to the desktop app by calling reply_app_chat with command_id="${commandId}" and text="<your response>".`,
  ].join("\n");
}

export function renderAppChatBridgeWidgetHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>MCP Code App Chat Bridge</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #11141a;
      --card: #181c24;
      --border: #2a3140;
      --text: #eef2f7;
      --muted: #9aa6b8;
      --ok: #22c55e;
      --warn: #f59e0b;
      --err: #ef4444;
      --accent: #3b82f6;
    }
    @media (prefers-color-scheme: light) {
      :root {
        --bg: #f8fafc;
        --card: #ffffff;
        --border: #e2e8f0;
        --text: #0f172a;
        --muted: #64748b;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 10px;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: transparent;
      color: var(--text);
      font-size: 13px;
      line-height: 1.45;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px 14px;
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .title {
      font-weight: 600;
      font-size: 13px;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 999px;
      background: var(--ok);
      flex-shrink: 0;
    }
    .dot[data-state="paused"] { background: var(--warn); }
    .dot[data-state="error"] { background: var(--err); }
    .meta {
      margin-top: 6px;
      color: var(--muted);
      font-size: 12px;
    }
    .error {
      margin-top: 8px;
      padding: 8px 10px;
      border-radius: 8px;
      background: rgba(239, 68, 68, 0.12);
      border: 1px solid rgba(239, 68, 68, 0.35);
      color: var(--err);
      font-size: 12px;
      word-break: break-word;
    }
    button {
      border: 1px solid var(--border);
      background: transparent;
      color: var(--text);
      border-radius: 8px;
      padding: 5px 10px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      flex-shrink: 0;
    }
    button:hover { border-color: var(--accent); }
    button:disabled { opacity: 0.55; cursor: default; }
  </style>
</head>
<body>
  <div class="card" role="status" aria-live="polite">
    <div class="row">
      <div class="title">
        <span id="status-dot" class="dot" data-state="active"></span>
        <span id="status-text">MCP Code chat bridge active</span>
      </div>
      <button id="check-btn" type="button">Check now</button>
    </div>
    <div id="meta-text" class="meta">
      Auto-forwards new desktop messages while this widget stays open in the active ChatGPT conversation.
    </div>
    <div id="error-box" class="error" hidden></div>
  </div>
  <script>
    (function () {
      var POLL_INTERVAL_MS = 4500;
      var AWAIT_REPLY_INTERVAL_MS = 10000;
      var BACKOFF_INTERVAL_MS = 15000;
      var FRESH_TTL_MS = 300000;
      var STORAGE_KEY = "mcp_code_bridge_seen_v1";
      var seenIds = new Set();
      var inFlight = false;
      var consecutiveErrors = 0;
      var forwardedCount = 0;
      var lastCommandId = "";
      var deviceStatusLabel = "";
      var awaitingReplyId = "";
      var awaitingUntilMs = 0;
      var pollTimer = null;
      var stopped = false;

      try {
        var raw = window.sessionStorage && window.sessionStorage.getItem(STORAGE_KEY);
        if (raw) {
          var arr = JSON.parse(raw);
          if (Array.isArray(arr)) {
            for (var i = 0; i < arr.length; i++) {
              if (typeof arr[i] === "string" && arr[i]) seenIds.add(arr[i]);
            }
          }
        }
      } catch (_) {}

      function persistSeen() {
        try {
          if (!window.sessionStorage) return;
          var list = Array.from(seenIds).slice(-100);
          window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(list));
        } catch (_) {}
      }

      function setUi(state, title, meta, errorText) {
        var dot = document.getElementById("status-dot");
        var statusEl = document.getElementById("status-text");
        var metaEl = document.getElementById("meta-text");
        var errEl = document.getElementById("error-box");
        if (dot) dot.setAttribute("data-state", state);
        if (statusEl) statusEl.textContent = title;
        if (metaEl && meta) metaEl.textContent = meta;
        if (errEl) {
          if (errorText) {
            errEl.textContent = errorText;
            errEl.hidden = false;
          } else {
            errEl.textContent = "";
            errEl.hidden = true;
          }
        }
      }

      function extractPayload(raw) {
        if (!raw || typeof raw !== "object") return null;
        if (Array.isArray(raw.pending_commands)) return raw;
        if (raw.structuredContent && typeof raw.structuredContent === "object") {
          return raw.structuredContent;
        }
        if (raw.result && typeof raw.result === "object") {
          if (Array.isArray(raw.result.pending_commands)) return raw.result;
          if (raw.result.structuredContent && typeof raw.result.structuredContent === "object") {
            return raw.result.structuredContent;
          }
          if (Array.isArray(raw.result.content) && raw.result.content[0] && typeof raw.result.content[0].text === "string") {
            try { return JSON.parse(raw.result.content[0].text); } catch (_) {}
          }
        }
        if (Array.isArray(raw.content) && raw.content[0] && typeof raw.content[0].text === "string") {
          try { return JSON.parse(raw.content[0].text); } catch (_) {}
        }
        return null;
      }

      function buildPrompt(cmd) {
        var cid = String(cmd.command_id || "").trim();
        var text = String(cmd.text || "").trim();
        return [
          "[MCP Code Desktop \\u00b7 command_id: " + cid + "]",
          "User message from MCP Code Desktop:",
          '"""',
          text,
          '"""',
          "",
          'Respond to this message (using local project MCP tools such as list_files or read_file if needed), and deliver your final answer back to the desktop app by calling reply_app_chat with command_id="' + cid + '" and text="<your response>".'
        ].join("\\n");
      }

      function isFreshCommand(cmd) {
        if (!cmd || typeof cmd.created_at !== "string" || !cmd.created_at.trim()) return false;
        var raw = cmd.created_at.trim();
        var iso = raw.indexOf("T") === -1 && raw.indexOf(" ") !== -1 ? raw.replace(" ", "T") + "Z" : raw;
        var ts = Date.parse(iso);
        if (!isFinite(ts)) return false;
        return Date.now() - ts <= FRESH_TTL_MS;
      }

      async function processPayload(raw, serverClaimed) {
        var data = extractPayload(raw);
        if (!data) {
          var statusObj = raw && typeof raw === "object"
            ? (raw.structuredContent && typeof raw.structuredContent === "object" ? raw.structuredContent : raw)
            : null;
          if (statusObj && typeof statusObj.connected === "boolean") {
            deviceStatusLabel = statusObj.connected ? "Desktop online" : "Desktop offline";
            setUi(
              statusObj.connected ? "active" : "paused",
              "MCP Code chat bridge (" + deviceStatusLabel + ")",
              "Listening for desktop messages every " + (POLL_INTERVAL_MS / 1000).toFixed(1) + "s while this widget stays open.",
              ""
            );
          }
          return false;
        }
        var messages = Array.isArray(data.messages) ? data.messages : [];
        for (var m = 0; m < messages.length; m++) {
          var msg = messages[m];
          if (msg && msg.role === "assistant" && typeof msg.command_id === "string" && msg.command_id) {
            seenIds.add(msg.command_id);
          }
        }
        var pending = Array.isArray(data.pending_commands) ? data.pending_commands : [];
        if (awaitingReplyId) {
          var stillPending = false;
          for (var p = 0; p < pending.length; p++) {
            if (pending[p] && pending[p].command_id === awaitingReplyId) {
              stillPending = true;
              break;
            }
          }
          if (seenIds.has(awaitingReplyId) || !stillPending) {
            awaitingReplyId = "";
            awaitingUntilMs = 0;
          }
        }

        // Pick at most ONE newest fresh command (serverClaimed already filtered by 5-min TTL + atomic lease).
        var targetCmd = null;
        var targetTs = -1;
        for (var i = 0; i < pending.length; i++) {
          var cmd = pending[i];
          if (!cmd || typeof cmd !== "object") continue;
          var cid = typeof cmd.command_id === "string" ? cmd.command_id.trim() : "";
          var text = typeof cmd.text === "string" ? cmd.text.trim() : "";
          var st = typeof cmd.status === "string" ? cmd.status : "waiting";
          if (!cid || !text) continue;
          if (st !== "queued" && st !== "waiting" && st !== "dispatched") continue;
          if (seenIds.has(cid)) continue;
          if (!serverClaimed && !isFreshCommand(cmd)) {
            seenIds.add(cid);
            continue;
          }
          var rawTs = typeof cmd.created_at === "string" ? cmd.created_at.trim() : "";
          var isoTs = rawTs && rawTs.indexOf("T") === -1 && rawTs.indexOf(" ") !== -1 ? rawTs.replace(" ", "T") + "Z" : rawTs;
          var parsedTs = isoTs ? Date.parse(isoTs) : Date.now();
          if (!isFinite(parsedTs)) parsedTs = Date.now();
          if (parsedTs >= targetTs) {
            targetCmd = cmd;
            targetTs = parsedTs;
          }
        }

        if (targetCmd) {
          var targetCid = String(targetCmd.command_id).trim();
          var targetText = String(targetCmd.text).trim();
          var oa = window.openai;
          if (!oa || typeof oa.sendFollowUpMessage !== "function") {
            setUi("error", "ChatGPT bridge unavailable", "window.openai.sendFollowUpMessage is not available in this host.", "Cannot forward message " + targetCid + ".");
            return true;
          }
          try {
            await oa.sendFollowUpMessage({ prompt: buildPrompt({ command_id: targetCid, text: targetText }) });
          } catch (sendErr) {
            if (typeof oa.callTool === "function") {
              try { await oa.callTool("read_app_chat", { limit: 1, release_command_id: targetCid }); } catch (_) {}
            }
            throw sendErr;
          }
          seenIds.add(targetCid);
          persistSeen();
          if (typeof oa.callTool === "function") {
            try { await oa.callTool("read_app_chat", { limit: 1, ack_command_id: targetCid }); } catch (_) {}
          }
          awaitingReplyId = targetCid;
          awaitingUntilMs = Date.now() + AWAIT_REPLY_INTERVAL_MS;
          forwardedCount += 1;
          lastCommandId = targetCid;
          setUi(
            "active",
            deviceStatusLabel ? "MCP Code chat bridge (" + deviceStatusLabel + ")" : "MCP Code chat bridge active",
            "Forwarded " + forwardedCount + " message" + (forwardedCount === 1 ? "" : "s") + " (last: " + lastCommandId + "). Active only while this widget stays open.",
            ""
          );
        }
        return true;
      }

      function scheduleNext(delayMs) {
        if (stopped) return;
        if (pollTimer) clearTimeout(pollTimer);
        pollTimer = setTimeout(function () {
          void pollOnce(false);
        }, delayMs);
      }

      async function pollOnce(forceCheck) {
        if (stopped || inFlight) return;
        if (forceCheck) {
          awaitingReplyId = "";
          awaitingUntilMs = 0;
        }
        if (document.visibilityState === "hidden" && !forceCheck) {
          setUi("paused", "Bridge paused (tab hidden)", "Polling resumes automatically when this ChatGPT tab is visible.", "");
          var hiddenDelay = awaitingReplyId && Date.now() < awaitingUntilMs ? AWAIT_REPLY_INTERVAL_MS : POLL_INTERVAL_MS;
          scheduleNext(hiddenDelay);
          return;
        }
        var oa = window.openai;
        if (!oa || typeof oa.callTool !== "function") {
          setUi("error", "Waiting for ChatGPT bridge", "window.openai.callTool is not available yet.", "");
          var noOaDelay = awaitingReplyId && Date.now() < awaitingUntilMs ? AWAIT_REPLY_INTERVAL_MS : POLL_INTERVAL_MS;
          scheduleNext(noOaDelay);
          return;
        }
        inFlight = true;
        var btn = document.getElementById("check-btn");
        if (btn) btn.disabled = true;
        try {
          var res = await oa.callTool("read_app_chat", { limit: 20, claim_fresh_only: true });
          consecutiveErrors = 0;
          await processPayload(res, true);
          if (!lastCommandId) {
            setUi(
              "active",
              deviceStatusLabel ? "MCP Code chat bridge Ready (" + deviceStatusLabel + ")" : "MCP Code chat bridge Ready",
              "Ready — listening for new desktop messages every " + (POLL_INTERVAL_MS / 1000).toFixed(1) + "s while this widget stays open.",
              ""
            );
          }
          var nextNormalDelay = awaitingReplyId && Date.now() < awaitingUntilMs ? AWAIT_REPLY_INTERVAL_MS : POLL_INTERVAL_MS;
          scheduleNext(nextNormalDelay);
        } catch (err) {
          consecutiveErrors += 1;
          var msg = err && err.message ? err.message : String(err || "Unknown error");
          var nextDelay = consecutiveErrors >= 3 || msg.indexOf("429") !== -1 ? BACKOFF_INTERVAL_MS : POLL_INTERVAL_MS;
          setUi(
            "error",
            "Bridge poll error",
            "Retrying in " + Math.round(nextDelay / 1000) + "s. Auto-bridge works only while this widget is open.",
            msg
          );
          scheduleNext(nextDelay);
        } finally {
          inFlight = false;
          if (btn) btn.disabled = false;
        }
      }

      var checkBtn = document.getElementById("check-btn");
      if (checkBtn) {
        checkBtn.addEventListener("click", function () {
          void pollOnce(true);
        });
      }

      window.addEventListener("openai:set_globals", function (ev) {
        var detail = ev && ev.detail ? ev.detail : null;
        var globals = detail && detail.globals ? detail.globals : window.openai;
        if (globals && globals.toolOutput) {
          void processPayload(globals.toolOutput, false);
        }
      });

      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState !== "hidden" && !stopped) {
          void pollOnce(false);
        }
      });

      window.addEventListener("pagehide", function () {
        stopped = true;
        if (pollTimer) clearTimeout(pollTimer);
      });

      if (window.openai && window.openai.toolOutput) {
        void processPayload(window.openai.toolOutput, false).then(function (hadChatPayload) {
          if (!hadChatPayload) {
            void pollOnce(false);
          } else {
            var initDelay = awaitingReplyId && Date.now() < awaitingUntilMs ? AWAIT_REPLY_INTERVAL_MS : POLL_INTERVAL_MS;
            scheduleNext(initDelay);
          }
        });
      } else {
        void pollOnce(false);
      }
    })();
  </script>
</body>
</html>`;
}
