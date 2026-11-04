# Tai Chi workout artwork

Generated with the built-in image generation tool on 2026-11-04, using the approved Kung Fu tiger drawing as a style reference. Full prompts are preserved in `prompts.json`.

| Original | Pass | Visual direction |
| --- | --- | --- |
| `trana.png` | `taichi-1` / Pass 1 | Crane balanced on one leg, wing opening |
| `koi.png` | `taichi-2` / Pass 2 | Koi swimming in a flowing curve |
| `skoldpadda.png` | `taichi-3` / Pass 3 | Turtle stepping slowly forward |

These are decorative choices, with no new claims about the instructor's programs. Pass titles, exercises and teaching copy are unchanged.

Original transparent PNGs are preserved here. The app uses 512 px exports in `app/icons/workouts/`, as theme-coloured alpha masks. The existing cropped-card composition and workout heading render the same artwork. CSS adjusts each silhouette's card position and scale. `app/sw.js` precaches all three.

```sh
for icon in trana koi skoldpadda; do
  sips --resampleHeightWidthMax 512 "design/taichi-art/$icon.png" --out "app/icons/workouts/$icon.png"
done
```

`skoldpadda.png` has a faint haze around the shell (nearly transparent pixels), which shows as a pale box behind the turtle on a card. The app's copy was cleaned on 2026-11-04: every pixel with alpha ≤ 100 that's more than 3 px from a line with alpha > 100 was cleared. Do the same after a new export. Each drawing's placement on the pass cards is set in `app/style.css` (`--nx`, `--ny`, `--rx`, `--ny-card`; README → Design).
