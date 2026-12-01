import type { ReactNode } from "react";
import type { User } from "@knocklabs/client";

// Shared pieces for the wording in `./kinds/`, so every type reads alike.

/** The actor's name, in bold. */
export function ActorName({ actor }: { actor: User | undefined }) {
  return <strong className="font-semibold">{actor?.name ?? "Someone"}</strong>;
}

/** A lesson or course title. */
export function Title({ children }: { children: ReactNode }) {
  return <span className="font-medium">{children}</span>;
}

/** "Your Refund Request for *Course X* was approved.", then any `children`. */
export function RefundDecision({
  courseTitle,
  decision,
  children,
}: {
  courseTitle: string;
  decision: "approved" | "declined";
  children?: ReactNode;
}) {
  return (
    <>
      Your Refund Request for <Title>{courseTitle}</Title> was {decision}.
      {children}
    </>
  );
}
