import { ReceiptText } from "lucide-react";
import { defineKind } from "../define-kind";
import { ActorName, Title } from "../parts";

/** "**Ali** requested a Refund for *Course X*", with the reason's excerpt. */
export const kind = defineKind({
  workflow: "refund-request-requested",
  icon: ReceiptText,
  tone: "text-amber-700 bg-amber-100 dark:bg-amber-950 dark:text-amber-300",
  headline: (data, actor) => (
    <>
      <ActorName actor={actor} /> requested a Refund for{" "}
      <Title>{data.course_title}</Title>
    </>
  ),
});
