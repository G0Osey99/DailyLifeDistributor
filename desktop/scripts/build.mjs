import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { Resvg } from '@resvg/resvg-js'
import { build } from 'esbuild'

await mkdir('dist', { recursive: true })
await cp('src/engine/db/migrations', 'dist/migrations', { recursive: true })
await cp('src/editor/index.html', 'dist/index.html')
for (const [file, out, platform, format] of [
  ['main.ts', 'main.mjs', 'node', 'esm'],
  ['preload.ts', 'preload.cjs', 'node', 'cjs'],
  ['view.tsx', 'view.js', 'browser', 'iife'],
]) {
  await build({
    entryPoints: [`src/editor/${file}`],
    bundle: true,
    outfile: `dist/${out}`,
    platform,
    format,
    external: ['electron', 'mediabunny'],
    loader: { '.woff2': 'file' },
    define: { 'process.env.NODE_ENV': '"production"' },
  })
}
await writeFile(
  'dist/airfold.png',
  new Resvg(await readFile('src/editor/airfold.svg')).render().asPng(),
)
