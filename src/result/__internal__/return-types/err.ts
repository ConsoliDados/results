import type { Option } from "@/option";
import type { Ok } from "./ok";
import type { Result, ResultDefinition } from "./result";

// Hidden discriminant tag for O(1) dispatch in `match`.
// Symbol.for ensures the same global symbol regardless of bundling.
const TAG = Symbol.for("@consolidados/results.tag");

/**
 * Represents a failed result (`Err`) that contains an error value.
 * @template E The type of the error contained in this `Err`. Can be any type (Error, string, enum, etc).
 * @template T The value type of the `Result` this `Err` belongs to (defaults to `never`).
 *   Carrying it lets `Ok` and `Err` share method signatures, so calls on a `Result`
 *   union (`flatMap`, `map`, …) keep their types. `E` stays first, so `Err<string>`
 *   still means "an error of type string".
 */
export class Err<E, T = never> implements ResultDefinition<T, E> {
  /** Hidden tag — read by `match()` for O(1) dispatch. */
  readonly [TAG] = "Err" as const;
  private error: E;
  /**
   * Creates a new `Err` instance with the given error value.
   * @param error The error to wrap in the `Err` instance. Can be any type.
   */
  constructor(error: E) {
    // Store error as-is - conversion is handled by factory function
    this.error = error;
  }

  /**
   * Checks if this result is an `Ok`.
   * @returns `false` because this is an `Err`.
   */
  isOk(): this is Ok<T, E> {
    return false;
  }

  /**
   * Checks if this result is an `Err`.
   * @returns `true` because this is an `Err`.
   */
  isErr(): this is Err<E, T> {
    return true;
  }

  /**
   * Retrieves the value contained in this result. Since this is an `Err`, an error is thrown.
   * @throws An error because `unwrap` is called on an `Err`.
   */
  unwrap(): never {
    throw new Error("Called unwrap on an Err value");
  }

  /**
   * Maps the value (if any). Since this is an `Err`, the mapping function is ignored, and the original `Err` is returned.
   * @template U The type of the value (ignored for `Err`).
   * @param _fn The mapping function for values (not used).
   * @returns The original `Err` instance.
   */
  map<U>(_fn: (value: T) => U): Result<U, E> {
    return this as unknown as Err<E, U>;
  }

  /**
   * Maps the error value using a transformation function and returns a new `Result` with the transformed error.
   * @template F The type of the transformed error. Can be any type.
   * @param fn The transformation function to apply to the error value.
   * @returns A new `Err` containing the transformed error.
   */
  mapErr<F>(fn: (err: E) => F): Result<T, F> {
    return new Err<F, T>(fn(this.error));
  }

  /**
   * Applies a transformation function that returns a `Result` to the value (which does not exist) of this `Err`.
   * @template U The type of the value in the resulting `Result`.
   * @template F The type of the error the function may return.
   * @param _fn The transformation function (ignored in this implementation).
   * @returns The original `Err` instance.
   */
  flatMap<U, F = E>(_fn: (value: T) => Result<U, F>): Result<U, E | F> {
    return this as unknown as Err<E, U>;
  }

  /**
   * Retrieves the error value contained in this `Err`.
   * @returns The error value contained in this `Err`.
   */
  unwrapErr(): E {
    return this.error;
  }

  /**
   * Returns the inner error. After an `isErr()` type guard, TypeScript narrows the return type to `E`.
   * Without a type guard, returns `T | E` (use `isOk()` or `isErr()` for type narrowing).
   * @returns The error value contained in this `Err`.
   */
  value(): E {
    return this.error;
  }

  /**
   * Returns the contained value if `Ok`, otherwise returns the provided default value.
   * @template U The type of the default value.
   * @param defaultValue The value to return since this is an `Err`.
   * @returns The provided default value.
   */
  unwrapOr<U>(defaultValue: U): T | U {
    return defaultValue;
  }

  /**
   * Returns the contained value if `Ok`, otherwise computes and returns the result of the provided function.
   * @template U The type of the default value.
   * @param fn The function to compute the default value.
   * @returns The result of calling the provided function with the error.
   */
  unwrapOrElse<U>(fn: (error: E) => U): T | U {
    return fn(this.error);
  }

  /**
   * Returns this `Err` if it is `Err`, otherwise returns the result of the provided function.
   * @template F The type of the alternative error.
   * @template U The type of the alternative value (defaults to `T`).
   * @param fn The function to compute the alternative result.
   * @returns The result of calling the provided function with the error.
   */
  orElse<F, U = T>(fn: (error: E) => Result<U, F>): Result<T | U, F> {
    return fn(this.error);
  }

  /**
   * Converts `Result` type to `Option` type.
   * @returns `Some` if the result is `Ok`, `None` if the result is `Err`.
   */
  ok(): Option<T> {
    return None();
  }

  /**
   * For `Result.safeTry`: `yield* result.safeUnwrap()` gives the value of an `Ok`;
   * on an `Err`, `safeTry` stops and returns that `Err`.
   * @returns A generator that yields this `Err` and never resumes.
   */
  *safeUnwrap(): Generator<Err<E, never>, T, unknown> {
    yield this as unknown as Err<E, never>;
    throw new Error(
      "Result.safeTry: resumed after an Err (call safeUnwrap only inside safeTry)",
    );
  }
}
