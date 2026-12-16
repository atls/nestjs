import { Module }                  from '@nestjs/common'
import { Client }                  from 'typesense'

import { TypesenseCollections }    from '../collections/service.js'
import { ConfigurableModuleClass } from './config/builder.js'
import { MODULE_OPTIONS_TOKEN }    from './config/builder.js'
import { createClient }            from './client.js'

@Module({
  providers: [
    { provide: Client, useFactory: createClient, inject: [MODULE_OPTIONS_TOKEN] },
    TypesenseCollections,
  ],
  exports: [Client, TypesenseCollections],
})
export class TypesenseModule extends ConfigurableModuleClass {}
