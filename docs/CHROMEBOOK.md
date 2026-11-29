# Install MCP Code on a Chromebook

MCP Code provides two public beta editions for Intel and AMD 64-bit Chromebooks (`x86_64` / `amd64`):

- **Debian 12 or newer:** native Tauri desktop edition;
- **Debian 11 Bullseye:** legacy Web UI edition that opens in the system Chrome browser.

ARM Chromebooks are not supported yet. Do not mix Debian 11 and Debian 12 repositories.

## Check compatibility

Open the ChromeOS **Terminal** and copy:

```bash
cat /etc/os-release | grep -E "PRETTY_NAME|VERSION_ID"
dpkg --print-architecture
```

The architecture must be `amd64`. Then choose the matching package below.

## Debian 11 Bullseye

Download [`mcp-code_0.3.0-chromeos-bullseye.1_amd64.deb`](https://github.com/Axz-o/MCPCode/releases/download/v0.3.0-chromeos-bullseye.1/mcp-code_0.3.0-chromeos-bullseye.1_amd64.deb), keep it in **Downloads**, then copy:

```bash
cd /mnt/chromeos/MyFiles/Downloads
sudo apt update
sudo apt install -y ./mcp-code_0.3.0-chromeos-bullseye.1_amd64.deb
```

This edition does not require `libwebkit2gtk-4.1-0`. It runs a secured local server on `127.0.0.1` and opens MCP Code in a Chrome tab. Updates are installed through newer `.deb` packages instead of the Tauri auto-updater.

Release and checksum: [v0.3.0-chromeos-bullseye.1](https://github.com/Axz-o/MCPCode/releases/tag/v0.3.0-chromeos-bullseye.1).

## Debian 12 Bookworm or newer

Download [`MCP.Code_0.3.0_amd64.deb`](https://github.com/Axz-o/MCPCode/releases/download/v0.3.0-chromeos-beta.1/MCP.Code_0.3.0_amd64.deb), keep it in **Downloads**, then copy:

```bash
sudo apt update
sudo apt install -y libwebkit2gtk-4.1-0 libgtk-3-0
cd /mnt/chromeos/MyFiles/Downloads
sudo apt install ./MCP.Code_0.3.0_amd64.deb
```

This is the native Tauri edition. Release and checksums: [v0.3.0-chromeos-beta.1](https://github.com/Axz-o/MCPCode/releases/tag/v0.3.0-chromeos-beta.1).

## Open MCP Code

After installation, open **MCP Code** from the **Linux apps** folder in the ChromeOS launcher, or run:

```bash
mcp-code
```

## Share a project folder with Linux

In the ChromeOS **Files** app, right-click the project folder and choose **Share with Linux** before adding it to MCP Code.

## Troubleshooting

If the native package reports:

```text
mcp-code depends on libwebkit2gtk-4.1-0 but it is not installable
```

the container is normally Debian 11. Install the Debian 11 Web UI edition above instead. Do not add Debian 12 repositories to a Debian 11 container.

For other errors, open a [GitHub issue](https://github.com/Axz-o/MCPCode/issues) and include the Chromebook model, ChromeOS version, Debian version, architecture, and the complete installation error. Never include API keys, tunnel credentials, serial numbers, or private project files.
