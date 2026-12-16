import type { TypesenseModuleOptions } from './options.js'

import { ConfigurableModuleBuilder }   from '@nestjs/common'

export const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN, ASYNC_OPTIONS_TYPE } =
  new ConfigurableModuleBuilder<TypesenseModuleOptions>()
    .setFactoryMethodName('createTypesenseOptions')
    .setExtras({ global: false }, (definition, extras) => ({
      ...definition,
      global: extras.global,
    }))
    .build()

export type TypesenseModuleAsyncOptions = typeof ASYNC_OPTIONS_TYPE
