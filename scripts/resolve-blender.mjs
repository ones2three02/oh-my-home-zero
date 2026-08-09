import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';


const PINNED_BLENDER_PATH = '/Applications/Blender-4.5.app/Contents/MacOS/Blender';

const candidate = process.env.BLENDER_BIN || PINNED_BLENDER_PATH;

try {
  await access(candidate, constants.X_OK);

  const versionResult = spawnSync(candidate, ['--version'], {
    encoding: 'utf8',
  });

  if (versionResult.error) {
    throw versionResult.error;
  }
  if (versionResult.status !== 0) {
    const detail = versionResult.stderr.trim();
    throw new Error(detail || `version check exited with status ${versionResult.status}`);
  }

  const versionMatch = versionResult.stdout.match(/^Blender\s+(\d+)\.(\d+)(?:\.\d+)?/m);
  if (!versionMatch) {
    throw new Error('unable to parse Blender version output');
  }
  if (versionMatch[1] !== '4' || versionMatch[2] !== '5') {
    throw new Error(`expected Blender 4.5, received ${versionMatch[1]}.${versionMatch[2]}`);
  }

  process.stdout.write(`${candidate}\n`);
} catch (error) {
  process.stderr.write(`Unable to resolve Blender at ${candidate}: ${error.message}\n`);
  process.exitCode = 1;
}
