---
title: "Install MCP Code on a Chromebook"
description: "Choose the matching MCP Code beta for Debian 11 or Debian 12 in the ChromeOS Linux environment."
order: 2
updatedAt: "2026-11-29"
readingTime: "5 min"
badge: "ChromeOS Beta"
---

MCP Code has public beta editions for **Intel and AMD 64-bit Chromebooks**. Both run inside the ChromeOS Linux environment and keep proposed file edits behind the local approval flow.

> Choose the package that matches the Debian version shown by the compatibility check. Do not mix Debian 11 and Debian 12 repositories.

## Before you start

You need:

- an Intel or AMD 64-bit Chromebook;
- the ChromeOS **Linux development environment**;
- Debian 11 or Debian 12 inside that environment;
- enough free storage for Linux and MCP Code;
- a project folder shared with Linux.

ARM Chromebooks are not supported yet.

## Check compatibility

Open the ChromeOS **Terminal** and copy:

```bash
cat /etc/os-release | grep -E "PRETTY_NAME|VERSION_ID"
dpkg --print-architecture
```

The architecture must be `amd64`. Use the Debian 11 edition for `VERSION_ID="11"`, or the Debian 12+ edition for `VERSION_ID="12"` or newer.

## Debian 11 Bullseye: Web UI edition

This edition does not depend on WebKitGTK 4.1. MCP Code runs locally and opens its secured interface in the system Chrome browser.

1. [Download the Debian 11 `.deb` package](https://github.com/Axz-o/MCPCode/releases/download/v0.3.0-chromeos-bullseye.1/mcp-code_0.3.0-chromeos-bullseye.1_amd64.deb).
2. Keep the file in **Downloads**.
3. Copy:

```bash
cd /mnt/chromeos/MyFiles/Downloads
sudo apt update
sudo apt install -y ./mcp-code_0.3.0-chromeos-bullseye.1_amd64.deb
```

Open **MCP Code** from **Linux apps**, or run `mcp-code`. Updates for this edition are installed through newer `.deb` packages.

[Debian 11 release notes and SHA-256 checksum](https://github.com/Axz-o/MCPCode/releases/tag/v0.3.0-chromeos-bullseye.1)

## Debian 12 Bookworm or newer: native edition

1. [Download the Debian 12+ `.deb` package](https://github.com/Axz-o/MCPCode/releases/download/v0.3.0-chromeos-beta.1/MCP.Code_0.3.0_amd64.deb).
2. Keep the file in **Downloads**.
3. Copy:

```bash
sudo apt update
sudo apt install -y libwebkit2gtk-4.1-0 libgtk-3-0
cd /mnt/chromeos/MyFiles/Downloads
sudo apt install ./MCP.Code_0.3.0_amd64.deb
```

Open **MCP Code** from **Linux apps**.

[Debian 12+ release notes and SHA-256 checksums](https://github.com/Axz-o/MCPCode/releases/tag/v0.3.0-chromeos-beta.1)

## Share a project folder with Linux

1. In the ChromeOS **Files** app, right-click the project folder.
2. Choose **Share with Linux**.
3. Add the shared folder inside MCP Code.
4. Keep the project read-only until you are ready to test an approved edit.

## First test

Start with a disposable project or a Git-backed copy:

1. Add the project folder.
2. Ask Mico to inspect a small text file.
3. Enable edit permission only for that project.
4. Request one small change.
5. Confirm that the diff appears in **Approvals** before anything is written.
6. Approve the change and verify the file on disk.

## Troubleshooting

### `libwebkit2gtk-4.1-0` is not installable

This means the Debian 12+ native package was used on Debian 11. Install the Debian 11 Web UI edition instead. Do not add Debian 12 repositories to the Debian 11 container.

### The app opens in a Chrome tab

That is expected for the Debian 11 Web UI edition. The server listens only on `127.0.0.1` and uses a short-lived session exchange before setting its local browser session.

## Known beta limits

- Only Intel/AMD `x86_64` Chromebooks are supported.
- Debian 11 uses the Web UI edition and does not include the Tauri auto-updater.
- Debian 12+ uses the native Tauri edition.
- ChromeOS file sharing and managed-device policies may restrict project access.
- Report problems through [GitHub Issues](https://github.com/Axz-o/MCPCode/issues) with the Chromebook model, ChromeOS version, Debian version, architecture, and the complete error. Never include API keys, tunnel credentials, serial numbers, or private project files.
