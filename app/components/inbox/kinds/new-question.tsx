import { MessageCircle } from "lucide-react";
import { ActorName, Title } from "../parts";
import { text, type NotificationKind } from "../types";

/** "**Priya** asked a question on *Lesson X*", with the excerpt below. */
export const kind: NotificationKind = {
  workflow: "new-question",
  icon: MessageCircle,
  tone: "text-sky-600 bg-sky-100 dark:bg-sky-950 dark:text-sky-300",
  Headline: ({ item, actor }) => (
    <>
      <ActorName actor={actor} /> asked a question on{" "}
      <Title>{text(item, "lesson_title")}</Title>
    </>
  ),
};
