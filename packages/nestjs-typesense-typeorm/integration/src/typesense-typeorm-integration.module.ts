import { Module }                 from '@nestjs/common'
import { TypeOrmModule }          from '@nestjs/typeorm'

import { TypesenseTypeOrmModule } from '../../src/index.js'
import { TestEntity }             from './test.entity.js'

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'sqljs',
      entities: [TestEntity],
      synchronize: true,
    }),
    TypeOrmModule.forFeature([TestEntity]),
    TypesenseTypeOrmModule.register(),
  ],
  exports: [TypeOrmModule],
})
export class TypesenseTypeOrmIntegrationModule {}
