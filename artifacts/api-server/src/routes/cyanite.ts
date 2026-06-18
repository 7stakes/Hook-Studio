import { Router, type IRouter, type Request } from "express";
import { createHmac, timingSafeEqual } from "node:crypto";

const router: IRouter = Router();

type RawBodyRequest = Request & { rawBody?: Buffer };

// Cyanite signs each webhook with HMAC-SHA512 over the *raw* request body using
// the webhook secret set when the integration was created, and sends the hex
// digest in the `Signature` header. The signature must be checked against the
// exact bytes received, not a re-serialized JSON object.
function signatureValid(secret: string, signature: string, rawBody: Buffer): boolean {
  const expected = createHmac("sha512", secret).update(rawBody).digest();
  const provided = Buffer.from(signature, "hex");
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}

// Some providers send a GET to verify the endpoint is reachable. Respond 200.
router.get("/webhooks/cyanite", (_req, res): void => {
  res.json({ ok: true });
});

// POST /api/webhooks/cyanite — receives Cyanite analysis notifications.
// Cyanite requires a 200 response (within ~3s) or it retries and may eventually
// mark the webhook undeliverable, so we acknowledge immediately and keep the
// handler lightweight.
router.post("/webhooks/cyanite", (req, res): void => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const eventType =
    typeof body.type === "string"
      ? body.type
      : typeof body.event === "string"
        ? body.event
        : "unknown";

  // Test events triggered from the Cyanite web app are unsigned (no Signature
  // header), so accept them without verification.
  if (eventType === "TEST") {
    req.log.info("Cyanite test webhook received");
    res.status(200).json({ received: true });
    return;
  }

  const secret = process.env.CYANITE_WEBHOOK_SECRET;
  if (!secret) {
    // Fail closed in production so a misconfigured deploy can't silently accept
    // unverified webhooks; allow through in development for easy bootstrapping.
    if (process.env.NODE_ENV === "production") {
      req.log.error("CYANITE_WEBHOOK_SECRET not set — rejecting webhook in production");
      res.status(503).json({ error: "webhook verification not configured" });
      return;
    }
    req.log.warn("CYANITE_WEBHOOK_SECRET not set — accepting webhook without verification (dev only)");
    res.status(200).json({ received: true });
    return;
  }

  const signature = req.headers["signature"];
  const rawBody = (req as RawBodyRequest).rawBody;
  if (typeof signature !== "string" || !rawBody || !signatureValid(secret, signature, rawBody)) {
    req.log.warn("Rejected Cyanite webhook: invalid or missing signature");
    res.status(401).json({ error: "invalid signature" });
    return;
  }

  req.log.info({ event: eventType, body }, "Cyanite webhook verified");

  // Acknowledge quickly — the analysis result is fetched separately.
  res.status(200).json({ received: true });
});

export default router;
