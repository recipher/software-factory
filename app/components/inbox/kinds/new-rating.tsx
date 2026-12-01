import { Star } from "lucide-react";
import { defineKind } from "../define-kind";
import { ActorName, Title } from "../parts";

/** "**Priya** rated *Course X* ★4" */
export const kind = defineKind({
  workflow: "new-rating",
  icon: Star,
  tone: "text-yellow-700 bg-yellow-100 dark:bg-yellow-950 dark:text-yellow-300",
  headline: (data, actor) => (
    <>
      <ActorName actor={actor} /> rated <Title>{data.course_title}</Title>{" "}
      <span
        aria-label={`${data.stars} out of 5 stars`}
        className="whitespace-nowrap"
      >
        <span className="text-yellow-500">★</span>
        {data.stars}
      </span>
    </>
  ),
});
