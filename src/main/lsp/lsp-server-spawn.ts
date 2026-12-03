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
    const { serverId } = descriptor
    if (serverId === 'jdtls' || serverId === 'intellij-server') {
      // Both servers lock their on-disk state. Keep Orca's workspace copies independent.
      const workspaceData = join(
        dataDirectory,
        serverId,
        createHash('sha256').update(rootPath).digest('hex')
      )
      args =
        serverId === 'jdtls'
          ? [
              ...args,
              '-data',
              join(workspaceData, 'workspace'),
              '-configuration',
              join(workspaceData, 'configuration')
            ]
          : [...args, '--system-path', workspaceData]
    }
    const child = spawnProcess({
      program: descriptor.command,
      args: [...args],
      cwd: rootPath,
      // The JetBrains launcher's debug output goes to stdout, which carries JSON-RPC.
      env:
        serverId === 'intellij-server'
          ? { ...process.env, IJ_LAUNCHER_DEBUG: undefined }
          : undefined,
      stdio: 'pipe'
    })
    child.stderr.resume()
    return child
  }
}
