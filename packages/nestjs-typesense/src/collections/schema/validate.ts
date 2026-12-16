import type { CollectionCreateSchema } from 'typesense'

function isObject(value: unknown): boolean {
  return typeof value === 'object' && value !== null
}

function nonempty(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0
}

export function validateSchemas(
  schemas?: ReadonlyArray<CollectionCreateSchema>
): string | undefined {
  if (!schemas || !nonempty(schemas)) {
    return 'At least one collection schema is required'
  }
  const names = new Set<string>()
  for (const schema of schemas) {
    if (!isObject(schema)) return 'Invalid collection schema'
    if (
      typeof schema.name !== 'string' ||
      !schema.name.trim() ||
      names.has(schema.name) ||
      !nonempty(schema.fields)
    ) {
      return 'Expected unique named collections with fields'
    }
    names.add(schema.name)
    const fields = new Set<string>()
    for (const field of schema.fields) {
      if (!isObject(field)) return 'Invalid collection field'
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
        return 'Expected unique explicit fields without id, dynamic fields or embeddings'
      }
      fields.add(field.name)
    }
  }
  return undefined
}
