import type { NestDataLoader }   from '../../src/index.js'

import assert                    from 'node:assert/strict'
import { it }                    from 'node:test'

import { APP_INTERCEPTOR }       from '@nestjs/core'
import { GraphQLModule }         from '@nestjs/graphql'
import { GraphQLSchemaHost }     from '@nestjs/graphql'
import { Query }                 from '@nestjs/graphql'
import { Resolver }              from '@nestjs/graphql'
import { Test }                  from '@nestjs/testing'
import { graphql }               from 'graphql'
import DataLoader                from 'dataloader'

import { DataLoaderInterceptor } from '../../src/index.js'
import { Loader }                from '../../src/index.js'
import { InMemoryDriver }        from './mocks/driver.js'

@Resolver()
class ItemResolver {
  @Query(() => String)
  async item(@Loader('ItemLoader') loader: DataLoader<string, string>): Promise<string> {
    return loader.load('key')
  }
}

it('shares a loader and its cache within a GraphQL request but not across requests', async (t) => {
  const batches: Array<ReadonlyArray<unknown>> = []
  let instances = 0
  const provider: NestDataLoader = {
    generateDataLoader: () => {
      instances += 1
      return new DataLoader<unknown, unknown>(async (keys) => {
        batches.push(keys)
        return keys.map(() => String(batches.length))
      })
    },
  }
  const app = await Test.createTestingModule({
    imports: [GraphQLModule.forRoot({ driver: InMemoryDriver, autoSchemaFile: true })],
    providers: [
      ItemResolver,
      { provide: 'ItemLoader', useValue: provider },
      { provide: APP_INTERCEPTOR, useClass: DataLoaderInterceptor },
    ],
  }).compile()
  t.after(async () => app.close())
  await app.init()
  const { schema } = app.get(GraphQLSchemaHost)
  const request = async (expected: string): Promise<void> => {
    const result = await graphql({
      schema,
      source: '{ first: item second: item }',
      contextValue: {},
    })
    assert.equal(result.errors, undefined)
    assert.deepEqual({ ...result.data }, { first: expected, second: expected })
  }
  await request('1')
  await request('2')
  assert.equal(instances, 2)
  assert.deepEqual(batches, [['key'], ['key']])
})
