import type { EntityClass }          from '@mikro-orm/core'
import type { EventArgs }            from '@mikro-orm/core'
import type { EventSubscriber }      from '@mikro-orm/core'
import type { TransactionEventArgs } from '@mikro-orm/core'
import type { Client }               from 'typesense'

export interface TypesenseMapping<Entity extends object> {
  entity: EntityClass<Entity>
  collection: string
  id: (entity: Entity) => string
  document: (entity: Entity) => Record<string, unknown>
}

type TransactionEvent = Omit<TransactionEventArgs, 'transaction'> & { transaction?: object }

type Write = () => Promise<void>

export class TypesenseSubscriber<Entity extends object> implements EventSubscriber<Entity> {
  private readonly pending = new WeakMap<object, Map<string, Write>>()

  private readonly parents = new WeakMap<object, object>()

  private readonly starting = new WeakMap<object, object>()

  constructor(
    private readonly client: Client,
    private readonly mapping: TypesenseMapping<Entity>
  ) {}

  getSubscribedEntities(): Array<EntityClass<Entity>> {
    return [this.mapping.entity]
  }

  async afterCreate(args: EventArgs<Entity>): Promise<void> {
    await this.upsert(args)
  }

  async afterUpdate(args: EventArgs<Entity>): Promise<void> {
    await this.upsert(args)
  }

  async afterDelete(args: EventArgs<Entity>): Promise<void> {
    const id = this.mapping.id(args.entity)
    await this.schedule(args, id, async () => {
      await this.client.collections(this.mapping.collection).documents(id).delete({
        ignore_not_found: true,
      })
    })
  }

  beforeTransactionStart({ em, transaction }: TransactionEvent): void {
    if (transaction) this.starting.set(em, transaction)
    else this.starting.delete(em)
  }

  afterTransactionStart({ em, transaction }: TransactionEvent): void {
    const parent = this.starting.get(em)
    this.starting.delete(em)
    if (parent && transaction) this.parents.set(transaction, parent)
  }

  afterTransactionRollback({ transaction }: TransactionEvent): void {
    if (!transaction) return
    this.pending.delete(transaction)
    this.parents.delete(transaction)
  }

  async afterTransactionCommit({ transaction }: TransactionEvent): Promise<void> {
    if (!transaction) return
    const writes = this.pending.get(transaction)
    const parent = this.parents.get(transaction)
    this.pending.delete(transaction)
    this.parents.delete(transaction)
    if (!writes) return
    if (parent) {
      const queued = this.queue(parent)
      for (const [id, write] of writes) queued.set(id, write)
      return
    }
    await Promise.all(Array.from(writes.values(), async (write) => write()))
  }

  private async upsert(args: EventArgs<Entity>): Promise<void> {
    const id = this.mapping.id(args.entity)
    const document = structuredClone({ ...this.mapping.document(args.entity), id })
    await this.schedule(args, id, async () => {
      await this.client.collections(this.mapping.collection).documents().upsert(document)
    })
  }

  private async schedule({ em }: EventArgs<Entity>, id: string, write: Write): Promise<void> {
    if (typeof id !== 'string' || !id.trim()) {
      throw new TypeError('Expected a non-empty Typesense document id')
    }
    const transaction = em.getTransactionContext<object>()
    if (transaction) this.queue(transaction).set(id, write)
    else await write()
  }

  private queue(transaction: object): Map<string, Write> {
    const pending = this.pending.get(transaction) ?? new Map<string, Write>()
    this.pending.set(transaction, pending)
    return pending
  }
}
