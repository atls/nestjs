import type { TypesenseModuleOptions } from './config.js'

import { Module }                      from '@nestjs/common'
import { Errors }                      from 'typesense'
import { Client }                      from 'typesense'

import { TypesenseCollections }        from '../collections/service.js'
import { ConfigurableModuleClass }     from './config.js'
import { MODULE_OPTIONS_TOKEN }        from './config.js'
import { TypesenseConfigurationError } from './configuration-error.js'
import { validateSchemas }             from '../collections/schema.js'

function createClient(options?: Partial<TypesenseModuleOptions>): Client {
  if (
    typeof options?.client?.apiKey !== 'string' ||
    !options.client.apiKey.trim() ||
    !Array.isArray(options.client.nodes) ||
    !options.client.nodes.length
  ) {
    throw new TypesenseConfigurationError('Typesense requires an API key and at least one node')
  }
  if (options.mode !== undefined && !['ensure', 'verify', 'off'].includes(options.mode)) {
    throw new TypesenseConfigurationError('Expected ensure, verify or off')
  }
  validateSchemas(options.collections)
  try {
    return new Client(options.client)
  } catch (error) {
    if (error instanceof Errors.MissingConfigurationError) {
      throw new TypesenseConfigurationError('Invalid Typesense client configuration')
    }
    throw error
  }
}

@Module({
  providers: [
    { provide: Client, useFactory: createClient, inject: [MODULE_OPTIONS_TOKEN] },
    TypesenseCollections,
  ],
  exports: [Client, TypesenseCollections],
})
export class TypesenseModule extends ConfigurableModuleClass {}
