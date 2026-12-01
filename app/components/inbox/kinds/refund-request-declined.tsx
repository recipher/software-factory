import { CircleX } from "lucide-react";
import { Title } from "../parts";
import { text, type NotificationKind } from "../types";

/** "Your Refund Request for *Course X* was declined." */
export const kind: NotificationKind = {
  workflow: "refund-request-declined",
  icon: CircleX,
  tone: "text-rose-700 bg-rose-100 dark:bg-rose-950 dark:text-rose-300",
  Headline: ({ item }) => (
    <>
      Your Refund Request for{" "}
      <Title>{text(item, "course_title")}</Title> was
      declined.
    </>
  ),
};
