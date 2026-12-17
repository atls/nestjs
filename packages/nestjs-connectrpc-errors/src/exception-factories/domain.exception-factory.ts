import type { DomainError }   from '@atls/core-errors'

import { Code }               from '@connectrpc/connect'
import { ConnectError }       from '@connectrpc/connect'
import { RpcException }       from '@nestjs/microservices'

import { LogicalErrorSchema } from '../gen/tech/atls/rpc/v1alpha1/logical-error_pb.js'

export const domainExceptionFactory = (error: DomainError): RpcException => {
  const logicalError = {
    desc: LogicalErrorSchema,
    value: { id: error.name, message: error.message },
  }

  return new RpcException(
    new ConnectError('Logical Error', Code.InvalidArgument, undefined, [logicalError])
  )
}
