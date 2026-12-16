import type { TypesenseModuleOptions } from '../../../index.js'

import assert                          from 'node:assert/strict'
import { it }                          from 'node:test'

import { Module }                      from '@nestjs/common'
import { Test }                        from '@nestjs/testing'
import { Client }                      from 'typesense'

import { TypesenseCollections }        from '../../../index.js'
import { TypesenseConfigurationError } from '../../../index.js'
import { TypesenseModule }             from '../../../index.js'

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
