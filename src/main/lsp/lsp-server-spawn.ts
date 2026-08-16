import { createHash } from 'node:crypto'
import { join } from 'node:path'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { spawnProcess } from '@orca/process-host'
import type { LspServerDescriptor } from './lsp-server-catalog'

export type SpawnLspServer = (
  descriptor: LspServerDescriptor,
  rootPath: string
) => ChildProcessWithoutNullStreams

export function createLspServerSpawner(dataDirectory: string): SpawnLspServer {
  return (descriptor, rootPath) => {
    let args = descriptor.args
    if (descriptor.serverId === 'jdtls') {
      // The JDT LS wrapper defaults to a cache shared by checkouts with the same basename.
      const workspaceKey = createHash('sha256').update(rootPath).digest('hex')
      const workspaceData = join(dataDirectory, 'jdtls', workspaceKey)
      args = [
        ...args,
        '-data',
        join(workspaceData, 'workspace'),
        '-configuration',
        join(workspaceData, 'configuration')
      ]
    }
    const child = spawnProcess({
      program: descriptor.command,
      args: [...args],
      cwd: rootPath,
      stdio: 'pipe'
    })
    child.stderr.resume()
    return child
  }
}
