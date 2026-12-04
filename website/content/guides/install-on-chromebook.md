---
title: "Install MCP Code on a Chromebook"
description: "Install the public MCP Code beta through the Debian 12 ChromeOS Linux environment."
order: 2
updatedAt: "2026-12-04"
readingTime: "5 min"
badge: "ChromeOS Beta"
---

MCP Code has a public beta for **Intel and AMD 64-bit Chromebooks**. It runs inside the ChromeOS Linux environment and keeps proposed file edits behind the local approval flow.

> This prerelease requires Debian 12 Bookworm or newer. Do not add Debian 12 repositories to a Debian 11 container.

## Before you start

You need:

- an Intel or AMD 64-bit Chromebook;
- the ChromeOS **Linux development environment**;
- Debian 12 Bookworm or newer inside that environment;
- enough free storage for Linux and MCP Code;
- a project folder shared with Linux.

ARM Chromebooks are not supported yet.

## Check compatibility

Open the ChromeOS **Terminal** and copy:

```bash
cat /etc/os-release | grep -E "PRETTY_NAME|VERSION_ID"
dpkg --print-architecture
```

The supported combination is architecture `amd64` with `VERSION_ID="12"` or newer.

## Download and install

1. Open the [Chromebook / Linux x64 beta release](https://github.com/Axz-o/MCPCode/releases/tag/v0.3.0-chromeos-beta.1) and download either `MCP.Code_0.3.0_amd64.deb` or `MCP.Code_0.3.0_amd64.AppImage`.
2. Keep the file in **Downloads**.
3. Copy:

```bash
sudo apt update
sudo apt install -y libwebkit2gtk-4.1-0 libgtk-3-0
```

For the `.deb` package, run:

```bash
cd /mnt/chromeos/MyFiles/Downloads
sudo apt install ./MCP.Code_0.3.0_amd64.deb
```

For the AppImage alternative, install the same runtime libraries, then run:

```bash
chmod +x MCP.Code_0.3.0_amd64.AppImage
./MCP.Code_0.3.0_amd64.AppImage
```

The AppImage also needs WebKitGTK 4.1 in the Linux container; it does not bundle that system dependency. Open the `.deb` installation from **Linux apps**.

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

This normally means the container uses Debian 11, which is not supported by this build. Do not add Debian 12 repositories to the Debian 11 container.

## Known beta limits

- Only Intel/AMD `x86_64` Chromebooks are supported.
- Debian 12 or newer is required; Debian 11 is not supported by this build.
- ChromeOS file sharing and managed-device policies may restrict project access.
- Report problems through [GitHub Issues](https://github.com/Axz-o/MCPCode/issues) with the Chromebook model, ChromeOS version, Debian version, architecture, and the complete error. Never include API keys, pairing codes, serial numbers, or private project files.
