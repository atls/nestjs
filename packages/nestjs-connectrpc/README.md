# NestJS ConnectRPC

Use a Protobuf-ES 2 service descriptor with the NestJS transport. Register a
controller with ConnectRpcService and mark unary handlers with
ConnectRpcMethod. Use Nest's @Payload() and @Ctx() when a handler takes
both a request and the Connect handler context.

```ts
import type { HandlerContext } from '@connectrpc/connect'

import type { EchoRequest }    from './gen/echo_pb.js'

import { Controller }          from '@nestjs/common'
import { Ctx }                 from '@nestjs/microservices'
import { Payload }             from '@nestjs/microservices'

import { ConnectRpcMethod }    from '@atls/nestjs-connectrpc'
import { ConnectRpcService }   from '@atls/nestjs-connectrpc'

import { EchoService }         from './gen/echo_pb.js'

@Controller()
@ConnectRpcService(EchoService)
export class EchoController {
  @ConnectRpcMethod()
  echo(@Payload() request: EchoRequest, @Ctx() context: HandlerContext): EchoRequest {
    context.responseHeader.set('x-service', 'echo')
    return request
  }
}
```

For native gRPC, select ServerProtocol.HTTP2 with TLS or
ServerProtocol.HTTP2_INSECURE for cleartext HTTP/2. In Node, build the gRPC
transport with createGrpcTransport and pass it with the service descriptor to
createClient. Unary methods return promises.

## Migrating from ConnectRPC 1

- Use NestJS 12, ConnectRPC 2 and Protobuf-ES 2
- Regenerate code with protoc-gen-es, remove protoc-gen-connect-es and import
  service descriptors from the generated files ending in _pb.js
- Use schema-backed Protobuf messages and their generated types in controllers.
  To create a message instance, pass the schema and initializer to create
- For ESM consumers, set import_extension=js in the Buf v2 generation template
