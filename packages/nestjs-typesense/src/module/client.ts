import type { TypesenseModuleOptions } from './config/options.js'

import { Errors }                      from 'typesense'
import { Client }                      from 'typesense'

import { TypesenseConfigurationError } from './config/error.js'
import { validateOptions }             from './config/validate.js'

export function createClient(options: TypesenseModuleOptions): Client {
  validateOptions(options)
  try {
    return new Client(options.client)
  } catch (error) {
    if (error instanceof Errors.MissingConfigurationError) {
      throw new TypesenseConfigurationError('Invalid Typesense client configuration')
    }
    throw error
  }
}
