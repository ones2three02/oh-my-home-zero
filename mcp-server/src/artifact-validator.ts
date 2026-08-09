import { createHash } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const MAX_GLB_BYTES = 20 * 1024 * 1024;
export const MAX_TRIANGLES = 150_000;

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
  const issues: ArtifactValidationIssue[] = [];
  const glbPath = join(outputDir, 'house.glb');
  const previewPath = join(outputDir, 'preview.png');
  const manifestPath = join(outputDir, 'manifest.json');

  let glb: Buffer | undefined;
  let preview: Buffer | undefined;
  let manifest: BuildManifest | undefined;

  try {
    const glbStats = await lstat(glbPath);
    if (glbStats.isSymbolicLink() || !glbStats.isFile()) {
      issues.push(issue('house.glb', 'GLB artifact must be a regular file'));
    } else if (glbStats.size > MAX_GLB_BYTES) {
      issues.push(issue('house.glb', 'GLB artifact exceeds the 20 MB limit'));
    } else {
      glb = await readFile(glbPath);
    }
  } catch {
    issues.push(issue('house.glb', 'GLB artifact is missing or unreadable'));
  }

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

  try {
    const previewStats = await lstat(previewPath);
    if (previewStats.isSymbolicLink() || !previewStats.isFile()) {
      issues.push(issue('preview.png', 'preview artifact must be a regular file'));
    } else {
      preview = await readFile(previewPath);
    }
  } catch {
    issues.push(issue('preview.png', 'preview artifact is missing or unreadable'));
  }

  try {
    const manifestStats = await lstat(manifestPath);
    if (manifestStats.isSymbolicLink() || !manifestStats.isFile()) {
      issues.push(issue('manifest.json', 'manifest artifact must be a regular file'));
    } else {
      const parsed = JSON.parse(await readFile(manifestPath, 'utf8')) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        issues.push(issue('manifest.json', 'manifest must contain a JSON object'));
      } else {
        manifest = parsed as BuildManifest;
      }
    }
  } catch {
    issues.push(issue('manifest.json', 'manifest is missing or invalid JSON'));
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

  return issues;
}
