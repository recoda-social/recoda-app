import type { z } from "zod";
import type { SessionUser } from "../../auth/session.ts";
import type { CatalogSong } from "../../lib/apple-music/catalog.ts";
import type { Database } from "../../lib/db.ts";
import { createPublicId } from "../../lib/id.ts";
import { getOrCreateSong } from "../../songs/repository.ts";
import { ListeningLogOutputError } from "../errors.ts";
import { insertListeningLog, insertListeningLogIfAbsent } from "../repository.ts";
import { listeningLogOutput } from "../schemas.ts";
import type { createListeningLogInput } from "../schemas.ts";

export async function createListeningLog<FetchError extends Error>({
  db,
  fetchSong,
  user,
  input,
}: {
  db: Database;
  fetchSong: (songId: string) => Promise<FetchError | CatalogSong>;
  user: SessionUser;
  input: z.output<typeof createListeningLogInput>;
}) {
  const song = await getOrCreateSong({ db, songId: input.songId, isrc: input.isrc, fetchSong });
  if (song instanceof Error) {
    return song;
  }

  const log = {
    id: createPublicId(),
    userId: user.id,
    songIsrc: song.isrc,
    listenedOn: input.listenedOn,
  };
  const row = input.dedupe
    ? await insertListeningLogIfAbsent({ db, log })
    : await insertListeningLog({ db, log });
  if (row instanceof Error) {
    return row;
  }

  const output = listeningLogOutput.safeParse({ ...row, song });
  if (!output.success) {
    return new ListeningLogOutputError({ logId: row.id, cause: output.error });
  }
  return output.data;
}
