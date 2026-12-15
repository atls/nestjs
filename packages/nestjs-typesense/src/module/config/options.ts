import type { ConfigurableModuleOptionsFactory } from '@nestjs/common'
import type { CollectionCreateSchema }           from 'typesense'
import type { ConfigurationOptions }             from 'typesense'

export interface TypesenseModuleOptions {
  client: ConfigurationOptions
  collections: ReadonlyArray<CollectionCreateSchema>
  mode?: 'ensure' | 'off' | 'verify'
}

export type TypesenseOptionsFactory = ConfigurableModuleOptionsFactory<
  TypesenseModuleOptions,
  'createTypesenseOptions'
>
