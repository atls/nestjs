import type { OnModuleInit }              from '@nestjs/common'
import type { OnModuleDestroy }           from '@nestjs/common'
import type { EntitySubscriberInterface } from 'typeorm'

import { Injectable }                     from '@nestjs/common'
import { DataSource }                     from 'typeorm'
import { Client }                         from 'typesense'

import { documentFor }                    from '../decorators.js'
import { hasSchema }                      from '../decorators.js'
import { schemaFor }                      from '../decorators.js'

type IndexedEntity = Record<string, unknown> & { id?: number | string }

@Injectable()
export class TypeOrmListenersBuilder implements OnModuleInit, OnModuleDestroy {
  private readonly subscribers = new Set<EntitySubscriberInterface<IndexedEntity>>()

  constructor(
    private readonly client: Client,
    private readonly connection: DataSource
  ) {}

  onModuleInit(): void {
    for (const { target } of this.connection.entityMetadatas) {
      if (typeof target !== 'function' || !hasSchema(target)) continue
      const collection = this.client.collections(schemaFor(target).name)
      const subscriber: EntitySubscriberInterface<IndexedEntity> = {
        listenTo: () => target,
        afterInsert: async ({ entity }) => {
          await collection.documents().create(documentFor(target, entity))
        },
        afterUpdate: async ({ entity }) => {
          if (entity?.id == null) return
          await collection.documents(String(entity.id)).update(documentFor(target, entity))
        },
      }
      this.connection.subscribers.push(subscriber)
      this.subscribers.add(subscriber)
    }
  }

  onModuleDestroy(): void {
    for (const subscriber of this.subscribers) {
      const index = this.connection.subscribers.indexOf(subscriber)
      if (index >= 0) this.connection.subscribers.splice(index, 1)
    }
    this.subscribers.clear()
  }
}
