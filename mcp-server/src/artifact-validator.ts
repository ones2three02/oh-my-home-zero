import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';

export const MAX_GLB_BYTES = 20 * 1024 * 1024;
export const MAX_TRIANGLES = 150_000;
export const MAX_PREVIEW_BYTES = 20 * 1024 * 1024;
export const MAX_MANIFEST_BYTES = 1024 * 1024;
export const MAX_BLENDER_LOG_BYTES = 5 * 1024 * 1024;

export interface ArtifactValidationIssue {
  code: 'EXPORT_INVALID';
  path: string;
  message: string;
}

export interface ArtifactValidationContext {
  projectId: string;
  buildId: string;
}

interface BuildManifest {
  projectId?: unknown;
  buildId?: unknown;
  status?: unknown;
  stats?: { triangleCount?: unknown };
  hashes?: Record<string, unknown>;
}

export interface ValidatedBuildArtifactBytes {
  houseGlb: Buffer;
  previewPng: Buffer;
  manifestJson: Buffer;
  blenderLog: Buffer;
}

export interface BuildArtifactValidationResult {
  issues: ArtifactValidationIssue[];
  artifacts?: ValidatedBuildArtifactBytes;
}

const issue = (path: string, message: string): ArtifactValidationIssue => ({
  code: 'EXPORT_INVALID',
  path,
  message
});

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

export async function validateBuildArtifacts(
  outputDir: string,
  context: ArtifactValidationContext
): Promise<ArtifactValidationIssue[]> {
  return (await readValidatedBuildArtifacts(outputDir, context)).issues;
}

export async function readValidatedBuildArtifacts(
  outputDir: string,
  context: ArtifactValidationContext
): Promise<BuildArtifactValidationResult> {
  const issues: ArtifactValidationIssue[] = [];
  const glb = await readRegularFileNoFollow(outputDir, 'house.glb', MAX_GLB_BYTES, issues);
  const preview = await readRegularFileNoFollow(outputDir, 'preview.png', MAX_PREVIEW_BYTES, issues);
  const manifestBytes = await readRegularFileNoFollow(
    outputDir,
    'manifest.json',
    MAX_MANIFEST_BYTES,
    issues
  );
  const blenderLog = await readRegularFileNoFollow(
    outputDir,
    'blender.log',
    MAX_BLENDER_LOG_BYTES,
    issues
  );
  let manifest: BuildManifest | undefined;

  if (glb) {
    if (glb.length < 12) {
      issues.push(issue('house.glb', 'GLB header is truncated'));
    } else {
      if (glb.toString('ascii', 0, 4) !== 'glTF') {
        issues.push(issue('house.glb', 'GLB magic must be glTF'));
      }
      if (glb.readUInt32LE(4) !== 2) {
        issues.push(issue('house.glb', 'GLB version must be 2'));
      }
      if (glb.readUInt32LE(8) !== glb.length) {
        issues.push(issue('house.glb', 'GLB declared byte length must match the file size'));
      }
    }
  }

  if (manifestBytes) {
    try {
      const parsed = JSON.parse(manifestBytes.toString('utf8')) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        issues.push(issue('manifest.json', 'manifest must contain a JSON object'));
      } else {
        manifest = parsed as BuildManifest;
      }
    } catch {
      issues.push(issue('manifest.json', 'manifest contains invalid JSON'));
    }
  }

  if (manifest) {
    if (manifest.status !== 'success') {
      issues.push(issue('manifest.json#/status', 'manifest status must be success'));
    }
    if (manifest.projectId !== context.projectId) {
      issues.push(issue('manifest.json#/projectId', 'manifest projectId does not match the build request'));
    }
    if (manifest.buildId !== context.buildId) {
      issues.push(issue('manifest.json#/buildId', 'manifest buildId does not match the build request'));
    }
    const triangleCount = manifest.stats?.triangleCount;
    if (!Number.isInteger(triangleCount) || (triangleCount as number) < 0 || (triangleCount as number) > MAX_TRIANGLES) {
      issues.push(issue('manifest.json#/stats/triangleCount', 'triangle count must be an integer within the 150,000 budget'));
    }
    if (glb && manifest.hashes?.['house.glb'] !== sha256(glb)) {
      issues.push(issue('manifest.json#/hashes/house.glb', 'manifest GLB hash does not match the artifact'));
    }
    if (preview && manifest.hashes?.['preview.png'] !== sha256(preview)) {
      issues.push(issue('manifest.json#/hashes/preview.png', 'manifest preview hash does not match the artifact'));
    }
  }

  if (issues.length > 0 || !glb || !preview || !manifestBytes || !blenderLog) {
    return { issues };
  }
  return {
    issues,
    artifacts: {
      houseGlb: glb,
      previewPng: preview,
      manifestJson: manifestBytes,
      blenderLog
    }
  };
}

async function readRegularFileNoFollow(
  outputDir: string,
  filename: string,
  maximumBytes: number,
  issues: ArtifactValidationIssue[]
): Promise<Buffer | undefined> {
  let file;
  try {
    file = await open(join(outputDir, filename), constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch {
    issues.push(issue(filename, `${filename} is missing, unreadable, or a symlink`));
    return undefined;
  }
  try {
    const before = await file.stat();
    if (!before.isFile()) {
      issues.push(issue(filename, `${filename} must be a regular file`));
      return undefined;
    }
    if (before.size > maximumBytes) {
      issues.push(issue(filename, `${filename} exceeds its size limit`));
      return undefined;
    }
    const bytes = await file.readFile();
    const after = await file.stat();
    if (before.size !== bytes.length || after.size !== bytes.length) {
      issues.push(issue(filename, `${filename} changed while it was being validated`));
      return undefined;
    }
    return bytes;
  } catch {
    issues.push(issue(filename, `${filename} could not be read from its validated file descriptor`));
    return undefined;
  } finally {
    await file.close();
  }
}
