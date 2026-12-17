import { AssertionError }               from 'node:assert'

import { Controller }                   from '@nestjs/common'
import { InternalServerErrorException } from '@nestjs/common'
import { NotFoundException }            from '@nestjs/common'
import { UseFilters }                   from '@nestjs/common'
import { UsePipes }                     from '@nestjs/common'
import { GrpcMethod }                   from '@nestjs/microservices'

import { GrpcValidationPipe }           from '../../src/index.js'
import { GrpcExceptionsFilter }         from '../../src/index.js'
import { TestDto }                      from './test.dto.js'

@Controller()
export class TestController {
  @GrpcMethod('TestService', 'TestFilter')
  @UseFilters(GrpcExceptionsFilter)
  testFilter(request: { id: string }): never {
    switch (request.id) {
      case 'not-found':
        throw new NotFoundException('fixture not found')
      case 'assertion':
        throw new AssertionError({ message: 'fixture assertion' })
      default:
        throw new InternalServerErrorException('fixture internal error')
    }
  }

  @GrpcMethod('TestService', 'TestValidation')
  @UsePipes(new GrpcValidationPipe())
  test({ id }: TestDto): { id: string } {
    return {
      id,
    }
  }
}
