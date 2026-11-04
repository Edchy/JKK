# One-line animal artwork

Draft artwork generated with the built-in image generation tool, 2026-11-03.
The owner requested an artsy one-line direction after rejecting the solid animal-head emblems.

- `apa.png`: agile crouching monkey, long curling tail.
- `tiger.png`: tiger reaching forward in a low prowl.
- `bjorn.png`: grounded bear with heavy shoulders.

All are original transparent raster PNGs. They use a continuous-line aesthetic; they are not mathematically single-path vector drawings. Approved by the owner and installed in the app as 512px exports in `app/icons/workouts/`. CSS alpha masks take their colour from the active theme. Each Kung Fu pass's `emblem` field selects its artwork; the service worker caches all three offline.

Prompt direction: minimalist modernist continuous black-ink line art, full animal in side view facing left, confident organic curves, subtle pen pressure, generous open space, no filled shapes, no frames, no text, true transparent background. The monkey established the style; tiger and bear used the preceding drawings as style references.

Preview from a repository-root static server at `/design/workout-animals/one-line/`.
