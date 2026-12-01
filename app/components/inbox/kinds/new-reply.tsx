import { Reply } from "lucide-react";
import { defineKind } from "../define-kind";
import { ActorName, Title } from "../parts";

/** "**Sam** replied to your comment on *Lesson X*", with the excerpt below. */
export const kind = defineKind({
  workflow: "new-reply",
  icon: Reply,
  tone: "text-sky-600 bg-sky-100 dark:bg-sky-950 dark:text-sky-300",
  headline: (data, actor) => (
    <>
      <ActorName actor={actor} /> replied to your comment on{" "}
      <Title>{data.lesson_title}</Title>
    </>
  ),
});
