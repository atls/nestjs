import type { Client }                from '@connectrpc/connect'
import type { HandlerContext }        from '@connectrpc/connect'
import type { ServiceImpl }           from '@connectrpc/connect'

import type { ExecTestRequest }       from '../gen/test_pb.js'
import type { ExecTestResponse }      from '../gen/test_pb.js'

import { Controller }                 from '@nestjs/common'
import { Inject }                     from '@nestjs/common'
import { UseFilters }                 from '@nestjs/common'
import { Ctx }                        from '@nestjs/microservices'
import { Payload }                    from '@nestjs/microservices'

import { ConnectRpcMethod }           from '@atls/nestjs-connectrpc'
import { ConnectRpcService }          from '@atls/nestjs-connectrpc'
import { Validator }                  from '@atls/nestjs-validation'

import { ConnectRpcExceptionsFilter } from '../../src/index.js'
import { TestService }                from '../gen/test_pb.js'
import { TestPayload }                from './test.payload.js'

export const UPSTREAM = Symbol('upstream')

@Controller()
@ConnectRpcService(TestService)
@UseFilters(ConnectRpcExceptionsFilter)
export class TestController implements ServiceImpl<typeof TestService> {
  constructor(
    private readonly validator: Validator,
    @Inject(UPSTREAM) private readonly upstream: Client<typeof TestService>
  ) {}

  @ConnectRpcMethod()
  async forward(
    @Payload() request: ExecTestRequest,
    @Ctx() context: HandlerContext
  ): Promise<ExecTestRequest> {
    const trace = context.requestHeader.get('x-trace')
    return this.upstream.echo(request, {
      headers: trace === null ? undefined : { 'x-trace': trace },
      signal: context.signal,
      onHeader: (headers) => {
        const upstreamTrace = headers.get('x-upstream-trace')
        if (upstreamTrace) context.responseHeader.set('x-upstream-trace', upstreamTrace)
      },
    })
  }

  @ConnectRpcMethod()
  echo(@Payload() request: ExecTestRequest, @Ctx() context: HandlerContext): ExecTestRequest {
    const trace = context.requestHeader.get('x-trace')
    if (trace) {
      context.responseHeader.set('x-trace', trace)
      context.responseTrailer.set('x-trace-end', trace)
    }
    return request
  }

  @ConnectRpcMethod()
  async testValidation(request: ExecTestRequest): Promise<Pick<ExecTestResponse, 'id'>> {
    const payload: TestPayload = await this.validator.validate(request, TestPayload)

    return {
      id: payload.id,
    }
  }
}
