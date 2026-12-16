import assert              from 'node:assert/strict'
import { it }              from 'node:test'

import { NestFactory }     from '@nestjs/core'

import { S3ClientFactory } from '../../s3-client.factory.js'
import { S3ClientModule }  from '../../s3-client.module.js'

const options = { region: 'us-east-1', endpoint: 'https://storage.example.com:9443' }

for (const [name, registration] of Object.entries({
  register: S3ClientModule.register(options),
  registerAsync: S3ClientModule.registerAsync({ useFactory: async () => options }),
})) {
  it(`resolves the S3 region and endpoint through ${name}`, async (t) => {
    const app = await NestFactory.createApplicationContext(registration, {
      logger: false,
      abortOnError: false,
    })
    t.after(async () => app.close())
    const client = app.get(S3ClientFactory).create()
    t.after(() => {
      client.destroy()
    })
    assert.equal(await client.config.region(), options.region)
    const endpoint = await client.config.endpoint?.()
    assert.ok(endpoint)
    assert.equal(endpoint.hostname, 'storage.example.com')
    assert.equal(endpoint.port, 9443)
    assert.equal(endpoint.protocol, 'https:')
  })
}
