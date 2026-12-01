import { CircleCheck } from "lucide-react";
import { Title } from "../parts";
import { text, type NotificationKind } from "../types";

/** "Your Refund Request for *Course X* was approved. $N refunded." */
export const kind: NotificationKind = {
  workflow: "refund-request-approved",
  icon: CircleCheck,
  tone: "text-emerald-700 bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300",
  Headline: ({ item }) => (
    <>
      Your Refund Request for{" "}
      <Title>{text(item, "course_title")}</Title> was
      approved. {text(item, "amount")} refunded.
    </>
  ),
};
