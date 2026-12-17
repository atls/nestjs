import type { ArgumentsHost }         from '@nestjs/common'
import type { Observable }            from 'rxjs'

import { AssertionError }             from 'node:assert'

import { DomainError }                from '@atls/core-errors'
import { GuardErrors }                from '@atls/guard-clause'
import { ConnectError }               from '@connectrpc/connect'
import { Catch }                      from '@nestjs/common'
import { RpcException }               from '@nestjs/microservices'
import { BaseRpcExceptionFilter }     from '@nestjs/microservices'
import { throwError }                 from 'rxjs'

import { ValidationError }            from '@atls/nestjs-validation'

import { assertionExceptionFactory }  from '../exception-factories/index.js'
import { validationExceptionFactory } from '../exception-factories/index.js'
import { guardExceptionFactory }      from '../exception-factories/index.js'
import { domainExceptionFactory }     from '../exception-factories/index.js'

@Catch()
export class ConnectRpcExceptionsFilter extends BaseRpcExceptionFilter {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  override catch(exception: unknown, host: ArgumentsHost): Observable<any> {
    if (exception instanceof AssertionError) {
      return this.catch(assertionExceptionFactory(exception), host)
    }

    if (exception instanceof DomainError) {
      return this.catch(domainExceptionFactory(exception), host)
    }

    if (exception instanceof GuardErrors) {
      return this.catch(guardExceptionFactory(exception), host)
    }

    if (exception instanceof ValidationError) {
      return this.catch(validationExceptionFactory(exception.errors), host)
    }

    const error = exception instanceof RpcException ? exception.getError() : exception
    if (error instanceof ConnectError) {
      return throwError(() => error)
    }

    return super.catch(exception, host)
  }
}
