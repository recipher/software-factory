import { Reply } from "lucide-react";
import { ActorName, Title } from "../parts";
import { text, type NotificationKind } from "../types";

/** "**Sam** replied to your comment on *Lesson X*", with the excerpt below. */
export const kind: NotificationKind = {
  workflow: "new-reply",
  icon: Reply,
  tone: "text-sky-600 bg-sky-100 dark:bg-sky-950 dark:text-sky-300",
  Headline: ({ item, actor }) => (
    <>
      <ActorName actor={actor} /> replied to your comment on{" "}
      <Title>{text(item, "lesson_title")}</Title>
    </>
  ),
};
