/**
 * Store binary objects by key with content type and metadata. Extend {@link BlobStorage}
 * to adapt S3, Cloudflare R2 or a filesystem. {@link MemoryBlobStorage} is the in-process
 * reference adapter. Adapter methods return plain promises and may reject.
 *
 * @example
 * ```ts
 * import { MemoryBlobStorage } from "@modus.ts/persistence";
 *
 * const blobs = new MemoryBlobStorage();
 * await blobs.put("avatars/ada.png", new Uint8Array([1, 2]), { contentType: "image/png" });
 * (await blobs.head("avatars/ada.png"))?.size; // 2
 * ```
 * @module
 */

/**
 * Options accepted by {@link BlobStorage.put}.
 * @category types
 */
export interface BlobPutOptions {
  readonly contentType?: string;
  readonly metadata?: Readonly<Record<string, string>>;
}

/**
 * Object attributes without the body.
 * @category types
 */
export interface BlobHead {
  readonly key: string;
  /** Body length in bytes. */
  readonly size: number;
  readonly contentType?: string;
  readonly metadata: Readonly<Record<string, string>>;
  /** Milliseconds since the epoch. */
  readonly uploadedAt: number;
}

/**
 * A stored object with its body.
 * @category types
 */
export interface BlobObject extends BlobHead {
  readonly body: Uint8Array;
}

/**
 * Options accepted by {@link BlobStorage.list}.
 * @category types
 */
export interface BlobListOptions {
  readonly prefix?: string;
  /** Maximum entries per page. Adapters may cap it lower. */
  readonly limit?: number;
  /** Opaque value from a previous page's `cursor`. */
  readonly cursor?: string;
}

/**
 * One page of {@link BlobStorage.list}. `cursor` is absent on the last page.
 * @category types
 */
export interface BlobListPage {
  readonly objects: readonly BlobHead[];
  readonly cursor?: string;
}

/**
 * Base class for object storage adapters. Subclasses implement `put`, `get`, `head`,
 * `delete` and `list`. `exists` defaults to a `head` call.
 *
 * @category construction
 */
export abstract class BlobStorage {
  /** Store an object, replacing any previous one, and resolve its attributes. */
  abstract put(key: string, body: Uint8Array, options?: BlobPutOptions): Promise<BlobHead>;
  /** Resolve the object with its body, or `undefined` when missing. */
  abstract get(key: string): Promise<BlobObject | undefined>;
  /** Resolve the object's attributes without its body, or `undefined` when missing. */
  abstract head(key: string): Promise<BlobHead | undefined>;
  /** Remove the object. Deleting a missing key succeeds. */
  abstract delete(key: string): Promise<void>;
  /** Resolve one page of objects ordered by key. */
  abstract list(options?: BlobListOptions): Promise<BlobListPage>;

  /** Resolve whether the key exists. The default calls `head`. */
  async exists(key: string): Promise<boolean> {
    return (await this.head(key)) !== undefined;
  }
}

/**
 * Options for {@link MemoryBlobStorage}.
 * @category configuration
 */
export interface MemoryBlobStorageOptions {
  /** Wall clock in milliseconds for `uploadedAt`. Defaults to `Date.now`. */
  readonly now?: () => number;
}

/**
 * In-process object storage for tests. Bodies are copied on `put` and `get`, so callers
 * cannot mutate stored bytes. `list` cursors are the last key of the previous page.
 *
 * @category construction
 */
export class MemoryBlobStorage extends BlobStorage {
  readonly #objects = new Map<string, BlobObject>();
  readonly #now: () => number;

  constructor(options: MemoryBlobStorageOptions = {}) {
    super();
    this.#now = options.now ?? Date.now;
  }

  async put(key: string, body: Uint8Array, options: BlobPutOptions = {}): Promise<BlobHead> {
    const object: BlobObject = {
      key,
      body: body.slice(),
      size: body.byteLength,
      metadata: { ...options.metadata },
      uploadedAt: this.#now(),
      ...(options.contentType === undefined ? {} : { contentType: options.contentType }),
    };
    this.#objects.set(key, object);
    return toHead(object);
  }

  async get(key: string): Promise<BlobObject | undefined> {
    const object = this.#objects.get(key);
    return object && { ...object, body: object.body.slice() };
  }

  async head(key: string): Promise<BlobHead | undefined> {
    const object = this.#objects.get(key);
    return object && toHead(object);
  }

  async delete(key: string): Promise<void> {
    this.#objects.delete(key);
  }

  async list(options: BlobListOptions = {}): Promise<BlobListPage> {
    const { prefix = "", limit = 1000, cursor } = options;
    const keys = [...this.#objects.keys()]
      .filter(key => key.startsWith(prefix) && (cursor === undefined || key > cursor))
      .sort();
    const page = keys.slice(0, limit);
    const objects = page.map(key => toHead(this.#objects.get(key)!));
    return keys.length > limit ? { objects, cursor: page.at(-1)! } : { objects };
  }
}

const toHead = ({ body: _, ...head }: BlobObject): BlobHead => head;
