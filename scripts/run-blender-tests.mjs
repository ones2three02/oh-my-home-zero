import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';


const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const resolverPath = fileURLToPath(new URL('./resolve-blender.mjs', import.meta.url));

const resolverResult = spawnSync(process.execPath, [resolverPath], {
  cwd: projectRoot,
  encoding: 'utf8',
});

if (resolverResult.stderr) {
  process.stderr.write(resolverResult.stderr);
}
if (resolverResult.error) {
  process.stderr.write(`Unable to run Blender resolver: ${resolverResult.error.message}\n`);
  process.exit(1);
}
if (resolverResult.status !== 0) {
  process.exit(resolverResult.status ?? 1);
}

const blenderPath = resolverResult.stdout.trim();
if (!blenderPath) {
  process.stderr.write('Blender resolver returned an empty path\n');
  process.exit(1);
}

const testResult = spawnSync(
  blenderPath,
  ['--factory-startup', '--background', '--python', 'blender/tests/run.py'],
  {
    cwd: projectRoot,
    stdio: 'inherit',
  },
);

if (testResult.error) {
  process.stderr.write(`Unable to run Blender tests: ${testResult.error.message}\n`);
  process.exit(1);
}

process.exit(testResult.status ?? 1);
