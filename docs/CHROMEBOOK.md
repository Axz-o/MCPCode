# Install MCP Code on a Chromebook

MCP Code `v0.3.0-chromeos-beta.1` is a public beta for Chromebooks with:

- an Intel or AMD 64-bit processor (`x86_64` / `amd64`);
- the ChromeOS Linux development environment;
- **Debian 12 (Bookworm) or newer** inside the Linux container.

ARM Chromebooks and Debian 11 or older are not supported by this beta. MCP Code uses Tauri 2, which requires `libwebkit2gtk-4.1-0`; Debian provides that package starting with Debian 12.

## Check compatibility

Open the ChromeOS **Terminal** and copy these commands:

```bash
cat /etc/os-release | grep -E "PRETTY_NAME|VERSION_ID"
dpkg --print-architecture
```

Supported output includes:

```text
PRETTY_NAME="Debian GNU/Linux 12 (bookworm)"
VERSION_ID="12"
amd64
```

If the version is `11` or older, do not add Debian 12 repositories manually. Mixing Debian releases can break the Linux container. Update ChromeOS and use a Debian 12 Linux environment before installing MCP Code.

## Install required packages

On Debian 12 or newer, copy and run:

```bash
sudo apt update
sudo apt install -y libwebkit2gtk-4.1-0 libgtk-3-0
```

## Install MCP Code

1. Download [`MCP.Code_0.3.0_amd64.deb`](https://github.com/Axz-o/MCPCode/releases/download/v0.3.0-chromeos-beta.1/MCP.Code_0.3.0_amd64.deb).
2. Keep the file in the Chromebook **Downloads** folder.
3. Copy and run:

```bash
cd /mnt/chromeos/MyFiles/Downloads
sudo apt install ./MCP.Code_0.3.0_amd64.deb
```

After installation, open **MCP Code** from the **Linux apps** folder in the ChromeOS launcher.

## Known installation error

If installation reports:

```text
mcp-code depends on libwebkit2gtk-4.1-0 but it is not installable
```

the Linux container is normally Debian 11 or older, or its package lists are out of date. Run the compatibility check above. The AppImage does not bypass the WebKitGTK 4.1 system requirement.

For other errors, open a [GitHub issue](https://github.com/Axz-o/MCPCode/issues) and include the Chromebook model, ChromeOS version, Debian version, architecture, and the complete installation error. Never include API keys, tunnel credentials, serial numbers, or private project files.
