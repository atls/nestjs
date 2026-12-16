import assert                           from 'node:assert/strict'
import { it }                           from 'node:test'

import { Client }                       from 'typesense'
import { Errors }                       from 'typesense'

import { TypesenseSchemaMismatchError } from '../../schema/mismatch.error.js'
import { TypesenseCollections }         from '../../service.js'

const schema = { name: 'items', fields: [{ name: 'title', type: 'string' as const }] }
const options = {
  client: { apiKey: 'test', nodes: [{ url: 'http://localhost:8108' }], numRetries: 0 },
  collections: [schema],
}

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
