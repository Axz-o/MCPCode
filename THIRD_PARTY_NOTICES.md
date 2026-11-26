# Third-party source notices

## Biome anti-slop

The project-scoped skill in `.agents/skills/biome-anti-slop` and the vendored GritQL rules in `ui/tools/biome/anti-slop` come from [Norbert Bodziony's biome-anti-slop](https://github.com/NorbertBodziony/biome-anti-slop), commit `52a0a56d8b293b094a265efc2ffe050de31d4ecf` (version 0.4.0). License: MIT. The full license is included in both directories.

## Arc UI dropdown menu

The files `ui/src/vendor/arc/dropdown-menu.tsx`, `ui/src/vendor/arc/dropdown-menu.module.css`, and `ui/src/vendor/lib/motion-tokens.ts` are the free Arc UI dropdown menu and motion presets, retrieved from the public Arc UI registry on 2026-11-11 and adapted through MCP Code's design tokens. Original component: https://uiarc.dev/components/dropdown-menu. License: MIT.

Copyright (c) 2026 Elia Kuratli

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Inter Variable

`@fontsource-variable/inter` 5.3.0 supplies the Windows interface typeface. Inter is licensed under SIL Open Font License 1.1. The full license and copyright notice are preserved in `ui/licenses/Inter-OFL-1.1.txt`. On macOS MCP Code uses the system font instead of bundling an Apple font.

## Bot Avatars

`bot-avatars` 0.2.2 is used for Mico on Home and in Appearance settings. Source: https://github.com/Jakubantalik/Libraries.dev/tree/main/packages/bot-avatars. License: MIT.

Copyright (c) 2026 Jakub Antalik

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Tauri opener

`@tauri-apps/plugin-opener` 2.7.3 and `tauri-plugin-opener` 2.7.3 open only the allowed ChatGPT URL from the Code workspace. License: MIT OR Apache-2.0. Source: https://github.com/tauri-apps/plugins-workspace/tree/v2/plugins/opener.

## OpenAI Tunnel Client (`tunnel-client`)

MCP Code does not bundle `tunnel-client.exe` in its repository or Windows installer. Instead, on user action (**Download official client**), it downloads the pinned official Windows x64 release (`v0.0.21`) from https://github.com/openai/tunnel-client/releases/download/v0.0.21/tunnel-client-v0.0.21-windows-amd64.zip, verifies SHA-256 checksums, and installs it into the user's local Tauri app configuration directory (`%APPDATA%\dev.mcpcode.liquid\tunnel-client\v0.0.21\`) with `LICENSE` and `NOTICE` preserved. Source: https://github.com/openai/tunnel-client. License: Apache License 2.0.
