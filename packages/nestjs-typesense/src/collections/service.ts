import type { OnModuleInit }           from '@nestjs/common'
import type { CollectionCreateSchema } from 'typesense'
import type { CollectionSchema }       from 'typesense'

import type { TypesenseModuleOptions } from '../module/config/options.js'

import { Inject }                      from '@nestjs/common'
import { Injectable }                  from '@nestjs/common'
import { Client }                      from 'typesense'
import { Errors }                      from 'typesense'

import { MODULE_OPTIONS_TOKEN }        from '../module/config/builder.js'
import { checkSchema }                 from './schema/compare.js'

@Injectable()
export class TypesenseCollections implements OnModuleInit {
  constructor(
    private readonly client: Client,
    @Inject(MODULE_OPTIONS_TOKEN) private readonly options: TypesenseModuleOptions
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.options.mode === 'off') return
    if (this.options.mode === 'ensure') {
      await this.ensure()
    } else {
      await this.verify()
    }
  }

  async ensure(): Promise<void> {
    await Promise.all(
      this.options.collections.map(async (schema) => {
        const actual = await this.retrieveOrCreate(schema)
        checkSchema(schema, actual)
      })
    )
  }

  async verify(): Promise<void> {
    await Promise.all(
      this.options.collections.map(async (schema) => {
        checkSchema(schema, await this.client.collections(schema.name).retrieve())
      })
    )
  }

  async ready(probe?: (client: Client) => Promise<void>): Promise<void> {
    await this.verify()
    await probe?.(this.client)
  }

  private async retrieveOrCreate(schema: CollectionCreateSchema): Promise<CollectionSchema> {
    const collection = this.client.collections(schema.name)
    try {
      return await collection.retrieve()
    } catch (error) {
      if (!(error instanceof Errors.ObjectNotFound)) throw error
    }
    try {
      return await this.client.collections().create(schema)
    } catch (error) {
      if (!(error instanceof Errors.ObjectAlreadyExists)) throw error
      return collection.retrieve()
    }
  }
}
