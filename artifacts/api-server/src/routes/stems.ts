import { Router, type IRouter } from "express";
import multer from "multer";
import { logger } from "../lib/logger";

const router: IRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 300 * 1024 * 1024 },
});

const LALAL_BASE = "https://www.lalal.ai";

type StemName = "vocals" | "drum" | "bass" | "electric_guitar";
const STEMS: StemName[] = ["vocals", "drum", "bass", "electric_guitar"];

function getKey(): string {
  const k = process.env.LALAL_API_KEY;
  if (!k) throw new Error("LALAL_API_KEY not configured");
  return k;
}

// POST /api/stems/upload — proxy audio file to LALAL.AI, return source_id
router.post("/stems/upload", upload.single("audio"), async (req, res): Promise<void> => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: "No audio file provided" });
    return;
  }

  const key = getKey();

  const response = await fetch(`${LALAL_BASE}/api/v1/upload/`, {
    method: "POST",
    headers: {
      "X-License-Key": key,
      "Content-Disposition": `attachment; filename="${file.originalname.replace(/"/g, "_")}"`,
      "Content-Type": "application/octet-stream",
    },
    body: file.buffer,
  });

  if (!response.ok) {
    const text = await response.text();
    req.log.error({ status: response.status, body: text }, "LALAL.AI upload failed");
    res.status(502).json({ error: "Upload to LALAL.AI failed" });
    return;
  }

  const data = (await response.json()) as { id: string; name: string; duration: number };
  req.log.info({ source_id: data.id, duration: data.duration }, "LALAL.AI upload success");
  res.json({ source_id: data.id, duration: data.duration });
});

// POST /api/stems/split — start one split task per stem, return [{stem, task_id}]
router.post("/stems/split", async (req, res): Promise<void> => {
  const { source_id } = req.body as { source_id?: string };
  if (!source_id) {
    res.status(400).json({ error: "source_id is required" });
    return;
  }

  const key = getKey();

  const tasks = await Promise.all(
    STEMS.map(async (stem) => {
      const r = await fetch(`${LALAL_BASE}/api/v1/split/stem_separator/`, {
        method: "POST",
        headers: {
          "X-License-Key": key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          source_id,
          presets: { stem },
        }),
      });

      if (!r.ok) {
        const text = await r.text();
        req.log.error({ stem, status: r.status, body: text }, "LALAL.AI split failed");
        throw new Error(`Split failed for stem "${stem}"`);
      }

      const d = (await r.json()) as { task_id: string };
      return { stem, task_id: d.task_id };
    })
  );

  req.log.info({ tasks: tasks.map((t) => t.task_id) }, "LALAL.AI split tasks started");
  res.json({ tasks });
});

// POST /api/stems/check — poll LALAL.AI for task results
router.post("/stems/check", async (req, res): Promise<void> => {
  const { task_ids } = req.body as { task_ids?: string[] };
  if (!task_ids?.length) {
    res.status(400).json({ error: "task_ids array is required" });
    return;
  }

  const key = getKey();

  const r = await fetch(`${LALAL_BASE}/api/v1/check/`, {
    method: "POST",
    headers: {
      "X-License-Key": key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ task_ids }),
  });

  if (!r.ok) {
    const text = await r.text();
    req.log.error({ status: r.status, body: text }, "LALAL.AI check failed");
    res.status(502).json({ error: "Check request to LALAL.AI failed" });
    return;
  }

  const data = await r.json();
  res.json(data);
});

export { logger };
export default router;
