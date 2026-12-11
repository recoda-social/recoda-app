import { createTaggedError } from "errore";

export class SessionLookupError extends createTaggedError({
  name: "SessionLookupError",
  message: "セッションの取得に失敗しました",
}) {}
