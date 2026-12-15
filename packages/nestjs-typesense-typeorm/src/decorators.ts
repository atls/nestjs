import type { CollectionCreateSchema } from 'typesense'
import type { CollectionFieldSchema }  from 'typesense'
import type { FieldType }              from 'typesense'

import { SetMetadata }                 from '@nestjs/common'
import decamelize                      from 'decamelize'

const collectionKey = Symbol('collection')
const fieldsKey = Symbol('fields')

interface Property {
  key: string
  field: CollectionFieldSchema
}

function properties(target: Function): Array<Property> {
  const fields: Array<Property> | undefined = Reflect.getMetadata(fieldsKey, target)
  return fields ?? []
}

interface SchemaOptions {
  name?: string
  defaultSortingField?: string
}

export const Schema = (options: SchemaOptions = {}): ClassDecorator =>
  SetMetadata(collectionKey, options)

export const Field = (
    type: FieldType,
    options: { name?: string; optional?: boolean; facet?: boolean; index?: boolean } = {}
  ): PropertyDecorator =>
  (target, key) => {
    Reflect.defineMetadata(
      fieldsKey,
      [
        ...properties(target.constructor),
        { key: String(key), field: { ...options, name: options.name ?? String(key), type } },
      ],
      target.constructor
    )
  }

export function hasSchema(target: Function): boolean {
  return Reflect.hasMetadata(collectionKey, target)
}

export function schemaFor(target: Function): CollectionCreateSchema {
  const options: SchemaOptions | undefined = Reflect.getMetadata(collectionKey, target)
  if (!options) throw new Error('Entity requires @Schema')
  const fields = properties(target).map((property) => property.field)
  return {
    name: options.name ?? decamelize(target.name, { separator: '-' }),
    fields: fields.filter((field) => field.name !== 'id'),
    ...(options.defaultSortingField ? { default_sorting_field: options.defaultSortingField } : {}),
  }
}

export function documentFor(
  target: Function,
  entity: Record<string, unknown> & { id?: number | string }
): Record<string, unknown> {
  const entries = properties(target)
    .filter(({ key, field }) => field.name !== 'id' && Object.hasOwn(entity, key))
    .map(({ key, field }) => [field.name, entity[key]] as const)
  return { ...Object.fromEntries(entries), ...(entity.id == null ? {} : { id: String(entity.id) }) }
}
