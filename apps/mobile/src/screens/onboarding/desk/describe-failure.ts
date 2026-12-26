/** 失敗を、原因の連なりとスタックの頭まで含めた 1 つの文にする。 */
export function describeFailure(failure: unknown): string {
  const parts: Array<string> = [];
  let current: unknown = failure;
  for (let depth = 0; depth < 4 && current !== undefined && current !== null; depth += 1) {
    if (current instanceof Error) {
      parts.push(`${current.name}: ${current.message}`);
      const stack = current.stack?.split("\n").slice(1, 4).join(" / ");
      if (stack) {
        parts.push(stack);
      }
      current = current.cause;
    } else {
      parts.push(String(current));
      current = undefined;
    }
  }
  return parts.join(" ← ");
}
