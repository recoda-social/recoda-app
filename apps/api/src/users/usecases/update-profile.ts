import type { z } from "zod";
import type { Database } from "../../lib/db.ts";
import { MeResponseError, UserQueryError } from "../errors.ts";
import { updateUser } from "../repository.ts";
import { meSchema } from "../schemas.ts";
import type { updateProfileInput } from "../schemas.ts";

/**
 * ログイン中のユーザーの表示名と自己紹介を変え、変えた後の自分の情報を返す。
 * 表示名を変えたら、利用者が表示名を決めた日時（nameSetAt）も記録する。
 */
export async function updateProfile({
  db,
  userId,
  input,
}: {
  db: Database;
  userId: string;
  input: z.output<typeof updateProfileInput>;
}) {
  const values = input.name === undefined ? input : { ...input, nameSetAt: new Date() };
  const updated = await updateUser({ db, userId, values });
  if (updated instanceof Error) {
    return updated;
  }
  if (updated === null) {
    return new UserQueryError({ cause: new Error(`ユーザー ${userId} が DB にない`) });
  }

  const me = meSchema.safeParse(updated);
  if (!me.success) {
    return new MeResponseError({ cause: me.error });
  }
  return me.data;
}
