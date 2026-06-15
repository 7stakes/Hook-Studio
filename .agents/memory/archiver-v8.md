---
name: Archiver v8 CJS interop in ESM esbuild bundle
description: archiver v8 broke from the old factory API; must use createRequire and externalize; ZipArchive replaces archiver("zip")
---

# Archiver v8 in ESM esbuild bundles

## The rule
Never `import archiver from "archiver"` in an ESM esbuild bundle. Use `createRequire` + externalize.

**Why:** archiver is CJS-only. esbuild (format: esm) fails at build time with "No matching export for import 'default'". Even when externalized, Node 24's ESM loader raises a SyntaxError at runtime. createRequire bypasses both.

Additionally, archiver v8 changed its API — `require("archiver")` no longer returns a factory function. It returns named exports: `{ Archiver, ZipArchive, TarArchive, JsonArchive }`.

## How to apply

1. Add `"archiver"` to the `external` array in `build.mjs`.
2. In the route file, use:

```typescript
import { createRequire } from "node:module";
const _require = createRequire(import.meta.url);
const { ZipArchive } = _require("archiver") as { ZipArchive: new (opts?: object) => ... };
```

3. Create archives with `new ZipArchive({ zlib: { level: 6 } })` — NOT `archiver("zip", ...)`.
