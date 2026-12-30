<p align="center">
  <img src=".github/logo.svg" alt="ResulTS" width="320" />
</p>

# ResulTS

[![npm version](https://badge.fury.io/js/%40consolidados%2Fresults.svg)](https://www.npmjs.com/package/@consolidados/results)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

This package provides robust implementations of the `Result` and `Option` types, inspired by Rust's functional programming principles, to handle success/failure scenarios and optional values in your TypeScript applications.

## Features

- 🦀 **Rust-inspired** - Battle-tested patterns from Rust's type system
- 🎯 **Type-safe** - Full TypeScript support with type narrowing
- 🚀 **Performance** - None singleton pattern (95% less allocations)
- 🔄 **Flexible** - Support for any error type (enums, strings, custom classes)
- 🎨 **Pattern matching** - Match primitives, enums, discriminated unions, and mixed primitive + object unions
- 🛠️ **Rich API** - unwrapOr, orElse, filter, and more
- 🌍 **Global availability** - Optional global imports for cleaner code

## Installation

```bash
npm install @consolidados/results
```

### Global Availability (Recommended)

For cleaner code, make `Ok`, `Err`, `Some`, `None`, `match`, the `Result` helpers and the
`Result<T, E>` / `Option<T>` types globally available:

1. **Configure `tsconfig.json`:**

```json
{
  "compilerOptions": {
    "types": ["@consolidados/results/globals"]
  }
}
```

2. **Import in entry point (e.g., `main.ts`):**

```typescript
import "@consolidados/results";
```

Now use them anywhere without imports:

```typescript
const result: Result<number, string> = Ok(42);
const option: Option<string> = Some("hello");
const user = await Result.fromPromise(db.findUser(id), (cause) => ({ Db: { cause } }));
```

The `tsconfig` entry brings the types; the import registers the values at runtime. A test
runner loads files on its own, so add the same import to its setup/preload file (Vitest
`setupFiles`, Bun `preload`, `node --import`).

### Monorepo / workspace setup

In a monorepo (Turborepo, Nx, pnpm workspaces, etc.) you usually don't want
to repeat the global wiring in every `tsconfig.json` and every entrypoint.
Wrap it once in a shared types package and have the other workspaces depend
on that.

**1. Create a shared package, e.g. `packages/types`:**

`packages/types/src/globals.ts` — runtime side-effect (registers
`Ok`, `Err`, `Some`, `None`, `match`, `Result` on `globalThis`):

```typescript
import "@consolidados/results";
```

`packages/types/src/globals-types.d.ts` — points at the library's own global types
(no redeclaration, so nothing can drift or clash):

```typescript
/// <reference types="@consolidados/results/globals" />
```

`packages/types/package.json` — expose both as subpath exports:

```json
{
  "name": "@your-org/types",
  "dependencies": { "@consolidados/results": "^0.6.0" },
  "exports": {
    "./globals": "./src/globals.ts",
    "./globals-types": "./src/globals-types.d.ts"
  }
}
```

**2. In each consuming workspace:**

`services/<name>/tsconfig.json`:

```json
{
  "compilerOptions": {
    "types": ["node", "@your-org/types/globals-types"]
  }
}
```

`services/<name>/src/main.ts` (first import of the entrypoint):

```typescript
import "@your-org/types/globals";
```

Now every file in that workspace can use `Ok`, `Err`, `Some`, `None`, `match`, `Result`,
`Result<T, E>`, and `Option<T>` without any import — and the wiring lives in one place.

> **Bun with isolated `node_modules`:** if `compilerOptions.types` does not resolve the
> workspace subpath, add the `.d.ts` to the tsconfig `include` instead. Same effect.

### Upgrading from 0.5

- **Delete your own `declare global { type Result …; type Option … }` file.** The library
  declares them now, and two declarations of the same global type are a
  "Duplicate identifier" error. In a monorepo, replace it with the one-line
  `/// <reference types="@consolidados/results/globals" />` above.
- `Ok` and `Err` now carry both type parameters (`Ok<T, E = never>`, `Err<E, T = never>`).
  Existing annotations keep their meaning: `Err<string>` is still "an error of type string".
- `map`, `flatMap`, `mapErr` and `orElse` return `Result` (they returned the internal
  `ResultDefinition`), so chains type-check: `parse(a).flatMap(save)` is a
  `Result<Saved, ParseError | SaveError>`.

## Quick Start

### Result - Handle Success/Failure

```typescript
// import { Result, Ok, Err } from "@consolidados/results"; // If not global must import Ok and Err
import { Result } from "@consolidados/results";

function divide(a: number, b: number): Result<number, string> {
  if (b === 0) {
    return Err("Cannot divide by zero");
  }
  return Ok(a / b);
}

const result = divide(10, 2);

if (result.isOk()) {
  console.log("Result:", result.value()); // 5
} else {
  console.error("Error:", result.value());
}
```

### Option - Handle Optional Values

```typescript
// import { Option, Some, None } from "@consolidados/results"; // If not global must  import Some and None
import { Option } from "@consolidados/results";

function findUser(id: number): Option<string> {
  return id === 123 ? Some("John Doe") : None();
}

const user = findUser(123);

if (user.isSome()) {
  console.log("User:", user.value()); // "John Doe"
}
```

## Core Concepts

### `Result<T, E>`

Represents an operation that can succeed with value `T` or fail with error `E`.

**Key difference from Rust:** `E` can be **any type** - not just Error!

```typescript
// String errors
Result<User, string>

// Const object errors (recommended)
const APIError = { NotFound: "NOT_FOUND", ... } as const
Result<Data, typeof APIError[keyof typeof APIError]>

// Enum errors (works but has overhead)
enum APIError { NotFound, Unauthorized }
Result<Data, APIError>

// Custom class errors
class ValidationError { field: string; message: string }
Result<Form, ValidationError>

// Traditional Error
Result<number, Error>
```

### Enum vs Const Object (Important!)

TypeScript enums have runtime overhead. We recommend **const objects** instead:

#### ❌ TypeScript Enum (not recommended)

```typescript
enum APIError {
  NotFound = "NOT_FOUND",
  Unauthorized = "UNAUTHORIZED",
}
```

**Compiles to JavaScript:**
```javascript
var APIError;
(function (APIError) {
    APIError["NotFound"] = "NOT_FOUND";
    APIError["Unauthorized"] = "UNAUTHORIZED";
})(APIError || (APIError = {}));
```

**Problems:**
- 🐛 Generates extra JavaScript code (IIFE)
- 📦 Increases bundle size
- 🔄 Creates object at runtime (overhead)
- ❌ Not tree-shakeable

#### ✅ Const Object (recommended)

```typescript
const APIError = {
  NotFound: "NOT_FOUND",
  Unauthorized: "UNAUTHORIZED",
  ServerError: "SERVER_ERROR",
} as const;
  
type APIError = (typeof APIError)[keyof typeof APIError];

// Usage (same as enum!)
const result: Result<User, APIError> = Err(APIError.NotFound);
```

**Compiles to JavaScript:**
```javascript
const APIError = {
    NotFound: "NOT_FOUND",
    Unauthorized: "UNAUTHORIZED",
};
```

**Benefits:**
- ✅ Zero runtime overhead (simple object literal)
- ✅ Tree-shakeable
- ✅ Same ergonomics as enum: `APIError.NotFound`
- ✅ Full type safety

#### Alternative: String Literal Unions

```typescript
type APIError = "NOT_FOUND" | "UNAUTHORIZED" | "SERVER_ERROR";

// Usage (no namespace, just strings)
const result: Result<User, APIError> = Err("NOT_FOUND");
```

**Benefits:**
- ✅ Zero JavaScript generated (TypeScript-only)
- ✅ Simpler
- ❌ No namespace (must use raw strings)

#### Creating Results

```typescript
// Success
const success = Ok(42);
const user = Ok({ id: 1, name: "John" });

// Failure with different error types
const stringErr = Err("Something went wrong");
const enumErr = Err(APIError.NotFound);
const classErr = Err(new ValidationError("email", "Invalid format"));
const errorErr = Err(new Error("System error"));
```

#### Type Narrowing with `value()`

```typescript
const result: Result<number, string> = divide(10, 2);

// Without type guard - must handle both cases
const value = result.value(); // Type: number | string

// With type guard - TypeScript narrows the type
if (result.isOk()) {
  const num = result.value(); // Type: number ✅
  console.log(num * 2);
}

if (result.isErr()) {
  const err = result.value(); // Type: string ✅
  console.error(err);
}
```

#### Result Methods

**Checking state:**
- `isOk()` - Returns true if Ok
- `isErr()` - Returns true if Err

**Extracting values:**
- `unwrap()` - Get value or throw
- `unwrapErr()` - Get error or throw
- `value()` - Get value/error with type narrowing
- `unwrapOr(default)` - Get value or default
- `unwrapOrElse(fn)` - Get value or compute default

**Transforming:**
- `map(fn)` - Transform Ok value
- `flatMap(fn)` - Chain Result-returning operations
- `mapErr(fn)` - Transform Err value
- `orElse(fn)` - Recover from errors

**Converting:**
- `ok()` - Convert to Option<T>
- `safeUnwrap()` - For `Result.safeTry` (`yield* result.safeUnwrap()`)

#### Examples

```typescript
// unwrapOr - provide default value
const result = divide(10, 0);
const value = result.unwrapOr(0); // Returns 0 on error

// unwrapOrElse - compute default value
const value = result.unwrapOrElse((err) => {
  console.error("Division failed:", err);
  return 0;
});

// orElse - recover from errors
const recovered = result.orElse((err) => {
  return Ok(0); // Provide fallback Result
});

// Chaining operations
const final = Ok(10)
  .map(x => x * 2)        // Ok(20)
  .flatMap(x => divide(x, 4)) // Ok(5)
  .map(x => x + 1);       // Ok(6)
```

### `Option<T>`

Represents an optional value that may or may not exist.

#### Creating Options

```typescript
const some = Some(42);
const none = None(); // Singleton - same instance reused
```

#### Type Narrowing with `value()`

```typescript
const option: Option<string> = Some("hello");

// Without type guard
const value = option.value(); // Type: string | undefined

// With type guard
if (option.isSome()) {
  const str = option.value(); // Type: string ✅
  console.log(str.toUpperCase());
}

if (option.isNone()) {
  const val = option.value(); // Type: undefined ✅
}
```

#### Option Methods

**Checking state:**
- `isSome()` - Returns true if Some
- `isNone()` - Returns true if None

**Extracting values:**
- `unwrap()` - Get value or throw
- `value()` - Get value or undefined with type narrowing
- `unwrapOr(default)` - Get value or default
- `unwrapOrElse(fn)` - Get value or compute default

**Transforming:**
- `map(fn)` - Transform Some value
- `flatMap(fn)` - Chain Option-returning operations
- `filter(predicate)` - Filter by predicate

**Converting:**
- `okOr(error)` - Convert to Result<T, E>

#### Examples

```typescript
// filter - keep only matching values
const age = Some(25);
const adult = age.filter(a => a >= 18); // Some(25)

const child = Some(15);
const notAdult = child.filter(a => a >= 18); // None

// okOr - convert to Result
const option = Some(42);
const result = option.okOr("Value not found"); // Ok(42)

const empty = None();
const errResult = empty.okOr("Value not found"); // Err("Value not found")

// Chaining
const processed = Some("  hello  ")
  .map(s => s.trim())
  .map(s => s.toUpperCase())
  .filter(s => s.length > 3); // Some("HELLO")
```

## Pattern Matching

The `match` function provides exhaustive pattern matching for Result, Option, primitives, and discriminated unions.

### Matching Result and Option

```typescript
const result: Result<number, string> = Ok(42);

const message = match(result, {
  Ok: (value) => `Success: ${value}`,
  Err: (error) => `Error: ${error}`,
});

const option: Option<string> = Some("hello");

const output = match(option, {
  Some: (value) => value.toUpperCase(),
  None: () => "N/A",
});
```

### Matching Primitives (Enums, Strings, Numbers)

```typescript
enum Status {
  Active = "active",
  Inactive = "inactive",
  Pending = "pending",
}

const status = Status.Active;

// Exhaustive matching - compile error if case missing
const message = match(status, {
  active: () => "User is active",
  inactive: () => "User is inactive",
  pending: () => "User is pending",
});

// With default case
const simplified = match(status, {
  active: () => "Active",
  default: () => "Other",
});
```

### Matching Mixed Primitive + Object Unions

Unions that combine primitive strings and object variants (common in Rust-style error types):

```typescript
type ServiceError =
  | "ConnectionFailed"
  | "InvalidConfiguration"
  | { Other: [string, string] };

const err: ServiceError = { Other: ["reason", "detail"] };

// Exhaustive - all cases required
const message = match(err, {
  ConnectionFailed: () => "Connection failed",
  InvalidConfiguration: () => "Invalid config",
  Other: (data) => `Other error: ${data[0]} - ${data[1]}`,
});

// With default - partial cases allowed
const simplified = match(err, {
  ConnectionFailed: () => "Connection issue",
  default: () => "Something else happened",
});
```

Also works with complex object properties:

```typescript
type AppError =
  | "NotFound"
  | { Details: { code: number; message: string } }
  | { Metadata: string[] };

const error: AppError = { Details: { code: 404, message: "Not found" } };

const result = match(error, {
  NotFound: () => "Not found",
  Details: (details) => `Error ${details.code}: ${details.message}`,
  Metadata: (meta) => meta.join(", "),
});
```

### Matching Discriminated Unions

```typescript
type Shape =
  | { type: "circle"; radius: number }
  | { type: "rectangle"; width: number; height: number }
  | { type: "triangle"; base: number; height: number };

const shape: Shape = { type: "circle", radius: 10 };

const area = match(
  shape,
  {
    circle: (s) => Math.PI * s.radius ** 2,
    rectangle: (s) => s.width * s.height,
    triangle: (s) => (s.base * s.height) / 2,
  },
  "type" // discriminant field
);
```

## Code that throws, and early returns

### Wrapping a promise or a throwing call

At the edge (a database driver, an HTTP client, `JSON.parse`), turn a throw into an `Err`
once, with your own error type:

```typescript
const row = await Result.fromPromise(db.users.findById(id), (cause) => DbError.Query(cause));
const config = Result.fromThrowable(() => JSON.parse(raw), () => ConfigError.InvalidJson());
```

`fromPromise` takes any thenable, so query builders work as they are. Only wrap the failures
someone will handle; an outage can still reach your framework's error handler.

### `Result.do` — early return without nesting

`bind(result)` gives the value of an `Ok`; on the first `Err`, the block returns that `Err`.
The error type comes from the declared return type, and `bind` only accepts that type.

```typescript
function total(a: string, b: string): Result<number, ParseError> {
  return Result.do((bind) => Ok(bind(parse(a)) + bind(parse(b))));
}

function updateEmail(input: Input): Promise<Result<User, UpdateEmailError>> {
  return Result.doAsync(async (bind) => {
    const email = bind(parseEmail(input.email));
    const user = bind(await findUser(input.userId));
    return Ok(await save({ ...user, email }));
  });
}
```

Use `Result.do` for a synchronous block and `Result.doAsync` for an `async` one. (They are
two names because TypeScript fixes the type of `bind` from the first overload it tries, so
one overloaded name would type one of the two cases wrong.)

`bind` leaves the block by throwing a private marker that only its own `Result.do` catches.
If code inside the block swallows it with a broad `try/catch`, the block still returns the
first `Err`, and any later `bind` leaves again. Other exceptions pass through untouched.

### `Result.safeTry` — the same with a generator

Like Rust's `?`, with no exceptions at all; the error type is the union of everything
unwrapped, inferred:

```typescript
const sum = Result.safeTry(function* () {
  const a = yield* parse(x).safeUnwrap();
  const b = yield* fetchLimit().safeUnwrap(); // another error type: the union is inferred
  return Ok(a + b);
});
```

`async function*` works too and returns a `Promise`. A `finally` in the block runs when it
stops at an `Err`, and an async one finishes before the result comes back.

### Converting the error on the way out (`from`)

In Rust, `?` converts the error with `From`. Types do not exist at runtime in TypeScript, so
here you pass the function, as an optional first argument of `Result.do`, `Result.doAsync`
and `Result.safeTry`:

```typescript
const CheckoutError = {
  from: (error: OrderError | CatalogError): CheckoutError => ({ CheckoutFailed: { cause: error } }),
};

function checkout(input: Input): Promise<Result<OrderId, CheckoutError>> {
  return Result.doAsync(CheckoutError.from, async (bind) => {
    const order = bind(Order.create(input.email)); // OrderError -> CheckoutError
    const product = bind(await findProduct(input.productId)); // CatalogError -> CheckoutError
    if (product.soldOut) return Err({ CheckoutFailed: { cause: "sold out" } }); // goes out as it is
    return Ok(order.id);
  });
}
```

- Only the error that leaves through `bind` or `yield*` is converted, once. A returned `Err`
  is not.
- An error type that `from` does not accept does not compile.
- `from` is called as a plain function, so it cannot use `this`.

## Real-World Examples

### API Error Handling with Const Objects

```typescript
// Use const object instead of enum for better performance
const APIError = {
  NotFound: "NOT_FOUND",
  Unauthorized: "UNAUTHORIZED",
  ServerError: "SERVER_ERROR",
} as const;

type APIError = typeof APIError[keyof typeof APIError];

async function fetchUser(id: number): Promise<Result<User, APIError>> {
  try {
    const response = await fetch(`/api/users/${id}`);

    if (response.status === 404) {
      return Err(APIError.NotFound);
    }
    if (response.status === 401) {
      return Err(APIError.Unauthorized);
    }
    if (!response.ok) {
      return Err(APIError.ServerError);
    }

    const user = await response.json();
    return Ok(user);
  } catch (error) {
    return Err(APIError.ServerError);
  }
}

// Usage with pattern matching
const result = await fetchUser(123);

const message = match(result, {
  Ok: (user) => `Welcome, ${user.name}!`,
  Err: (error) =>
    match(error, {
      NOT_FOUND: () => "User not found",
      UNAUTHORIZED: () => "Please login",
      SERVER_ERROR: () => "Server error, try again",
    }),
});
```

### Form Validation with Custom Errors

```typescript
class ValidationError {
  constructor(
    public field: string,
    public message: string
  ) {}
}

function validateEmail(email: string): Result<string, ValidationError> {
  if (!email.includes("@")) {
    return Err(new ValidationError("email", "Invalid email format"));
  }
  return Ok(email);
}

function validateAge(age: number): Result<number, ValidationError> {
  if (age < 18) {
    return Err(new ValidationError("age", "Must be 18 or older"));
  }
  return Ok(age);
}

// Chaining validations
const validatedUser = validateEmail("test@example.com")
  .flatMap(email => validateAge(25).map(age => ({ email, age })))
  .unwrapOr({ email: "", age: 0 });
```

### Database Query with Option

```typescript
function findUserById(id: number): Option<User> {
  const user = database.users.find(u => u.id === id);
  return user ? Some(user) : None();
}

// With filter
const activeUser = findUserById(123)
  .filter(user => user.active)
  .map(user => user.name)
  .unwrapOr("No active user found");

// Convert to Result for error handling
const userResult = findUserById(123)
  .okOr(new Error("User not found"));

if (userResult.isErr()) {
  console.error(userResult.unwrapErr().message);
}
```

## Performance

### None Singleton
The `None()` function uses a singleton pattern, reusing the same instance:

```typescript
const none1 = None();
const none2 = None();
console.log(none1 === none2); // true - same instance!
```

**Impact:** 95% reduction in allocations for None-heavy workloads.

### Match Early Return
The `match` function uses early return optimization, stopping at the first successful match:

```typescript
// Stops checking after isOk() succeeds
match(result, {
  Ok: (v) => v,
  Err: (e) => 0,
});
```

**Impact:** 20-40% faster than checking all conditions.

## API Reference

### Result<T, E>

| Method | Description |
|--------|-------------|
| `isOk()` | Check if Result is Ok |
| `isErr()` | Check if Result is Err |
| `unwrap()` | Get value or throw |
| `unwrapErr()` | Get error or throw |
| `value()` | Get value/error with type narrowing |
| `unwrapOr(default)` | Get value or default |
| `unwrapOrElse(fn)` | Get value or compute default |
| `map(fn)` | Transform Ok value |
| `flatMap(fn)` | Chain Result-returning operations |
| `mapErr(fn)` | Transform Err value |
| `orElse(fn)` | Recover from errors |
| `ok()` | Convert to Option<T> |
| `safeUnwrap()` | Generator for `Result.safeTry` |

**Helpers on `Result`:**

| Helper | Description |
|--------|-------------|
| `Result.fromPromise(promise, onError)` | Await; a rejection becomes `Err(onError(cause))` |
| `Result.fromThrowable(fn, onError)` | Run `fn`; a throw becomes `Err(onError(cause))` |
| `Result.do((bind) => …)` | Synchronous block with early return on the first `Err` |
| `Result.doAsync(async (bind) => …)` | The same for an `async` block |
| `Result.safeTry(function* () { … })` | Early return with `yield* r.safeUnwrap()` (sync or async) |
| `Result.do(from, …)`, `doAsync(from, …)`, `safeTry(from, …)` | The same, and `from(error)` converts the error that leaves |

### Option<T>

| Method | Description |
|--------|-------------|
| `isSome()` | Check if Option is Some |
| `isNone()` | Check if Option is None |
| `unwrap()` | Get value or throw |
| `value()` | Get value or undefined with type narrowing |
| `unwrapOr(default)` | Get value or default |
| `unwrapOrElse(fn)` | Get value or compute default |
| `map(fn)` | Transform Some value |
| `flatMap(fn)` | Chain Option-returning operations |
| `filter(predicate)` | Filter by predicate |
| `okOr(error)` | Convert to Result<T, E> |

### match()

**Signatures:**
```typescript
// Result matching
match<T, E, R>(
  matcher: Result<T, E>,
  cases: { Ok: (value: T) => R; Err: (error: E) => R }
): R

// Option matching
match<T, R>(
  matcher: Option<T>,
  cases: { Some: (value: T) => R; None: () => R }
): R

// Primitive matching (exhaustive)
match<T extends string | number | symbol, R>(
  matcher: T,
  cases: { [K in T]: () => R }
): R

// Primitive matching (with default)
match<T extends string | number | symbol, R>(
  matcher: T,
  cases: { [K in T]?: () => R } & { default: () => R }
): R

// Mixed primitive + object union (exhaustive)
match<T extends PropertyKey | object, R>(
  matcher: T,
  cases: MatchCases<T, R, false>
): R

// Mixed primitive + object union (with default)
match<T extends PropertyKey | object, R>(
  matcher: T,
  cases: MatchCases<T, R, true>
): R

// Discriminated union matching
match<T, D extends keyof T, R>(
  matcher: T,
  cases: { [K in T[D]]: (value: Extract<T, { [P in D]: K }>) => R },
  discriminant: D
): R

// Result → Option conversion
match<T, E>(
  matcher: Result<T, E>,
  cases: {
    Ok: (value: T) => Option<T>;
    Err: (error: E) => Option<T>;
  }
): Option<T>

// Option → Result conversion
match<T, E>(
  matcher: Option<T>,
  cases: {
    Some: (value: T) => Result<T, E>;
    None: () => Result<T, E>;
  }
): Result<T, E>
```

## Migration from Other Libraries

### From fp-ts

```typescript
// fp-ts
import * as E from "fp-ts/Either";
const result = E.right(42);

// ResulTS
const result = Ok(42);
```

### From neverthrow

```typescript
// neverthrow
import { ok, err } from "neverthrow";
const result = ok(42);

// ResulTS (same API!)
const result = Ok(42);
```

## TypeScript Configuration

For best experience, enable strict mode in `tsconfig.json`:

```json
{
  "compilerOptions": {
    "strict": true,
    "strictNullChecks": true
  }
}
```

## Contributing

Contributions are welcome! Please feel free to submit issues and pull requests.

## License

MIT

## Roadmap

### Planned Features

**Result:**
- [ ] `err()` - Convert to Option<E>
- [ ] `transpose()` - Transpose Result<Option<T>, E>
- [ ] `flatten()` - Flatten Result<Result<T, E>, E>

**Option:**
- [ ] `expect(message)` - Unwrap with custom error message
- [ ] `and(optb)` - Logical AND for Options
- [ ] `or(optb)` - Logical OR for Options
- [ ] `zip(other)` - Zip two Options into tuple
- [ ] `transpose()` - Transpose Option<Result<T, E>>

**General:**
- [ ] Async versions (AsyncResult, AsyncOption)
- [x] Do notation (`Result.do`, `Result.doAsync`, `Result.safeTry`)
- [x] Wrapping throwing code (`Result.fromPromise`, `Result.fromThrowable`)
- [ ] More utility functions

## Credits

Inspired by:
- Rust's `Result` and `Option` types
- fp-ts
- neverthrow
