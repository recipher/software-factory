import { useEffect } from "react";
import { data, isRouteErrorResponse, Link, useFetcher } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Route } from "./+types/admin.refunds";
import { db } from "~/db";
import {
  courses,
  purchases,
  refundRequests,
  users,
  RefundRequestStatus,
  UserRole,
} from "~/db/schema";
import { requireUserId } from "~/lib/access.server";
import {
  approveRefundRequest,
  declineRefundRequest,
  getRefundProgress,
  REFUND_WATCH_LIMIT_SECONDS,
} from "~/lib/refunds.server";
import { parseFormData } from "~/lib/validation";
import { cn, formatDuration, formatPrice } from "~/lib/utils";
import { Card, CardContent } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { AlertTriangle, ReceiptText } from "lucide-react";

const statusFilterSchema = z.object({
  status: z
    .nativeEnum(RefundRequestStatus)
    .default(RefundRequestStatus.Requested),
});

const decisionSchema = z.object({
  intent: z.enum(["approve", "decline"]),
  refundRequestId: z.coerce.number().int(),
});

async function requireAdmin(request: Request) {
  const userId = await requireUserId(request);
  const user = db.select().from(users).where(eq(users.id, userId)).get();

  if (!user || user.role !== UserRole.Admin) {
    throw data("Only admins can decide refund requests.", { status: 403 });
  }

  return user;
}

/** The Admin who decided a Refund Request, as distinct from its Buyer. */
const deciders = alias(users, "deciders");

/**
 * Refund Requests with the Buyer, course and Purchase they belong to, and the
 * Admin who decided them, if one has.
 */
function refundRequestsWithPurchase() {
  return db
    .select({
      id: refundRequests.id,
      reason: refundRequests.reason,
      status: refundRequests.status,
      requestedAt: refundRequests.requestedAt,
      resolvedAt: refundRequests.resolvedAt,
      resolvedByName: deciders.name,
      amountPaid: purchases.amountPaid,
      purchasedAt: purchases.createdAt,
      buyerId: purchases.userId,
      courseId: purchases.courseId,
      buyerName: users.name,
      buyerEmail: users.email,
      courseTitle: courses.title,
    })
    .from(refundRequests)
    .innerJoin(purchases, eq(refundRequests.purchaseId, purchases.id))
    .innerJoin(users, eq(purchases.userId, users.id))
    .innerJoin(courses, eq(purchases.courseId, courses.id))
    .leftJoin(deciders, eq(refundRequests.resolvedByUserId, deciders.id));
}

type DecidedRefundRequest = {
  buyerName: string;
  buyerEmail: string;
  courseTitle: string;
  amountPaid: number;
};

/**
 * The follow-up the Buyer was promised when they made the Refund Request.
 * There is no mail transport wired up yet, so it goes to the server log.
 */
function buildRefundDecisionEmail(
  decision: "approve" | "decline",
  refundRequest: DecidedRefundRequest
) {
  const { buyerName, buyerEmail, courseTitle, amountPaid } = refundRequest;

  const body =
    decision === "approve"
      ? [
          `Hi ${buyerName},`,
          "",
          `An admin has approved your refund request for "${courseTitle}".`,
          `We are refunding ${formatPrice(amountPaid)}, the amount you paid. Your access to the course has ended.`,
        ]
      : [
          `Hi ${buyerName},`,
          "",
          `An admin has declined your refund request for "${courseTitle}", so no refund will be made.`,
          "You can make another refund request from the course page while your purchase can still be refunded.",
        ];

  return {
    to: buyerEmail,
    subject:
      decision === "approve"
        ? `Refund approved — ${courseTitle}`
        : `Refund request declined — ${courseTitle}`,
    body: [...body, "", "— The Cadence team"].join("\n"),
  };
}

/**
 * The refusal for a decision on a Refund Request that is no longer Requested,
 * naming the Admin who got there first and what they decided.
 */
function alreadyDecided(refundRequestId: number) {
  const refundRequest = refundRequestsWithPurchase()
    .where(eq(refundRequests.id, refundRequestId))
    .get();

  if (!refundRequest) {
    return data("Refund request not found.", { status: 404 });
  }

  if (refundRequest.status === RefundRequestStatus.Requested) {
    return data("This refund request could not be decided. Try again.", {
      status: 409,
    });
  }

  const decider = refundRequest.resolvedByName ?? "Another admin";

  // The status values read as past-tense verbs: "approved", "declined".
  return data(
    `${decider} already ${refundRequest.status} this refund request.`,
    { status: 409 }
  );
}

export function meta() {
  return [
    { title: "Refund Requests — Cadence" },
    { name: "description", content: "Approve or decline refund requests" },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireAdmin(request);

  const searchParams = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = statusFilterSchema.safeParse(searchParams);
  if (!parsed.success) {
    throw data("Unknown refund request status.", { status: 400 });
  }
  const { status } = parsed.data;

  // Requested ones wait oldest first; decided ones show the latest decision first.
  const order =
    status === RefundRequestStatus.Requested
      ? refundRequests.requestedAt
      : desc(refundRequests.resolvedAt);

  const listed = refundRequestsWithPurchase()
    .where(eq(refundRequests.status, status))
    .orderBy(order)
    .all()
    .map((refundRequest) => ({
      ...refundRequest,
      progress: getRefundProgress(
        refundRequest.buyerId,
        refundRequest.courseId
      ),
    }));

  return {
    status,
    refundRequests: listed,
    watchLimitSeconds: REFUND_WATCH_LIMIT_SECONDS,
  };
}

export async function action({ request }: Route.ActionArgs) {
  const admin = await requireAdmin(request);

  const parsed = parseFormData(await request.formData(), decisionSchema);
  if (!parsed.success) {
    throw data("Invalid refund decision.", { status: 400 });
  }

  const { intent, refundRequestId } = parsed.data;
  const decided =
    intent === "approve"
      ? approveRefundRequest(refundRequestId, admin.id)
      : declineRefundRequest(refundRequestId, admin.id);

  if (!decided) {
    throw alreadyDecided(refundRequestId);
  }

  const refundRequest = refundRequestsWithPurchase()
    .where(eq(refundRequests.id, decided.id))
    .get();

  if (refundRequest) {
    const email = buildRefundDecisionEmail(intent, refundRequest);
    console.log(
      `[email] to=${email.to} subject=${email.subject}\n${email.body}`
    );
  }

  return {
    message:
      intent === "approve"
        ? "Refund request approved."
        : "Refund request declined.",
  };
}

type RefundRequestRow =
  Route.ComponentProps["loaderData"]["refundRequests"][number];

const statusTabs = [
  { status: RefundRequestStatus.Requested, label: "Requested" },
  { status: RefundRequestStatus.Approved, label: "Approved" },
  { status: RefundRequestStatus.Declined, label: "Declined" },
];

const emptyMessages: Record<RefundRequestStatus, string> = {
  [RefundRequestStatus.Requested]:
    "No refund requests are waiting for a decision.",
  [RefundRequestStatus.Approved]: "No refund requests have been approved yet.",
  [RefundRequestStatus.Declined]: "No refund requests have been declined yet.",
};

function formatWatched(seconds: number) {
  return formatDuration(Math.floor(seconds / 60), true, false, false);
}

function overLimitWarning(progress: RefundRequestRow["progress"]) {
  const limitsReached = [
    progress.completedTooMuch && "completed too much of the course",
    progress.watchedTooMuch && "watched over the limit",
  ].filter(Boolean);
  return `The buyer has now ${limitsReached.join(" and ")}.`;
}

function RefundProgress({
  progress,
  watchLimitSeconds,
  warn,
}: {
  progress: RefundRequestRow["progress"];
  watchLimitSeconds: number;
  warn: boolean;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        {progress.lessonsCompleted} of {progress.lessonCount} lessons completed
        · {formatWatched(progress.secondsWatched)} of{" "}
        {formatWatched(watchLimitSeconds)} watched
      </p>
      {warn && progress.overLimit && (
        <p className="flex items-center gap-2 rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
          <AlertTriangle className="size-4 shrink-0" />
          {overLimitWarning(progress)} You can still approve.
        </p>
      )}
    </div>
  );
}

function RefundRequestCard({
  refundRequest,
  watchLimitSeconds,
}: {
  refundRequest: RefundRequestRow;
  watchLimitSeconds: number;
}) {
  const fetcher = useFetcher<typeof action>();
  const busy = fetcher.state !== "idle";
  const requested = refundRequest.status === RefundRequestStatus.Requested;

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.message) {
      toast.success(fetcher.data.message);
    }
  }, [fetcher.state, fetcher.data]);

  function decide(intent: "approve" | "decline") {
    fetcher.submit(
      { intent, refundRequestId: String(refundRequest.id) },
      { method: "post" }
    );
  }

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="font-medium">{refundRequest.courseTitle}</p>
            <p className="text-sm text-muted-foreground">
              {refundRequest.buyerName} · {refundRequest.buyerEmail}
            </p>
          </div>
          <p className="text-sm text-muted-foreground">
            {formatPrice(refundRequest.amountPaid)} · purchased{" "}
            {new Date(refundRequest.purchasedAt).toLocaleDateString()} ·
            requested {new Date(refundRequest.requestedAt).toLocaleDateString()}
          </p>
        </div>
        <RefundProgress
          progress={refundRequest.progress}
          watchLimitSeconds={watchLimitSeconds}
          warn={requested}
        />
        <p className="whitespace-pre-line text-sm">{refundRequest.reason}</p>
        {requested ? (
          <div className="flex gap-2">
            <Button size="sm" disabled={busy} onClick={() => decide("approve")}>
              Approve
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => decide("decline")}
            >
              Decline
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {refundRequest.status === RefundRequestStatus.Approved
              ? "Approved"
              : "Declined"}{" "}
            by {refundRequest.resolvedByName ?? "an admin"}
            {refundRequest.resolvedAt &&
              ` on ${new Date(refundRequest.resolvedAt).toLocaleString()}`}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export default function AdminRefunds({ loaderData }: Route.ComponentProps) {
  const { status, refundRequests, watchLimitSeconds } = loaderData;

  return (
    <div className="mx-auto max-w-4xl p-6 lg:p-8">
      <nav className="mb-6 text-sm text-muted-foreground">
        <Link to="/" className="hover:text-foreground">
          Home
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">Refund Requests</span>
      </nav>

      <div className="mb-8">
        <h1 className="text-3xl font-bold">Refund Requests</h1>
        <p className="mt-1 text-muted-foreground">
          Approving refunds the amount paid and ends the access the purchase
          granted. The buyer is emailed either way.
        </p>
      </div>

      <nav className="mb-6 flex gap-2" aria-label="Refund request status">
        {statusTabs.map((tab) => (
          <Link
            key={tab.status}
            to={
              tab.status === RefundRequestStatus.Requested
                ? "/admin/refunds"
                : `/admin/refunds?status=${tab.status}`
            }
            aria-current={tab.status === status ? "page" : undefined}
            className={cn(
              "rounded-full px-3 py-1 text-sm",
              tab.status === status
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {refundRequests.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center">
            <ReceiptText className="mx-auto mb-3 size-8 text-muted-foreground/50" />
            <p className="text-muted-foreground">{emptyMessages[status]}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {refundRequests.map((refundRequest) => (
            <RefundRequestCard
              key={refundRequest.id}
              refundRequest={refundRequest}
              watchLimitSeconds={watchLimitSeconds}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let title = "Something went wrong";
  let message = "An unexpected error occurred while loading refund requests.";

  if (isRouteErrorResponse(error)) {
    title = error.status === 403 ? "Access denied" : `Error ${error.status}`;
    message = typeof error.data === "string" ? error.data : error.statusText;
  }

  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <div className="text-center">
        <AlertTriangle className="mx-auto mb-4 size-12 text-muted-foreground" />
        <h1 className="mb-2 text-2xl font-bold">{title}</h1>
        <p className="mb-6 text-muted-foreground">{message}</p>
        <Link to="/">
          <Button>Go Home</Button>
        </Link>
      </div>
    </div>
  );
}
