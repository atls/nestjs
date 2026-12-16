import type { CollectionCreateSchema }  from 'typesense'
import type { CollectionFieldSchema }   from 'typesense'
import type { CollectionSchema }        from 'typesense'

import { isDeepStrictEqual }            from 'node:util'

import { TypesenseSchemaMismatchError } from './mismatch.error.js'

const fieldDefaults = {
  facet: false,
  optional: false,
  index: true,
  store: true,
  infix: false,
  locale: '',
  range_index: false,
  stem: false,
}
const collectionDefaults = {
  default_sorting_field: '',
  enable_nested_fields: false,
  symbols_to_index: [],
  token_separators: [],
}

function compare(
  expected: Record<string, unknown>,
  actual: Record<string, unknown>,
  prefix: string,
  differences: Array<string>
): void {
  for (const [key, value] of Object.entries(expected)) {
    if (value !== undefined && !isDeepStrictEqual(value, actual[key])) {
      differences.push(`${prefix}${key}`)
    }
  }
}

function normalizedField(field: CollectionFieldSchema): Record<string, unknown> {
  return { ...fieldDefaults, ...field }
}

export function checkSchema(expected: CollectionCreateSchema, actual: CollectionSchema): void {
  const { fields, ...properties } = expected
  const differences: Array<string> = []
  compare(
    { ...collectionDefaults, ...properties },
    { ...collectionDefaults, ...actual },
    '',
    differences
  )
  const remaining = new Map(actual.fields.map((field) => [field.name, field]))
  for (const field of fields) {
    const current = remaining.get(field.name)
    if (current) {
      compare(normalizedField(field), normalizedField(current), `${field.name}.`, differences)
      remaining.delete(field.name)
    } else {
      differences.push(field.name)
    }
  }
  for (const field of remaining.values()) {
    if (!field.optional) differences.push(`${field.name}.required`)
  }
  if (differences.length) throw new TypesenseSchemaMismatchError(expected.name, differences)
}
