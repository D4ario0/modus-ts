import type { BlobStorageArgs } from "@modus.ts/persistence";

/** Every callback except signed URLs. Only S3-style adapters can sign. */
export type BaseBlobArgs = Required<Omit<BlobStorageArgs, "uploadUrl" | "downloadUrl">>;
