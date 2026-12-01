import { CircleCheck } from "lucide-react";
import { defineKind } from "../define-kind";
import { RefundDecision } from "../parts";

/** "Your Refund Request for *Course X* was approved. $N refunded." */
export const kind = defineKind({
  workflow: "refund-request-approved",
  icon: CircleCheck,
  tone: "text-emerald-700 bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300",
  headline: (data) => (
    <RefundDecision courseTitle={data.course_title} decision="approved">
      {" "}
      {data.amount} refunded.
    </RefundDecision>
  ),
});
