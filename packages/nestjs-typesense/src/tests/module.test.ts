import type { TypesenseModuleOptions }  from '../index.js'

import assert                           from 'node:assert/strict'
import { it }                           from 'node:test'

import { Module }                       from '@nestjs/common'
import { Test }                         from '@nestjs/testing'
import { Client }                       from 'typesense'
import { Errors }                       from 'typesense'

import { TypesenseCollections }         from '../index.js'
import { TypesenseConfigurationError }  from '../index.js'
import { TypesenseModule }              from '../index.js'
import { TypesenseSchemaMismatchError } from '../index.js'

const schema = { name: 'items', fields: [{ name: 'title', type: 'string' as const }] }
const options: TypesenseModuleOptions = {
  client: { apiKey: 'test', nodes: [{ url: 'http://localhost:8108' }], numRetries: 0 },
  collections: [schema],
  mode: 'off',
}

@Module({})
class OptionsModule {
  createTypesenseOptions(): TypesenseModuleOptions {
    return options
  }
}

it('resolves sync and async registrations without network access in off mode', async () => {
  const modules = [
    TypesenseModule.register(options),
    TypesenseModule.registerAsync({ useFactory: async () => options }),
    TypesenseModule.registerAsync({ useClass: OptionsModule }),
    TypesenseModule.registerAsync({
      imports: [{ module: OptionsModule, providers: [OptionsModule], exports: [OptionsModule] }],
      useExisting: OptionsModule,
    }),
  ]
  await Promise.all(
    modules.map(async (registration) => {
      const app = await Test.createTestingModule({ imports: [registration] }).compile()
      try {
        await app.init()
        assert.equal(app.get(Client).configuration.numRetries, 0)
        assert.ok(app.get(TypesenseCollections))
      } finally {
        await app.close()
      }
    })
  )
})

it('rejects invalid configuration before any requests', async () => {
  await Promise.all(
    [
      { client: { ...options.client, apiKey: '' } },
      { client: { ...options.client, nodes: [] } },
      { collections: [] },
      { collections: [schema, schema] },
    ].map(async (invalid) => {
      await assert.rejects(
        Test.createTestingModule({
          imports: [TypesenseModule.register({ ...options, ...invalid })],
        }).compile(),
        TypesenseConfigurationError
      )
    })
  )
})

it('only accepts a concurrent create after verifying the winning schema', async (t) => {
  const client = new Client(options.client)
  const service = new TypesenseCollections(client, options)
  const missing = new Errors.ObjectNotFound('missing', undefined, 404)
  const conflict = new Errors.ObjectAlreadyExists('concurrent', undefined, 409)
  const existing = new TypesenseSchemaMismatchError('items', ['title.type'])
  const read = t.mock.method(client.collections('items'), 'retrieve', async () => ({
    ...schema,
    fields: [{ name: 'title', type: 'int32' }],
  }))
  read.mock.mockImplementationOnce(async () => {
    throw missing
  })
  t.mock.method(client.collections(), 'create', async () => {
    throw conflict
  })
  await assert.rejects(service.ensure(), existing)
})

it('propagates forbidden reads without attempting creation', async (t) => {
  const client = new Client(options.client)
  const forbidden = new Errors.HTTPError('forbidden', undefined, 403)
  t.mock.method(client.collections('items'), 'retrieve', async () => {
    throw forbidden
  })
  const create = t.mock.method(client.collections(), 'create', async () => {
    throw new Error('unexpected create')
  })
  await assert.rejects(
    new TypesenseCollections(client, options).ensure(),
    (error) => error === forbidden
  )
  assert.equal(create.mock.callCount(), 0)
})

it('ignores field order and optional additions but rejects an extra required field', async (t) => {
  const client = new Client(options.client)
  const service = new TypesenseCollections(client, options)
  const extra = { name: 'extra', type: 'string', optional: true }
  t.mock.method(client.collections('items'), 'retrieve', async () => ({
    ...schema,
    fields: [extra, { ...schema.fields[0], optional: false, facet: false, index: true }],
  }))
  await service.verify()
  extra.optional = false
  await assert.rejects(
    service.verify(),
    new TypesenseSchemaMismatchError('items', ['extra.required'])
  )
})
