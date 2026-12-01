import { MessageCircle } from "lucide-react";
import { defineKind } from "../define-kind";
import { ActorName, Title } from "../parts";

/** "**Priya** asked a question on *Lesson X*", with the excerpt below. */
export const kind = defineKind({
  workflow: "new-question",
  icon: MessageCircle,
  tone: "text-sky-600 bg-sky-100 dark:bg-sky-950 dark:text-sky-300",
  headline: (data, actor) => (
    <>
      <ActorName actor={actor} /> asked a question on{" "}
      <Title>{data.lesson_title}</Title>
    </>
  ),
});
