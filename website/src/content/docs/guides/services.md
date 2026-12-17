---
title: Creating a service
description: Group related operations behind explicit dependencies with Service.
---

A service is a TypeScript class. Pass its dependencies to the constructor once, then call its methods with just the inputs for that operation.

## Where Modus parts ways with Effect

For services, Modus makes a different choice from [Effect](/guides/effect/). We decided that TypeScript classes already give us what we need to describe dependencies. Rather than build equivalents of Effect’s `Context`, `Layer` and `Scope`, we leave construction and resource lifetimes to the application.

The caller decides which clients to create, how long to share them and when to close them. The service decides how to use them. For example, a user lookup can check Redis before querying D1 without knowing anything about Redis credentials or how a Worker gets its database binding.

You can write a plain class. `Service` saves you the constructor boilerplate and gives you two helpers for running `Result` generators with `this` bound to the instance.

## Define and use one

```ts
import { Result, Service } from "modus.ts";

class Greeter extends Service<{
  lookup: (id: number) => Result<string, "UserMissing">;
  prefix: string;
}> {
  greet(id: number) {
    return this.gen(function* () {
      const name = yield* this.deps.lookup(id);
      return `${this.deps.prefix}${name}`;
    });
  }
}

const greeter = Greeter.make({
  prefix: "Hello, ",
  lookup: id => (id === 1 ? Result.ok("Ada") : Result.error("UserMissing")),
});

greeter.greet(1); // Ok("Hello, Ada")
greeter.greet(2); // Err("UserMissing")
```

`greet` is typed `Result<string, "UserMissing">`: the error type comes from the dependencies it uses.

## Async and thrown errors

Use `async function*` inside `this.gen` to get an `AsyncResult`. Use `this.genCatching` when a dependency may throw or reject. It captures the exception as an error, and an optional second argument maps the cause to your own type.

Dependencies are exposed as `this.deps` and are read-only. Private helper methods on the class can use them too.

## Read from Redis, fall back to D1

Suppose a profile page needs a display name. On a cache hit, skip D1 entirely. On a miss, read the name from D1 and wait for Redis to store it before returning. Keep that policy in one method so every caller gets the same behavior.

This example uses Cloudflare’s `D1Database` type and the two methods we need from a node-redis client. `setEx` takes the expiry in seconds.

```ts
import { Result, Service } from "modus.ts";

type Dependencies = {
  db: D1Database;
  redis: {
    get(key: string): Promise<string | null>;
    setEx(key: string, seconds: number, value: string): Promise<unknown>;
  };
};

class Users extends Service<Dependencies> {
  displayName(id: number) {
    return this.genCatching(async function* () {
      const { db, redis } = this.deps;
      const key = `user:${id}:display-name`;
      const cached = await redis.get(key);
      if (cached !== null) return cached;

      const user = await db.prepare("SELECT name FROM users WHERE id = ?")
        .bind(id)
        .first<{ name: string }>();
      if (user === null) return yield* Result.error("UserMissing" as const);

      await redis.setEx(key, 300, user.name);
      return user.name;
    });
  }
}
```

A Redis miss is `null`, so even an empty display name counts as a hit. A missing D1 row returns `UserMissing` and never reaches `setEx`. If either client throws or rejects, `genCatching` returns a failure. That includes a failed cache write after a successful database read. If your application should serve the name even when Redis is down, make that decision here, once, rather than in every caller.

## Create a client once, when first needed

A Worker can’t read its bindings while the module loads, and you may not want to open a connection for every request. `Thunk.make` delays the work until the first call, then reuses the result.

```ts
import { env } from "cloudflare:workers";
import { Thunk } from "modus.ts";

const redis = Thunk.make("redis", () => createRedis(env.REDIS_URL));

// Inside a handler:
const users = new Users({ db: env.DB, redis: redis() });
```

If `createRedis` throws, the error reaches that request and the next call tries again. If it returns a promise that rejects, the rejection is kept, so catch it inside the initializer when you want a retry.

## Use the service in a Hono handler

Assume your Worker has a D1 binding named `DB` and your Hono middleware sets a connected Redis client with `c.set("redis", client)` before the route runs. The handler passes both to `Users` and translates the result into an HTTP response.

```ts
import { Hono } from "hono";

const app = new Hono<{
  Bindings: { DB: D1Database };
  Variables: { redis: Dependencies["redis"] };
}>();

// Register your Redis middleware here, before the route.
app.get("/users/:id/display-name", c => {
  const id = Number(c.req.param("id"));
  if (!Number.isSafeInteger(id) || id < 1) {
    return c.json({ error: "Invalid user ID" }, 400);
  }

  const users = new Users({ db: c.env.DB, redis: c.get("redis") });
  return users.displayName(id).fold(
    name => c.json({ name }),
    error => error === "UserMissing"
      ? c.json({ error: "User not found" }, 404)
      : c.json({ error: "Could not load display name" }, 500),
  );
});

export default app;
```

The handler owns HTTP validation and status codes. `Users` owns the cache policy. You can call the same method from a background job or a test without constructing a Hono context.
