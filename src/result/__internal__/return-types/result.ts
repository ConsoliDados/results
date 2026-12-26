import type { Option } from "@/option";
import type { Err } from "./err";
import type { Ok } from "./ok";

/**
 * Represents the result of an operation that can either succeed (`Ok`) or fail (`Err`).
 * Both members carry both type parameters, so methods called on the union keep their types.
 */
export type Result<T, E> = Ok<T, E> | Err<E, T>;

/**
 * Represents the result methods that must be implemented for success (`Ok`) or failure (`Err`).
 */
export interface ResultDefinition<T = never, E = never> {
  isOk(): this is Ok<T, E>;
  isErr(): this is Err<E, T>;
  unwrap(): T;
  unwrapErr(): E;
  value(): T | E;
  map<U>(fn: (value: T) => U): Result<U, E>;
  flatMap<U, F = E>(fn: (value: T) => Result<U, F>): Result<U, E | F>;
  mapErr<F>(fn: (err: E) => F): Result<T, F>;
  unwrapOr<U>(defaultValue: U): T | U;
  unwrapOrElse<U>(fn: (error: E) => U): T | U;
  orElse<F, U = T>(fn: (error: E) => Result<U, F>): Result<T | U, F>;
  ok(): Option<T>;
  safeUnwrap(): Generator<Err<E, never>, T, unknown>;
}
