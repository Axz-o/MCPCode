---
title: "Install MCP Code on a Chromebook"
description: "Install the public MCP Code beta through ChromeOS Linux using the recommended Debian package."
order: 2
updatedAt: "2026-11-29"
readingTime: "4 min"
badge: "ChromeOS Beta"
---

MCP Code has a **public beta for Intel and AMD Chromebooks**. It runs inside the Linux development environment built into ChromeOS, so it can work with project folders available to Linux and keep proposed file edits behind the same local approval flow.

> This is a prerelease build. The stable Windows release remains the recommended production version, and the Chromebook beta still needs testing on real ChromeOS hardware.

## Before you start

You need:

- a Chromebook with an **Intel or AMD 64-bit processor**;
- the **Linux development environment** option in ChromeOS settings;
- **Debian 12 (Bookworm) or newer** inside the Linux environment;
- enough free storage for Linux and MCP Code;
- a project folder shared with Linux.

ARM Chromebooks are not supported by this beta.

## Check compatibility first

Open the ChromeOS **Terminal** and copy:

```bash
cat /etc/os-release | grep -E "PRETTY_NAME|VERSION_ID"
dpkg --print-architecture
```

The supported combination is Debian `12` or newer with architecture `amd64`. Debian 11 does not provide the `libwebkit2gtk-4.1-0` package required by Tauri 2.

## 1. Turn on Linux

1. Open **ChromeOS Settings**.
2. Search for **Linux development environment**.
3. Choose **Set up** and finish the ChromeOS installer.
4. Wait until the Linux terminal opens successfully.

If this option is missing, the Chromebook model or a managed school/work policy may not allow Linux applications.

## 2. Download the beta

Download the recommended Debian package:

- [MCP Code ChromeOS/Linux beta (.deb)](https://github.com/Axz-o/MCPCode/releases/download/v0.3.0-chromeos-beta.1/MCP.Code_0.3.0_amd64.deb)
- [Release notes and SHA256 checksums](https://github.com/Axz-o/MCPCode/releases/tag/v0.3.0-chromeos-beta.1)

The release also includes an AppImage, but the `.deb` package is the simpler option for ChromeOS.

## 3. Install MCP Code

1. Open the ChromeOS **Files** app.
2. Find `MCP.Code_0.3.0_amd64.deb` in **Downloads**.
3. Open the ChromeOS **Terminal** and copy:

```bash
sudo apt update
sudo apt install -y libwebkit2gtk-4.1-0 libgtk-3-0
cd /mnt/chromeos/MyFiles/Downloads
sudo apt install ./MCP.Code_0.3.0_amd64.deb
```

4. Open the ChromeOS launcher, expand **Linux apps**, and start **MCP Code**.

### Error: `libwebkit2gtk-4.1-0` is not installable

This normally means the Linux container uses Debian 11 or older. Do not add Debian 12 repositories manually, because mixing Debian releases can break the container. Update ChromeOS and use a Debian 12 Linux environment before installing MCP Code.

The AppImage does not bypass the WebKitGTK 4.1 system requirement.

## 4. Share a project folder with Linux

ChromeOS does not expose every local folder to Linux automatically.

1. In the **Files** app, right-click your project folder.
2. Choose **Share with Linux**.
3. Add the shared folder as a project inside MCP Code.
4. Keep the project read-only until you are ready to test an approved edit.

## First test

Start with a disposable project or a Git-backed copy:

1. Add the project folder.
2. Ask Mico to inspect a small text file.
3. Enable edit permission only for that project.
4. Request one small change.
5. Confirm that the diff appears in **Approvals** before anything is written.
6. Approve the change and verify the file on disk.

## Known beta limits

- Only Intel/AMD `x86_64` Chromebooks are supported.
- Debian 12 or newer is required; Debian 11 is not supported by this Tauri 2 build.
- The build has passed Linux CI, but has not yet been verified across Chromebook models.
- ChromeOS file sharing and managed-device policies may restrict project access.
- Report problems through [GitHub Issues](https://github.com/Axz-o/MCPCode/issues) with the Chromebook model, ChromeOS version, and the step that failed. Never include API keys, tunnel credentials, or private project files.
