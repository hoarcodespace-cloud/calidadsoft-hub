import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import esbuild from 'esbuild'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = resolve(root, 'dist')

await rm(dist, { recursive: true, force: true })
await mkdir(dist, { recursive: true })

const shared = {
  bundle: true,
  platform: 'browser',
  target: 'chrome120',
  define: { 'process.env.NODE_ENV': '"production"' },
}

await esbuild.build({
  ...shared,
  entryPoints: [resolve(root, 'src/background.ts')],
  format: 'esm',
  outfile: resolve(dist, 'background.js'),
})

for (const name of ['reader', 'bridge', 'popup', 'collab-client']) {
  await esbuild.build({
    ...shared,
    entryPoints: [resolve(root, `src/${name}.ts`)],
    format: 'iife',
    outfile: resolve(dist, `${name}.js`),
  })
}

const manifest = JSON.parse(await readFile(resolve(root, 'manifest.json'), 'utf8'))
manifest.background.service_worker = 'background.js'
manifest.action.default_popup = 'popup.html'
for (const script of manifest.content_scripts) {
  script.js = script.js.map((file) => file.replace(/^dist\//, ''))
}
await writeFile(resolve(dist, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
await cp(resolve(root, 'popup.html'), resolve(dist, 'popup.html'))
