/** A named thunk that shares its first returned value across calls. */
export type Thunk<T> = {
  (): T;
  readonly id: string;
};

/**
 * Initialize lazily and cache by thunk instance. A synchronous throw leaves the
 * thunk uninitialized. A returned promise is cached even if it later rejects.
 */
export const _thunk = <T>(id: string, init: () => T): Thunk<T> => {
  let initialized = false;
  let value: T;

  const get = () => {
    if (!initialized) {
      value = init();
      initialized = true;
    }
    return value;
  };

  return Object.assign(get, { id });
};
