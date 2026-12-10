import { listeningLogs, users } from "db";
import type { NewListeningLog } from "db";
import { and, asc, eq, notExists, sql } from "drizzle-orm";
import type { Database } from "../lib/db.ts";
import {
  ListeningLogInsertError,
  ListeningLogNotFoundError,
  ListeningLogQueryError,
} from "./errors.ts";

/** 同一ユーザー・曲・日付の行がなければ追加し、最古の 1 行を原子的に返す。 */
export async function insertListeningLogIfAbsent({
  db,
  log,
}: {
  db: Database;
  log: NewListeningLog;
}) {
  const result = await db
    .batch([
      db.insert(listeningLogs).select(
        db
          .select({
            id: sql<string>`${log.id}`.as("id"),
            userId: users.id,
            songIsrc: sql<string>`${log.songIsrc}`.as("song_isrc"),
            listenedOn: sql<string>`${log.listenedOn}`.as("listened_on"),
            createdAt: sql<number>`${Date.now()}`.as("created_at"),
          })
          .from(users)
          .where(
            and(
              eq(users.id, log.userId),
              notExists(
                db
                  .select({ id: listeningLogs.id })
                  .from(listeningLogs)
                  .where(
                    and(
                      eq(listeningLogs.userId, log.userId),
                      eq(listeningLogs.songIsrc, log.songIsrc),
                      eq(listeningLogs.listenedOn, log.listenedOn),
                    ),
                  ),
              ),
            ),
          ),
      ),
      db
        .select()
        .from(listeningLogs)
        .where(
          and(
            eq(listeningLogs.userId, log.userId),
            eq(listeningLogs.songIsrc, log.songIsrc),
            eq(listeningLogs.listenedOn, log.listenedOn),
          ),
        )
        .orderBy(asc(listeningLogs.createdAt), asc(listeningLogs.id))
        .limit(1),
    ])
    .catch((error: unknown) => new ListeningLogInsertError({ cause: error }));
  if (result instanceof Error) {
    return result;
  }
  const [, rows] = result;
  return rows[0] ?? new ListeningLogInsertError();
}

export async function insertListeningLog({ db, log }: { db: Database; log: NewListeningLog }) {
  const inserted = await db
    .insert(listeningLogs)
    .values(log)
    .returning()
    .catch((error: unknown) => new ListeningLogInsertError({ cause: error }));
  if (inserted instanceof Error) {
    return inserted;
  }
  return inserted[0] ?? new ListeningLogInsertError();
}

export async function listListeningLogsByRange({
  db,
  userId,
  from,
  to,
}: {
  db: Database;
  userId: string;
  from: string;
  to: string;
}) {
  return db.query.listeningLogs
    .findMany({
      where: {
        userId,
        listenedOn: { gte: from, lte: to },
      },
      with: { song: true },
      orderBy: { listenedOn: "asc", createdAt: "asc" },
    })
    .catch((error: unknown) => new ListeningLogQueryError({ cause: error }));
}

export async function deleteListeningLogById({
  db,
  logId,
  userId,
}: {
  db: Database;
  logId: string;
  userId: string;
}) {
  const deleted = await db
    .delete(listeningLogs)
    .where(and(eq(listeningLogs.id, logId), eq(listeningLogs.userId, userId)))
    .returning({ id: listeningLogs.id })
    .catch((error: unknown) => new ListeningLogQueryError({ cause: error }));
  if (deleted instanceof Error) {
    return deleted;
  }
  return deleted[0] ?? new ListeningLogNotFoundError({ logId });
}
