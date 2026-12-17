/* eslint-disable @typescript-eslint/no-empty-function */

import type { ValidationError as ValError } from '@nestjs/common'

import type { MessageInitShape }            from '@bufbuild/protobuf'

import { Code }                             from '@connectrpc/connect'
import { ConnectError }                     from '@connectrpc/connect'
import { RpcException }                     from '@nestjs/microservices'

import { ValidationErrorSchema }            from '../gen/tech/atls/rpc/v1alpha1/validation-error_pb.js'

const traverseErrors = (
  errors: Array<ValError> = [],
  callback: (error: ValError, id: string, property: string) => void = (): void => {},
  path: Array<string> = []
): void => {
  errors.forEach((error) => {
    const currentPath = [...path, error.property]

    if (error.constraints) {
      callback(error, currentPath.join('.'), error.property)
    }

    traverseErrors(error.children, callback, currentPath)
  })
}

export const validationExceptionFactory = (errors: Array<ValError>): RpcException => {
  const validationErrors: Array<MessageInitShape<typeof ValidationErrorSchema>> = []

  traverseErrors(errors, (error, id, property) => {
    const messages = Object.keys(error.constraints || {}).map((constraintId) => ({
      id: constraintId,
      constraint: error.constraints?.[constraintId],
    }))

    validationErrors.push({ id, property, messages })
  })

  return new RpcException(
    new ConnectError(
      'Request validation failed',
      Code.InvalidArgument,
      undefined,
      validationErrors.map((value) => ({ desc: ValidationErrorSchema, value }))
    )
  )
}
