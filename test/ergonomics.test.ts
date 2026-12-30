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

describe("Result.safeTry async: cleanup", () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

  it("waits for an async finally before it returns the Err", async () => {
    let cleaned = false;
    const r = await Result.safeTry(async function* () {
      try {
        return Ok(yield* parse("x").safeUnwrap());
      } finally {
        await tick();
        cleaned = true;
      }
    });
    expect(cleaned).toBe(true);
    expect(r.unwrapErr()).toEqual({ NotANumber: { input: "x" } });
  });

  it("a finally that fails rejects the promise that the caller holds", async () => {
    const r = Result.safeTry(async function* () {
      try {
        return Ok(yield* parse("x").safeUnwrap());
      } finally {
        await tick();
        // biome-ignore lint/correctness/noUnsafeFinally: the failing cleanup is the case under test
        throw new Error("cleanup failed");
      }
    });
    await expect(r).rejects.toThrow("cleanup failed");
  });
});

describe("from: converts the error that leaves the block", () => {
  type AppError = { App: { code: string } };
  const app = (code: string): AppError => ({ App: { code } });
  let calls = 0;
  const from = (error: ParseError | DbError): AppError => {
    calls++;
    return app("Db" in error ? "db" : "parse");
  };
  const load = async (id: string): Promise<Result<number, DbError>> =>
    id === "1" ? Ok(10) : Err({ Db: { cause: "missing" } });
  const other = Err("other") as Result<number, "other">;

  beforeEach(() => {
    calls = 0;
  });

  const blocks = {
    doAsync: (a: string, id: string): Promise<Result<number, AppError>> =>
      Result.doAsync(from, async (bind) => {
        const sum = bind(parse(a)) + bind(await load(id));
        return sum > 100 ? Err(app("too much")) : Ok(sum);
      }),
    safeTry: (a: string, id: string): Promise<Result<number, AppError>> =>
      Result.safeTry(from, async function* () {
        const n = yield* parse(a).safeUnwrap();
        const sum = n + (yield* (await load(id)).safeUnwrap());
        return sum > 100 ? Err(app("too much")) : Ok(sum);
      }),
  };

  it.each(
    Object.entries(blocks),
  )("%s: converts each source error once, and not a returned Err", async (_name, block) => {
    expect((await block("1", "1")).unwrap()).toBe(11);
    expect((await block("500", "1")).unwrapErr()).toEqual(app("too much"));
    expect(calls).toBe(0);
    expect((await block("x", "1")).unwrapErr()).toEqual(app("parse"));
    expect((await block("1", "2")).unwrapErr()).toEqual(app("db"));
    expect(calls).toBe(2);
  });

  it("works in the synchronous blocks", () => {
    const viaDo = (a: string): Result<number, AppError> =>
      Result.do(from, (bind) => Ok(bind(parse(a))));
    const viaTry = (a: string) =>
      Result.safeTry(from, function* () {
        return Ok(yield* parse(a).safeUnwrap());
      });
    expectTypeOf(viaTry).returns.toEqualTypeOf<Result<number, AppError>>();
    for (const block of [viaDo, viaTry]) {
      expect(block("1").unwrap()).toBe(1);
      expect(block("x").unwrapErr()).toEqual(app("parse"));
    }
  });

  it("do: a swallowed escape still returns the converted error, converted once", () => {
    const r = Result.do(from, (bind) => {
      try {
        bind(parse("x"));
      } catch {}
      return Ok(bind(parse("1")));
    });
    expect(r.unwrapErr()).toEqual(app("parse"));
    expect(calls).toBe(1);
  });

  it("safeTry: runs finally, and a returned Err joins the error union", () => {
    let cleaned = false;
    const r = Result.safeTry(from, function* () {
      try {
        const n = yield* parse("x").safeUnwrap();
        return n > 1 ? Err("big" as const) : Ok(n);
      } finally {
        cleaned = true;
      }
    });
    expectTypeOf(r).toEqualTypeOf<Result<number, AppError | "big">>();
    expect(r.unwrapErr()).toEqual(app("parse"));
    expect(cleaned).toBe(true);
  });

  it("an error that from does not accept does not compile", () => {
    // @ts-expect-error "other" is not a ParseError or a DbError
    Result.do(from, (bind) => Ok(bind(Ok(1) as typeof other)));
    // @ts-expect-error the same for safeTry
    Result.safeTry(from, function* () {
      return Ok(yield* (Ok(1) as typeof other).safeUnwrap());
    });
    // @ts-expect-error a returned Err is not converted, so it must be an AppError
    const raw: Result<number, AppError> = Result.do(from, () => parse("x"));
    expect(raw.isErr()).toBe(true);
    expect(calls).toBe(0);
  });
});
