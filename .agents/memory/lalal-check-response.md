---
name: LALAL.AI stem check response shape
description: The /api/v1/check/ endpoint wraps task results under result[task_id], and tracks are an array not stem/back keys
---

# LALAL.AI Check Endpoint Response Shape

## The rule
Always access `envelope.result[task_id]` — NOT `data[task_id]` directly. Completed tracks are in a `tracks` array.

**Why:** The check response is `{ result: { [task_id]: { status, result: { tracks: [...] } } } }` with no top-level `status` field. There is no `result.stem` / `result.back` flat structure.

## How to apply

```typescript
const envelope = await res.json() as {
  result: Record<string, {
    status: string; // "queued" | "processing" | "success" | "error"
    result?: { tracks?: Array<{ type: "stem" | "back"; label: string; url: string }> };
    error?: string;
  }>;
};
const taskResult = envelope.result[task_id];
if (taskResult?.status === "success") {
  const stemTrack = taskResult.result?.tracks?.find(t => t.type === "stem");
  const backTrack = taskResult.result?.tracks?.find(t => t.type === "back");
}
```

Task statuses: `"queued"`, `"processing"`, `"success"`, `"error"`.
