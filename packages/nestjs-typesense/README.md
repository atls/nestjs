# @atls/nestjs-typesense

Register the official Typesense client in Nest and check collection schemas at startup.
The base module works without an ORM. Applications choose which documents to index and
which permissions to grant.

## Installation

The tests use Node 24, NestJS 12.7.0, Typesense JS 3.3.0 and Typesense Server 30.2.

```sh
npm install @atls/nestjs-typesense @nestjs/common@12 @nestjs/core@12 typesense@3.3.0 @babel/runtime@7 reflect-metadata@0.2.2 rxjs@7.8.2
```

## Register a client

Supply the nodes and API key through your application's configuration. Client options
pass through to the SDK, including zero retries. The application owns any shared HTTP agents.

```ts
import type { CollectionCreateSchema } from 'typesense'

import { Injectable }                  from '@nestjs/common'
import { Module }                      from '@nestjs/common'
import { Client }                      from 'typesense'

import { TypesenseCollections }        from '@atls/nestjs-typesense'
import { TypesenseModule }             from '@atls/nestjs-typesense'

const apiKey = process.env.TYPESENSE_API_KEY
const url = process.env.TYPESENSE_URL
if (!apiKey || !url) throw new Error('Missing Typesense configuration')

const items: CollectionCreateSchema = {
  name: 'items',
  fields: [{ name: 'title', type: 'string' }],
}
const search = TypesenseModule.register({
  client: { apiKey, nodes: [{ url }], numRetries: 0 },
  collections: [items],
})

@Injectable()
class Catalog {
  constructor(
    private readonly client: Client,
    private readonly collections: TypesenseCollections
  ) {}

  search(text: string) {
    return this.client
      .collections('items')
      .documents()
      .search({
        q: text.trim() || '*',
        query_by: 'title',
      })
  }

  ready() {
    return this.collections.ready(async (client) => {
      await client.collections('items').documents().search({
        q: '*',
        query_by: 'title',
        per_page: 1,
      })
    })
  }
}

@Module({ imports: [search], providers: [Catalog] })
export class CatalogModule {}
```

For asynchronous configuration, inject the application's settings provider.

```ts
TypesenseModule.registerAsync({
  imports: [SettingsModule],
  inject: [SettingsService],
  useFactory: async (settings: SettingsService) => ({
    client: await settings.typesense(),
    collections: [items],
    mode: 'verify' as const,
  }),
})
```

The useExisting and useClass strategies accept a TypesenseOptionsFactory implementing
createTypesenseOptions(). Set global to true on the registration itself if every module
needs access to the client and collection service.

## Collection lifecycle

Supply at least one named schema. Choose one startup mode per registration.

| Mode             | On Nest initialization                                                               | Key permissions                        |
| ---------------- | ------------------------------------------------------------------------------------ | -------------------------------------- |
| verify (default) | Read and compare every configured schema. Fail if one is missing.                    | collections:get                        |
| ensure           | Read first. Create on 404 only. On a create conflict, read the winner and verify it. | collections:get and collections:create |
| off              | Validate configuration locally and skip startup requests.                            | Determined by subsequent operations    |

For a one-time preparation job, bootstrap a context in off mode with the preparation key.
Then start replicas in verify mode with a restricted key.

```ts
try {
  await app.get(TypesenseCollections).ensure()
} finally {
  await app.close()
}
```

Verification never alters or drops a collection. Preparation is not transactional across
collections. After correcting a failure, run it again.

Use explicit fields and omit the reserved document id. The verifier excludes dynamic fields,
automatic type inference and embedding definitions. It compares fields by name, including
their types and specified attributes. Omitted facet, optional, infix, range index and stemming
flags default to false, index and store to true, and locale to the empty string. The verifier
also checks the default sorting field, nested fields, token separators and indexed symbols.
Other supplied settings are compared literally. Omit server-generated properties such as
counts. Extra optional fields are allowed. Extra required fields fail verification because
they could prevent writes.

TypesenseConfigurationError reports invalid registration. TypesenseSchemaMismatchError
exposes the collection name and differing property paths. SDK request failures, including
authorization errors, propagate to the caller.

## Readiness and document operations

The server health endpoint reports availability. The collection service checks schema
access on each call to verify(). Calling ready() repeats that check and awaits an optional
application probe. A successful search only confirms read access. With a search-only key
and no schema read permission, use off mode and run an application search probe directly.

```ts
const documents = client.collections('items').documents()
await documents.upsert({ id: 'a', title: 'Print' })
await documents.import(batch, { action: 'upsert', throwOnFail: true })
await client.collections('items').documents('a').delete()
```

Await each operation before acknowledging a message. For an array, a partial import
rejects with Errors.ImportError. Inspect importResults in input order. Some writes may
already have succeeded. Avoid logging documents or credentials. When throwOnFail is false,
check each result yourself. A raw JSONL input returns raw JSONL and requires per-line
checks. A repeated delete may reject with Errors.ObjectNotFound. The application decides
whether absence is acceptable.

Numeric text_match can exceed JavaScript's safe integer range. Keep text_match_info.score
as a string when available. Converting a rounded number back to a string cannot recover
precision.

## Optional MikroORM subscriber

Import the subscriber separately when you use MikroORM. This example uses the search
registration above with an application entity named Item and its MikroORM schema.
The tested versions are MikroORM 7.2.14 and @mikro-orm/nestjs 7.1.0.

```ts
import { MikroOrmModule }      from '@mikro-orm/nestjs'
import { SqlJsDriver }         from '@mikro-orm/sql-js'

import { TypesenseSubscriber } from '@atls/nestjs-typesense/mikro-orm'

MikroOrmModule.forRootAsync({
  imports: [search],
  inject: [Client],
  useFactory: (client: Client) => ({
    driver: SqlJsDriver,
    dbName: ':memory:',
    entities: [itemSchema],
    subscribers: [
      new TypesenseSubscriber(client, {
        entity: Item,
        collection: items.name,
        id: (item) => String(item.id),
        document: (item) => ({ title: item.name }),
      }),
    ],
  }),
})
```

Register one subscriber per entity mapping. Return a stable, nonempty string id and a
complete document containing only the fields you intend to expose. The subscriber uses
MikroORM create, update and delete events. Native SQL and bulk operations that bypass
these events require separate indexing.

Within a SQL transaction the last operation for each id runs after the outer commit.
Rollback discards pending writes. Without a transaction, writes run during the entity
event. The subscriber treats deletion of an absent document as success. A missing
collection and other indexing failures still reach the caller even after the database
has committed. The pending writes live in memory. Reconcile from the database after
failures or use an application outbox when durable delivery is required.
