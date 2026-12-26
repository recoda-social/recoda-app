import { describe, expect, it } from "vite-plus/test";
import { MusicKitError } from "./errors.ts";
import { MusicItemCollection } from "./MusicItemCollection.ts";

type FakeNative = {
  readonly title?: string;
  readonly hasNextBatch: boolean;
  readonly description: string;
  nextBatch(limit?: number): Promise<FakeNative | undefined>;
  toArray(): Array<string>;
};

function fakeCollection(items: Array<string>, next?: () => Promise<FakeNative | undefined>) {
  let reads = 0;
  const native: FakeNative = {
    title: "Top Songs",
    hasNextBatch: next !== undefined,
    description: "MusicItemCollection<Song>(...)",
    nextBatch: next ?? (async () => undefined),
    toArray: () => {
      reads += 1;
      return items;
    },
  };
  return { native, reads: () => reads };
}

describe("MusicItemCollection", () => {
  it("wraps each element and reads the native elements once", () => {
    const fake = fakeCollection(["a", "b"]);
    const collection = MusicItemCollection.of(fake.native, (id) => ({ id }));
    expect([...collection].map((item) => item.id)).toEqual(["a", "b"]);
    expect(collection.count).toBe(2);
    expect(collection.at(1)?.id).toBe("b");
    expect(collection.at(2)).toBeUndefined();
    expect(collection.title).toBe("Top Songs");
    expect(fake.reads()).toBe(1);
  });

  it("wraps the next batch with the same element wrapper", async () => {
    const second = fakeCollection(["c"]);
    const first = fakeCollection(["a"], async () => second.native);
    const collection = MusicItemCollection.of(first.native, (id) => ({ id }));
    expect(collection.hasNextBatch).toBe(true);
    const next = await collection.nextBatch({ limit: 10 });
    expect(next instanceof MusicItemCollection && [...next].map((item) => item.id)).toEqual(["c"]);
  });

  it("returns a failed next batch as a MusicKitError", async () => {
    const fake = fakeCollection(["a"], () => Promise.reject(new Error("MPErrorDomain#3: failed")));
    const next = await MusicItemCollection.of(fake.native, (id) => id).nextBatch();
    expect(next).toBeInstanceOf(MusicKitError);
  });
});
