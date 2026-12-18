import { mutationOptions, queryOptions } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import { client, readApi } from "#/lib/api";
import { toMutationFn, toQueryFn } from "#/lib/query";

type ManagedProfiles = InferResponseType<typeof client.api.admin.profiles.$get, 200>;
export type ManagedProfile = ManagedProfiles["profiles"][number];
export type CreateManagedProfileInput = InferRequestType<
  typeof client.api.admin.profiles.$post
>["json"];

/** 管理者本人と、管理者が作った代理のプロフィールの一覧。 */
export const managedProfilesQuery = queryOptions({
  queryKey: ["admin", "profiles"],
  queryFn: toQueryFn(() => readApi(client.api.admin.profiles.$get())),
});

function createManagedProfile(json: CreateManagedProfileInput) {
  return readApi(client.api.admin.profiles.$post({ json }));
}

/** Google のアカウントを持たない、代理のプロフィールを作る。 */
export const createManagedProfileMutation = mutationOptions({
  mutationFn: toMutationFn(createManagedProfile),
});
