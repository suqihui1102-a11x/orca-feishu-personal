# Visual & Listing Materials — Feishu Bridge Personal

Status of the visual assets committed in `assets/` for `feishu-bridge-personal`.

## Asset Inventory

| Asset | Requirement | Current File |
| --- | --- | --- |
| Plugin icon | Square, ≥ 128 × 128, PNG/WEBP, ≤ 256 KB, full-bleed background | `assets/icon.png` — 512 × 512 24-bit PNG (~221 KB), full-bleed obsidian navy |
| Cover image | 16:10 recommended (1600 × 1000), ≥ 800 × 500, ≤ 1024 KB | `assets/cover.webp` — 1600 × 1000 WEBP (~78 KB) |
| Architecture diagram | Self-contained SVG for README (dark-card canvas, light/dark GitHub compatible) | `assets/architecture.svg` — 1160 × 560 SVG |
| Product screenshots | ≥ 1280 × 800 from a real de-identified Orca + Feishu run | Pending real captures (not tracked) |

## Design Notes

- `assets/icon.png` and `assets/cover.webp` are wired into `orca-plugin.json` (`icon`, `cover`, `customEditors`, and `newFiles`).
- Both manifest visuals are original static raster assets with no SVG animation, no Feishu/Lark trademark, and no Orca official trust badge.
- The emblem pairs a brushed pearl-silver crescent curve (abstract orca fin silhouette) with a translucent teal-cyan glass wing sweep and a centered personal anchor node, echoed by the monochrome `BrandMark` SVG in `src/panel/components.tsx`.

## Recommended Screenshot Scenes (when publishing a listing)

Capture at ≥ 1280 × 800 (2× DPI preferred) from a live Orca + Feishu setup with real user names, `open_id`s, `chat_id`s, and tenant identifiers redacted:

1. **QR Onboarding / Setup Panel** — QR authorization or manual credential entry with OS keyring storage status.
2. **Dual-Entry Settings & Personal Self-@ Tab** — Bot WS status + User Poller status, allowlisted chat rules (`bot` / `owner-dm` / `user`), and `groupReplyMode: "thread"`.
3. **Isolated Group Thread Exchange** — `@Bot` or `@Self` triggering a dedicated thread reply and isolated Orca Bot chat, with `OnIt` reaction.
4. **Private `owner-dm` Delivery** — Silent group trigger answered privately in DM with a one-click return AppLink.
