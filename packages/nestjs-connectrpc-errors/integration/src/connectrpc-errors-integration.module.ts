import type { Client }        from '@connectrpc/connect'
import type { DynamicModule } from '@nestjs/common'

import type { TestService }   from '../gen/test_pb.js'

import { Module }             from '@nestjs/common'

import { ValidationModule }   from '@atls/nestjs-validation'

import { TestController }     from './test.controller.js'
import { UPSTREAM }           from './test.controller.js'

@Module({
  controllers: [TestController],
  imports: [ValidationModule.register()],
})
export class ConnectRpcErrorsIntegrationModule {
  static register(upstream: Client<typeof TestService>): DynamicModule {
    return {
      module: ConnectRpcErrorsIntegrationModule,
      providers: [{ provide: UPSTREAM, useValue: upstream }],
    }
  }
}
