import type { ExecutionContext }  from '@nestjs/common'
import type { TestingModule }     from '@nestjs/testing'

import type { NestDataLoader }    from '../../interfaces/index.js'

import assert                     from 'node:assert/strict'
import { afterEach }              from 'node:test'
import { it }                     from 'node:test'

import { Test }                   from '@nestjs/testing'
import { of }                     from 'rxjs'
import DataLoader                 from 'dataloader'

import { GET_LOADER_CONTEXT_KEY } from '../../constants.js'
import { DataLoaderInterceptor }  from '../data-loader.interceptor.js'

class ExampleLoader implements NestDataLoader {
  generateDataLoader(): DataLoader<unknown, unknown> {
    return new DataLoader(async (keys) => keys)
  }
}

let moduleRef: TestingModule | undefined

afterEach(async () => {
  await moduleRef?.close()
  moduleRef = undefined
})

it('resolves and caches a GraphQL loader through Nest DI', async () => {
  moduleRef = await Test.createTestingModule({
    providers: [DataLoaderInterceptor, { provide: 'ExampleLoader', useClass: ExampleLoader }],
  }).compile()

  const requestContext: Record<string, unknown> = {}
  const executionContext = {
    getArgs: () => [undefined, undefined, requestContext, undefined],
    getClass: () => ExampleLoader,
    getHandler: () => ExampleLoader.prototype.generateDataLoader,
    getType: () => 'graphql',
  } as unknown as ExecutionContext

  moduleRef.get(DataLoaderInterceptor).intercept(executionContext, { handle: () => of('ok') })

  const getLoader = requestContext[GET_LOADER_CONTEXT_KEY] as (
    name: string
  ) => DataLoader<unknown, unknown>
  assert.equal(await getLoader('ExampleLoader').load('value'), 'value')
  assert.strictEqual(getLoader('ExampleLoader'), getLoader('ExampleLoader'))
})
