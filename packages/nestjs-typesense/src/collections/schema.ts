import type { CollectionCreateSchema }  from 'typesense'
import type { CollectionFieldSchema }   from 'typesense'
import type { CollectionSchema }        from 'typesense'

import { isDeepStrictEqual }            from 'node:util'

import { TypesenseConfigurationError }  from '../errors/configuration.js'
import { TypesenseSchemaMismatchError } from '../errors/schema-mismatch.js'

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

function isObject(value: unknown): boolean {
  return typeof value === 'object' && value !== null
}

function nonempty(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0
}

export function validateSchemas(schemas?: ReadonlyArray<CollectionCreateSchema>): void {
  if (!schemas || !nonempty(schemas)) {
    throw new TypesenseConfigurationError('At least one collection schema is required')
  }
  const names = new Set<string>()
  for (const schema of schemas) {
    if (!isObject(schema)) throw new TypesenseConfigurationError('Invalid collection schema')
    if (
      typeof schema.name !== 'string' ||
      !schema.name.trim() ||
      names.has(schema.name) ||
      !nonempty(schema.fields)
    ) {
      throw new TypesenseConfigurationError('Expected unique named collections with fields')
    }
    names.add(schema.name)
    const fields = new Set<string>()
    for (const field of schema.fields) {
      if (!isObject(field)) throw new TypesenseConfigurationError('Invalid collection field')
      if (
        typeof field.name !== 'string' ||
        !field.name.trim() ||
        field.name === 'id' ||
        fields.has(field.name) ||
        typeof field.type !== 'string' ||
        !field.type.trim() ||
        field.type === 'auto' ||
        field.type === 'string*' ||
        field.name.includes('.*') ||
        field.embed
      ) {
        throw new TypesenseConfigurationError(
          'Expected unique explicit fields without id, dynamic fields or embeddings'
        )
      }
      fields.add(field.name)
    }
  }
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
