# @atls/nestjs-typesense

Register the official Typesense client in Nest and check explicit collection schemas at startup.
The module works without an ORM. Applications own the schemas, document mapping, access policy
and delivery guarantees.

## Installation

Use Node 24, Nest 12.7 or later in the 12.x line and the Typesense JS 3.3 SDK.
The integration suite runs against Typesense Server 30.2.

```sh
npm install @atls/nestjs-typesense @nestjs/common@12 @nestjs/core@12 typesense@3.3.0 @babel/runtime@7 reflect-metadata@0.2.2 rxjs@7.8.2
```

## Register a client

```ts
import type { CollectionCreateSchema } from 'typesense'
import type { ConfigurationOptions }   from 'typesense'

import { Injectable }                  from '@nestjs/common'
import { Module }                      from '@nestjs/common'
import { Client }                      from 'typesense'

import { TypesenseCollections }        from '@atls/nestjs-typesense'
import { TypesenseModule }             from '@atls/nestjs-typesense'

const items: CollectionCreateSchema = {
  name: 'items',
  fields: [
    { name: 'title', type: 'string' },
    { name: 'tags', type: 'string[]', facet: true },
  ],
}

function connection(): ConfigurationOptions {
  const apiKey = process.env.TYPESENSE_API_KEY
  const url = process.env.TYPESENSE_URL
  if (!apiKey || !url) throw new Error('Missing Typesense configuration')
  return { apiKey, nodes: [{ url }], numRetries: 0 }
}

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

@Module({
  imports: [TypesenseModule.register({ client: connection(), collections: [items] })],
  providers: [Catalog],
})
export class CatalogModule {}
```

The application supplies the API key and nodes. Other client settings pass to the SDK,
including zero retries and caller-owned HTTP agents. The module adds no retry timer and
does not destroy shared agents. Close your Nest context and any agents you own.

For async configuration use the same schema with Nest's factory injection.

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

`useExisting` and `useClass` accept a `TypesenseOptionsFactory` with
`createTypesenseOptions()`. Set `global: true` on the registration itself only when
the client and collection service must be visible across modules.

## Collection lifecycle

Supply at least one named schema. Choose one startup mode per registration.

| Mode               | On Nest initialization                                                               | Key permissions                            |
| ------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------ |
| `verify` (default) | Read and compare every configured schema. Fail if one is missing.                    | `collections:get` for those names          |
| `ensure`           | Read first. Create on 404 only. On a create conflict, read the winner and verify it. | `collections:get` and `collections:create` |
| `off`              | Validate local configuration only. No startup request.                               | Determined by subsequent operations        |

For a one-time preparation job, bootstrap a context with `mode: 'off'` and the preparation
key. Call `await app.get(TypesenseCollections).ensure()` inside a try/finally that closes
the context. Start replicas with `verify` and a restricted key. The check never alters
or drops a collection. Preparation is not transactional across collections. After correcting
a failure, it is safe to run it again.

Use explicit fields. Omit the reserved document `id`. Dynamic fields, automatic type
inference and embedding definitions are outside this verifier. It compares fields by
name, including their types and specified attributes. It normalizes omitted facet, optional,
infix, range index and stemming flags to false, index and store to true, and locale to the
empty string. It also checks default sorting field, nested fields, token separators and
indexed symbols. Other supplied settings are compared literally. Omit server-generated
properties such as counts. Extra optional fields are allowed. Extra required fields
would reject writes, so they fail verification.

`TypesenseConfigurationError` reports invalid registration. A
`TypesenseSchemaMismatchError` exposes the collection name and differing property paths
in `differences`. Migrate incompatible schemas separately before rolling out replicas.
SDK request failures, including authorization errors, propagate to the caller.

## Readiness and document operations

`client.health.retrieve()` checks server availability. `await collections.verify()`
checks the configured schemas. `await collections.ready(probe)` repeats verification
and awaits your optional probe. Throw or reject on failure. Choose a safe operation that
uses the permissions the application needs. A successful search says nothing about write
or delete permission. With a search-only key and no schema read permission, use `off`
and an application search probe directly. No readiness result is cached by the module.

```ts
const documents = client.collections('items').documents()
await documents.upsert({ id: 'a', title: 'Print', tags: ['design'] })
await documents.import(batch, { action: 'upsert', throwOnFail: true })
await client.collections('items').documents('a').delete()
```

Await each operation before acknowledging a message. For an array, a partial import
rejects with `Errors.ImportError` from `typesense`. Inspect `importResults` in input
order. Some writes may already have succeeded. Avoid logging documents or credentials.
With `throwOnFail: false` inspect every result yourself. A raw JSONL input returns raw
JSONL and requires per-line checks. A repeated delete may reject with
`Errors.ObjectNotFound`. Decide at the application boundary whether absence is acceptable.

Search returns the SDK response. Numeric `text_match` can exceed JavaScript's safe integer
range. Keep `text_match_info.score` as a string when available. Converting a rounded
number back into a string cannot recover precision.

## Migration from 0.0.18

- Upgrade Nest and the SDK together. Move connection options under `client` and explicitly
  supply nodes and the API key. Remove reliance on environment fallbacks and implicit global DI.
- Replace provider discovery, metadata registry, creator and internal provider tokens with
  `collections` and the injected `TypesenseCollections`. Choose `ensure` explicitly when
  you need the old create-on-start behavior. Failures now stop initialization.
- For TypeORM, upgrade the companion package together with the base. Import `Schema`,
  `Field` and `schemaFor` from `@atls/nestjs-typesense-typeorm`. Register the entities
  with the default DataSource. Pass `collections: [schemaFor(Item)]` and `global: true`
  to the base registration and import `TypesenseTypeOrmModule.register()` alongside it.
  Decorated entities no longer need to be Nest providers.
- The adapter indexes decorated properties under their declared field names, plus the
  string form of the entity's `id`. Mark every property that should be indexed. Use
  `repository.save` with an id for updates. Partial update events without an id are skipped.
  Inserts and updates now await the SDK. There is no distributed transaction, automatic
  delete synchronization or outbox.
