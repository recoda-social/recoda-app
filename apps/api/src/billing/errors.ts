import { createTaggedError } from "errore";

export class SubscriptionQueryError extends createTaggedError({
  name: "SubscriptionQueryError",
  message: "月額プランの契約の情報を読めませんでした",
}) {}

export class SubscriptionCancelError extends createTaggedError({
  name: "SubscriptionCancelError",
  message: "Stripe のサブスクリプション $stripeSubscriptionId を解約できませんでした",
}) {}
