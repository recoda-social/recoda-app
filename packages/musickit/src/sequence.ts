/** The JavaScript side of a Swift `AsyncIteratorProtocol`: `next()` resolves `undefined` at the end. */
export type NativeAsyncIterator<Element> = {
  next(): Promise<Element | undefined>;
};

/** Turns a Swift `AsyncSequence` (its `makeAsyncIterator()`) into an `AsyncIterable`, so `for await` reads it as Swift does. */
export function asyncSequence<Element>(
  makeAsyncIterator: () => NativeAsyncIterator<Element>,
): AsyncIterable<Element> {
  return {
    [Symbol.asyncIterator](): AsyncIterator<Element> {
      const iterator = makeAsyncIterator();
      return {
        async next(): Promise<IteratorResult<Element>> {
          const value = await iterator.next();
          return value === undefined ? { done: true, value: undefined } : { done: false, value };
        },
      };
    },
  };
}
