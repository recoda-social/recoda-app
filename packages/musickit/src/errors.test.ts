import { describe, expect, it } from "vite-plus/test";
import { MusicKitError, toMusicKitError } from "./errors.ts";

describe("toMusicKitError", () => {
  it("reads the domain and code of an NSError", () => {
    const error = toMusicKitError(
      new Error("MPErrorDomain#5: The operation couldn’t be completed."),
    );
    expect(error).toBeInstanceOf(MusicKitError);
    expect(error.domain).toBe("MPErrorDomain");
    expect(error.code).toBe("5");
  });

  it("reads a MusicKit enum error after the prefix Nitro adds to a synchronous throw", () => {
    const error = toMusicKitError(
      new Error(
        "MusicSubscription_Static.current: MusicSubscription.Error#permissionDenied: Permission denied.\n",
      ),
    );
    expect(error.domain).toBe("MusicSubscription.Error");
    expect(error.code).toBe("permissionDenied");
  });

  it("keeps an uncoded failure as unknown, with the original as the cause", () => {
    const cause = new Error("something else");
    const error = toMusicKitError(cause);
    expect(error.domain).toBe("unknown");
    expect(error.code).toBe("unknown");
    expect(error.cause).toBe(cause);
  });
});
