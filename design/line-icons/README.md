# Flowing line navigation icons

Generated with the built-in image generation tool on 2026-11-03 to match the owner's approved one-line animal artwork. Full prompts are in `prompts.json`. `hem.png` established the visual reference for the other four.

| File | Use | Subject |
| --- | --- | --- |
| `hem.png` | Hem | Home with gently curved eaves |
| `pass.png` | Pass | Training scroll |
| `ovningar.png` | Övningar | Flowing movement figure |
| `ordbok.png` | Ordbok (removed from the app) | Open book |
| `info.png` | Innan du börjar | Open-ring information mark |
| `installningar.png` | Inställningar | Cog with an open inner ring – drawn in code, see below |

Original transparent PNGs are preserved here. The app uses 256 px exports in `app/icons/ui/line/`, drawn as CSS alpha masks so active, inactive, light and dark appearances use existing theme colours. Navigation artwork has a heavier line than the workout illustrations to stay legible at 22 px. This is a continuous-line aesthetic, not mathematically single-path vector art.

Regenerate app exports with:

```sh
for icon in hem pass ovningar info; do
  sips --resampleHeightWidthMax 256 "design/line-icons/$icon.png" --out "app/icons/ui/line/$icon.png"
done
```

`installningar.png` came later, when Inställningar replaced Ordbok in the tab bar. It isn't generated: `installningar.py` draws it to match (heavy round pen line, open inner ring like `info.png`) and writes both the original and the app's 256 px copy. Needs Pillow and NumPy.

The old Noun navigation SVGs are preserved in `design/noun-navigation/` and are no longer shipped. The club's supplied tiger logo, favicons and home-screen app icons retain their existing identity. Small Phosphor utility controls are unchanged.
