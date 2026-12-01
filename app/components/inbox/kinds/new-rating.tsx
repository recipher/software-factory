import { Star } from "lucide-react";
import { ActorName, Title } from "../parts";
import { text, type NotificationKind } from "../types";

const MAX_STARS = 5;

/** "**Priya** rated *Course X* ★★★★☆" */
export const kind: NotificationKind = {
  workflow: "new-rating",
  icon: Star,
  tone: "text-yellow-700 bg-yellow-100 dark:bg-yellow-950 dark:text-yellow-300",
  Headline: ({ item, actor }) => {
    const stars = Math.min(
      MAX_STARS,
      Math.max(0, Math.round(Number(text(item, "stars")) || 0))
    );
    return (
      <>
        <ActorName actor={actor} /> rated{" "}
        <Title>{text(item, "course_title")}</Title>{" "}
        <span
          aria-label={`${stars} out of ${MAX_STARS} stars`}
          className="whitespace-nowrap"
        >
          <span className="text-yellow-500">{"★".repeat(stars)}</span>
          <span className="text-muted-foreground/40">
            {"★".repeat(MAX_STARS - stars)}
          </span>
        </span>
      </>
    );
  },
};
