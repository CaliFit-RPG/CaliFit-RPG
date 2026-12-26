import { describe, expect, it } from "vitest";
import { currentFamilyHashHex } from "../../src/meta";

describe("meta (node)", () => {
  it("liest oder seedet Family-Hash", async () => {
    const calls: string[] = [];
    const db = {
      prepare(sql: string) {
        return {
          bind: (...args: unknown[]) => {
            calls.push(`${sql}:${args.join(",")}`);
            return {
              first: async () => (calls.length === 1 ? null : { value: "abc" }),
              run: async () => undefined,
            };
          },
        };
      },
    } as unknown as D1Database;
    const hash = await currentFamilyHashHex(db, "seed");
    expect(hash).toBe("abc");
    expect(calls.length).toBeGreaterThan(0);
  });
});