// Recomputes the bundled plugin content hashes after the vendored plugin changes.
// Why this hasher: the release index and electron-builder's afterPack check must agree.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import packagedPluginResources from '../config/scripts/desktop-distribution/runtime-verification/verify-packaged-plugin-resources.cjs'

const { hashPackagedPluginTree } = packagedPluginResources
const launchRoot = fileURLToPath(new URL('../resources/plugins/launch/', import.meta.url))
const indexPath = join(launchRoot, 'bundled-plugins.json')
const index = JSON.parse(await readFile(indexPath, 'utf8'))
for (const entry of index.plugins) {
  entry.contentHash = hashPackagedPluginTree(join(launchRoot, entry.path))
  console.log(`${entry.pluginKey} ${entry.contentHash}`)
}
await writeFile(indexPath, `${JSON.stringify(index, null, 2)}\n`)
