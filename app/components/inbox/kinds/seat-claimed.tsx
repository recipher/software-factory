import { Ticket } from "lucide-react";
import { ActorName, Title } from "../parts";
import { text, type NotificationKind } from "../types";

/** "**Jo** claimed a Seat in *Course X* (3 of 5 claimed)" */
export const kind: NotificationKind = {
  workflow: "seat-claimed",
  icon: Ticket,
  tone: "text-sky-700 bg-sky-100 dark:bg-sky-950 dark:text-sky-300",
  Headline: ({ item, actor }) => (
    <>
      <ActorName actor={actor} /> claimed a Seat in{" "}
      <Title>{text(item, "course_title")}</Title> ({text(item, "claimed")} of{" "}
      {text(item, "total")} claimed)
    </>
  ),
};
