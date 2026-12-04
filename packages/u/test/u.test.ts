import { describe, expect, test } from "bun:test";
import {
  Dated,
  Refl,
  addDays,
  adjustDate,
  asNumber,
  asDate,
  buildUrl,
  camel,
  chunk,
  clamp,
  dateDiffDays,
  deepClone,
  deepMerge,
  decrypt,
  encrypt,
  formatBytes,
  formatDate,
  formatDuration,
  formatPhone,
  generateToken,
  getByPath,
  getByteRange,
  getNested,
  getPick,
  isJsonContentType,
  isShallowEqual,
  isUuid,
  joinPaths,
  parseQueryString,
  randomFloat,
  randomInt,
  retry,
  setByPath,
  sleep,
  toDictionary,
  toGrouped,
  toResult,
  toSearchParams,
  toSlug,
  truncate,
  uuid,
  withTimeout,
} from "../src/index";
import "../src/reflect/polyfill";

describe("objects/path", () => {
  test("getByPath never throws on primitive traversal", () => {
    expect(getByPath({ a: 1 }, "a.b")).toBeUndefined();
    expect(getByPath({ a: { b: 2 } }, "a.b")).toBe(2);
    expect(getByPath(null, "a.b", "fallback")).toBe("fallback");
  });

  test("setByPath refuses prototype-polluting keys", () => {
    expect(() => setByPath({}, "__proto__.polluted", true)).toThrow(TypeError);
    expect(() => setByPath({}, "a.constructor.prototype", true)).toThrow(
      TypeError,
    );
    expect(({} as any).polluted).toBeUndefined();
  });

  test("getNested reads own properties only", () => {
    const value = { a: { b: 3 } };
    expect(getNested(value, "a.b")).toBe(3);
    expect(getNested(value, "a.toString")).toBeNull();
  });
});

describe("objects/map", () => {
  test("deepMerge blocks unsafe keys and copies arrays", () => {
    const source = JSON.parse('{"__proto__":{"polluted":true},"a":{"c":2}}');
    const result = deepMerge({ a: { b: 1 } }, source);
    expect(({} as any).polluted).toBeUndefined();
    expect(result).toEqual({ a: { b: 1, c: 2 } } as any);
  });
});

describe("crypto", () => {
  test("uuid is a valid v4 UUID", () => {
    expect(isUuid(uuid())).toBe(true);
  });

  test("generateToken respects length and alphabet", () => {
    const token = generateToken(64);
    expect(token).toHaveLength(64);
    expect(/^[A-Za-z0-9]+$/.test(token)).toBe(true);
    expect(generateToken(0)).toBe("");
  });

  test("encrypt/decrypt round-trips unicode and rejects wrong keys", async () => {
    const payload = "héllo 👋";
    const encrypted = await encrypt(payload, "secret");
    expect(encrypted.startsWith("v2:")).toBe(true);
    expect(await decrypt(encrypted, "secret")).toBe(payload);
    expect(await decrypt(encrypted, "wrong")).toBeNull();
  });
});

describe("transformers/get", () => {
  test("getByteRange supports explicit, open and suffix ranges", () => {
    expect(getByteRange(5000, "bytes=0-1023")).toEqual([0, 1023, 5000]);
    expect(getByteRange(5000, "bytes=1000-")).toEqual([1000, 4999, 5000]);
    expect(getByteRange(5000, "bytes=-500")).toEqual([4500, 4999, 5000]);
    expect(getByteRange(5000, "bytes=0-100000")).toEqual([0, 4999, 5000]);
    expect(getByteRange(5000, "bytes=5-2")).toEqual([0, 4999, 5000]);
    expect(getByteRange(0, "bytes=0-1")).toEqual([0, 0, 0]);
  });

  test("getPick ignores inherited properties", () => {
    expect(getPick({ a: 1, b: 2 }, ["a"])).toEqual({ a: 1 });
  });
});

describe("date", () => {
  test("month shifts clamp instead of overflowing", () => {
    const feb = adjustDate(new Date(2026, 0, 31), { month: 1 });
    expect([feb.getMonth(), feb.getDate()]).toEqual([1, 28]);

    const leap = adjustDate(new Date(2024, 0, 31), { month: 1 });
    expect([leap.getMonth(), leap.getDate()]).toEqual([1, 29]);
  });

  test("addDays and dateDiffDays", () => {
    const start = new Date("2026-08-01T00:00:00Z");
    expect(addDays(start, 21).toISOString().slice(0, 10)).toBe("2026-08-22");
    expect(dateDiffDays(start, "2026-08-22T00:00:00Z")).toBe(21);
  });

  test("tokens and Dated formatting", () => {
    const date = new Date(2026, 0, 1);
    expect(formatDate(date, "YYYY-MM-DD")).toBe("2026-01-01");
    expect(formatDate(date, "Q")).toBe("1");
    expect(formatDate(date, "DoY")).toBe("1");
    expect(Dated.from("2026-08-22").format("YYYY-MM-DD")).toBe("2026-08-22");
  });
});

describe("formatters", () => {
  test("formatBytes clamps the unit index", () => {
    expect(formatBytes(1_048_576)).toBe("1 MB");
    expect(formatBytes(10 ** 20).endsWith("EB")).toBe(true);
  });

  test("formatDuration handles sub-second and invalid values", () => {
    expect(formatDuration(500)).toBe("500ms");
    expect(formatDuration(Number.NaN)).toBe("0s");
    expect(formatDuration(8_130_000)).toBe("2h 15m 30s");
  });

  test("truncate never exceeds the requested length", () => {
    expect(truncate("hello world", 2)).toBe("he");
    expect(truncate("hello world", 8)).toBe("hello...");
  });

  test("formatPhone accepts local and international PH numbers", () => {
    expect(formatPhone("09171234567")).toBe("+63 917 123 4567");
    expect(formatPhone("+639171234567")).toBe("+63 917 123 4567");
  });
});

describe("transformers", () => {
  test("toSlug/camel/reCamel", () => {
    expect(toSlug("  Hello, World!  ")).toBe("hello-world");
    expect(camel("-webkit-transform")).toBe("webkitTransform");
    expect(camel("hello-world")).toBe("helloWorld");
  });

  test("dictionary and grouping handle __proto__ safely", () => {
    const dict = toDictionary([{ id: "__proto__", value: 1 }], "id");
    expect(Object.prototype.hasOwnProperty.call(dict, "__proto__")).toBe(true);

    const grouped = toGrouped([{ role: "a" }, { role: "a" }], (item) => item.role);
    expect(grouped.a).toHaveLength(2);
  });

  test("chunk and deepClone", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    const source = { a: { b: 1 } };
    const copy = deepClone(source);
    expect(copy).toEqual(source);
    expect(copy).not.toBe(source);
  });
});

describe("http", () => {
  test("query parsing handles full URLs and fragments", () => {
    expect(parseQueryString("https://x/y?a=1&a=2#frag")).toEqual({
      a: ["1", "2"],
    });
  });

  test("buildUrl keeps fragments at the end", () => {
    expect(buildUrl("/search#top", { q: "js" })).toBe("/search?q=js#top");
  });

  test("joinPaths preserves protocols and root slashes", () => {
    expect(joinPaths("https://api.example.com/", "/v1/", "users/")).toBe(
      "https://api.example.com/v1/users",
    );
    expect(joinPaths("https://", "api.example.com", "v1")).toBe(
      "https://api.example.com/v1",
    );
    expect(joinPaths("/", "api")).toBe("/api");
  });

  test("isJsonContentType accepts vendor +json types", () => {
    expect(isJsonContentType("application/json; charset=utf-8")).toBe(true);
    expect(isJsonContentType("application/ld+json")).toBe(true);
    expect(isJsonContentType("text/plain")).toBe(false);
  });

  test("toSearchParams appends arrays", () => {
    expect(toSearchParams({ a: [1, 2] }).toString()).toBe("a=1&a=2");
  });
});

describe("guards/transformers coercion", () => {
  test("asNumber/asDate reject nullish input", () => {
    expect(asNumber(null, 5)).toBe(5);
    expect(asNumber("", 5)).toBe(5);
    expect(asNumber("12")).toBe(12);
    expect(asDate("")).toBeNull();
  });

  test("isShallowEqual compares dates, maps and arrays", () => {
    expect(isShallowEqual(new Date(1), new Date(1))).toBe(true);
    expect(isShallowEqual(new Date(1), new Date(2))).toBe(false);
    expect(isShallowEqual([1, 2], [1, 2])).toBe(true);
    expect(isShallowEqual(new Map([["a", 1]]), new Map([["a", 1]]))).toBe(true);
  });

  test("clamp", () => {
    expect(clamp(150, 0, 100)).toBe(100);
    expect(clamp(-10, 0, 100)).toBe(0);
  });
});

describe("math/random", () => {
  test("randomInt honours ranges and exclusions", () => {
    for (let i = 0; i < 20; i++) {
      const value = randomInt(5);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(5);
    }
    expect(randomInt(3, 3, 2)).toBe(3);
    expect(randomInt(1, 10, 3)).not.toBe(3);
  });

  test("randomFloat honours ranges", () => {
    for (let i = 0; i < 20; i++) {
      const value = randomFloat(1.5, 10.5);
      expect(value).toBeGreaterThanOrEqual(1.5);
      expect(value).toBeLessThan(10.5);
    }
  });
});

describe("async", () => {
  test("toResult tuple", async () => {
    expect(await toResult(Promise.resolve(1))).toEqual([null, 1]);
    const [error] = await toResult(Promise.reject(new Error("x")));
    expect(error).toBeInstanceOf(Error);
  });

  test("retry stops after retries and reports attempts", async () => {
    let attempts = 0;
    await expect(
      retry(
        async () => {
          attempts++;
          throw new Error("nope");
        },
        { retries: 2, delayMs: 1 },
      ),
    ).rejects.toThrow("nope");
    expect(attempts).toBe(3);
  });

  test("withTimeout rejects late promises", async () => {
    await expect(withTimeout(sleep(50), 5, "late")).rejects.toThrow("late");
  });
});

describe("reflect", () => {
  test("Refl stores and reads class metadata", () => {
    class Service {}
    const context = { kind: "class", name: "Service", metadata: {} };
    Refl.decorate("audit", ["class"], () => "ok")(
      Service,
      context as ClassDecoratorContext,
    );
    expect(Refl.get.class("audit", Service)).toEqual(["ok"]);
  });
});
