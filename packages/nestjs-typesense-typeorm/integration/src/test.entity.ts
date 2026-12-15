import { PrimaryGeneratedColumn } from 'typeorm'
import { Entity }                 from 'typeorm'
import { Column }                 from 'typeorm'

import { Schema }                 from '../../src/index.js'
import { Field }                  from '../../src/index.js'

@Entity()
@Schema({ name: 'test' })
export class TestEntity {
  @PrimaryGeneratedColumn()
  id!: number

  @Column()
  @Field('string', { name: 'companyName' })
  company!: string

  @Column()
  @Field('int32')
  employees!: number
}
