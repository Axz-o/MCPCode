"""Self-contained MCP Apps widget HTML for 'Połącz z Mico' (ChatGPT -> MCP Code bridge)."""
from __future__ import annotations

MICO_WIDGET_URI = "ui://mcp-code/mico-bridge.html"

MICO_WIDGET_HTML = r"""<!doctype html>
<html lang="pl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Połącz z Mico</title>
  <style>
    :root {
      color-scheme: dark light;
      --bg: #141416;
      --card: #1d1e22;
      --line: rgba(255, 255, 255, 0.12);
      --text: #f3f4f6;
      --muted: #9ca3af;
      --btn: #f3f4f6;
      --btn-text: #111827;
      --ok: #34d399;
      --warn: #fbbf24;
      --err: #f87171;
    }
    @media (prefers-color-scheme: light) {
      :root {
        --bg: #f8fafc;
        --card: #ffffff;
        --line: rgba(15, 23, 42, 0.12);
        --text: #0f172a;
        --muted: #64748b;
        --btn: #0f172a;
        --btn-text: #ffffff;
        --ok: #059669;
        --warn: #d97706;
        --err: #dc2626;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 12px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      font-size: 13px;
      line-height: 1.45;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 12px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .title { font-weight: 600; font-size: 14px; }
    .pill {
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--line);
      color: var(--muted);
    }
    .pill[data-tone="ok"] { color: var(--ok); border-color: var(--ok); }
    .pill[data-tone="warn"] { color: var(--warn); border-color: var(--warn); }
    .pill[data-tone="err"] { color: var(--err); border-color: var(--err); }
    .row { display: flex; gap: 8px; align-items: center; }
    input {
      flex: 1;
      min-width: 0;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--line);
      background: transparent;
      color: var(--text);
      font-size: 13px;
    }
    button {
      padding: 8px 12px;
      border-radius: 8px;
      border: 1px solid var(--line);
      background: var(--btn);
      color: var(--btn-text);
      font-weight: 600;
      font-size: 12px;
      cursor: pointer;
      white-space: nowrap;
    }
    button.ghost {
      background: transparent;
      color: var(--text);
    }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
    .muted { color: var(--muted); font-size: 12px; }
    .log {
      font-size: 12px;
      color: var(--muted);
      border-top: 1px solid var(--line);
      padding-top: 8px;
      word-break: break-word;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="head">
      <div class="title">Połącz z Mico</div>
      <span id="status-pill" class="pill">Inicjalizacja…</span>
    </div>

    <div id="pair-view">
      <div class="muted" style="margin-bottom:8px;">
        Wpisz jednorazowy kod parowania z desktopowego MCP Code, aby połączyć ten czat z wybranym projektem.
      </div>
      <form id="pair-form" class="row">
        <input id="code-input" type="text" placeholder="np. MICO-7F3K" autocomplete="off" />
        <button id="pair-btn" type="submit">Połącz</button>
      </form>
    </div>

    <div id="connected-view" style="display:none;">
      <div class="head">
        <div>
          <strong id="project-label">Projekt</strong>
          <div id="poll-state" class="muted">Nasłuchuję poleceń z Mico…</div>
        </div>
        <button id="disconnect-btn" type="button" class="ghost">Rozłącz</button>
      </div>
    </div>

    <div id="last-log" class="log">Gotowy do połączenia z hostem ChatGPT.</div>
  </div>

  <script>
    (() => {
      const STORAGE_KEY = "mcp_code_mico_bridge_v1";
      const SENT_PREFIX = "mcp_code_mico_sent_";
      let nextRpcId = 1;
      const pending = new Map();
      const sentInMemory = new Set();
      let hostReady = false;
      let session = null;
      let pollTimer = null;
      let pollBusy = false;

      const statusPill = document.getElementById("status-pill");
      const pairView = document.getElementById("pair-view");
      const connectedView = document.getElementById("connected-view");
      const pairForm = document.getElementById("pair-form");
      const codeInput = document.getElementById("code-input");
      const pairBtn = document.getElementById("pair-btn");
      const disconnectBtn = document.getElementById("disconnect-btn");
      const projectLabel = document.getElementById("project-label");
      const pollState = document.getElementById("poll-state");
      const lastLog = document.getElementById("last-log");

      function setStatus(text, tone = "neutral") {
        statusPill.textContent = text;
        statusPill.setAttribute("data-tone", tone);
      }

      function log(msg) {
        lastLog.textContent = msg;
      }

      function readStoredSession() {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          return raw ? JSON.parse(raw) : null;
        } catch {
          return null;
        }
      }

      function writeStoredSession(data) {
        try {
          if (data) localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
          else localStorage.removeItem(STORAGE_KEY);
        } catch {}
      }

      function alreadySent(commandId) {
        if (sentInMemory.has(commandId)) return true;
        try {
          return localStorage.getItem(SENT_PREFIX + commandId) === "1";
        } catch {
          return false;
        }
      }

      function markSent(commandId) {
        sentInMemory.add(commandId);
        try {
          localStorage.setItem(SENT_PREFIX + commandId, "1");
        } catch {}
      }

      function sendNotify(method, params) {
        window.parent.postMessage({ jsonrpc: "2.0", method, params }, "*");
      }

      function rpc(method, params, timeoutMs = 15000) {
        const id = nextRpcId++;
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            pending.delete(id);
            reject(new Error("Przekroczono czas odpowiedzi hosta (" + method + ")."));
          }, timeoutMs);
          pending.set(id, {
            resolve: (v) => { clearTimeout(timer); resolve(v); },
            reject: (e) => { clearTimeout(timer); reject(e); },
          });
          window.parent.postMessage({ jsonrpc: "2.0", id, method, params }, "*");
        });
      }

      function parseToolResult(res) {
        if (!res) return {};
        if (res.structuredContent && typeof res.structuredContent === "object") {
          return res.structuredContent;
        }
        const firstText = Array.isArray(res.content)
          ? res.content.find((c) => c && c.type === "text" && typeof c.text === "string")?.text
          : null;
        if (firstText) {
          try { return JSON.parse(firstText); } catch { return { text: firstText }; }
        }
        return res;
      }

      async function callTool(name, args) {
        const res = await rpc("tools/call", { name, arguments: args });
        if (res && res.isError) {
          const errText = Array.isArray(res.content) ? res.content.map((c) => c.text || "").join(" ") : "Błąd narzędzia";
          throw new Error(errText || "Błąd narzędzia MCP");
        }
        return parseToolResult(res);
      }

      function renderSession() {
        if (session && session.bridge_token) {
          pairView.style.display = "none";
          connectedView.style.display = "block";
          projectLabel.textContent = "Projekt: " + (session.project_name || "#" + session.project_id);
          setStatus(document.hidden ? "Karta w tle" : "Połączono", document.hidden ? "warn" : "ok");
        } else {
          pairView.style.display = "block";
          connectedView.style.display = "none";
          setStatus(hostReady ? "Niepołączono" : "Inicjalizacja…", "neutral");
        }
      }

      async function dispatchCommand(cmd) {
        if (!cmd || !cmd.command_id || !cmd.text) return;
        if (alreadySent(cmd.command_id)) {
          log("Pominięto duplikat polecenia " + cmd.command_id);
          return;
        }
        markSent(cmd.command_id);
        pollState.textContent = "Wysyłanie polecenia do aktywnej rozmowy…";
        const mentionPrefix = /^\s*@MCPCode\b/i.test(cmd.text) ? "" : "@MCPCode ";
        const promptText =
          mentionPrefix +
          cmd.text +
          "\n\n[Mico command_id: " + cmd.command_id + "]\n" +
          "Po wykonaniu zadania wywołaj narzędzie MCP `submit_mico_reply` z `command_id: \"" +
          cmd.command_id +
          "\"` oraz `text` zawierającym Twoją odpowiedź dla Mico.";
        try {
          const msgRes = await rpc("ui/message", {
            role: "user",
            content: [{ type: "text", text: promptText }],
            _meta: { "openai/message": { target: "active", send: true } },
          }, 12000);
          if (msgRes && (msgRes.isError || msgRes.rejected || msgRes.requiresConfirmation)) {
            const detail = msgRes.reason || "ChatGPT wymaga potwierdzenia wysyłki.";
            await callTool("report_mico_command_status", {
              bridge_token: session.bridge_token,
              command_id: cmd.command_id,
              status: "awaiting_confirmation",
              detail,
            });
            setStatus("Wymaga potwierdzenia", "warn");
            pollState.textContent = detail;
            log("Wymaga potwierdzenia (" + cmd.command_id + "): " + detail);
            return;
          }
          await callTool("report_mico_command_status", {
            bridge_token: session.bridge_token,
            command_id: cmd.command_id,
            status: "waiting",
            detail: "Wysłano do aktywnej rozmowy przez ui/message.",
          });
          setStatus("Połączono", "ok");
          pollState.textContent = "Wysłano polecenie. Oczekiwanie na odpowiedź ChatGPT…";
          log("Wysłano [" + cmd.command_id + "]: " + cmd.text.slice(0, 80));
        } catch (err) {
          const msg = err && err.message ? err.message : String(err);
          const needsConfirm = /confirm|permission|denied|rejected|timeout|przekroczono/i.test(msg);
          try {
            await callTool("report_mico_command_status", {
              bridge_token: session.bridge_token,
              command_id: cmd.command_id,
              status: needsConfirm ? "awaiting_confirmation" : "failed",
              detail: msg,
            });
          } catch {}
          setStatus(needsConfirm ? "Wymaga potwierdzenia" : "Błąd", needsConfirm ? "warn" : "err");
          pollState.textContent = msg;
          log("Status [" + cmd.command_id + "]: " + msg);
        }
      }

      async function pollOnce() {
        if (!hostReady || !session || !session.bridge_token || pollBusy || document.hidden) return;
        pollBusy = true;
        try {
          const data = await callTool("poll_mico_command", { bridge_token: session.bridge_token });
          if (data && data.command) {
            await dispatchCommand(data.command);
          }
        } catch (err) {
          const msg = err && err.message ? err.message : String(err);
          if (/wygasło|rozłączone/i.test(msg)) {
            session = null;
            writeStoredSession(null);
            renderSession();
          }
          log("Błąd odpytywania: " + msg);
        } finally {
          pollBusy = false;
        }
      }

      function startPolling() {
        if (pollTimer) clearInterval(pollTimer);
        pollTimer = setInterval(() => { void pollOnce(); }, 1500);
        void pollOnce();
      }

      window.addEventListener("message", (event) => {
        const data = event.data;
        if (!data || data.jsonrpc !== "2.0") return;
        if (data.id !== undefined && pending.has(data.id)) {
          const { resolve, reject } = pending.get(data.id);
          pending.delete(data.id);
          if (data.error) reject(new Error(data.error.message || JSON.stringify(data.error)));
          else resolve(data.result);
          return;
        }
        if (data.method === "ui/notifications/tool-result" && data.params) {
          const parsed = parseToolResult(data.params);
          if (parsed && parsed.bridge_token) {
            session = parsed;
            writeStoredSession(session);
            renderSession();
            startPolling();
          }
        }
      });

      window.addEventListener("focus", () => {
        if (session && !document.hidden) void pollOnce();
      });

      document.addEventListener("visibilitychange", () => {
        if (!session) return;
        if (document.hidden) {
          setStatus("Karta w tle", "warn");
          pollState.textContent = "Widżet zatrzymany po zmianie karty. Wróć na tę kartę, aby wznowić.";
          log("Wstrzymano odpytywanie (karta nieaktywna).");
        } else {
          setStatus("Połączono", "ok");
          pollState.textContent = "Nasłuchuję poleceń z Mico…";
          void pollOnce();
        }
      });

      pairForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const code = (codeInput.value || "").trim();
        if (!code) return;
        pairBtn.disabled = true;
        log("Parowanie z kodem " + code + "…");
        try {
          const res = await callTool("pair_mico_widget", {
            code,
            conversation_label: document.title || "chatgpt.com",
          });
          session = res;
          writeStoredSession(session);
          codeInput.value = "";
          renderSession();
          log("Sparowano z projektem: " + res.project_name);
          startPolling();
        } catch (err) {
          setStatus("Błąd parowania", "err");
          log(err && err.message ? err.message : String(err));
        } finally {
          pairBtn.disabled = false;
        }
      });

      disconnectBtn.addEventListener("click", () => {
        session = null;
        writeStoredSession(null);
        if (pollTimer) clearInterval(pollTimer);
        renderSession();
        log("Rozłączono widżet.");
      });

      async function boot() {
        session = readStoredSession();
        renderSession();
        try {
          await rpc("ui/initialize", {
            protocolVersion: "2026-01-26",
            appInfo: { name: "mcp-code-mico-bridge", version: "1.0.0" },
            appCapabilities: {},
          }, 5000);
          sendNotify("ui/notifications/initialized", {});
          hostReady = true;
          renderSession();
          if (session && session.bridge_token) {
            log("Wznowiono połączenie z projektem: " + (session.project_name || session.project_id));
            startPolling();
          } else {
            log("Połączono z hostem ChatGPT. Wpisz kod z Mico.");
          }
        } catch (err) {
          hostReady = true;
          renderSession();
          log("Oczekiwanie na hosta MCP Apps: " + (err && err.message ? err.message : String(err)));
        }
      }

      void boot();
    })();
  </script>
</body>
</html>
"""
