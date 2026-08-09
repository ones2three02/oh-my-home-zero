# Blender MCP + Three.js Interior Design Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (\`- [ ]\`) syntax for tracking.

**Goal:** Build a deterministic Codex → MCP → Blender → GLB → Three.js pipeline that generates and displays a validated 128㎡ three-bedroom, two-living-space, two-bathroom home.

**Architecture:** A TypeScript STDIO MCP server owns validated project mutations and launches a fresh Blender 4.5.12 background process for every build. Blender converts the Y-Up JSON model into Z-Up scene geometry, exports a metadata-rich GLB and preview image, and publishes only validated artifacts. The existing Three.js app loads the GLB and keeps smart-device interaction as a separate overlay.

**Tech Stack:** Node.js 20.19.0, npm 11.17.0, Vite 6.4.3, Three.js 0.174.x, TypeScript 5.8.3, MCP TypeScript SDK 1.29.0, Zod 3.25.76, Ajv 8.17.1, Vitest 3.2.4, Playwright 1.54.2, Blender 4.5.12 LTS arm64, Blender Python API, standard GLB 2.0.

## Global Constraints

- Authoritative design: docs/superpowers/specs/2026-08-09-blender-mcp-threejs-interior-design.md.
- Keep units in meters and the external coordinate system right-handed with Y-Up and X/Z on the floor plane.
- Convert coordinates only through blender/coordinates.py; Blender-native scene data is Z-Up.
- Use JSON Schema Draft 2020-12 with additionalProperties false for business objects.
- Expose exactly these required tools: create_room, create_wall, create_door, create_window, add_material, add_furniture, export_glb, render_preview.
- Also expose validate_house, build_house, and get_build_status.
- MCP transport is local STDIO; stdout contains protocol messages only.
- Do not accept arbitrary Python, executable paths, or output paths from MCP input.
- A failed build must not replace the last successful build.
- GLB must be at most 20 MB and at most 150,000 triangles.
- The preview is 1280×720.
- Preserve the current smart-device store, controls, dialogs, and visual effects.
- The image-to-house.json parser is outside this plan.
- Each task ends with its own verification and one focused Conventional Commit using feat:, fix:, refactor:, docs:, or test:.

## File Map

### Repository and test harness

- Create .gitignore for generated assets, dependencies, and local analysis output.
- Modify package.json for unit, browser, Blender, and aggregate verification commands.
- Create playwright.config.js for a Vite-backed browser test server.
- Create tests/e2e/baseline.spec.js for the pre-migration canvas smoke test.

### Schemas and domain layer

- Create schemas/house.schema.json as the root project schema.
- Create schemas/material.schema.json and schemas/furniture.schema.json as referenced definitions.
- Create schemas/mcp-tools.schema.json as the auditable tool-contract catalog.
- Create mcp-server/src/domain/types.ts for shared TypeScript domain types.
- Create mcp-server/src/schema-validator.ts for Ajv validation.
- Create mcp-server/src/domain/geometry-validation.ts for non-Blender geometry checks.
- Create mcp-server/src/project-store.ts for safe, atomic project persistence.
- Create mcp-server/src/mutation-service.ts for entity creation.

### Blender layer

- Create blender/coordinates.py for the only Y-Up/Z-Up transform.
- Create blender/scene_builder.py for scene reset, collections, naming, and metadata.
- Create blender/geometry/floors.py, walls.py, and openings.py for architecture.
- Create blender/materials/builder.py for Principled BSDF materials.
- Create blender/furniture/catalog.py and builders.py for low-poly furniture.
- Create blender/exporters/glb.py, preview.py, and manifest.py for artifacts.
- Create blender/build_house.py as the single Blender entry point.

### MCP layer

- Create mcp-server/src/blender-runner.ts for bounded child-process execution.
- Create mcp-server/src/build-service.ts for locks, staging, validation, and publication.
- Create mcp-server/src/tools/entity-tools.ts and build-tools.ts for handlers.
- Create mcp-server/src/tools/register-tools.ts and server.ts for STDIO registration.
- Create mcp-server/scripts/smoke-client.mjs for real protocol verification.

### Three.js layer

- Create src/3d/HouseLoader.js for GLB loading and room metadata indexing.
- Create src/3d/InteractionManager.js for device-first and entity-second picking.
- Create src/3d/RoomNavigator.js for room-bound camera movement.
- Create src/3d/SelectionHighlighter.js for reversible selection state.
- Create src/ui/EntityPanel.js for selected-object details.
- Modify src/3d/SceneManager.js, src/ui/Dashboard.js, and src/main.js.
- Remove the legacy HouseModel and FurnitureFactory only after all replacement tests pass and no imports remain.

---

### Task 1: Establish the Repository Baseline and Test Harness

**Files:**
- Create: .gitignore
- Modify: package.json
- Create: playwright.config.js
- Create: tests/e2e/baseline.spec.js
- Track: index.html, package-lock.json, package.json, src/**

**Interfaces:**
- Consumes: the current Vite application and existing npm lockfile.
- Produces: npm run build, npm run test:unit, npm run test:e2e, npm run test:blender, and npm run verify.

- [ ] **Step 1: Record the current build result**

Run:

~~~bash
npm run build
~~~

Expected: PASS with the existing Vite large-chunk warning and no compilation errors.

- [ ] **Step 2: Add generated-path exclusions**

Create .gitignore with:

~~~gitignore
node_modules/
dist/
build/
graphify-out/
playwright-report/
test-results/
.DS_Store
*.blend1
*.log
~~~

- [ ] **Step 3: Install and register the root test harness**

Run:

~~~bash
npm install --save-dev vitest@3.2.4 @playwright/test@1.54.2
npx playwright install chromium
~~~

Modify package.json scripts to contain:

~~~json
{
  "dev": "vite",
  "build": "vite build",
  "preview": "vite preview",
  "test:unit": "vitest run",
  "test:e2e": "playwright test",
  "test:blender": "node scripts/run-blender-tests.mjs",
  "verify": "npm run test:unit && npm run build && npm run test:e2e"
}
~~~

- [ ] **Step 4: Add a browser baseline test**

Create playwright.config.js:

~~~javascript
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL: 'http://127.0.0.1:4173' },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1',
    port: 4173,
    reuseExistingServer: false
  }
});
~~~

Create tests/e2e/baseline.spec.js:

~~~javascript
import { test, expect } from '@playwright/test';

test('renders the existing Three.js canvas', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#canvas-container canvas')).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Unhandled');
});
~~~

- [ ] **Step 5: Verify and commit the baseline**

Run:

~~~bash
npm run test:e2e
npm run build
git add .gitignore index.html package.json package-lock.json playwright.config.js src tests/e2e/baseline.spec.js
git commit -m "feat: establish threejs project baseline"
~~~

Expected: browser test and build pass; node_modules, dist, build, and graphify-out remain untracked and ignored.

### Task 2: Add the MCP Package, JSON Schemas, and Schema Tests

**Files:**
- Create: mcp-server/package.json
- Create: mcp-server/tsconfig.json
- Create: mcp-server/src/domain/types.ts
- Create: mcp-server/src/schema-validator.ts
- Create: mcp-server/tests/schema-validator.test.ts
- Create: mcp-server/tests/fixtures/minimal-valid-house.json
- Create: mcp-server/tests/fixtures/invalid-door-house.json
- Create: schemas/house.schema.json
- Create: schemas/material.schema.json
- Create: schemas/furniture.schema.json
- Create: schemas/mcp-tools.schema.json

**Interfaces:**
- Consumes: JSON text or unknown JavaScript values.
- Produces: validateHouseDocument(value: unknown): ValidationResult and normalized HouseDocument types.

- [ ] **Step 1: Create the isolated MCP package**

Create mcp-server/package.json:

~~~json
{
  "name": "@oh-my-home/blender-mcp",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "start": "node dist/server.js",
    "test": "vitest run",
    "typecheck": "tsc -p tsconfig.json --noEmit"
  },
  "dependencies": {
    "@modelcontextprotocol/sdk": "1.29.0",
    "ajv": "8.17.1",
    "ajv-formats": "3.0.1",
    "zod": "3.25.76"
  },
  "devDependencies": {
    "@types/node": "22.15.30",
    "typescript": "5.8.3",
    "vitest": "3.2.4"
  }
}
~~~

Create mcp-server/tsconfig.json:

~~~json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "outDir": "dist",
    "strict": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "declaration": true,
    "sourceMap": true
  },
  "include": ["src/**/*.ts"]
}
~~~

Run:

~~~bash
npm install --prefix mcp-server
~~~

- [ ] **Step 2: Write failing schema tests**

Create mcp-server/tests/schema-validator.test.ts:

~~~typescript
import { describe, expect, it } from 'vitest';
import valid from './fixtures/minimal-valid-house.json';
import invalid from './fixtures/invalid-door-house.json';
import { validateHouseDocument } from '../src/schema-validator.js';

describe('validateHouseDocument', () => {
  it('accepts a closed one-room house', () => {
    expect(validateHouseDocument(valid)).toEqual({ valid: true, errors: [] });
  });

  it('rejects a door without a wallId', () => {
    const result = validateHouseDocument(invalid);
    expect(result.valid).toBe(false);
    expect(result.errors.some((error) => error.path.includes('wallId'))).toBe(true);
  });
});
~~~

Run:

~~~bash
npm test --prefix mcp-server -- --run tests/schema-validator.test.ts
~~~

Expected: FAIL because schema-validator.ts does not exist.

- [ ] **Step 3: Define the JSON contracts**

Create Draft 2020-12 schemas with these required invariants:

- house.schema.json requires schemaVersion 1.0.0, project, units meters, coordinateSystem Y_UP_RIGHT_HANDED, defaults, materials, rooms, walls, doors, windows, and furniture.
- Room polygons require at least three unique X/Z points.
- Walls require start, end, thickness greater than 0, height greater than 0, and exterior boolean.
- Doors require wallId, offset, width, height, hinge, and swingDegrees.
- Windows require wallId, offset, width, height, and sillHeight.
- Material texture paths reject absolute paths and any segment equal to two dots.
- Furniture requires catalogId, roomId, position, rotationY, and scale.
- mcp-tools.schema.json contains input and output definitions for all eleven tool names.

Use $id values rooted at https://oh-my-home.local/schemas/ and reference material.schema.json and furniture.schema.json from house.schema.json.

- [ ] **Step 4: Implement strict schema validation**

Create mcp-server/src/schema-validator.ts around Ajv 2020:

~~~typescript
export type ValidationCode =
  | 'SCHEMA_INVALID'
  | 'REFERENCE_INVALID'
  | 'GEOMETRY_INVALID'
  | 'RESOURCE_INVALID';

export interface ValidationIssue {
  code: ValidationCode;
  path: string;
  message: string;
  entityId?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
}

export function validateHouseDocument(value: unknown): ValidationResult {
  const valid = validateHouse(value);
  return {
    valid: Boolean(valid),
    errors: valid
      ? []
      : (validateHouse.errors ?? []).map((error) => ({
          code: 'SCHEMA_INVALID',
          path: error.instancePath || '/',
          message: error.message ?? 'schema validation failed'
        }))
  };
}
~~~

Load all four schemas from the repository path resolved from import.meta.url; do not depend on process.cwd().

- [ ] **Step 5: Run schema and type checks**

Run:

~~~bash
npm test --prefix mcp-server -- --run tests/schema-validator.test.ts
npm run typecheck --prefix mcp-server
~~~

Expected: PASS.

- [ ] **Step 6: Commit**

~~~bash
git add schemas mcp-server/package.json mcp-server/package-lock.json mcp-server/tsconfig.json mcp-server/src/domain/types.ts mcp-server/src/schema-validator.ts mcp-server/tests
git commit -m "feat: define house and mcp schemas"
~~~

### Task 3: Implement Geometry Validation and Atomic Project Storage

**Files:**
- Create: mcp-server/src/domain/geometry-validation.ts
- Create: mcp-server/src/domain/exterior-area.ts
- Create: mcp-server/src/project-store.ts
- Create: mcp-server/src/mutation-service.ts
- Create: mcp-server/tests/geometry-validation.test.ts
- Create: mcp-server/tests/project-store.test.ts
- Create: mcp-server/tests/mutation-service.test.ts

**Interfaces:**
- Consumes: HouseDocument and projectId.
- Produces: validateHouseGeometry(house): ValidationIssue[], calculateExteriorArea(walls): number, ProjectStore.readHouse(), ProjectStore.writeHouseAtomic(), and MutationService create methods.

- [ ] **Step 1: Write failing geometry tests**

Cover:

~~~typescript
it('computes a closed exterior wall loop with shoelace area', () => {
  expect(calculateExteriorArea(rectangleExteriorWalls(10, 12.8))).toBeCloseTo(128, 6);
});

it('rejects overlapping openings on one wall', () => {
  const issues = validateHouseGeometry(houseWithOverlappingDoorAndWindow());
  expect(issues).toContainEqual(expect.objectContaining({
    code: 'GEOMETRY_INVALID',
    entityId: 'window-1'
  }));
});

it('rejects a self-intersecting room polygon', () => {
  const issues = validateHouseGeometry(houseWithBowTieRoom());
  expect(issues.some((issue) => issue.path === '/rooms/0/polygon')).toBe(true);
});
~~~

Run the file and confirm missing exports fail.

- [ ] **Step 2: Implement pure geometry checks**

Implement:

~~~typescript
export function validateHouseGeometry(house: HouseDocument): ValidationIssue[];
export function calculateExteriorArea(walls: Wall[]): number;
export function polygonArea(points: PlanPoint[]): number;
export function segmentsIntersect(a1: PlanPoint, a2: PlanPoint, b1: PlanPoint, b2: PlanPoint): boolean;
~~~

Use a 0.001 m snap tolerance. Validate wall length, closed exterior loop, room self-intersection, opening bounds, opening overlap, material references, wall references, and room references.

- [ ] **Step 3: Write failing storage tests**

Test that projectId ../outside is rejected, a valid project resolves under examples/, and a failed validation leaves the previous house.json bytes unchanged.

Use a temporary directory created with mkdtemp; never point tests at the real examples directory.

- [ ] **Step 4: Implement ProjectStore**

Expose:

~~~typescript
export class ProjectStore {
  constructor(private readonly projectsRoot: string) {}
  resolveProjectDir(projectId: string): string;
  async readHouse(projectId: string): Promise<HouseDocument>;
  async writeHouseAtomic(projectId: string, house: HouseDocument): Promise<void>;
}
~~~

Write to house.json.tmp-<random>, fsync the file, rename it over house.json, then fsync the parent directory. Delete only the explicit temporary file on failure.

- [ ] **Step 5: Implement mutation methods with conflict semantics**

Expose methods named createRoom, createWall, createDoor, createWindow, addMaterial, and addFurniture. Each method:

1. Reads the current document.
2. Rejects duplicate IDs with code REFERENCE_INVALID.
3. Appends one entity.
4. Runs schema and geometry validation.
5. Atomically persists only on success.
6. Returns projectId, entityId, and warnings.

- [ ] **Step 6: Verify and commit**

~~~bash
npm test --prefix mcp-server -- --run tests/geometry-validation.test.ts tests/project-store.test.ts tests/mutation-service.test.ts
npm run typecheck --prefix mcp-server
git add mcp-server/src mcp-server/tests
git commit -m "feat: add validated house project storage"
~~~

### Task 4: Author the Canonical 128㎡ House

**Files:**
- Create: examples/house-128/house.json
- Create: examples/house-128/assets/.gitkeep
- Create: mcp-server/tests/house-128.test.ts

**Interfaces:**
- Consumes: the schemas and geometry functions from Tasks 2–3.
- Produces: one authoritative, validated house-128 project used by Blender, MCP, and browser tests.

- [ ] **Step 1: Write the failing fixture acceptance test**

Assert:

~~~typescript
expect(result.valid).toBe(true);
expect(geometryIssues).toEqual([]);
expect(calculateExteriorArea(house.walls.filter((wall) => wall.exterior)))
  .toBeCloseTo(128.01, 2);
expect(house.rooms.filter((room) => room.type === 'bedroom')).toHaveLength(3);
expect(house.rooms.filter((room) => room.type === 'bathroom')).toHaveLength(2);
expect([...new Set(house.rooms.map((room) => room.type))]).toEqual(
  expect.arrayContaining(
    ['bedroom', 'living', 'dining', 'bathroom', 'kitchen', 'foyer', 'balcony']
  )
);
~~~

Run and expect failure because the fixture does not exist.

- [ ] **Step 2: Define the exact exterior loop**

Use these ordered X/Z vertices in meters:

~~~text
(-4.95,-5.85) -> (4.95,-5.85) -> (4.95,-1.10) ->
(7.05,-1.10) -> (7.05,1.10) -> (4.95,1.10) ->
(4.95,5.85) -> (2.85,5.85) -> (2.85,7.65) ->
(-1.35,7.65) -> (-1.35,5.85) -> (-4.95,5.85) ->
(-4.95,-5.85)
~~~

Create one exterior wall per segment. The main rectangle contributes 115.83㎡, the entry extension 4.62㎡, and the balcony 7.56㎡, totaling 128.01㎡.

- [ ] **Step 3: Add rooms with target areas**

Use stable IDs and these target areas:

| ID | Type | Target area |
| --- | --- | ---: |
| bedroom-primary | bedroom | 16.8 |
| bedroom-1 | bedroom | 11.2 |
| bedroom-2 | bedroom | 10.1 |
| living | living | 20.5 |
| dining | dining | 13.4 |
| bathroom-primary | bathroom | 4.2 |
| bathroom-guest | bathroom | 4.5 |
| kitchen | kitchen | 7.0 |
| foyer | foyer | 2.8 |
| balcony | balcony | 7.56 |
| circulation | circulation | remaining accessible floor |

Use these counter-clockwise room polygons; rectangle notation means the four corners of the stated X/Z bounds:

| ID | Polygon |
| --- | --- |
| bedroom-primary | rectangle X -4.95..-1.35, Z 1.1833..5.85 |
| bedroom-1 | rectangle X -4.95..-1.65, Z -5.85..-2.45 |
| bedroom-2 | rectangle X 0.15..3.15, Z -5.85..-2.4833 |
| living | rectangle X -1.35..2.85, Z 0.9690..5.85 |
| dining | rectangle X -1.35..2.85, Z -2.45..0.7405 |
| bathroom-primary | rectangle X -4.95..-3.15, Z -2.45..-0.1167 |
| bathroom-guest | rectangle X -1.65..0.15, Z -5.85..-3.35 |
| kitchen | rectangle X 3.15..4.95, Z -5.85..-1.9611 |
| foyer | rectangle X 5.20..6.80, Z -0.875..0.875 |
| balcony | rectangle X -1.35..2.85, Z 5.85..7.65 |
| circulation | (-3.15,-2.45), (-1.35,-2.45), (-1.35,0.7405), (2.85,0.7405), (2.85,-1.9611), (4.95,-1.9611), (4.95,5.85), (2.85,5.85), (2.85,0.9690), (-1.35,0.9690), (-1.35,1.1833), (-3.15,1.1833) |

Create interior walls from the shared room boundaries and split a boundary wherever endpoints differ by more than the 0.001 m snap tolerance. Every door references one of these real partition walls. Add seven interior doors and six exterior windows; keep every opening edge at least 0.15 m from a wall endpoint and keep 0.10 m between adjacent openings.

- [ ] **Step 4: Add materials and furniture**

Add material IDs marble-light, wood-oak, tile-gray, wall-warm-white, metal-dark, glass-clear, fabric-beige, and sanitary-white.

Add these catalog items with stable IDs and room references: primary bed, two secondary beds, primary wardrobe, living sofa, coffee table, TV cabinet, dining table, six dining chairs, kitchen base cabinets, kitchen sink, two toilets, two vanities, and balcony table with two chairs.

- [ ] **Step 5: Validate and commit**

~~~bash
npm test --prefix mcp-server -- --run tests/house-128.test.ts
npm run typecheck --prefix mcp-server
git add examples/house-128 mcp-server/tests/house-128.test.ts
git commit -m "feat: add canonical 128 square meter house"
~~~

Expected: schema, reference, geometry, room-count, and area assertions pass.

### Task 5: Install Blender 4.5.12 and Implement Coordinate/Scene Foundations

**Files:**
- Create: scripts/resolve-blender.mjs
- Create: scripts/run-blender-tests.mjs
- Create: blender/coordinates.py
- Create: blender/scene_builder.py
- Create: blender/tests/run.py
- Create: blender/tests/test_coordinates.py
- Create: blender/tests/test_scene_builder.py

**Interfaces:**
- Consumes: Y-Up vectors and HouseDocument entity metadata.
- Produces: to_blender_position(), from_blender_position(), reset_scene(), ensure_collections(), and create_entity_object().

- [ ] **Step 1: Install the pinned official arm64 Blender build**

The machine is arm64 and Blender is absent. Download from the official Blender 4.5 LTS release directory, verify the official checksum, mount to a task-specific temporary directory, and install as Blender-4.5.app:

~~~bash
blender_tmp=$(mktemp -d)
curl -fL -o "$blender_tmp/blender.dmg" https://download.blender.org/release/Blender4.5/blender-4.5.12-macos-arm64.dmg
curl -fL -o "$blender_tmp/blender.sha256" https://download.blender.org/release/Blender4.5/blender-4.5.12.sha256
rg 'blender-4.5.12-macos-arm64.dmg' "$blender_tmp/blender.sha256" | sed 's#blender-4.5.12-macos-arm64.dmg#blender.dmg#' > "$blender_tmp/check.sha256"
(cd "$blender_tmp" && shasum -a 256 -c check.sha256)
mkdir "$blender_tmp/mount"
hdiutil attach "$blender_tmp/blender.dmg" -nobrowse -mountpoint "$blender_tmp/mount"
ditto "$blender_tmp/mount/Blender.app" /Applications/Blender-4.5.app
hdiutil detach "$blender_tmp/mount"
/Applications/Blender-4.5.app/Contents/MacOS/Blender --version
~~~

Expected: the first version line is Blender 4.5.12. If macOS blocks the first launch, open the signed application once through Finder, close it, and rerun the version command.

- [ ] **Step 2: Add a deterministic resolver**

scripts/resolve-blender.mjs must prefer BLENDER_BIN, then /Applications/Blender-4.5.app/Contents/MacOS/Blender, verify the reported major/minor is 4.5, and print only the resolved path on stdout.

- [ ] **Step 3: Write failing Blender Python tests**

Test the exact transform:

~~~python
def test_y_up_to_blender_z_up(self):
    self.assertEqual(to_blender_position((2.0, 3.0, 4.0)), (2.0, -4.0, 3.0))

def test_round_trip(self):
    point = (-1.2, 0.8, 6.1)
    self.assertEqual(from_blender_position(to_blender_position(point)), point)
~~~

Test reset_scene leaves one HouseRoot collection with child collections Architecture, Rooms, Walls, Doors, Windows, Furniture, and Lights.

- [ ] **Step 4: Implement coordinate and scene helpers**

coordinates.py owns every axis conversion. scene_builder.py must:

- Remove all objects and orphaned collections from the new factory-startup scene.
- Create the exact collection hierarchy.
- Name entity objects as entityType__entityId.
- Write entityId, entityType, roomId, and displayName custom properties when present.

- [ ] **Step 5: Add the Blender test runner and verify**

scripts/run-blender-tests.mjs resolves Blender and executes:

~~~text
Blender --factory-startup --background --python blender/tests/run.py
~~~

The Python runner loads every blender/tests/test_*.py suite and exits with status 1 on failure.

Run:

~~~bash
npm run test:blender
~~~

Expected: all coordinate and scene foundation tests pass.

- [ ] **Step 6: Commit**

~~~bash
git add scripts blender/coordinates.py blender/scene_builder.py blender/tests
git commit -m "feat: add blender scene foundations"
~~~

### Task 6: Generate Floors, Walls, Doors, and Windows

**Files:**
- Create: blender/geometry/__init__.py
- Create: blender/geometry/floors.py
- Create: blender/geometry/walls.py
- Create: blender/geometry/openings.py
- Create: blender/tests/fixtures/single-room.json
- Create: blender/tests/test_architecture.py

**Interfaces:**
- Consumes: validated room, wall, door, and window dictionaries.
- Produces: build_floor(room, material), build_wall_segments(wall, openings), build_door(door, wall), and build_window(window, wall).

- [ ] **Step 1: Write failing architecture tests**

For a 4 m wall with a 0.9 m door starting at offset 1.0 m, assert object names and local spans:

~~~python
self.assertEqual(
    sorted(obj.name for obj in wall_objects),
    ['wall__wall-south__header__door-main',
     'wall__wall-south__left',
     'wall__wall-south__right']
)
self.assertAlmostEqual(left_length, 1.0, places=6)
self.assertAlmostEqual(right_length, 2.1, places=6)
~~~

For a window, assert left, right, sill, and header wall pieces plus a glass mesh. For a rectangular room, assert floor area 16.0 m² and upward-facing normals.

- [ ] **Step 2: Implement floor triangulation**

Build a mesh from the X/Z polygon after coordinate conversion. Reject fewer than three unique points, triangulate the ngon, update normals, and assign one material slot.

- [ ] **Step 3: Implement wall segmentation**

Sort openings by wall-local start position. Generate solid intervals below, beside, and above openings without Boolean modifiers. Reject any negative or zero-length interval instead of emitting degenerate geometry.

- [ ] **Step 4: Implement doors and windows**

Doors contain a frame, panel, and handle grouped under door__<id>. Windows contain frame rails and glass grouped under window__<id>. Copy entity metadata to the root object and roomId when supplied.

- [ ] **Step 5: Run Blender tests and commit**

~~~bash
npm run test:blender
git add blender/geometry blender/tests/fixtures/single-room.json blender/tests/test_architecture.py
git commit -m "feat: generate blender architectural geometry"
~~~

### Task 7: Add PBR Materials and Low-Poly Furniture

**Files:**
- Create: blender/materials/__init__.py
- Create: blender/materials/builder.py
- Create: blender/furniture/__init__.py
- Create: blender/furniture/catalog.py
- Create: blender/furniture/builders.py
- Create: blender/tests/test_materials.py
- Create: blender/tests/test_furniture.py

**Interfaces:**
- Consumes: Material and Furniture configurations.
- Produces: build_material(config), build_furniture(item, catalog), and a catalog containing every furniture type used by house-128.

- [ ] **Step 1: Write failing material tests**

Assert that marble-light creates a node-based material with a Principled BSDF base color, roughness, and metalness matching JSON. Assert glass-clear uses transmission and alpha settings and that a texture path outside assets is rejected before bpy.data.images.load.

- [ ] **Step 2: Implement material creation**

Cache materials by stable ID. Support baseColor hex, roughness, metalness, opacity, transmission, and optional baseColorTexture. Resolve textures against examples/<projectId>/assets and verify containment after realpath resolution.

- [ ] **Step 3: Write failing furniture tests**

For each required catalog ID, build at scale 1 and assert:

- Root name furniture__<entityId>.
- Root metadata includes entityType furniture and roomId.
- Bound dimensions are positive.
- Mesh count is at least one.
- No single item exceeds 10,000 triangles.

- [ ] **Step 4: Implement the catalog and builders**

Create builders for bed-double, bed-single, wardrobe, sofa-three-seat, coffee-table, tv-cabinet, dining-table, dining-chair, kitchen-base-cabinet, sink, toilet, vanity, balcony-table, and balcony-chair. Use primitive boxes, cylinders, and bevel modifiers; do not download external assets.

- [ ] **Step 5: Verify and commit**

~~~bash
npm run test:blender
git add blender/materials blender/furniture blender/tests/test_materials.py blender/tests/test_furniture.py
git commit -m "feat: add blender materials and furniture"
~~~

### Task 8: Build, Export, Preview, and Validate Artifacts

**Files:**
- Create: blender/exporters/__init__.py
- Create: blender/exporters/glb.py
- Create: blender/exporters/preview.py
- Create: blender/exporters/manifest.py
- Create: blender/validation.py
- Create: blender/build_house.py
- Create: blender/tests/test_build_pipeline.py
- Create: scripts/validate-glb.mjs

**Interfaces:**
- Consumes: --input, --output, --build-id command arguments.
- Produces: house.glb, preview.png, manifest.json, blender.log, and a zero/non-zero process result.

- [ ] **Step 1: Write a failing full-pipeline test**

Invoke build_house.py against the single-room fixture, import struct from the Python standard library, and assert:

~~~python
self.assertTrue((output / 'house.glb').is_file())
self.assertTrue((output / 'preview.png').is_file())
png = (output / 'preview.png').read_bytes()
self.assertEqual(png[:8], b'\x89PNG\r\n\x1a\n')
self.assertEqual(struct.unpack('>II', png[16:24]), (1280, 720))
self.assertEqual(manifest['status'], 'success')
self.assertGreater(manifest['stats']['meshCount'], 0)
self.assertLessEqual(manifest['stats']['triangleCount'], 150000)
~~~

Run and confirm failure because the entry point is absent.

- [ ] **Step 2: Implement scene orchestration**

build_house.py must parse arguments, load JSON, run schema-compatible defensive checks, reset the scene, build materials, floors, walls, openings, doors, windows, furniture, and lights, validate the scene, then call both exporters.

Any exception writes a structured error to stderr, exits non-zero, and never writes status success.

- [ ] **Step 3: Implement GLB export**

Use export_format GLB, export_extras true, visible HouseRoot objects only, applied transforms, images embedded, and Y-Up glTF conversion. Reject an empty root before export.

- [ ] **Step 4: Implement preview and manifest**

Use BLENDER_EEVEE_NEXT, a transparent-disabled 1280×720 PNG, an axonometric camera fitted from the HouseRoot world-space bounding box, one sun light, and one area fill light.

manifest.json contains schemaVersion, projectId, buildId, status, Blender version, startedAt, finishedAt, meshCount, materialCount, triangleCount, bounds, and SHA-256 hashes for house.glb and preview.png.

- [ ] **Step 5: Add independent GLB validation**

scripts/validate-glb.mjs reads the GLB header, checks magic glTF, version 2, declared byte length, file size at most 20 MB, and compares the manifest hash. Browser E2E in Task 12 provides full GLTFLoader parsing.

- [ ] **Step 6: Verify the canonical house**

Run:

~~~bash
blender_bin=$(node scripts/resolve-blender.mjs)
"$blender_bin" --factory-startup --background --python blender/build_house.py -- --input examples/house-128/house.json --output build/house-128/manual --build-id manual
node scripts/validate-glb.mjs build/house-128/manual/house.glb build/house-128/manual/manifest.json
npm run test:blender
~~~

Expected: valid GLB, 1280×720 PNG, at most 150,000 triangles, and no Blender Python exception.

- [ ] **Step 7: Commit**

~~~bash
git add blender/exporters blender/validation.py blender/build_house.py blender/tests/test_build_pipeline.py scripts/validate-glb.mjs
git commit -m "feat: export validated blender house artifacts"
~~~

### Task 9: Implement the Build Service and All MCP Tools

**Files:**
- Create: mcp-server/src/blender-runner.ts
- Create: mcp-server/src/build-service.ts
- Create: mcp-server/src/artifact-validator.ts
- Create: mcp-server/src/tools/entity-tools.ts
- Create: mcp-server/src/tools/build-tools.ts
- Create: mcp-server/src/tools/register-tools.ts
- Create: mcp-server/src/server.ts
- Create: mcp-server/tests/blender-runner.test.ts
- Create: mcp-server/tests/build-service.test.ts
- Create: mcp-server/tests/artifact-validator.test.ts
- Create: mcp-server/tests/tools.test.ts

**Interfaces:**
- Consumes: ProjectStore, MutationService, Blender executable, projectId, and tool payloads.
- Produces: eleven registered MCP tools and structured tool results.

- [ ] **Step 1: Write failing runner and build-service tests**

Use a fake executable fixture to verify:

- Arguments are fixed and input/output paths remain under the repository.
- stdout and stderr are captured separately.
- timeout returns BUILD_TIMEOUT.
- non-zero exit returns BLENDER_FAILED.
- simultaneous builds for one project return BUILD_BUSY.
- failed staging output does not alter build/<project>/latest.json.

artifact-validator.test.ts supplies truncated GLB, invalid magic, mismatched manifest hash, a file over 20 MB, and a valid fixture. The first four inputs must return EXPORT_INVALID; the valid fixture must return no issues.

- [ ] **Step 2: Implement BlenderRunner**

Expose:

~~~typescript
export interface BlenderRunRequest {
  projectId: string;
  buildId: string;
  inputPath: string;
  outputDir: string;
  timeoutMs: number;
}

export interface BlenderRunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}
~~~

Spawn only the resolved Blender binary with factory-startup, background, build_house.py, and the four controlled arguments. No shell mode.

- [ ] **Step 3: Implement BuildService**

BuildService validates first, creates a UUID build ID, acquires a project lock, builds into build/<project>/<buildId>.staging, calls artifact-validator.ts to validate GLB header, byte length, file size, manifest status, hashes, and triangle budget, renames staging to the final directory, atomically writes latest.json, and copies house.glb plus manifest.json into public/models/<projectId>/.

renderPreview and exportGlb may run the full deterministic pipeline but return only the requested artifact in structuredContent. buildHouse returns all artifacts.

- [ ] **Step 4: Write failing tool-contract tests**

Assert the registry exposes exactly:

~~~typescript
[
  'create_room', 'create_wall', 'create_door', 'create_window',
  'add_material', 'add_furniture', 'export_glb', 'render_preview',
  'validate_house', 'build_house', 'get_build_status'
]
~~~

Assert duplicate IDs map to REFERENCE_INVALID and malformed inputs map to SCHEMA_INVALID without launching Blender.

- [ ] **Step 5: Register tools with Zod and structured results**

Use McpServer.registerTool. Every handler returns:

~~~typescript
{
  content: [{ type: 'text', text: summary }],
  structuredContent: {
    ok,
    projectId,
    entityId,
    buildId,
    warnings,
    artifacts,
    error
  }
}
~~~

server.ts writes diagnostics to stderr and connects through StdioServerTransport.

- [ ] **Step 6: Verify and commit**

~~~bash
npm test --prefix mcp-server
npm run typecheck --prefix mcp-server
npm run build --prefix mcp-server
git add mcp-server/src mcp-server/tests
git commit -m "feat: expose blender house mcp tools"
~~~

### Task 10: Verify Real STDIO and Register the MCP Server with Codex

**Files:**
- Create: mcp-server/scripts/smoke-client.mjs
- Create: README.md
- External configuration: /Users/croodslee/.codex/config.toml

**Interfaces:**
- Consumes: compiled mcp-server/dist/server.js.
- Produces: a real MCP initialize/tools-list/validate-house smoke result and an enabled Codex MCP registration named oh-my-home-blender.

- [ ] **Step 1: Write the protocol smoke client**

Use MCP Client and StdioClientTransport to launch the actual server, call listTools, assert all eleven tool names, call validate_house for projectId house-128, assert ok true, and close both client and transport.

- [ ] **Step 2: Run the real STDIO smoke test**

~~~bash
npm run build --prefix mcp-server
node mcp-server/scripts/smoke-client.mjs
~~~

Expected: initialization succeeds, eleven tools are listed, and validate_house returns no errors.

- [ ] **Step 3: Inspect existing Codex configuration before mutation**

Run:

~~~bash
/Applications/ChatGPT.app/Contents/Resources/codex mcp list
/Applications/ChatGPT.app/Contents/Resources/codex mcp get oh-my-home-blender
~~~

Expected before first registration: get reports that the server is not configured. Do not replace surrounding config.toml content.

- [ ] **Step 4: Register with absolute stable paths**

Run:

~~~bash
/Applications/ChatGPT.app/Contents/Resources/codex mcp add oh-my-home-blender -- /Users/croodslee/.volta/tools/image/node/20.19.0/bin/node "/Users/croodslee/Projects/Vibe Coding/oh-my-home/mcp-server/dist/server.js"
~~~

The server derives the repository root from import.meta.url, so it does not depend on the caller working directory.

- [ ] **Step 5: Verify Codex loads the registration**

~~~bash
/Applications/ChatGPT.app/Contents/Resources/codex mcp get oh-my-home-blender
/Applications/ChatGPT.app/Contents/Resources/codex mcp list
~~~

Expected: enabled true, transport stdio, the pinned Node binary, and the absolute dist/server.js argument.

- [ ] **Step 6: Document and commit**

README.md records build, smoke, registration, verification, and removal commands. It identifies config.toml as Codex host configuration outside the project JSON-Schema requirement.

~~~bash
git add mcp-server/scripts/smoke-client.mjs README.md
git commit -m "docs: document codex blender mcp setup"
~~~

### Task 11: Load the Generated GLB in Three.js

**Files:**
- Create: src/3d/HouseLoader.js
- Create: src/3d/RoomNavigator.js
- Create: src/3d/__tests__/HouseLoader.test.js
- Create: src/3d/__tests__/RoomNavigator.test.js
- Modify: src/3d/SceneManager.js
- Modify: src/main.js

**Interfaces:**
- Consumes: /models/house-128/house.glb and GLB extras.
- Produces: HouseLoader.load(url), getEntityObjects(), getRoomBounds(roomId), SceneManager.fitToObject(), and RoomNavigator.focusRoom().

- [ ] **Step 1: Write failing metadata-index tests**

Use a synthetic THREE.Group with children containing userData:

~~~javascript
expect(loader.getEntity('sofa-living').userData.entityType).toBe('furniture');
expect(loader.getRoomObjects('living')).toHaveLength(3);
expect(loader.getRoomBounds('living').isEmpty()).toBe(false);
~~~

For RoomNavigator, use fake timers and assert the final camera target equals the room bounding-box center.

- [ ] **Step 2: Implement HouseLoader**

HouseLoader must:

- Load with GLTFLoader.
- Reject a GLB with no scene or no HouseRoot.
- Remove the previous loaded root before adding a new one.
- Index entityId and roomId from userData.
- Compute the full model bounds.
- Mark the root with userData.loaded = true for E2E readiness.

- [ ] **Step 3: Add fit-to-object camera support**

Add SceneManager.fitToObject(object, viewType) using Box3 bounds. Keep current axonometric and 2D views, but derive distance, near, far, maxDistance, and target from model size rather than hardcoded house dimensions.

- [ ] **Step 4: Implement RoomNavigator**

focusRoom(roomId) fetches room bounds from HouseLoader and calls SceneManager.animateCameraTo(position, target). Unknown room IDs return false and do not move the camera.

- [ ] **Step 5: Replace browser-side architecture construction**

In main.js:

- Instantiate HouseLoader and load /models/house-128/house.glb.
- Instantiate RoomNavigator after the loader.
- Do not instantiate HouseModel or FurnitureFactory.
- Keep DeviceStore, DeviceManager, DeviceDialog, ControlPanel, Dashboard, and animation callbacks.
- Show a visible retry message if GLB loading fails.

- [ ] **Step 6: Verify and commit**

~~~bash
npm run test:unit -- src/3d/__tests__/HouseLoader.test.js src/3d/__tests__/RoomNavigator.test.js
npm run build
git add src/3d/HouseLoader.js src/3d/RoomNavigator.js src/3d/__tests__ src/3d/SceneManager.js src/main.js
git commit -m "feat: load blender glb house in threejs"
~~~

### Task 12: Add Unified Picking, Highlighting, Room Navigation UI, and Browser Tests

**Files:**
- Create: src/3d/InteractionManager.js
- Create: src/3d/SelectionHighlighter.js
- Create: src/ui/EntityPanel.js
- Create: src/3d/__tests__/InteractionManager.test.js
- Create: src/3d/__tests__/SelectionHighlighter.test.js
- Modify: src/ui/Dashboard.js
- Modify: src/main.js
- Modify: index.html
- Modify: src/style.css
- Create: tests/e2e/house-viewer.spec.js

**Interfaces:**
- Consumes: device meshes, device hotspots, HouseLoader entity objects, and RoomNavigator.
- Produces: device-first click routing, entity selection, reversible highlight, metadata panel, and dynamic room focus.

- [ ] **Step 1: Write failing interaction tests**

Assert:

- A hit containing deviceId invokes onDeviceClick and not onEntityClick.
- A non-device hit with entityId invokes onEntityClick.
- A hit without either ID clears selection.
- SelectionHighlighter restores the exact previous emissive value and does not clone a material twice.

- [ ] **Step 2: Implement unified picking**

InteractionManager owns one pointermove and one click listener. It raycasts device hotspots first, device meshes second, and GLB entities third. Walk parents until deviceId or entityId is found.

Remove the RaycasterManager instantiation from main.js only after InteractionManager tests cover existing device click behavior.

- [ ] **Step 3: Implement selection and details**

SelectionHighlighter uses emissive highlight where available and a Box3Helper fallback for glass or non-emissive materials. EntityPanel displays displayName, entityType, roomId, and dimensions from a Box3.

On localhost only, main.js exposes window.__OH_MY_HOME_TEST__ with:

~~~javascript
{
  selectEntity(entityId),
  getCameraTarget(),
  modelLoadedAt,
  getModelResourceTiming()
}
~~~

The hook delegates to production services and adds no alternate rendering or picking logic.

- [ ] **Step 4: Remove hardcoded room centers**

Modify Dashboard so room chips call RoomNavigator.focusRoom(roomKey). Populate room choices from HouseLoader room IDs after loading. Reset returns to SceneManager.fitToObject(houseRoot, 'axonometric').

- [ ] **Step 5: Add desktop and mobile E2E coverage**

house-viewer.spec.js must:

1. Wait for HouseRoot userData.loaded.
2. Assert canvas and room controls are visible.
3. Click the living room control and verify the camera target marker changes.
4. Click a tagged furniture object through a deterministic test hook and verify EntityPanel text.
5. Exercise mouse wheel zoom and reset.
6. Repeat load and room navigation at 390×844.
7. Assert modelLoadedAt minus the GLB resource responseEnd is no greater than 2000 ms.
8. Assert no uncaught page errors.

- [ ] **Step 6: Verify and commit**

~~~bash
npm run test:unit
npm run build
npm run test:e2e
git add src index.html tests/e2e/house-viewer.spec.js
git commit -m "feat: add interactive room navigation"
~~~

### Task 13: Finalize Verification, Remove Proven Legacy Code, and Produce the Handoff

**Files:**
- Delete after proof: src/3d/HouseModel.js
- Delete after proof: src/3d/FurnitureFactory.js
- Delete after proof: src/3d/RaycasterManager.js
- Modify: package.json
- Modify: README.md
- Create: docs/verification/house-128-verification.md

**Interfaces:**
- Consumes: all previous task outputs.
- Produces: one repeatable verify command, clean dependency graph, generated artifacts, and an evidence-backed completion report.

- [ ] **Step 1: Prove legacy modules have no callers**

Run:

~~~bash
rg -n "HouseModel|FurnitureFactory|RaycasterManager" src index.html tests
~~~

Expected: matches only occur inside the three legacy files. If any caller remains, migrate that caller and rerun before deletion.

- [ ] **Step 2: Remove the proven-unused files**

Delete only the three explicit legacy files. Do not remove DeviceManager, DeviceStore, Dashboard, ControlPanel, or DeviceDialog.

- [ ] **Step 3: Add the aggregate verification command**

Set the package.json script to:

~~~json
{
  "verify": "npm run test:unit && npm run build && npm run test:blender && npm test --prefix mcp-server && npm run typecheck --prefix mcp-server && npm run build --prefix mcp-server && node mcp-server/scripts/smoke-client.mjs && npm run test:e2e"
}
~~~

- [ ] **Step 4: Perform a clean canonical build**

Invoke the real MCP build_house tool through smoke-client.mjs with projectId house-128. Verify:

- exterior area 128.01㎡;
- 3 bedrooms and 2 bathrooms;
- all required room types;
- house.glb no larger than 20 MB;
- triangleCount no larger than 150,000;
- preview 1280×720;
- manifest hashes match;
- latest.json points to this successful build;
- public/models/house-128/house.glb matches the successful artifact.

- [ ] **Step 5: Run complete verification**

~~~bash
npm run verify
/Applications/ChatGPT.app/Contents/Resources/codex mcp get oh-my-home-blender
git status --short
~~~

Expected: every command passes, MCP is enabled over stdio, and only intentional generated build output remains ignored.

- [ ] **Step 6: Perform visual QA**

Capture and inspect 1440×900 and 390×844 screenshots. Record paths, model visibility, navigation result, selection result, overflow status, and console errors in docs/verification/house-128-verification.md.

- [ ] **Step 7: Commit the final verification**

~~~bash
git add package.json package-lock.json README.md docs/verification public/models/house-128 src/3d src/ui tests
git commit -m "test: verify blender mcp interior pipeline"
~~~

## Completion Evidence

The implementation is complete only when all of the following are attached to the final report:

- Git commit IDs for all thirteen tasks.
- Exact Blender version output.
- npm run verify output.
- MCP get output showing enabled true and stdio transport.
- build/house-128/<buildId>/manifest.json statistics and hashes.
- Absolute paths to house.glb and preview.png.
- Desktop and mobile screenshot paths.
- Any remaining warnings, with explicit impact and follow-up.

## Source Notes

- Blender 4.5 macOS installation: https://docs.blender.org/manual/en/4.5/getting_started/installing/macos.html
- Blender 4.5 LTS official release directory: https://download.blender.org/release/Blender4.5/
- Codex MCP configuration: https://learn.chatgpt.com/docs/extend/mcp?surface=cli
- Three.js GLTFLoader source and examples: https://github.com/mrdoob/three.js/tree/dev/examples/jsm/loaders
- MCP TypeScript SDK v1.29 documentation: https://github.com/modelcontextprotocol/typescript-sdk/tree/v1.29.0/docs
