import type { DescService } from '@bufbuild/protobuf'

export class CustomMetadataStore {
  private static instance: CustomMetadataStore | undefined

  private customMetadata: Map<string, DescService> = new Map()

  // eslint-disable-next-line @typescript-eslint/no-empty-function
  private constructor() {}

  public static getInstance(): CustomMetadataStore {
    if (!CustomMetadataStore.instance) {
      CustomMetadataStore.instance = new CustomMetadataStore()
    }
    return CustomMetadataStore.instance
  }

  set(key: string, value: DescService): void {
    this.customMetadata.set(key, value)
  }

  get(key: string): DescService | undefined {
    return this.customMetadata.get(key) ?? undefined
  }
}
