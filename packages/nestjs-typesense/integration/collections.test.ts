import type { TestingModule }           from '@nestjs/testing'
import type { CollectionCreateSchema }  from 'typesense'
import type { ConfigurationOptions }    from 'typesense'

import type { TypesenseModuleOptions }  from '../src/index.js'

import assert                           from 'node:assert/strict'
import { execFile }                     from 'node:child_process'
import { randomUUID }                   from 'node:crypto'
import { it }                           from 'node:test'
import { promisify }                    from 'node:util'

import { Test }                         from '@nestjs/testing'
import { GenericContainer }             from 'testcontainers'
import { Wait }                         from 'testcontainers'
import { Client }                       from 'typesense'
import { Errors }                       from 'typesense'

import { TypesenseCollections }         from '../src/index.js'
import { TypesenseModule }              from '../src/index.js'
import { TypesenseSchemaMismatchError } from '../src/index.js'
import { typesenseImage }               from '../../../tests/containers/typesense.js'

const projects: CollectionCreateSchema = {
  name: 'projects',
  fields: [
    { name: 'title', type: 'string' },
    { name: 'category', type: 'string', facet: true },
    { name: 'status', type: 'string', facet: true },
    { name: 'position', type: 'int32' },
  ],
}
const specialists: CollectionCreateSchema = {
  name: 'specialists',
  fields: [
    { name: 'name', type: 'string' },
    { name: 'skills', type: 'string[]', facet: true },
  ],
}
const collections = [projects, specialists]

async function bootstrap(
  options: TypesenseModuleOptions,
  asyncRegistration = false
): Promise<TestingModule> {
  const registration = asyncRegistration
    ? TypesenseModule.registerAsync({ useFactory: async () => options })
    : TypesenseModule.register(options)
  const app = await Test.createTestingModule({ imports: [registration] }).compile()
  try {
    await app.init()
    return app
  } catch (error) {
    await app.close()
    throw error
  }
}

it(
  'prepares, verifies and uses two persistent collections across Nest and server restarts',
  { timeout: 180000 },
  async (t) => {
    const apiKey = randomUUID()
    const server = await new GenericContainer(await typesenseImage())
      .withEnvironment({ TYPESENSE_API_KEY: apiKey, TYPESENSE_DATA_DIR: '/tmp' })
      .withExposedPorts(8108)
      .withWaitStrategy(Wait.forHttp('/health', 8108).forStatusCode(200))
      .start()
    t.after(async () => {
      await server.stop()
    })
    const connection = (): ConfigurationOptions => ({
      apiKey,
      nodes: [{ host: server.getHost(), port: server.getMappedPort(8108), protocol: 'http' }],
      numRetries: 0,
      connectionTimeoutSeconds: 1,
      logLevel: 'silent',
    })
    const client = connection()
    const options = { client, collections }

    await t.test('verify refuses an empty server and off allows one-time preparation', async () => {
      await assert.rejects(bootstrap(options), Errors.ObjectNotFound)
      const setup = await bootstrap({ ...options, mode: 'off' })
      try {
        const service = setup.get(TypesenseCollections)
        await assert.rejects(service.ready(), Errors.ObjectNotFound)
        await service.ensure()
        await service.verify()
      } finally {
        await setup.close()
      }
    })

    await t.test('two replicas converge on the same cold collection', async () => {
      const cold = {
        ...options,
        collections: [{ ...projects, name: 'cold' }],
        mode: 'ensure' as const,
      }
      const replicas = await Promise.all([bootstrap(cold), bootstrap(cold, true)])
      try {
        await Promise.all(replicas.map(async (app) => app.get(TypesenseCollections).verify()))
      } finally {
        await Promise.all(replicas.map(async (app) => app.close()))
      }
    })

    const app = await bootstrap(options, true)
    const sdk = app.get(Client)
    const service = app.get(TypesenseCollections)
    const projectsApi = sdk.collections<Record<string, unknown> & { id: string }>('projects')
    const staffApi = sdk.collections<Record<string, unknown> & { id: string }>('specialists')
    const first = { id: 'p1', title: 'Дизайн', category: 'a', status: 'live', position: 1 }
    const query = {
      q: 'Дизайн',
      query_by: 'title',
      filter_by: 'category:=a && status:=live',
      sort_by: 'position:asc',
    }

    try {
      await t.test(
        'isolates document replay, Cyrillic queries, filters, empty search and pagination',
        async () => {
          const docs = [
            first,
            { ...first, id: 'p2', position: 2 },
            { ...first, id: 'p3', status: 'draft' },
            { ...first, id: 'p4', category: 'b' },
          ]
          await projectsApi.documents().import(docs, { action: 'upsert' })
          await projectsApi.documents().upsert(first)
          const page = await projectsApi.documents().search({ ...query, per_page: 1, page: 2 })
          assert.equal(page.found, 2)
          assert.ok(page.hits?.length)
          assert.equal(page.hits[0].document.id, 'p2')
          assert.equal(typeof page.hits[0].text_match_info?.score, 'string')
          assert.equal((await projectsApi.documents().search({ ...query, q: '*' })).found, 2)
          await staffApi.documents().upsert({ id: 's1', name: 'Мария', skills: ['код', 'дизайн'] })
          await staffApi.documents().upsert({ id: 's2', name: 'Иван', skills: [] })
          const result = await staffApi
            .documents()
            .search({ q: '*', query_by: 'name', filter_by: 'skills:=дизайн' })
          assert.deepEqual(
            result.hits?.map((hit) => hit.document.id),
            ['s1']
          )
        }
      )
      await t.test('surfaces mixed import results and preserves successful writes', async () => {
        await assert.rejects(
          projectsApi
            .documents()
            .import([{ ...first, title: 'Плакат' }, { id: 'invalid' }], { action: 'upsert' }),
          (error) => {
            assert.ok(error instanceof Errors.ImportError)
            assert.deepEqual(
              error.importResults.map((row) => row.success),
              [true, false]
            )
            return true
          }
        )
        assert.equal((await projectsApi.documents().search({ ...query, q: 'Плакат' })).found, 1)
        await assert.rejects(projectsApi.documents('invalid').retrieve(), Errors.ObjectNotFound)
      })

      await t.test(
        'distinguishes server health, schema access and search authorization',
        async () => {
          const denied = { ...client, apiKey: randomUUID() }
          await assert.rejects(
            bootstrap({ ...options, client: denied, mode: 'ensure' }),
            Errors.RequestUnauthorized
          )
          const key = await sdk.keys().create({
            description: 'schema reader',
            actions: ['collections:get'],
            collections: ['projects', 'specialists'],
          })
          assert.ok(key.value)
          const replica = await bootstrap({ ...options, client: { ...client, apiKey: key.value } })
          try {
            assert.equal((await replica.get(Client).health.retrieve()).ok, true)
            await assert.rejects(
              replica.get(TypesenseCollections).ready(async (reader) => {
                await reader.collections('projects').documents().search(query)
              }),
              Errors.RequestUnauthorized
            )
            await assert.rejects(
              replica.get(Client).collections('projects').documents('p1').delete(),
              Errors.RequestUnauthorized
            )
          } finally {
            await replica.close()
          }
        }
      )

      await t.test('reports incompatible fields without applying changes', async () => {
        const drift = {
          ...specialists,
          fields: [{ name: 'skills', type: 'string' as const, facet: true }, specialists.fields[0]],
        }
        await assert.rejects(bootstrap({ ...options, collections: [drift], mode: 'ensure' }), (
          error
        ) => {
          assert.ok(error instanceof TypesenseSchemaMismatchError)
          assert.ok(error.differences.includes('skills.type'))
          return true
        })
        await service.ready()
      })

      await t.test('recovers readiness in the same context after an outage', async () => {
        const docker = promisify(execFile)
        await docker('docker', ['pause', server.getId()])
        try {
          await assert.rejects(service.ready())
        } finally {
          await docker('docker', ['unpause', server.getId()])
        }
        await service.ready()
      })
    } finally {
      await app.close()
    }

    await server.restart({ timeout: 10 })
    const restarted = await bootstrap({ client: connection(), collections })
    try {
      const restored = restarted.get(Client)
      assert.equal(
        (
          await restored
            .collections('projects')
            .documents()
            .search({ ...query, q: 'Плакат' })
        ).found,
        1
      )
      assert.equal((await restored.collections('specialists').retrieve()).num_documents, 2)
      const document = restored.collections('projects').documents('p1')
      await document.delete()
      await assert.rejects(document.delete(), Errors.ObjectNotFound)
      assert.equal((await restored.collections('projects').retrieve()).num_documents, 3)
    } finally {
      await restarted.close()
    }
  }
)
