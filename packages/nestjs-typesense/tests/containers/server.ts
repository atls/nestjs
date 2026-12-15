import type { ConfigurationOptions } from 'typesense'

import { execFile }                  from 'node:child_process'
import { randomUUID }                from 'node:crypto'
import { promisify }                 from 'node:util'

import { GenericContainer }          from 'testcontainers'
import { Wait }                      from 'testcontainers'

const image = 'typesense/typesense:30.2'
const docker = promisify(execFile)

async function pullImage(): Promise<void> {
  const args = ['pull', '--quiet', image]
  try {
    await docker('docker', args)
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !/failed to extract layer .*no such file or directory/.test(error.message)
    ) {
      throw error
    }
    await docker('docker', args)
  }
}

export async function startServer() {
  const { stdout } = await docker('docker', ['image', 'ls', '--quiet', image])
  if (!stdout.trim()) {
    await pullImage()
  }
  await docker('docker', ['image', 'inspect', '--format', '{{.Id}}', image])
  const apiKey = randomUUID()
  const server = await new GenericContainer(image)
    .withEnvironment({ TYPESENSE_API_KEY: apiKey, TYPESENSE_DATA_DIR: '/tmp' })
    .withExposedPorts(8108)
    .withWaitStrategy(Wait.forHttp('/health', 8108).forStatusCode(200))
    .start()
  const connection = (): ConfigurationOptions => ({
    apiKey,
    nodes: [{ host: server.getHost(), port: server.getMappedPort(8108), protocol: 'http' }],
    numRetries: 0,
    connectionTimeoutSeconds: 1,
    logLevel: 'silent',
  })
  return { connection, server }
}
