// Bundles src/sw into public/sw.js. Runs before every dev start and build.
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const fromRoot = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

await build({
  entryPoints: [fromRoot('src/sw/service-worker.ts')],
  outfile: fromRoot('public/sw.js'),
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  alias: { '@': fromRoot('src') },
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'none',
  logLevel: 'warning',
});
