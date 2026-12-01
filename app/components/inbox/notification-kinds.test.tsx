import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { FeedItem } from "@knocklabs/client";
import { inboxRow } from "./notification-kinds";

function feedItem(workflow: string, data: Record<string, unknown>): FeedItem {
  return {
    __cursor: "cursor",
    id: "item-1",
    actors: [
      {
        id: "7",
        name: "Priya",
        email: "priya@example.com",
        phone_number: null,
        avatar: null,
        updated_at: "2026-12-01T09:00:00Z",
        created_at: null,
      },
    ],
    blocks: [],
    inserted_at: "2026-12-01T09:00:00Z",
    updated_at: "2026-12-01T09:00:00Z",
    read_at: null,
    seen_at: null,
    clicked_at: null,
    interacted_at: null,
    link_clicked_at: null,
    archived_at: null,
    total_actors: 1,
    data,
    source: { key: workflow, version_id: "v1", categories: [] },
    tenant: null,
  };
}

/** The headline as a reader sees it, without markup. */
function headlineText(item: FeedItem) {
  const row = inboxRow(item);
  if (!row) throw new Error("Expected the Inbox to show this Notification");
  return renderToStaticMarkup(<>{row.headline}</>).replace(/<[^>]+>/g, "");
}

describe("inboxRow", () => {
  it("words a New Rating as the actor, course and stars", () => {
    const item = feedItem("new-rating", {
      url: "/instructor/3",
      course_title: "Course X",
      stars: 4,
    });

    expect(headlineText(item)).toBe("Priya rated Course X ★4");
  });

  it("words an Approved Refund Request with the amount refunded", () => {
    const item = feedItem("refund-request-approved", {
      url: "/courses/course-x",
      course_title: "Course X",
      amount: "$49.00",
    });

    expect(headlineText(item)).toBe(
      "Your Refund Request for Course X was approved. $49.00 refunded."
    );
  });

  it("words a Declined Refund Request", () => {
    const item = feedItem("refund-request-declined", {
      url: "/courses/course-x",
      course_title: "Course X",
    });

    expect(headlineText(item)).toBe(
      "Your Refund Request for Course X was declined."
    );
  });

  it("gives the link and excerpt from the Notification's data", () => {
    const row = inboxRow(
      feedItem("new-question", {
        url: "/courses/c/lessons/1#comment-9",
        lesson_title: "Lesson X",
        excerpt: "How does this work?",
      })
    );

    expect(row?.url).toBe("/courses/c/lessons/1#comment-9");
    expect(row?.excerpt).toBe("How does this work?");
  });

  it("leaves out a Notification from a workflow the Inbox doesn't know", () => {
    expect(inboxRow(feedItem("some-new-workflow", { url: "/" }))).toBeUndefined();
  });

  it("leaves out a Notification whose data doesn't fit its workflow", () => {
    expect(
      inboxRow(feedItem("new-rating", { url: "/instructor/3", stars: 4 }))
    ).toBeUndefined();
  });
});
