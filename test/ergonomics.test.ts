import { expectTypeOf } from "vitest";
import type { Bind, Err as ErrT, Ok as OkT } from "../src/result";

type ParseError = { NotANumber: { input: string } };
type DbError = { Db: { cause: unknown } };

const parse = (input: string): Result<number, ParseError> => {
  const n = Number(input);
  return Number.isNaN(n) ? Err({ NotANumber: { input } }) : Ok(n);
};

describe("Result types on the union", () => {
  it("flatMap chains and keeps both error types", () => {
    const chained = parse("2").flatMap((n) =>
      n > 1 ? Ok(n * 10) : Err("too small" as const),
    );
    expectTypeOf(chained).toEqualTypeOf<
      Result<number, ParseError | "too small">
    >();
    expect(chained.unwrap()).toBe(20);
  });

  it("map and mapErr keep the other side's type", () => {
    const r = parse("x");
    expectTypeOf(r.map(String)).toEqualTypeOf<Result<string, ParseError>>();
    expectTypeOf(r.mapErr(() => 404 as const)).toEqualTypeOf<
      Result<number, 404>
    >();
    expect(r.mapErr(() => 404).unwrapErr()).toBe(404);
  });

  it("Ok of a generic value is a Result<T, E> (no cast)", async () => {
    const attempt = async <T>(
      run: () => Promise<T>,
    ): Promise<Result<T, DbError>> => {
      try {
        return Ok(await run());
      } catch (cause) {
        return Err({ Db: { cause } });
      }
    };
    expect((await attempt(async () => 1)).unwrap()).toBe(1);
  });

  it("old annotations keep their meaning (Err<E> is the error type)", () => {
    const e: ErrT<string> = Err("boom");
    const o: OkT<number> = Ok(1);
    const r: Result<number, string> = Math.random() > 2 ? o : e;
    expect(r.isErr()).toBe(true);
  });
});

describe("Result.fromPromise / fromThrowable", () => {
  it("fromPromise: resolved → Ok, rejected → Err via onError", async () => {
    const ok = await Result.fromPromise(Promise.resolve(7), (cause) => ({
      Db: { cause },
    }));
    const err = await Result.fromPromise(
      Promise.reject(new Error("down")),
      (cause) => ({
        Db: { cause },
      }),
    );
    expectTypeOf(ok).toEqualTypeOf<
      Result<number, { Db: { cause: unknown } }>
    >();
    expect(ok.unwrap()).toBe(7);
    expect((err.unwrapErr().Db.cause as Error).message).toBe("down");
  });

  it("fromPromise accepts a thenable (a query builder)", async () => {
    // biome-ignore lint/suspicious/noThenProperty: a hand-made thenable, like a query builder
    const query: PromiseLike<string> = {
      then: (ok, no) => Promise.resolve("row").then(ok, no),
    };
    expect((await Result.fromPromise(query, () => "x")).unwrap()).toBe("row");
  });

  it("fromThrowable: return → Ok, throw → Err", () => {
    expect(
      Result.fromThrowable(
        () => JSON.parse("[1]"),
        () => "bad json",
      ).unwrap(),
    ).toEqual([1]);
    expect(
      Result.fromThrowable(
        () => JSON.parse("{"),
        () => "bad json",
      ).unwrapErr(),
    ).toBe("bad json");
  });
});

describe("Result.do", () => {
  const sum = (a: string, b: string): Result<number, ParseError> =>
    Result.do((bind) => Ok(bind(parse(a)) + bind(parse(b))));

  it("returns the block's Ok when every bind is Ok", () => {
    expect(sum("1", "2").unwrap()).toBe(3);
  });

  it("returns the first Err and stops there", () => {
    let reached = false;
    const r = Result.do<number, ParseError>((bind) => {
      bind(parse("x"));
      reached = true;
      return Ok(1);
    });
    expect(r.unwrapErr()).toEqual({ NotANumber: { input: "x" } });
    expect(reached).toBe(false);
  });

  it("works async", async () => {
    const load = async (id: string): Promise<Result<string, DbError>> =>
      id === "1" ? Ok("Ana") : Err({ Db: { cause: "missing" } });
    const greet = (id: string): Promise<Result<string, DbError>> =>
      Result.doAsync(async (bind) => Ok(`hi ${bind(await load(id))}`));
    expect((await greet("1")).unwrap()).toBe("hi Ana");
    expect((await greet("2")).isErr()).toBe(true);
  });

  it("still returns the Err when the block catches the escape", () => {
    const r = Result.do<number, ParseError>((bind) => {
      try {
        bind(parse("x"));
      } catch {
        // swallowed by mistake
      }
      return Ok(42);
    });
    expect(r.unwrapErr()).toEqual({ NotANumber: { input: "x" } });
  });

  it("a later bind after a swallowed escape leaves again", () => {
    let after = false;
    const r = Result.do<number, ParseError>((bind) => {
      try {
        bind(parse("x"));
      } catch {}
      bind(parse("1"));
      after = true;
      return Ok(1);
    });
    expect(after).toBe(false);
    expect(r.isErr()).toBe(true);
  });

  it("rethrows real exceptions (only its own escape is caught)", () => {
    expect(() =>
      Result.do<number, ParseError>(() => {
        throw new TypeError("bug");
      }),
    ).toThrow(TypeError);
  });

  it("bind rejects a result with another error type", () => {
    const other = Err({ Db: { cause: 1 } }) as Result<number, DbError>;
    const r = Result.do<number, ParseError>((bind) => {
      // @ts-expect-error DbError is not the block's ParseError
      bind(other);
      return Ok(1);
    });
    expect(r.isErr()).toBe(true);
  });

  it("bind only accepts the block's error type", () => {
    expectTypeOf<Bind<ParseError>>()
      .parameter(0)
      .toEqualTypeOf<Result<unknown, ParseError>>();
  });
});

describe("Result.safeTry", () => {
  it("yield* safeUnwrap gives Ok values and infers the error union", () => {
    const r = Result.safeTry(function* () {
      const a = yield* parse("2").safeUnwrap();
      const b = yield* (Ok(3) as Result<number, "other">).safeUnwrap();
      return Ok(a * b);
    });
    expectTypeOf(r).toEqualTypeOf<Result<number, ParseError | "other">>();
    expect(r.unwrap()).toBe(6);
  });

  it("stops at the first Err and runs finally", () => {
    let cleaned = false;
    let reached = false;
    const r = Result.safeTry(function* () {
      try {
        yield* parse("x").safeUnwrap();
        reached = true;
        return Ok(1);
      } finally {
        cleaned = true;
      }
    });
    expect(r.isErr()).toBe(true);
    expect(reached).toBe(false);
    expect(cleaned).toBe(true);
  });

  it("works with async generators", async () => {
    const r = await Result.safeTry(async function* () {
      const n = yield* (await Promise.resolve(parse("5"))).safeUnwrap();
      return Ok(n + 1);
    });
    expect(r.unwrap()).toBe(6);
  });
});
