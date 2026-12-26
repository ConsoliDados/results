import type { Option } from "@/option";
import type { Err } from "./err";
import type { Result, ResultDefinition } from "./result";

// Hidden discriminant tag for O(1) dispatch in `match`.
// Symbol.for ensures the same global symbol regardless of bundling.
const TAG = Symbol.for("@consolidados/results.tag");

/**
 * Represents a successful result (`Ok`) that contains a value.
 * @template T The type of the value contained in this `Ok`.
 * @template E The error type of the `Result` this `Ok` belongs to (defaults to `never`).
 *   Carrying it lets `Ok` and `Err` share method signatures, so calls on a `Result`
 *   union (`flatMap`, `map`, …) keep their types.
 */
export class Ok<T, E = never> implements ResultDefinition<T, E> {
  /** Hidden tag — read by `match()` for O(1) dispatch. Symbol-keyed so it
   *  doesn't appear in `for...in`, `Object.keys`, or `JSON.stringify`. */
  readonly [TAG] = "Ok" as const;

  /**
   * Creates a new `Ok` instance with the given value.
   * @param _value The value to wrap in the `Ok` instance.
   */
  constructor(private _value: T) {}
  /**
   * Checks if this result is an `Ok`.
   * @returns `true` because this is an `Ok`.
   */
  isOk(): this is Ok<T, E> {
    return true;
  }

  /**
   * Checks if this result is an `Err`.
   * @returns `false` because this is an `Ok`.
   */
  isErr(): this is Err<E, T> {
    return false;
  }

  /**
   * Retrieves the value contained in this `Ok`.
   * @returns The value contained in this `Ok`.
   */
  unwrap(): T {
    return this._value;
  }

  /**
   * Returns the inner value. After an `isOk()` type guard, TypeScript narrows the return type to `T`.
   * Without a type guard, returns `T | E` (use `isOk()` or `isErr()` for type narrowing).
   * @returns The value contained in this `Ok`.
   */
  value(): T {
    return this._value;
  }

  /**
   * Applies a transformation function to the value contained in this `Ok` and returns a new `Result` with the transformed value.
   * @template U The type of the transformed value.
   * @param fn The transformation function to apply to the value.
   * @returns A new `Ok` containing the transformed value.
   */
  map<U>(fn: (value: T) => U): Result<U, E> {
    return new Ok<U, E>(fn(this._value));
  }

  /**
   * Applies a transformation function that returns a `Result` to the value contained in this `Ok`.
   * @template U The type of the value in the resulting `Result`.
   * @template F The type of the error the function may return.
   * @param fn The transformation function to apply to the value.
   * @returns The result of applying the transformation function.
   */
  flatMap<U, F = E>(fn: (value: T) => Result<U, F>): Result<U, E | F> {
    return fn(this._value);
  }

  /**
   * Maps the error value (if any). Since this is an `Ok`, the error mapping function is ignored, and the original `Ok` is returned.
   * @template F The type of the error (ignored for `Ok`). Can be any type.
   * @param _fn The mapping function for errors (not used).
   * @returns The original `Ok` instance.
   */
  mapErr<F>(_fn: (err: E) => F): Result<T, F> {
    return this as unknown as Ok<T, F>;
  }

  /**
   * Retrieves the error contained in this result. Since this is an `Ok`, an error is thrown.
   * @throws An error because `unwrapErr` is called on an `Ok`.
   */
  unwrapErr(): never {
    throw new Error("Called unwrapErr on an Ok value");
  }

  /**
   * Returns the contained value if `Ok`, otherwise returns the provided default value.
   * @template U The type of the default value.
   * @param _defaultValue The value to return if this is an `Err`.
   * @returns The value contained in this `Ok`.
   */
  unwrapOr<U>(_defaultValue: U): T | U {
    return this._value;
  }

  /**
   * Returns the contained value if `Ok`, otherwise computes and returns the result of the provided function.
   * @template U The type of the default value.
   * @param _fn The function to compute the default value.
   * @returns The value contained in this `Ok`.
   */
  unwrapOrElse<U>(_fn: (error: E) => U): T | U {
    return this._value;
  }

  /**
   * Returns this `Ok` if it is `Ok`, otherwise returns the result of the provided function.
   * @template F The type of the alternative error.
   * @template U The type of the alternative value (defaults to `T`).
   * @param _fn The function to compute the alternative result.
   * @returns The original `Ok` instance.
   */
  orElse<F, U = T>(_fn: (error: E) => Result<U, F>): Result<T | U, F> {
    return this as unknown as Ok<T, F>;
  }

  /**
   * Converts `Result` type to `Option` type.
   * @returns `Some` if the result is `Ok`, `None` if the result is `Err`.
   */
  ok(): Option<T> {
    return Some(this._value);
  }

  /**
   * For `Result.safeTry`: `yield* result.safeUnwrap()` gives the value of an `Ok`;
   * on an `Err`, `safeTry` stops and returns that `Err`.
   * @returns A generator that yields nothing and returns the value.
   */
  // biome-ignore lint/correctness/useYield: an Ok has nothing to yield, only a value to return
  *safeUnwrap(): Generator<Err<E, never>, T, unknown> {
    return this._value;
  }
}
