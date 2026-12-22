# Style baseline (S0, tag `style-lock-v1`)

Eight fixed-camera shots of the walk world (flask, `quality=medium`, software GL, 1470x800): `street-a..d`, `plaza`, `aerial`, `dusk-a`, `dusk-b`. Recreate with `npx tsx scripts/shots.ts docs/baseline/style` (dev server running); stats with `scripts/style_stats.py` (Pillow + numpy). Numbers are in `stats.json`.

The reference (`docs/reference/style-lock.png`) is a real-GPU capture; the baseline is software GL, so absolute saturation differs (reference 0.61, baseline 0.81 to 0.88). Tolerances therefore apply to the baseline, not to the reference.

Tolerance for every later change, per shot, except where it fixes a defect of the brief (section 2):
- mean HSV saturation within +-0.12 and mean value within +-0.10 of the baseline
- edge density within +-0.04; the largest flat region may only fall (defect 1: ground variation)
- hue histogram: no bin gains more than 0.10 share unless it is a widened-palette hue (terracotta, teal, blue, mustard, plum)
- shadow luminance (5th percentile) may only rise (defect 3)

Defect check at baseline: `npm run audit:palette` reports 623 banned colors (khaki and olive roofs and walls: flask 65, vue-core 73, django 485). Dusk shadows reach 0.008 luma. The ground is one flat green (largest flat region 0.32 of the frame in `street-a`).
