import {
  ApiNetworkError,
  ApiResponseError,
  createApiClient,
  createApiFetch,
  readApi,
} from "app-core/api";
import {
  ACTING_PROFILE_HEADER,
  ACTING_PROFILE_REJECTED_HEADER,
  readActingProfile,
  writeActingProfile,
} from "#/lib/acting-profile";

export { ApiNetworkError, ApiResponseError, readApi };

export const fetchApi: typeof fetch = createApiFetch({
  baseUrl: "/",
  getHeaders: () => {
    const actingProfile = readActingProfile();
    return actingProfile ? { [ACTING_PROFILE_HEADER]: actingProfile } : {};
  },
  onResponse: (res) => {
    if (res.headers.has(ACTING_PROFILE_REJECTED_HEADER)) {
      writeActingProfile(null);
    }
  },
});

export const client = createApiClient({
  baseUrl: "/",
  fetch: fetchApi,
});
