import type { ConfigurableModuleOptionsFactory } from '@nestjs/common'
import type { CollectionCreateSchema }           from 'typesense'
import type { ConfigurationOptions }             from 'typesense'

import { ConfigurableModuleBuilder }             from '@nestjs/common'

export interface TypesenseModuleOptions {
  client: ConfigurationOptions
  collections: ReadonlyArray<CollectionCreateSchema>
  mode?: 'ensure' | 'off' | 'verify'
}

export type TypesenseOptionsFactory = ConfigurableModuleOptionsFactory<
  TypesenseModuleOptions,
  'createTypesenseOptions'
>

export const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN, ASYNC_OPTIONS_TYPE } =
  new ConfigurableModuleBuilder<TypesenseModuleOptions>()
    .setFactoryMethodName('createTypesenseOptions')
    .setExtras({ global: false }, (definition, extras) => ({
      ...definition,
      global: extras.global,
    }))
    .build()

export type TypesenseModuleAsyncOptions = typeof ASYNC_OPTIONS_TYPE
