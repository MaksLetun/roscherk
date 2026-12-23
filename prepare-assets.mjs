import { cp, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
const root = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
await mkdir('public/pdf-assets', { recursive: true });
for (const folder of ['cmaps', 'standard_fonts', 'wasm']) await cp(join(root, folder), `public/pdf-assets/${folder}`, { recursive: true });
