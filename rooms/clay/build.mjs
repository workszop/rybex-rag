// Bundles the clay room into one classic script, loaded by js/lab-core.js, so index.html opens straight from disk (ES modules do not load from file://).
import { build } from 'esbuild';
await build({
  entryPoints: ['src/clay-room.js'], outfile: '../clay-room.js', bundle: true, format: 'iife', target: 'es2022', minify: true,
  external: ['node:*', 'worker_threads', 'os', 'fs', 'url', 'path'], legalComments: 'inline', logLevel: 'info',
});
