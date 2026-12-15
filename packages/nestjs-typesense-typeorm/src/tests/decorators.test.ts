import assert        from 'node:assert/strict'
import { it }        from 'node:test'

import { Field }     from '../index.js'
import { Schema }    from '../index.js'
import { schemaFor } from '../index.js'

it('builds an explicit collection from entity metadata and omits the reserved document id', () => {
  @Schema({ defaultSortingField: 'count' })
  class StockItem {
    @Field('string') id!: string

    @Field('string', { name: 'label', facet: true, optional: true, index: true }) title!: string

    @Field('int32') count!: number
  }
  assert.deepEqual(schemaFor(StockItem), {
    name: 'stock-item',
    default_sorting_field: 'count',
    fields: [
      { name: 'label', type: 'string', facet: true, optional: true, index: true },
      { name: 'count', type: 'int32' },
    ],
  })
})
