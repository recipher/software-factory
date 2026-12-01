import { Ticket } from "lucide-react";
import { defineKind } from "../define-kind";
import { ActorName, Title } from "../parts";

/** "**Jo** claimed a Seat in *Course X* (3 of 5 claimed)" */
export const kind = defineKind({
  workflow: "seat-claimed",
  icon: Ticket,
  tone: "text-sky-700 bg-sky-100 dark:bg-sky-950 dark:text-sky-300",
  headline: (data, actor) => (
    <>
      <ActorName actor={actor} /> claimed a Seat in{" "}
      <Title>{data.course_title}</Title> ({data.claimed} of {data.total}{" "}
      claimed)
    </>
  ),
});
