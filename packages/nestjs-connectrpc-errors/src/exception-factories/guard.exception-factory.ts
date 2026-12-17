import type { GuardErrors }      from '@atls/guard-clause'

import { Code }                  from '@connectrpc/connect'
import { ConnectError }          from '@connectrpc/connect'
import { RpcException }          from '@nestjs/microservices'

import { ValidationErrorSchema } from '../gen/tech/atls/rpc/v1alpha1/validation-error_pb.js'

export const guardExceptionFactory = (errors: GuardErrors): RpcException => {
  const details = errors.errors.map((error) => ({
    desc: ValidationErrorSchema,
    value: {
      id: error.code,
      property: error.parameter,
      messages: [{ id: error.code, constraint: error.message }],
    },
  }))

  return new RpcException(
    new ConnectError('Request validation failed', Code.InvalidArgument, undefined, details)
  )
}
