import { execFile }  from 'node:child_process'
import { promisify } from 'node:util'

const image = 'typesense/typesense:30.2'
const docker = promisify(execFile)

export async function typesenseImage(): Promise<string> {
  const { stdout } = await docker('docker', ['image', 'ls', '--quiet', image])
  if (!stdout.trim()) {
    await docker('docker', ['pull', '--quiet', image])
  }
  await docker('docker', ['image', 'inspect', '--format', '{{.Id}}', image])
  return image
}
