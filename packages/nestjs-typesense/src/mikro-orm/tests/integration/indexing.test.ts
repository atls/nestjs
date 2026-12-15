import assert                  from 'node:assert/strict'
import { it }                  from 'node:test'

import { MikroORM }            from '@mikro-orm/core'
import { EntitySchema }        from '@mikro-orm/core'
import { SqlJsDriver }         from '@mikro-orm/sql-js'
import { Test }                from '@nestjs/testing'
import { Client }              from 'typesense'
import { Errors }              from 'typesense'

import { TypesenseModule }     from '../../../index.js'
import { TypesenseSubscriber } from '../../subscriber.js'
import { startServer }         from '../../../../tests/containers/server.js'

class Item {
  id!: number

  name!: string

  internal!: string
}

const itemSchema = new EntitySchema({
  class: Item,
  properties: {
    id: { type: 'number', primary: true, autoincrement: true },
    name: { type: 'string' },
    internal: { type: 'string' },
  },
})

it(
  'indexes mapped entities only after commit and discards rolled back changes',
  { timeout: 120000 },
  async (t) => {
    const { connection, server } = await startServer()
    t.after(async () => {
      await server.stop()
    })
    const search = TypesenseModule.register({
      client: connection(),
      mode: 'ensure',
      collections: [{ name: 'items', fields: [{ name: 'title', type: 'string' }] }],
    })
    const app = await Test.createTestingModule({
      imports: [search],
      providers: [
        {
          provide: MikroORM,
          inject: [Client],
          useFactory: async (client: Client) =>
            MikroORM.init({
              driver: SqlJsDriver,
              dbName: ':memory:',
              entities: [itemSchema],
              subscribers: [
                new TypesenseSubscriber(client, {
                  entity: Item,
                  collection: 'items',
                  id: (item) => String(item.id),
                  document: (item) => ({ title: item.name }),
                }),
              ],
            }),
        },
      ],
    }).compile()
    const orm = app.get(MikroORM)
    try {
      await app.init()
      await orm.schema.create()
      const em = orm.em.fork()
      const items = app.get(Client).collections('items')
      const item = em.create(Item, { name: 'original', internal: 'hidden' })
      em.persist(item)
      await em.flush()
      const record = items.documents(String(item.id))
      assert.deepEqual(await record.retrieve(), { id: String(item.id), title: 'original' })
      await em.transactional(async (tx) => {
        const copy = await tx.findOneOrFail(Item, item.id)
        copy.name = 'intermediate'
        await tx.flush()
        copy.name = 'changed'
        await tx.flush()
        assert.deepEqual(await record.retrieve(), { id: String(item.id), title: 'original' })
      })
      assert.deepEqual(await record.retrieve(), { id: String(item.id), title: 'changed' })
      const rollback = new Error('rollback')
      await assert.rejects(
        em.transactional(async (tx) => {
          await tx.transactional(async (inner) => {
            const copy = await inner.findOneOrFail(Item, item.id)
            copy.name = 'discarded'
            await inner.flush()
          })
          throw rollback
        }),
        rollback
      )
      assert.deepEqual(await record.retrieve(), { id: String(item.id), title: 'changed' })
      await em.transactional(async (tx) => {
        const current = await tx.findOneOrFail(Item, item.id)
        current.name = 'kept'
        await tx.flush()
        await assert.rejects(
          tx.transactional(async (nested) => {
            const transient = await nested.findOneOrFail(Item, item.id)
            transient.name = 'rolled back'
            await nested.flush()
            throw rollback
          }),
          rollback
        )
      })
      assert.deepEqual(await record.retrieve(), { id: String(item.id), title: 'kept' })
      em.remove(item)
      await em.flush()
      await assert.rejects(record.retrieve(), Errors.ObjectNotFound)
      const transientId = await em.transactional(async (tx) => {
        const transient = tx.create(Item, { name: 'temporary', internal: 'hidden' })
        tx.persist(transient)
        await tx.flush()
        tx.remove(transient)
        await tx.flush()
        return transient.id
      })
      assert.equal(await orm.em.fork().findOne(Item, transientId), null)
      await assert.rejects(items.documents(String(transientId)).retrieve(), Errors.ObjectNotFound)
      await items.delete()
      const failed = em.create(Item, { name: 'persisted', internal: 'secret' })
      em.persist(failed)
      await assert.rejects(em.flush(), Errors.ObjectNotFound)
      assert.equal((await orm.em.fork().findOneOrFail(Item, failed.id)).name, 'persisted')
      const cleanup = orm.em.fork()
      cleanup.remove(await cleanup.findOneOrFail(Item, failed.id))
      await assert.rejects(cleanup.flush(), Errors.ObjectNotFound)
      assert.equal(await orm.em.fork().findOne(Item, failed.id), null)
    } finally {
      await orm.close(true)
      await app.close()
    }
  }
)
