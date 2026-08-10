# Oh My Home 3D

This repository contains the Three.js client and the `@oh-my-home/blender-mcp` stdio server for validating and building house projects.

## Build and smoke-test the MCP server

From the repository root, compile the server and run a real MCP protocol smoke test. The smoke client starts the compiled `mcp-server/dist/server.js` over stdio, initializes an MCP client, requires the eleven exported tools, validates `house-128`, invokes `build_house` through Blender, verifies `get_build_status`, and leaves the successful artifacts atomically published under `public/models/house-128/`.

```bash
npm run build --prefix mcp-server
node mcp-server/scripts/smoke-client.mjs
```

Run the complete repository verification, including the real Blender publication and browser tests, with:

```bash
npm run verify
```

## Register the server with Codex

Codex host registrations are stored outside this repository in `/Users/croodslee/.codex/config.toml`; that host configuration is separate from the project's JSON Schema requirements. Use the bundled Codex binary on this machine, not the generic `codex` on `PATH`.

After the compiled server is present at the stable main-worktree path, register it with the pinned Node runtime:

```bash
/Applications/ChatGPT.app/Contents/Resources/codex mcp add oh-my-home-blender -- /Users/croodslee/.volta/tools/image/node/20.19.0/bin/node "/Users/croodslee/Projects/Vibe Coding/oh-my-home/mcp-server/dist/server.js"
```

Verify that Codex loaded the stdio registration:

```bash
/Applications/ChatGPT.app/Contents/Resources/codex mcp get oh-my-home-blender
/Applications/ChatGPT.app/Contents/Resources/codex mcp list
```

To remove only this registration later:

```bash
/Applications/ChatGPT.app/Contents/Resources/codex mcp remove oh-my-home-blender
```
