import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';


const MAX_GLB_BYTES = 20 * 1024 * 1024;


function fail(message) {
  process.stderr.write(`${JSON.stringify({ ok: false, code: 'EXPORT_INVALID', message })}\n`);
  process.exitCode = 1;
}


async function main() {
  const [glbPath, manifestPath, ...extraArguments] = process.argv.slice(2);
  if (!glbPath || !manifestPath || extraArguments.length) {
    throw new Error('usage: validate-glb.mjs <house.glb> <manifest.json>');
  }

  const [glb, manifestText] = await Promise.all([
    readFile(glbPath),
    readFile(manifestPath, 'utf8'),
  ]);
  if (glb.length < 12) {
    throw new Error('GLB header is truncated');
  }
  if (glb.toString('ascii', 0, 4) !== 'glTF') {
    throw new Error('GLB magic must be glTF');
  }
  if (glb.readUInt32LE(4) !== 2) {
    throw new Error('GLB version must be 2');
  }
  if (glb.readUInt32LE(8) !== glb.length) {
    throw new Error('GLB declared byte length does not match the file');
  }
  if (glb.length > MAX_GLB_BYTES) {
    throw new Error('GLB exceeds 20 MB');
  }

  const manifest = JSON.parse(manifestText);
  const expectedHash = manifest?.hashes?.['house.glb'];
  if (typeof expectedHash !== 'string') {
    throw new Error('manifest house.glb hash is missing');
  }
  const actualHash = createHash('sha256').update(glb).digest('hex');
  if (actualHash !== expectedHash) {
    throw new Error('manifest house.glb hash does not match');
  }
  process.stdout.write(`${JSON.stringify({ ok: true, bytes: glb.length, sha256: actualHash })}\n`);
}


main().catch((error) => fail(error.message));
