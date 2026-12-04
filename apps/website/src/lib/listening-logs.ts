import { mutationOptions, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { client, readApi } from "#/lib/api";
import { toMutationFn, toQueryFn } from "#/lib/query";

export type ListeningLogsResponse = InferResponseType<
  (typeof client.api)["listening-logs"]["$get"],
  200
>;

export type ListeningLogView = ListeningLogsResponse["logs"][number];

export function fetchListeningLogs(from: string, to: string) {
  return readApi(client.api["listening-logs"].$get({ query: { from, to } }));
}

export const listeningLogsQuery = (from: string, to: string) =>
  queryOptions({
    queryKey: ["listening-logs", from, to],
    queryFn: toQueryFn(() => fetchListeningLogs(from, to)),
  });

export function createListeningLog(input: {
  songId: string;
  isrc: string;
  listenedOn: string;
  dedupe?: boolean;
}) {
  return readApi(client.api["listening-logs"].$post({ json: input }));
}

export function deleteListeningLog(logId: string) {
  return readApi(client.api["listening-logs"][":id"].$delete({ param: { id: logId } }));
}

export const createListeningLogMutation = mutationOptions({
  mutationFn: toMutationFn(createListeningLog),
});

export const deleteListeningLogMutation = mutationOptions({
  mutationFn: toMutationFn(deleteListeningLog),
});
