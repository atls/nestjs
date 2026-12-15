import type { TestingModule }                from '@nestjs/testing'
import type { StartedTestContainer }         from 'testcontainers'
import type { Repository }                   from 'typeorm'

import assert                                from 'node:assert/strict'
import { after }                             from 'node:test'
import { before }                            from 'node:test'
import { describe }                          from 'node:test'
import { it }                                from 'node:test'

import { Test }                              from '@nestjs/testing'
import { getRepositoryToken }                from '@nestjs/typeorm'
import { GenericContainer }                  from 'testcontainers'
import { Wait }                              from 'testcontainers'
import { Client }                            from 'typesense'

import { TypesenseModule }                   from '@atls/nestjs-typesense'

import { TypesenseTypeOrmIntegrationModule } from './src/index.js'
import { TestEntity }                        from './src/test.entity.js'
import { typesenseImage }                    from '../../../tests/containers/typesense.js'
import { schemaFor }                         from '../src/index.js'

const searchCompanyByEmployees = async (
  client: Client,
  filter: string
): Promise<{ found?: number }> =>
  client.collections('test').documents().search({
    q: 'Stark',
    query_by: 'companyName',
    filter_by: filter,
  })

describe('typesense-typeorm', { timeout: 120000 }, () => {
  let typesense: StartedTestContainer | undefined
  let repository: Repository<TestEntity>
  let client: Client
  let app: TestingModule | undefined

  before(async () => {
    typesense = await new GenericContainer(await typesenseImage())
      .withWaitStrategy(Wait.forHttp('/health', 8108).forStatusCode(200))
      .withEnvironment({
        TYPESENSE_DATA_DIR: '/tmp',
        TYPESENSE_API_KEY: 'test',
      })
      .withExposedPorts(8108)
      .start()

    app = await Test.createTestingModule({
      imports: [
        TypesenseModule.register({
          global: true,
          mode: 'ensure',
          collections: [schemaFor(TestEntity)],
          client: {
            apiKey: 'test',
            nodes: [
              { host: typesense.getHost(), protocol: 'http', port: typesense.getMappedPort(8108) },
            ],
          },
        }),
        TypesenseTypeOrmIntegrationModule,
      ],
    }).compile()
    await app.init()
    repository = app.get(getRepositoryToken(TestEntity))
    client = app.get(Client)
  })

  after(async () => {
    try {
      await app?.close()
    } finally {
      await typesense?.stop()
    }
  })

  it(`find after create`, async () => {
    const entity = await repository.save(
      Object.assign(repository.create({ company: 'Stark Corp', employees: 1031 }), {
        internal: 'private',
      })
    )
    assert.deepEqual(await client.collections('test').documents(String(entity.id)).retrieve(), {
      id: String(entity.id),
      companyName: 'Stark Corp',
      employees: 1031,
    })

    assert.equal((await searchCompanyByEmployees(client, 'employees:>1000')).found, 1)
  })

  it(`find after update`, async () => {
    const entity = await repository.save(
      repository.create({
        company: 'Stark Corp',
        employees: 10,
      })
    )

    assert.equal((await searchCompanyByEmployees(client, 'employees:=10')).found, 1)

    entity.employees = 1031

    await repository.save(entity)

    assert.equal((await searchCompanyByEmployees(client, 'employees:>1000')).found, 2)
  })
})
