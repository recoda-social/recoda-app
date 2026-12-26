import { describe, expect, it } from "vite-plus/test";
import { asyncSequence } from "./sequence.ts";

describe("asyncSequence", () => {
  it("reads elements until next() resolves undefined, like Swift's for await", async () => {
    const values = [1, 2, 3];
    const sequence = asyncSequence(() => {
      let index = 0;
      return { next: async () => values[index++] };
    });
    const read: Array<number> = [];
    for await (const value of sequence) {
      read.push(value);
    }
    expect(read).toEqual([1, 2, 3]);
  });

  it("makes a new iterator for each for await", async () => {
    let made = 0;
    const sequence = asyncSequence(() => {
      made += 1;
      return { next: async () => undefined };
    });
    for await (const _ of sequence) {
      // no elements
    }
    for await (const _ of sequence) {
      // no elements
    }
    expect(made).toBe(2);
  });
});
