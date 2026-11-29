import { useEffect } from "react";
import { data, isRouteErrorResponse, Link, useFetcher } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { eq } from "drizzle-orm";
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
} from "~/lib/refunds.server";
import { parseFormData } from "~/lib/validation";
import { formatPrice } from "~/lib/utils";
import { Card, CardContent } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { AlertTriangle, ReceiptText } from "lucide-react";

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

/** Refund Requests with the Buyer, course and Purchase they belong to. */
function refundRequestsWithPurchase() {
  return db
    .select({
      id: refundRequests.id,
      reason: refundRequests.reason,
      requestedAt: refundRequests.requestedAt,
      amountPaid: purchases.amountPaid,
      buyerName: users.name,
      buyerEmail: users.email,
      courseTitle: courses.title,
    })
    .from(refundRequests)
    .innerJoin(purchases, eq(refundRequests.purchaseId, purchases.id))
    .innerJoin(users, eq(purchases.userId, users.id))
    .innerJoin(courses, eq(purchases.courseId, courses.id));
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

export function meta() {
  return [
    { title: "Refund Requests — Cadence" },
    { name: "description", content: "Approve or decline refund requests" },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireAdmin(request);

  const requestedRefundRequests = refundRequestsWithPurchase()
    .where(eq(refundRequests.status, RefundRequestStatus.Requested))
    .orderBy(refundRequests.requestedAt)
    .all();

  return { refundRequests: requestedRefundRequests };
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
    throw data("This refund request has already been decided.", {
      status: 409,
    });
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

type RefundRequestRow = Route.ComponentProps["loaderData"]["refundRequests"][number];

function RefundRequestCard({ refundRequest }: { refundRequest: RefundRequestRow }) {
  const fetcher = useFetcher<typeof action>();
  const busy = fetcher.state !== "idle";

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
            {formatPrice(refundRequest.amountPaid)} · requested{" "}
            {new Date(refundRequest.requestedAt).toLocaleDateString()}
          </p>
        </div>
        <p className="whitespace-pre-line text-sm">{refundRequest.reason}</p>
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
      </CardContent>
    </Card>
  );
}

export default function AdminRefunds({ loaderData }: Route.ComponentProps) {
  const { refundRequests } = loaderData;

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

      {refundRequests.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center">
            <ReceiptText className="mx-auto mb-3 size-8 text-muted-foreground/50" />
            <p className="text-muted-foreground">
              No refund requests are waiting for a decision.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {refundRequests.map((refundRequest) => (
            <RefundRequestCard
              key={refundRequest.id}
              refundRequest={refundRequest}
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
