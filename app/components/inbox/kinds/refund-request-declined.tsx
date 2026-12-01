import { CircleX } from "lucide-react";
import { defineKind } from "../define-kind";
import { RefundDecision } from "../parts";

/** "Your Refund Request for *Course X* was declined." */
export const kind = defineKind({
  workflow: "refund-request-declined",
  icon: CircleX,
  tone: "text-rose-700 bg-rose-100 dark:bg-rose-950 dark:text-rose-300",
  headline: (data) => (
    <RefundDecision courseTitle={data.course_title} decision="declined" />
  ),
});
