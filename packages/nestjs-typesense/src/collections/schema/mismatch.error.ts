export class TypesenseSchemaMismatchError extends Error {
  override readonly name = 'TypesenseSchemaMismatchError'

  constructor(
    readonly collection: string,
    readonly differences: ReadonlyArray<string>
  ) {
    super(`Incompatible Typesense collection "${collection}": ${differences.join(', ')}`)
  }
}
