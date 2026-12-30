import {
  Err as ErrType,
  Ok as OkType,
  type Result as ResultType,
} from "./__internal__/return-types";

/**
 * Creates a new `Ok` instance, representing a successful result.
 * @template T The type of the value contained in the `Ok`.
 * @template E The error type of the `Result` it belongs to — inferred from context, else `never`.
 * @param value The value to wrap in the `Ok` instance.
 * @returns An `Ok` instance containing the given value.
 * @example
 * const result = Ok(42);
 * console.log(result.isOk()); // true
 * console.log(result.unwrap()); // 42
 */
function Ok<T, E = never>(value: T): OkType<T, E> {
  return new OkType<T, E>(value);
}

/**
 * Creates a new `Err` instance, representing a failed result.
 * @template E The type of the error contained in the `Err`.
 * @template T The value type of the `Result` it belongs to — inferred from context, else `never`.
 * @param error The error to wrap in the `Err` instance.
 * @returns An `Err` instance containing the given error.
 */
function Err<E, T = never>(error: E): ErrType<E, T> {
  return new ErrType<E, T>(error);
}

/**
 * Runs a promise and catches a rejection as an `Err`.
 * @param promise The promise (or thenable, such as a database query) to await.
 * @param onError Turns the rejection into your error type.
 * @returns `Ok` with the resolved value, or `Err` with `onError(cause)`.
 * @example
 * const user = await Result.fromPromise(db.users.findById(id), (cause) => DbError.Query(cause));
 */
async function fromPromise<T, E>(
  promise: PromiseLike<T>,
  onError: (cause: unknown) => E,
): Promise<ResultType<T, E>> {
  try {
    return new OkType<T, E>(await promise);
  } catch (cause) {
    return new ErrType<E, T>(onError(cause));
  }
}

/**
 * Runs a function that may throw and catches the throw as an `Err`.
 * @param fn The function to run now.
 * @param onError Turns the thrown value into your error type.
 * @returns `Ok` with the return value, or `Err` with `onError(cause)`.
 * @example
 * const config = Result.fromThrowable(() => JSON.parse(raw), () => ConfigError.InvalidJson());
 */
function fromThrowable<T, E>(
  fn: () => T,
  onError: (cause: unknown) => E,
): ResultType<T, E> {
  try {
    return new OkType<T, E>(fn());
  } catch (cause) {
    return new ErrType<E, T>(onError(cause));
  }
}

/** Unwraps an `Ok` inside `Result.do`; on an `Err`, `Result.do` returns that `Err`. */
export type Bind<E> = <T>(result: ResultType<T, E>) => T;

/** How `bind` leaves the block on an `Err`. Never visible outside `Result.do`. */
class BindEscape {
  constructor(
    readonly run: object,
    readonly err: ErrType<unknown, unknown>,
  ) {}
}

const isThenable = (value: unknown): value is PromiseLike<unknown> =>
  typeof (value as PromiseLike<unknown> | null)?.then === "function";

/**
 * Early return for `Result`s, without nesting: `bind(result)` gives the value of an `Ok`,
 * and on the first `Err` the whole block returns that `Err`. Works sync and async.
 *
 * The error type comes from the declared return type (or `Result.do<T, E>(…)`), and
 * `bind` only accepts results with that error type.
 *
 * If code inside the block catches the escape (a broad `try/catch` around `bind`), the
 * block still returns the first `Err`, and any later `bind` leaves again.
 * @example
 * function updateEmail(input: Input): Promise<Result<User, UpdateEmailError>> {
 *   return Result.do(async (bind) => {
 *     const email = bind(parseEmail(input.email));
 *     const user = bind(await findUser(input.userId));
 *     return Ok(await save({ ...user, email }));
 *   });
 * }
 */
function doBlock<T, E>(
  body: (bind: Bind<NoInfer<E>>) => ResultType<T, NoInfer<E>>,
): ResultType<T, E>;
/**
 * With `from` first, `bind` accepts the errors that `from` knows and converts the one that
 * leaves the block, like Rust's `?` with `From`. A returned `Err` is not converted.
 * @example
 * return Result.do(CheckoutError.from, (bind) => Ok(bind(Order.create(email)))); // OrderError -> CheckoutError
 */
function doBlock<T, S, E>(
  from: (error: S) => E,
  body: (bind: Bind<NoInfer<S>>) => ResultType<T, NoInfer<E>>,
): ResultType<T, E>;
function doBlock(...args: DoArgs): unknown {
  return args.length === 1 ? runDo(args[0]) : runDo(args[1], args[0]);
}

/** `Result.do` for an async block: same rules, returns a `Promise`. */
function doAsync<T, E>(
  body: (bind: Bind<NoInfer<E>>) => Promise<ResultType<T, NoInfer<E>>>,
): Promise<ResultType<T, E>>;
/** With `from` first, converts the error that leaves through `bind`: see `Result.do`. */
function doAsync<T, S, E>(
  from: (error: S) => E,
  body: (bind: Bind<NoInfer<S>>) => Promise<ResultType<T, NoInfer<E>>>,
): Promise<ResultType<T, E>>;
function doAsync(...args: DoArgs): unknown {
  return args.length === 1 ? runDo(args[0]) : runDo(args[1], args[0]);
}

type DoBody = (
  bind: Bind<unknown>,
) => ResultType<unknown, unknown> | Promise<ResultType<unknown, unknown>>;
type DoArgs = [body: DoBody] | [from: (error: never) => unknown, body: DoBody];

function runDo<T, E>(
  body: (bind: Bind<E>) => ResultType<T, E> | Promise<ResultType<T, E>>,
  from?: (error: never) => E,
): ResultType<T, E> | Promise<ResultType<T, E>> {
  const run = {};
  let escaped: ErrType<E, T> | undefined;
  const bind: Bind<E> = (result) => {
    if (escaped) throw new BindEscape(run, escaped);
    if (result.isOk()) return result.value();
    escaped = (from
      ? new ErrType(from(result.unwrapErr() as never))
      : result) as unknown as ErrType<E, T>;
    throw new BindEscape(run, escaped);
  };
  const finish = (out: ResultType<T, E>): ResultType<T, E> => escaped ?? out;
  const fail = (thrown: unknown): ResultType<T, E> => {
    if (thrown instanceof BindEscape && thrown.run === run)
      return thrown.err as ErrType<E, T>;
    throw thrown;
  };
  try {
    const out = body(bind);
    return isThenable(out)
      ? Promise.resolve(out).then(finish, fail)
      : finish(out);
  } catch (thrown) {
    return fail(thrown);
  }
}

/**
 * Early return for `Result`s with a generator, like Rust's `?`: `yield* result.safeUnwrap()`
 * gives the value of an `Ok`, and on the first `Err` the block returns that `Err`.
 * The error type is the union of everything unwrapped, inferred.
 * @example
 * const total = Result.safeTry(function* () {
 *   const a = yield* parse(x).safeUnwrap();
 *   const b = yield* parse(y).safeUnwrap();
 *   return Ok(a + b);
 * });
 */
type YieldedErr<Y> = Y extends ErrType<infer E, never> ? E : never;
type ReturnedOk<R> =
  R extends OkType<infer T, unknown>
    ? T
    : R extends ErrType<unknown, infer T>
      ? T
      : never;
type ReturnedErr<R> =
  R extends ErrType<infer E, unknown>
    ? E
    : R extends OkType<unknown, infer E>
      ? E
      : never;
type SafeTryResult<Y, R> = ResultType<
  ReturnedOk<R>,
  YieldedErr<Y> | ReturnedErr<R>
>;

type SafeTryBody = () =>
  | Generator<ErrType<unknown, never>, ResultType<unknown, unknown>>
  | AsyncGenerator<ErrType<unknown, never>, ResultType<unknown, unknown>>;

function safeTry<
  Y extends ErrType<unknown, never>,
  R extends ResultType<unknown, unknown>,
>(body: () => AsyncGenerator<Y, R>): Promise<SafeTryResult<Y, R>>;
function safeTry<
  Y extends ErrType<unknown, never>,
  R extends ResultType<unknown, unknown>,
>(body: () => Generator<Y, R>): SafeTryResult<Y, R>;
/**
 * With `from` first, converts the error that leaves through `yield*`. A returned `Err` is
 * not converted, and its type joins the union.
 */
function safeTry<S, E, R extends ResultType<unknown, unknown>>(
  from: (error: S) => E,
  body: () => AsyncGenerator<ErrType<NoInfer<S>, never>, R>,
): Promise<ResultType<ReturnedOk<R>, E | ReturnedErr<R>>>;
function safeTry<S, E, R extends ResultType<unknown, unknown>>(
  from: (error: S) => E,
  body: () => Generator<ErrType<NoInfer<S>, never>, R>,
): ResultType<ReturnedOk<R>, E | ReturnedErr<R>>;
function safeTry(
  ...args:
    | [body: SafeTryBody]
    | [from: (error: never) => unknown, body: SafeTryBody]
): ResultType<unknown, unknown> | Promise<ResultType<unknown, unknown>> {
  const [from, body] = args.length === 1 ? [undefined, args[0]] : args;
  const it = body();
  const leave = (err: ErrType<unknown, never>): ResultType<unknown, unknown> =>
    from ? new ErrType(from(err.unwrapErr() as never)) : err;
  // On an `Err`, `it.return` runs the block's `finally`, if any, before the result goes out.
  if (Symbol.asyncIterator in it) {
    return (async () => {
      const step = await it.next();
      if (step.done) return step.value;
      await it.return(undefined as never);
      return leave(step.value);
    })();
  }
  const step = it.next();
  if (step.done) return step.value;
  it.return(undefined as never);
  return leave(step.value);
}

/**
 * Helpers on the `Result` name (the type stays the same):
 * `Result.fromPromise`, `Result.fromThrowable`, `Result.do`, `Result.safeTry`.
 */
const Result = {
  fromPromise,
  fromThrowable,
  do: doBlock,
  doAsync,
  safeTry,
} as const;
type Result<T, E> = ResultType<T, E>;
/** The `Ok` member of a `Result` (the type of what `Ok(value)` returns). */
type Ok<T, E = never> = OkType<T, E>;
/** The `Err` member of a `Result` (the type of what `Err(error)` returns). */
type Err<E, T = never> = ErrType<E, T>;
/** The type of the `Result` helpers object (for the global declaration). */
export type ResultNamespace = typeof Result;

// biome-ignore lint/suspicious/noExplicitAny: registering the global needs an untyped globalThis
(globalThis as any).Ok = Ok;
// biome-ignore lint/suspicious/noExplicitAny: registering the global needs an untyped globalThis
(globalThis as any).Err = Err;
// biome-ignore lint/suspicious/noExplicitAny: registering the global needs an untyped globalThis
(globalThis as any).Result = Result;

export { Err, ErrType, Ok, OkType, Result };
