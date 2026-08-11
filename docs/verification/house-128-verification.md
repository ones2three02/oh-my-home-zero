# house-128 Blender MCP verification

Verified on 2026-08-11 in `/Users/croodslee/Projects/Vibe Coding/oh-my-home/.worktrees/blender-mcp-interior` from review-fix HEAD `f9bcef806ae3eca11ef4bdbd0c946036679b96d4`.

## Result

Task 13 now drives a real `build_house` request through the default MCP STDIO smoke, checks `get_build_status`, and leaves the successful build atomically published at `public/models/house-128`. Visual QA found and resolved three load-bearing defects before final verification: a Blender preview-only sun leaked into the GLB at intensity `1502.600032567978`, the EffectComposer chain lacked its final output transform, and room navigation retained an incompatible whole-house near plane. The 390x844 controls use scrollable docks that preserve a measured 339 px unobstructed model region with selection visible, while a compact header keeps all four production scene presets accessible.

The fixed visual publication was `e42f05f6-f6fa-4c61-a11d-1f48c1b33abd`. An earlier review-round aggregate run published a previous final build; the current review-fix wave on Tuesday, August 11, 2026 published `42e9a52f-ca63-4c11-8e2c-e18ebcb3d305`, and its public GLB is byte-identical to that successful build artifact.

This review-fix wave aligned `schemas/mcp-tools.schema.json` with the runtime structured MCP result shape, hardened `ProjectStore.readHouse` against `house.json` symlink following by reading through a single `O_NOFOLLOW` file descriptor, and introduced shared non-blocking house warnings for area drift and furniture overhang. The canonical `house-128` snapshot remains warning-free across validate, build, export, render, and latest-status flows.

## Current logic, data flow, and impact

`examples/house-128/house.json` is authoritative. The compiled MCP server validates it, then `BuildService.buildHouse` creates a UUID staging directory, launches the existing Blender `blender/build_house.py` entry point, validates the returned artifact set, installs the successful build directory, atomically swaps `public/models/house-128`, and records `build/house-128/latest.json`. The smoke client exercises this same path; it does not add a second build implementation.

The Blender pipeline constructs architecture and furniture, creates lighting only for `preview.png`, exports the GLB without preview cameras or lights, renders the preview, validates geometry, and writes hashes to the manifest. The Three.js client loads the canonical public GLB through `HouseLoader`; `SceneManager` renders through RenderPass, UnrealBloomPass, then OutputPass; `RoomNavigator` derives a focused camera and compatible clipping planes from room bounds. `InteractionManager`, `SelectionHighlighter`, and `EntityPanel` retain the unified device/entity selection flow.

Task 13 changes verification/publication behavior, the preview-light export boundary, composer output correctness, room-focus clipping, narrow-screen overlay layout, tests/evidence, generated canonical artifacts, and three proven-unused legacy modules. It does not change JSON schemas, MCP tool signatures, database state, authentication, permissions, or production data. Protocol initialization/list/status operations retain a 15-second fail-fast timeout; only the real Blender smoke operation receives a bounded 180-second timeout. The server retains its own 120-second Blender timeout.

## Legacy caller proof and cleanup

Before deletion, the exact command

```bash
rg -n "HouseModel|FurnitureFactory|RaycasterManager" src index.html tests
```

returned exactly three self-declarations and no callers:

```text
src/3d/FurnitureFactory.js:3:export class FurnitureFactory {
src/3d/HouseModel.js:3:export class HouseModel {
src/3d/RaycasterManager.js:3:export class RaycasterManager {
```

Only those three files were deleted. The same exact scan now has zero matches. `DeviceManager`, `DeviceStore`, `Dashboard`, `ControlPanel`, and `DeviceDialog` remain.

## Smoke behavior RED/GREEN

RED before changing the smoke client:

- `build/house-128/latest.json` was absent;
- successful build directories were only `manual` and `task-12-e2e`;
- the old smoke reported initialization, 11 tools, and successful validation only;
- latest and the build-directory set were unchanged, proving no build/publication occurred.

GREEN after the smoke-client change:

- default smoke invokes `build_house`, asserts the structured success/project/build/artifact result, invokes `get_build_status`, and requires the same build ID and artifacts;
- it first created `c04387cf-7560-49b4-a47a-e7b6b5255ba6`, increased successful build directories from two to three, installed latest/public, and produced a public GLB equal to the successful build GLB;
- operation-specific timeouts keep protocol work at 15 seconds while allowing Blender 180 seconds;
- the post-visual-fix smoke published `e42f05f6-f6fa-4c61-a11d-1f48c1b33abd` and its public GLB is byte-identical to that build.

## Visual defect diagnosis and RED/GREEN

The initial tracked screenshots were rejected: the desktop house was a nearly solid white silhouette and the mobile overlays left only about 138 px between the upper and lower controls.

Systematic diagnosis established:

- GLB PBR base colors were sane (for example wood `0.72/0.54/0.35`, wall `0.96/0.94/0.91`) and no exported material had emissive metadata.
- Selected and unselected pixel distributions were effectively identical, ruling out `SelectionHighlighter` leakage.
- Three r174 renders EffectComposer intermediate targets in linear output; the required final `OutputPass` was missing, so composer output skipped renderer tone mapping/color-space conversion.
- More importantly, independent GLB JSON parsing found `KHR_lights_punctual` with `PreviewSun`; Three loaded it as a DirectionalLight with intensity `1502.600032567978`, while every intended scene/device light was in the `0` to `1.5` range. Scaling lights to 1% immediately restored walls, wood, television, and furniture. `prepare_preview()` had created preview lights before `export_glb()`, and `export_lights=True` leaked the selected preview sun.
- After room navigation, the old whole-house near plane clipped the focused room completely; the browser probe measured zero visible model pixels.

Behavioral RED evidence:

- real-browser whole-house distribution: `nearWhiteRatio=0.7675500212856534`, `materialColorRatio=0`;
- selection did not change it: `nearWhiteRatio=0.7675526819923372`, `materialColorRatio=0`;
- focused Living probe: zero model pixels after navigation;
- 390x844: `header.scrollWidth > header.clientWidth`, with only about 138 px between top and bottom overlay regions;
- focused Blender test failed because `KHR_lights_punctual` was present.

Minimal GREEN changes and evidence:

- `export_lights=False` keeps preview-only lights out of the web artifact; the focused Blender test passes and independent GLB parsing reports only `KHR_materials_transmission`, with no `Preview*` nodes;
- OutputPass is last in the composer chain, covered by a focused unit test;
- room focus recomputes near/far from room bounds, covered by unit and real-browser material probes;
- mobile header/tool buttons collapse, upper/lower panels become horizontal scroll docks, and the entity panel sits above the device dock;
- fixed whole-house browser distribution: unselected `nearWhiteRatio=0.0003955764236451508`, `materialColorRatio=0.07556656289951785`; selected `nearWhiteRatio=0.0003955764236451508`, `materialColorRatio=0.078719708305385`;
- focused screenshots remain strongly material-diverse: desktop material-color ratio `0.28779656468062265`, mobile `0.3567152633144897`;
- focused browser tests for PBR output and 390x844 layout passed; unit tests for OutputPass and room clipping passed.

The deferred Task 8 preview-light warning is resolved by the export regression and independent GLB parse.

## Review fix round 1: mobile scene presets

Review identified that the initial compact mobile layout set `.scene-modes` to `display: none`, making the Home, Away, Cinema, and Sleep production controls unreachable at 390x844.

Focused RED:

- `npm run test:e2e -- --grep "390x844" --reporter=line` failed on `.mode-btn[data-mode="home"]`;
- Playwright resolved the real button in the DOM but repeatedly received `hidden` from `toBeVisible()`.

Focused GREEN after the minimal compact-header change:

- all four preset buttons are visible and each bounding box remains within x=0..390;
- clicking Away transfers the active state from Home to Away;
- the production `DeviceStore.setMode('away')` effect is observed through the real control panel: the living-room television loses `on`, shows `已关闭`, and total power changes;
- the same 390x844 test retains the existing document/header/toolbar/device/room/entity gates and at least 295 px of meaningful canvas.

## Canonical artifact verification

The fixed visual-QA publication established the following geometry and no-preview-light behavior:

| Check | Result |
| --- | --- |
| build ID/status | `e42f05f6-f6fa-4c61-a11d-1f48c1b33abd` / `success` |
| exterior area | `128.01000000000002` m² (expected 128.01 m²) |
| bedrooms / bathrooms | `3 / 2` |
| required purposes | bedroom, living, dining, bathroom, kitchen, foyer, balcony; circulation also present |
| GLB size | `1,182,284` bytes, below `20,971,520` |
| mesh / material / triangles | `261 / 8 / 16,102`, below 150,000 triangles |
| preview | `1280 × 720` PNG |
| GLB SHA-256 | `bed4bfbb2e3aebae7dd36850a87df3b2e575826372da1a29f54efae541778962` |
| preview SHA-256 | `02c0d547f18694a2d0ad20986bd6e1705d98db8cf0e8aa5c90fea86db8229c61` |
| GLB extensions | `KHR_materials_transmission`; no punctual lights |
| manifest/latest/public | identities and hashes match; public GLB byte-identical |

Final aggregate publication:

| Check | Final result |
| --- | --- |
| build ID/status | `42e9a52f-ca63-4c11-8e2c-e18ebcb3d305` / `success` |
| exterior area | `128.01000000000002` m² |
| bedrooms / bathrooms | `3 / 2` |
| required purposes | balcony, bathroom, bedroom, circulation, dining, foyer, kitchen, living |
| GLB size | `1,182,284` bytes; below 20 MiB |
| mesh / material / triangles | `261 / 8 / 16,102`; below 150,000 |
| preview | `1280 × 720` PNG |
| warnings | `[]` |
| GLB SHA-256 | `32fe836ece9a220c814a0fd0875e920a1fd3d751f14bb8e197d7ff8e9a5adc56` |
| preview SHA-256 | `146fd4adc42b8af56deebc412b8798d971e16c92ad6fb51eb47a18cc399390f5` |
| GLB extensions | `KHR_materials_transmission`; no `KHR_lights_punctual` or `Preview*` nodes |
| hash/identity checks | both manifest hashes, latest project/build/status, and public manifest match |
| public GLB | byte-identical to final successful build GLB |

Final absolute artifact paths:

- `/Users/croodslee/Projects/Vibe Coding/oh-my-home/.worktrees/blender-mcp-interior/build/house-128/42e9a52f-ca63-4c11-8e2c-e18ebcb3d305/house.glb`
- `/Users/croodslee/Projects/Vibe Coding/oh-my-home/.worktrees/blender-mcp-interior/build/house-128/42e9a52f-ca63-4c11-8e2c-e18ebcb3d305/preview.png`
- `/Users/croodslee/Projects/Vibe Coding/oh-my-home/.worktrees/blender-mcp-interior/build/house-128/42e9a52f-ca63-4c11-8e2c-e18ebcb3d305/manifest.json`
- `/Users/croodslee/Projects/Vibe Coding/oh-my-home/.worktrees/blender-mcp-interior/public/models/house-128/house.glb`

## Aggregate verification

Complete unedited command output is tracked in [`npm-run-verify.log`](./npm-run-verify.log).

The exact configured command is:

```text
npm run test:unit && npm run build && npm run test:blender && npm test --prefix mcp-server && npm run typecheck --prefix mcp-server && npm run build --prefix mcp-server && node mcp-server/scripts/smoke-client.mjs && npm run test:e2e
```

The earlier pre-visual run exited 0, but subsequent screenshot inspection correctly invalidated completion. The complete Tuesday, August 11, 2026 review-fix run on the actual final tree exited 0:

- root Vitest: 15 files, 114 tests passed;
- Vite production build: 1,590 modules transformed (non-failing chunk warning retained);
- Blender: 36 tests passed under Blender 4.5.12 LTS;
- MCP Vitest: 10 files, 94 tests passed;
- MCP TypeScript typecheck and build: passed;
- STDIO smoke: 11 tools, validation passed, real build `42e9a52f-ca63-4c11-8e2c-e18ebcb3d305` published, status matched;
- Playwright: 4 tests passed, including the PBR pixel-distribution and 390x844 layout/scene-preset gates.

Verification log SHA-256: `ff5981a5dff65af2a44ca6425bceff6f9c6179db0bd71ea4f888ebaf03d2b22a`.

Blender identity:

```text
Blender 4.5.12 LTS
build date: 2026-07-21
build time: 01:41:35
build commit date: 2026-07-20
build commit time: 13:37
build hash: 84afd5f785f7
build branch: blender-v4.5-release
build platform: Darwin
```

## Visual QA

Both tracked PNGs are production Playwright screenshot output from the fixed real public model. They were inspected at original resolution.

| Viewport | Screenshot | Visibility/navigation/selection | Layout and errors |
| --- | --- | --- | --- |
| 1440 × 900 | `docs/verification/house-128-desktop-1440x900.png` | Living-room walls, wood, TV, sofa, tables, and dining furniture are distinguishable. Living changed target from `[1.049999785103012, 1.4000000357627869, 0.9000001633155412]` to `[0.25, 0.31450000405311584, 2.5660625137388706]`. `sofa-living` selection panel shows furniture / living / `2.32 × 0.54 × 0.55 m`. | Exact size; document width 1440; no horizontal overflow; no console/page errors. |
| 390 × 844 | `docs/verification/house-128-mobile-390x844.png` | Home, Away, Cinema, and Sleep are simultaneously visible (x=65..369). Away became active and turned the living TV off/changed power through production state, then Home was restored before the same Living navigation and `sofa-living` selection; colored model and furniture remain visible across the central canvas. | Exact size; document width 390; header and toolbar contents fit; upper dock bottom 258, entity top 597, leaving 339 px; entity bottom 698 and device dock top 706 do not overlap; no console/page/request errors. |

Screenshot SHA-256 values:

- desktop: `571e01b730e947f616d160c9ae3a91ffd47cda9d08db5c0304f2deca069b7b58`
- mobile: `4f0d84865309231d96db174c2bf2932fbc56cfa27a36b1051ec5d4c9c5338455`

Full-screenshot color distributions remained material-diverse after the mobile header fix: desktop `nearWhiteRatio=0.006549839253386603`, `materialColorRatio=0.29317041481990136`; mobile `nearWhiteRatio=0.004341924206924765`, `materialColorRatio=0.2975659191490944`.

## Codex MCP registration

The required bundled CLI returned:

```text
oh-my-home-blender
  enabled: true
  transport: stdio
  command: /Users/croodslee/.volta/tools/image/node/20.19.0/bin/node
  args: /Users/croodslee/Projects/Vibe Coding/oh-my-home/mcp-server/dist/server.js
  cwd: -
  env: -
  remove: codex mcp remove oh-my-home-blender
```

The global registration intentionally targets the stable main-worktree path. Task 13 smoke runs this worktree's compiled server; the stable path receives it only after controller merge. No global configuration was rewritten.

## Commit lineage through Task 13

- Task 1: `527b402d7bef03c4b90b281dae60701fe7b35049`, `364590e5345f490a7f915149cb09c8bd40671bfd`
- Task 2: `e776a4d6fd77fc3f03ceb4330b4c2dacf146382b`, `4ddc138ad8d297dcaf3e744792cd3b98e379633d`
- Task 3: `d4af38ffa311ad2c2fec8bf9da9590ffcd85e83f`, `0f25843ebad61375bd32bc0c3a8c659ed90b314c`
- Task 4: `f9eda61865c074914821797c0f7416a87bfe8264`, `d227396dc743de7393f8027bea21eae2b00d2c8a`
- Task 5: `474f0f37ca9f252e3f79d9db755cf6a4a982fa19`
- Task 6: `9b3b79ddcd073fc5fb7456e7804ae9eb40cd8874`, `8ef3bde6ee46e746a5e8eff55f0fcbe0fd2319d1`, `1db82b9beaa73df65e7c000f94f94130ad146abc`
- Task 7: `c21862bdd88c496dd8135790203769c8c4fd5535`, `5f71eaa26b0b51c5581f98d9eb0e05388eea5f46`, `a8ead1867a9b592c3d09a1a1f4d773b5f7324441`
- Task 8: `dfaed5b6ea09db25136a309dc059a10c2adb9a60`, `26185b972bb360e448fa0c18571a5296b74340ef`, `fb2a3c170bd03fb43115cc4e082b5b58e0c701b1`
- Task 9: `02bb7eb5322620f28dbb96a880b1f7b16e668fcb`, `c3746987fbbacb1f751dc6754aa7c93511561456`, `c24df45554dec1d49506c37b9e1225d32a07fcd3`
- Task 10: `4e35a1fb82862db17d3138c193a943c6009e7c10`
- Task 11: `5934b3247d7f83fcdafce810c96f7607c439db24`, `67629699ee495b085e3fc8a3cf6b69bc97de5f03`
- Task 12: `5e305af3cb83669c65fd7f6657e8fc5f493c0c20`, `c2d7600f98117bfa03557cf936e6dbf2bf5a5509`
- Task 13: `ff461f7b0d8a0612e6525aef8737cbbdca80097e`

## Remaining warnings

- Vite reports one approximately 1.23 MB JavaScript chunk (about 245 kB gzip). It does not fail verification; code splitting is a later performance follow-up.
- Deferred final-review context remains for the room-ID representative choice, camera degenerate/aspect and resize-refit guards, and older boundary/failure-path test minors. The room-focus clipping and Task 8 preview-light items that became load-bearing were fixed here.
- The read-only dependency audit found root production dependencies clean and three moderate transitive MCP alerts under `@hono/node-server`/AJV. This local STDIO server does not expose Hono static serving or enable AJV `$data`; pinned SDK compatibility remains unchanged and no force audit fix was used.
- Playwright's wrapper emits the existing `NO_COLOR`/`FORCE_COLOR` warning; it does not affect browser results.
