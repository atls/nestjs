import type { Client }                       from '@connectrpc/connect'
import type { INestMicroservice }            from '@nestjs/common'
import type { Http2Server }                  from 'node:http2'

import assert                                from 'node:assert/strict'
import { once }                              from 'node:events'
import { createServer }                      from 'node:http2'
import { after }                             from 'node:test'
import { before }                            from 'node:test'
import { describe }                          from 'node:test'
import { it }                                from 'node:test'

import { Code }                              from '@connectrpc/connect'
import { ConnectError }                      from '@connectrpc/connect'
import { Test }                              from '@nestjs/testing'
import { create }                            from '@bufbuild/protobuf'
import { createClient }                      from '@connectrpc/connect'
import { connectNodeAdapter }                from '@connectrpc/connect-node'
import { createGrpcTransport }               from '@connectrpc/connect-node'

import { ConnectRpcServer }                  from '@atls/nestjs-connectrpc'
import { ServerProtocol }                    from '@atls/nestjs-connectrpc'

import { ValidationErrorSchema }             from '../src/gen/tech/atls/rpc/v1alpha1/validation-error_pb.js'
import { ExecTestRequestSchema }             from './gen/test_pb.js'
import { TestService }                       from './gen/test_pb.js'
import { ConnectRpcErrorsIntegrationModule } from './src/index.js'

describe('ConnectRPC over HTTP/2 gRPC', () => {
  let service: INestMicroservice | undefined
  let client: Client<typeof TestService>
  const upstream = createServer(
    connectNodeAdapter({
      routes(router) {
        router.rpc(TestService.method.echo, (request, context) => {
          if (request.id === 'missing') throw new ConnectError('Not found upstream', Code.NotFound)
          const trace = context.requestHeader.get('x-trace')
          if (trace) context.responseHeader.set('x-upstream-trace', trace)
          return request
        })
      },
    })
  )

  before(async () => {
    upstream.listen(0, '127.0.0.1')
    await once(upstream, 'listening')
    const upstreamAddress = upstream.address()
    assert.ok(upstreamAddress && typeof upstreamAddress !== 'string')
    const upstreamClient = createClient(
      TestService,
      createGrpcTransport({
        baseUrl: `http://127.0.0.1:${upstreamAddress.port}`,
        idleConnectionTimeoutMs: 25,
        defaultTimeoutMs: 5000,
      })
    )
    const testingModule = await Test.createTestingModule({
      imports: [ConnectRpcErrorsIntegrationModule.register(upstreamClient)],
    }).compile()
    const strategy = new ConnectRpcServer({ protocol: ServerProtocol.HTTP2_INSECURE, port: 0 })
    service = testingModule.createNestMicroservice({ strategy })
    await service.listen()

    const address = strategy.unwrap<Http2Server>().address()
    assert.ok(address && typeof address !== 'string')
    client = createClient(
      TestService,
      createGrpcTransport({
        baseUrl: `http://localhost:${address.port}`,
        idleConnectionTimeoutMs: 25,
        defaultTimeoutMs: 5000,
      })
    )
  })

  after(async () => {
    await service?.close()
    if (upstream.listening) {
      upstream.close()
      await once(upstream, 'close')
    }
  })

  it('round-trips optional presence, empty messages and repeated values with metadata', async () => {
    const responseHeaders = new Headers()
    const responseTrailers = new Headers()
    const empty = client.echo(
      {},
      {
        headers: { 'x-trace': 'trace-1' },
        onHeader: (headers) => {
          responseHeaders.set('x-trace', headers.get('x-trace') ?? '')
        },
        onTrailer: (trailers) => {
          responseTrailers.set('x-trace-end', trailers.get('x-trace-end') ?? '')
        },
      }
    )
    assert.ok(empty instanceof Promise)
    assert.deepEqual(await empty, create(ExecTestRequestSchema))
    assert.equal(responseHeaders.get('x-trace'), 'trace-1')
    assert.equal(responseTrailers.get('x-trace-end'), 'trace-1')

    const data = { child: {}, note: '', tags: ['first', '', 'first'] }
    assert.deepEqual(await client.echo(data), create(ExecTestRequestSchema, data))
  })

  it('forwards a unary call from Nest to a separate gRPC server', async () => {
    const data = { note: 'forwarded', tags: ['first', 'second'] }
    let trace: string | null = null
    const reply = await client.forward(data, {
      headers: { 'x-trace': 'trace-2' },
      onHeader: (headers) => {
        trace = headers.get('x-upstream-trace')
      },
    })
    assert.deepEqual(reply, create(ExecTestRequestSchema, data))
    assert.equal(trace, 'trace-2')

    await assert.rejects(client.forward({ id: 'missing' }), (error) => {
      assert.ok(error instanceof ConnectError)
      assert.equal(error.code, Code.NotFound)
      return true
    })
  })

  it('accepts a valid nested payload using the exported validator', async () => {
    const response = await client.testValidation({
      id: 'root@example.com',
      child: { id: 'child@example.com' },
    })
    assert.equal(response.id, 'root@example.com')
  })

  it('preserves the validation status code and nested error details', async () => {
    await assert.rejects(
      async () => client.testValidation({ id: 'test', child: { id: 'test' } }),
      (error) => {
        assert.ok(error instanceof ConnectError)
        assert.equal(error.code, Code.InvalidArgument)
        assert.deepEqual(error.findDetails(ValidationErrorSchema), [
          create(ValidationErrorSchema, {
            id: 'id',
            property: 'id',
            messages: [{ id: 'isEmail', constraint: 'id must be an email' }],
          }),
          create(ValidationErrorSchema, {
            id: 'child.id',
            property: 'id',
            messages: [{ id: 'isEmail', constraint: 'id must be an email' }],
          }),
        ])
        return true
      }
    )
  })
})
