import type { z } from "zod";
import type { Database } from "../../lib/db.ts";
import { createPublicId } from "../../lib/id.ts";
import { AdminQueryError, ManagedProfilesOutputError } from "../errors.ts";
import { findManagedProfiles, findOperator, insertManagedProfile } from "../repository.ts";
import { managedProfileOutput, managedProfilesOutput } from "../schemas.ts";
import type { createManagedProfileInput } from "../schemas.ts";

/** 管理者本人と、管理者が作った代理のプロフィールの一覧を返す。 */
export async function listManagedProfiles({
  db,
  operatorId,
}: {
  db: Database;
  operatorId: string;
}) {
  const [operator, profiles] = await Promise.all([
    findOperator({ db, operatorId }),
    findManagedProfiles({ db, operatorId }),
  ]);
  if (operator instanceof Error) {
    return operator;
  }
  if (profiles instanceof Error) {
    return profiles;
  }
  if (!operator) {
    return new AdminQueryError({ cause: new Error(`管理者 ${operatorId} が DB にない`) });
  }
  const output = managedProfilesOutput.safeParse({ operator, profiles });
  if (!output.success) {
    return new ManagedProfilesOutputError({ cause: output.error });
  }
  return output.data;
}

/**
 * 管理者の代理のプロフィールを作る。Google のログイン連携（accounts の行）を持たないので、
 * このプロフィールでは誰もログインできず、作った管理者だけが切り替えて操作する。
 * 表示名は管理者が決めるので、表示名を決めた日時（nameSetAt）も入れる。
 */
export async function createManagedProfile({
  db,
  operatorId,
  input,
}: {
  db: Database;
  operatorId: string;
  input: z.output<typeof createManagedProfileInput>;
}) {
  const id = crypto.randomUUID();
  const created = await insertManagedProfile({
    db,
    values: {
      id,
      publicId: createPublicId(),
      // email は NOT NULL かつ UNIQUE なので、プロフィールごとに違う、届かない値にする。
      email: `managed-${id}@invalid`,
      name: input.name,
      bio: input.bio ?? null,
      managedBy: operatorId,
      nameSetAt: new Date(),
    },
  });
  if (created instanceof Error) {
    return created;
  }
  if (!created) {
    return new AdminQueryError({ cause: new Error("代理のプロフィールの行を足せなかった") });
  }
  const output = managedProfileOutput.safeParse(created);
  if (!output.success) {
    return new ManagedProfilesOutputError({ cause: output.error });
  }
  return output.data;
}
