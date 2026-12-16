import assert                    from 'node:assert/strict'

import { AbstractGraphQLDriver } from '@nestjs/graphql'

export class InMemoryDriver extends AbstractGraphQLDriver {
  async start(): Promise<void> {
    assert.fail('Unexpected HTTP server')
  }

  async stop(): Promise<void> {
    return undefined
  }
}
