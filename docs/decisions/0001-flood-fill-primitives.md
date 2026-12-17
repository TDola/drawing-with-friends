# 0001 — Flood fill is stored as primitives (seed + color), not pixels

**Status:** accepted (T18, plan R13)

## Decision

A fill is stored and broadcast as a small primitive — `FillOp { id, seedPoint, color }` — **not** as the pixels it changed. Each client renders the shared ordered primitive list (strokes + fills) into its own canvas, then runs a local flood fill starting from the denormalized `seedPoint` with the `color`. The fill tolerance is a local UI setting applied at draw time; only seed + color are shared.

## Why

- **Same list ⇒ same region.** Every client starts from the identical board state and the identical seed, so the flooded region is the same set of pixels — which is exactly what R13 asks for.
- **Tiny, deterministic wire format.** A `FillOp` is ~30 bytes regardless of region size. Broadcasting changed pixels would be orders of magnitude larger and would have to be diffed/re-sorted to stay deterministic.
- **Late joiners just work.** A join snapshot carries the primitive list (R12); the late joiner re-renders and re-floods. There is no pixel state to transfer or reconcile.
- **Server stays simple.** The server stores an ordered list of primitives and enforces caps (R11) without ever touching pixel data.

## Anti-alias caveat (accepted)

Canvas stroke/fill rendering uses anti-aliasing, so the edge pixels between a stroke and the background are *blended* colors. Two clients (or a client re-rendering at a different size/DPI) can produce slightly different edge pixels. A tolerance-based flood may therefore include or exclude a fringe of 1–2 px at the region boundary differently across clients.

R13 explicitly accepts these edge mismatches. The region interior — which is what players see — is identical. We do **not** attempt to make anti-aliased edges bit-exact across clients; that would require sharing rendered pixels (the very thing this decision rejects) and would not be robust to DPI/size differences.

## Consequences

- `floodFill()` lives on the **client** (`client/src/lib/floodFill.ts`) as a pure function over an RGBA `Uint8ClampedArray`; it is the local step after rendering the shared list.
- The fill `color` is what the region becomes; the seed pixel's color is only the *threshold reference*. A region is the set of pixels within `tolerance` of the seed color (classic MS-Paint semantics).
- Tolerance is **not** part of the wire `FillOp`; it is a local, per-draw choice. If a future task needs shared tolerance, that is a protocol change (update `shared/src/protocol.ts` first).
