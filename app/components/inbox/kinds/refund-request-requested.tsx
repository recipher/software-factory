import { ReceiptText } from "lucide-react";
import { ActorName, Title } from "../parts";
import { text, type NotificationKind } from "../types";

/** "**Ali** requested a Refund for *Course X*", with the reason's excerpt. */
export const kind: NotificationKind = {
  workflow: "refund-request-requested",
  icon: ReceiptText,
  tone: "text-amber-700 bg-amber-100 dark:bg-amber-950 dark:text-amber-300",
  Headline: ({ item, actor }) => (
    <>
      <ActorName actor={actor} /> requested a Refund for{" "}
      <Title>{text(item, "course_title")}</Title>
    </>
  ),
};
