import type { TypesenseModuleOptions } from './options.js'

import { TypesenseConfigurationError } from './error.js'
import { validateSchemas }             from '../../collections/schema/validate.js'

export function validateOptions(options?: Partial<TypesenseModuleOptions>): void {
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
  const problem = validateSchemas(options.collections)
  if (problem) throw new TypesenseConfigurationError(problem)
}
