import { Router, type IRouter, type Request } from "express";
import { timingSafeEqual } from "node:crypto";

const router: IRouter = Router();

// Optional shared secret. When CYANITE_WEBHOOK_SECRET is set, callers must
// present it (via the `secret` query param or the `x-webhook-secret` header).
// Until it is set, the endpoint accepts unauthenticated deliveries so it can be
// wired up and tested first. Configure the secret into the webhook URL you
// register with Cyanite, e.g. .../api/webhooks/cyanite?secret=YOUR_SECRET
function secretOk(req: Request): boolean {
  const expected = process.env.CYANITE_WEBHOOK_SECRET;
  if (!expected) return true;

  const provided =
    (typeof req.query.secret === "string" ? req.query.secret : undefined) ??
    (typeof req.headers["x-webhook-secret"] === "string"
      ? (req.headers["x-webhook-secret"] as string)
      : undefined);

  if (!provided) return false;

  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// Some providers send a GET to verify the endpoint is reachable before they
// will let you save the webhook URL. Respond 200 so that verification passes.
router.get("/webhooks/cyanite", (_req, res): void => {
  res.json({ ok: true });
});

// POST /api/webhooks/cyanite — receives Cyanite analysis notifications.
// The body carries the event type and the analyzed track reference; the actual
// mood/genre data is then fetched from Cyanite's GraphQL API for that track.
router.post("/webhooks/cyanite", (req, res): void => {
  if (!secretOk(req)) {
    req.log.warn("Rejected Cyanite webhook: bad or missing secret");
    res.status(401).json({ error: "unauthorized" });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const event = typeof body.event === "string" ? body.event : "unknown";

  req.log.info({ event, body }, "Cyanite webhook received");

  // Acknowledge quickly — webhook senders retry on non-2xx responses.
  res.status(200).json({ received: true });
});

export default router;
