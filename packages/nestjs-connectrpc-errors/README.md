# NestJS ConnectRPC Errors

Apply `ConnectRpcExceptionsFilter` to a ConnectRPC controller to map assertion,
domain, guard and validation errors to gRPC status and details. A native
`ConnectError`, including one carried by `RpcException`, retains its code and
details. Other exceptions follow Nest's RPC exception handling.

The Protobuf type names and wire fields for logical and validation errors
are unchanged. ConnectRPC 2 clients decode details using
`error.findDetails(ValidationErrorSchema)` or
`error.findDetails(LogicalErrorSchema)` with Protobuf-ES 2 schemas generated
from the canonical [ATLS RPC protos](https://github.com/atls/protobuf/tree/a77eab5b1821c67867f2752bbaf356858f296b01/packages/protobuf-rpc/tech/atls/rpc/v1alpha1).
The older class-based runtime from `@atls/protobuf-rpc` is not a dependency of
this package.

Run `yarn workspace @atls/nestjs-connectrpc-errors proto:generate` to regenerate
the local test service and the private error descriptors. Run the repository
formatter on the generated files before committing. The error generation
template pins the upstream schema revision; no network access is needed to
build the package from the checked-in generated files.
