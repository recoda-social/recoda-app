import { fetch as nitroFetch } from "react-native-nitro-fetch";

/** モバイルのすべての HTTP 通信が使う fetch。init は signal を含めて、そのまま nitro fetch に渡す。 */
export const appFetch: typeof fetch = (input, init) => nitroFetch(input, init);
