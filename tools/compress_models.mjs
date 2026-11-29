// Compresses tools/models-src/*.glb -> world/models/*.glb with gltfpack (meshopt + quantization).
// Usage: node tools/compress_models.mjs [name ...]
// Needs: cd tools && npm i gltfpack   (installed locally, not global)
import { readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, 'models-src'), out = join(here, '..', 'world', 'models');
const bin = join(here, 'node_modules', 'gltfpack', 'cli.js');
const only = process.argv.slice(2).map(n => n.replace(/\.glb$/, ''));
let a = 0, b = 0;
for (const f of readdirSync(src).filter(f => f.endsWith('.glb'))) {
  const n = f.replace(/\.glb$/, '');
  if (only.length && !only.includes(n)) continue;
  // -kn keep named nodes, -km keep materials, -ke keep extras, -cc compress; -noq: no quantization, so every named node
  // stays the mesh itself with its own transform (Room.js reads geometry and local matrices by name); -kv: keep every
  // vertex attribute, so screen and board faces keep the UVs their runtime pictures need
  execFileSync(process.execPath, [bin, '-i', join(src, f), '-o', join(out, f), '-cc', '-kn', '-km', '-ke', '-kv', '-noq'], { stdio: 'pipe' });
  const s0 = statSync(join(src, f)).size, s1 = statSync(join(out, f)).size;
  a += s0; b += s1;
  console.log(f.padEnd(24), (s0 / 1e6).toFixed(2), '->', (s1 / 1e6).toFixed(2), 'MB');
}
console.log('total', (a / 1e6).toFixed(2), '->', (b / 1e6).toFixed(2), 'MB');
