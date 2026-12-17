import type { BlobHead, BlobStorageArgs } from "@modus.ts/persistence";
import type { BaseBlobArgs } from "./types.ts";

type R2Info = {
  key: string;
  size: number;
  etag: string;
  uploaded: Date;
  customMetadata?: Record<string, string>;
  httpMetadata?: {
    contentType?: string;
    contentLanguage?: string;
    contentDisposition?: string;
    contentEncoding?: string;
    cacheControl?: string;
    cacheExpiry?: Date;
  };
};

/** The part of `R2Bucket` the adapter uses. */
export type R2BucketLike = {
  head(key: string): Promise<R2Info | null>;
  get(key: string): Promise<(R2Info & { arrayBuffer(): Promise<ArrayBuffer> }) | null>;
  put(
    key: string,
    value: Uint8Array,
    options?: { onlyIf?: Headers; httpMetadata?: R2Info["httpMetadata"]; customMetadata?: Record<string, string> },
  ): Promise<R2Info | null>;
  delete(key: string): Promise<void>;
  list(options?: { prefix?: string; limit?: number; cursor?: string; delimiter?: string }): Promise<{
    objects: R2Info[];
    truncated: boolean;
    cursor?: string;
    delimitedPrefixes: string[];
  }>;
};

const defined = <T extends object>(value: T) =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;

const toHead = (o: R2Info): BlobHead => {
  const http = o.httpMetadata ?? {};
  return {
    key: o.key,
    size: o.size,
    uploadedAt: o.uploaded.getTime(),
    metadata: o.customMetadata ?? {},
    etag: o.etag,
    ...defined({
      contentType: http.contentType,
      contentLanguage: http.contentLanguage,
      contentDisposition: http.contentDisposition,
      contentEncoding: http.contentEncoding,
      cacheControl: http.cacheControl,
      expires: http.cacheExpiry?.getTime(),
    }),
  };
};

const toPutOptions = (options: Parameters<BlobStorageArgs["put"]>[2] = {}) => ({
  httpMetadata: defined({
    contentType: options.contentType,
    contentLanguage: options.contentLanguage,
    contentDisposition: options.contentDisposition,
    contentEncoding: options.contentEncoding,
    cacheControl: options.cacheControl,
    cacheExpiry: options.expires === undefined ? undefined : new Date(options.expires),
  }),
  ...(options.metadata ? { customMetadata: { ...options.metadata } } : {}),
});

/** Adapter over an R2 Workers binding. It has no signed URLs, because the binding cannot sign. A lost `If-None-Match: *` write resolves to `null`. */
export function r2BindingAdapter(bucket: R2BucketLike): BaseBlobArgs {
  return {
    put: async (key, body, options) => toHead((await bucket.put(key, body, toPutOptions(options)))!),
    get: async key => {
      const object = await bucket.get(key);
      return object && { ...toHead(object), body: new Uint8Array(await object.arrayBuffer()) };
    },
    head: async key => {
      const object = await bucket.head(key);
      return object && toHead(object);
    },
    delete: key => bucket.delete(key),
    putIfAbsent: async (key, body, options) =>
      (await bucket.put(key, body, { ...toPutOptions(options), onlyIf: new Headers({ "If-None-Match": "*" }) })) !== null,
    list: async options => {
      const page = await bucket.list(defined({ ...options }));
      return {
        objects: page.objects.map(({ key, size, uploaded, etag }) => ({ key, size, uploadedAt: uploaded.getTime(), etag })),
        ...(options?.delimiter ? { prefixes: page.delimitedPrefixes } : {}),
        ...(page.truncated && page.cursor !== undefined ? { cursor: page.cursor } : {}),
      };
    },
  };
}
