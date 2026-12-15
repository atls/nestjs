import type { TestingModule } from '@nestjs/testing'

import assert                 from 'node:assert/strict'
import { afterEach }          from 'node:test'
import { it }                 from 'node:test'

import { Test }               from '@nestjs/testing'

import { S3ClientFactory }    from '../s3-client.factory.js'
import { S3ClientModule }     from '../s3-client.module.js'

let moduleRef: TestingModule | undefined

afterEach(async () => {
  await moduleRef?.close()
  moduleRef = undefined
})

it('wires a configured S3 client through register', async () => {
  moduleRef = await Test.createTestingModule({
    imports: [S3ClientModule.register({ region: 'us-east-1' })],
  }).compile()

  const client = moduleRef.get(S3ClientFactory).create()
  assert.equal(await client.config.region(), 'us-east-1')
  client.destroy()
})

it('wires a configured S3 client through registerAsync', async () => {
  moduleRef = await Test.createTestingModule({
    imports: [
      S3ClientModule.registerAsync({
        useFactory: () => ({ region: 'eu-west-1' }),
      }),
    ],
  }).compile()

  const client = moduleRef.get(S3ClientFactory).create()
  assert.equal(await client.config.region(), 'eu-west-1')
  client.destroy()
})
