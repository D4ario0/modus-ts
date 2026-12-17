/**
 * In-process adapter for {@link BlobStorage.make}, for tests and single-instance defaults.
 * It provides `list` and `putIfAbsent`, but not signed URLs.
 *
 * @example
 * ```ts
 * import { BlobStorage, MemoryBlobAdapter } from "@modus.ts/persistence";
 *
 * const blobs = BlobStorage.make("Files", MemoryBlobAdapter());
 * await blobs.put("a.txt", new Uint8Array([1]), { contentType: "text/plain" });
 * ```
 * @module
 */
import type {
  BlobHead,
  BlobHttpMetadata,
  BlobListEntry,
  BlobListOptions,
  BlobListPage,
  BlobObject,
  BlobPutOptions,
  BlobStorageArgs,
} from "./BlobStorage.ts";

/** Every callback except signed URLs, which an in-process store cannot offer. */
export type MemoryBlobArgs = Required<Omit<BlobStorageArgs, "uploadUrl" | "downloadUrl">>;

/**
 * Options for {@link MemoryBlobAdapter}.
 * @category configuration
 */
export interface MemoryBlobAdapterOptions {
  /** Wall clock in milliseconds for `uploadedAt`. Defaults to `Date.now`. */
  readonly now?: () => number;
}

/**
 * Create an adapter backed by a `Map`. Bodies are copied on `put` and `get`, so callers cannot
 * mutate stored bytes. `etag` is the SHA-256 of the body as hex. `list` cursors are the last key or prefix of the previous page. Each call returns
 * an independent store.
 *
 * @category construction
 */
export function MemoryBlobAdapter(options: MemoryBlobAdapterOptions = {}): MemoryBlobArgs {
  const now = options.now ?? Date.now;
  const objects = new Map<string, BlobObject>();

  const build = async (key: string, body: Uint8Array, putOptions: BlobPutOptions = {}): Promise<BlobObject> => ({
    key,
    body: body.slice(),
    size: body.byteLength,
    metadata: { ...putOptions.metadata },
    uploadedAt: now(),
    etag: await sha256Hex(body),
    ...httpMetadata(putOptions),
  });

  return {
    put: async (key, body, putOptions) => {
      const object = await build(key, body, putOptions);
      objects.set(key, object);
      return toHead(object);
    },
    get: async key => {
      const object = objects.get(key);
      return object ? { ...object, body: object.body.slice() } : null;
    },
    head: async key => {
      const object = objects.get(key);
      return object ? toHead(object) : null;
    },
    delete: async key => void objects.delete(key),
    list: async (listOptions: BlobListOptions = {}): Promise<BlobListPage> => {
      const { prefix = "", limit = 1000, cursor, delimiter } = listOptions;
      const entries: Array<{ name: string; entry?: BlobListEntry }> = [];
      for (const key of [...objects.keys()].filter(key => key.startsWith(prefix)).sort()) {
        const at = delimiter ? key.indexOf(delimiter, prefix.length) : -1;
        const name = at < 0 ? key : key.slice(0, at + delimiter!.length);
        if (cursor !== undefined && name <= cursor) continue;
        if (at < 0) entries.push({ name, entry: toEntry(objects.get(key)!) });
        else if (entries.at(-1)?.name !== name) entries.push({ name });
      }
      const page = entries.slice(0, limit);
      return {
        objects: page.flatMap(({ entry }) => (entry ? [entry] : [])),
        ...(delimiter ? { prefixes: page.filter(({ entry }) => !entry).map(({ name }) => name) } : {}),
        ...(entries.length > limit ? { cursor: page.at(-1)!.name } : {}),
      };
    },
    putIfAbsent: async (key, body, putOptions) => {
      // Build first: the check and the write must not be separated by an await.
      const object = await build(key, body, putOptions);
      if (objects.has(key)) return false;
      objects.set(key, object);
      return true;
    },
  };
}

const httpFields = [
  "contentType",
  "contentLanguage",
  "contentDisposition",
  "contentEncoding",
  "cacheControl",
  "expires",
] as const;

const httpMetadata = (options: BlobPutOptions): BlobHttpMetadata =>
  Object.fromEntries(httpFields.filter(field => options[field] !== undefined).map(field => [field, options[field]]));

async function sha256Hex(body: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", body.slice());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

const toEntry = ({ key, size, uploadedAt, etag }: BlobObject): BlobListEntry => ({
  key,
  size,
  uploadedAt,
  ...(etag === undefined ? {} : { etag }),
});

const toHead = ({ body: _, ...head }: BlobObject): BlobHead => head;
