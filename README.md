# Järna Kung Fu – PWA

Static web app, no build step. Everything deployable is in `app/`.

```sh
node server.mjs            # http://localhost:4174 – the app, plus the live coach's /api/token (needs .env)
```

Online it runs on Cloudflare Workers (https://kungfu-fitness.thinksmall.workers.dev): `worker.js` serves `app/` and `/api/token`.

```sh
npx wrangler@4 deploy      # publish app/ + worker.js
```

That address is the app's address for good. Students save the app to their home screen, and a saved app is tied to the address it was saved from. If it ever changes anyway, everyone has to remove the app and add it again. Then also update `og:image` in `app/index.html` (link previews need the full URL) and the QR code (`design/qr/`).

### How students get updates

Nobody updates by hand. Bump `VERSION` in `app/sw.js`, deploy, and each phone picks up the new version the next time the app is opened or brought to the front with internet. It downloads in the background, then the app reloads into it while it's in the background or on Hem – never during a pass. Inställningar → Uppdateringar shows the version number (handy when helping someone) and has a "Sök efter uppdatering" button. To tell students what's new, add an entry to `news` in `index.json`.

### The install guide (`#/installera`)

Students find it through the banner on Hem (shown in a phone's browser until the app is installed or the banner is closed), the row in Inställningar, or the QR code. `INSTALL_OPEN` in `app.js` hides the banner and the row.

The steps per phone are `install` in `index.json`. When the page is opened inside another app's built-in browser (Messenger, Instagram, Facebook…), where saving to the home screen doesn't work, the guide first asks the student to open it in Safari or Chrome (`install.inApp`). The iPhone tab starts with a short clip (`install.video.ios`: `img/install/iphone.mp4` and its poster `iphone.webp`). It's silent and loops, and a tap pauses it. It waits with a play button when the phone won't autoplay (Low Power Mode) or the student asked for less motion.

The clip is made from an iPhone screen recording with `tools/install-video.py`. The script trims it, blurs the contacts in the share sheet, draws a ring at each tap, and compresses it. The times and boxes in the script belong to one recording, so a new recording needs new ones. Re-record when Hem or the steps change a lot.

**QR code for class:** `design/qr/installera.png` (for printing; 1230 px, so it stays sharp at any size) and `installera.svg`. It leads to `https://kungfu-fitness.thinksmall.workers.dev/#/installera`. The iPhone camera opens it in Safari, which is where saving works. To remake it (`pip install segno`):

```sh
python -c "import segno; q = segno.make('https://kungfu-fitness.thinksmall.workers.dev/#/installera', error='m'); q.save('design/qr/installera.png', scale=30, border=4); q.save('design/qr/installera.svg', scale=10, border=4)"
```

The service worker doesn't cache `.mp4`: Safari fetches video in pieces (Range requests), which only a server can answer (`server.mjs` does, and so does Cloudflare).

## How content is organised

- **`app/content/exercises.json`** – the library. Every exercise lives here once.
- **`app/content/ordbok.json`** – words explained inside exercise text (there is no Ordbok page any more). Add `{ "term": …, "text": …, "match": [...] }`; a term without `match` never shows.
- **`app/content/index.json`** – the two styles, the filter tags, the ready-made passes, and the "Innan du börjar" text.
  - `news` – "Nytt i appen": the first entry is a card on Hem until the student closes it (remembered on the phone) or its `until` date passes. For a new announcement, put a new entry first with a new `id`. A phone that opens the app for the first time starts with the current news already read (it's only news to those who had the app before). To see the card again while testing, remove `jkk-news` from localStorage.
  - `styles` – **Kung Fu** and **Tai Chi**. The Pass tab shows the chosen style's passes, under its `intro` if it has one (Kung Fu: the one line on choosing a program; the rest of the instructor's intro is in "Innan du börjar"), and a link to "Innan du börjar". Hem's two style cards are shortcuts: `#/kungfu` / `#/taichi` choose the style and open the Pass tab. Every pass and every exercise has a `"style"`. A style's `warmup` (Kung Fu has one) comes first in every pass of that style: its `exercises`, with one `dose` and `how` for all of them. The pass page lists them under the warm-up's `title`; the `dose` and `how` show on each of them in the session.
  - `passes` – the ready-made passes. Kung Fu has the instructor's programs **Apa 1** (smidighet), **Tiger 1** (explosivitet, fighting) and **Björn 1** (styrka), Tai Chi one pass per PDF week. A pass has a `title`, an optional `subtitle` (shown under its name), and `exercises` in order: an exercise id, or `{ "id", "dose", "how" }` when the pass sets the amount itself. `dose` is the short amount ("3 set à 60 sekunder", no full stop) and replaces the exercise's own; `how` holds the pass's paragraphs about doing it ("Börja långsamt … i set 1 …"). An optional `intro` (a list of paragraphs) is advice for the whole pass, shown on the pass page under its lead and sent to the live coach when the pass starts (Kettlebell Flow: keep it light, brace, breathe). They show on the pass page, the exercise page and in the guided session, and the live coach gets them too. "Innan du börjar" (`principles`, `#/info`) is shared by both styles: it combines the advice from the Kung Fu and Tai Chi PDFs and the instructor's intro to the Kung Fu programs (its own section, "Kung Fu-programmen"), and the Pass tab links to it whichever style is chosen. A section with a `"style"` shows only when that style is chosen ("Kung Fu-programmen" has `"kungfu"`); the rest is for both.
  - `tips` – Hem's "Dagens tanke": `lines` are shown one a day, in turn, the same for everyone. A line without `by` is the instructor's own sentence from "Innan du börjar", word for word (the posture ones cut from their longer texts), so change it here when that text changes; its caption links there. A line with `by` is a quote (Laozi, Konfucius, Bruce Lee …) and `by` is shown under it. Only lines that fit both styles. Test phones and localhost show the next line on every start instead (a refresh), to see them all (`jkk-tip-test` counts). Also the three animals (Apa = rörlighet, Björn = styrka, Tiger = färdighet), hidden in the app for now but kept for later. Also the small texts around the app:
  - `week` – Hem's "Din vecka": `goal` is the passes a week to aim for (the instructor's "börja med att göra 3 pass i veckan"). Each student can pick their own goal, 1–7, under Inställningar → Pass per vecka (`jkk-goal`); until they do, it's this number. A pass counts when the student reaches "Bra jobbat!" having had every exercise on screen: fewer reps is fine, skipping exercises isn't (a session started from exercise 4 has to go back to 1–3; the end screen says how many were skipped). The week starts on Monday. The log (`jkk-log` in localStorage) stays on the phone, and the same pass finished again within 15 minutes counts once. The card also shows the last pass with a "Kör igen" button. To start over while testing, remove `jkk-log`.
  - `members` – the line at the bottom of Hem ("Appen är till för medlemmar …") with a link to the club's site.
  - `privacy` – the Integritet page. A section with `"liveOnly": true` shows only when the live coach is unlocked; a section can have a `link: { text, url }` shown under its text.
  - `feedback` – the "Fel eller förslag?" row in Inställningar: opens the student's mail app to `email` with `subject` and `body` filled in.
- **`app/img/<exercise-id>-<n>.webp`** – the illustrations, exactly as in the PDFs.

Every page belongs to one tab, whichever way you got there: passes and "Innan du börjar" to Pass, exercises to Övningar, Integritet to Inställningar; Hem is the overview: Din vecka, the two styles (shortcuts into Pass) and Dagens tanke. Pass and Övningar share one Kung Fu | Tai Chi switch (remembered on the phone, `jkk-style`), and it follows what you open: open a Tai Chi pass from anywhere and both tabs show Tai Chi. Students open a pass and go through it in order, or browse the style's library (filtered by tag). An exercise that's in no pass (warm-ups count) gets a dashed card and an "Inte i något pass" badge there; the app works this out from `passes`.

Exercise names and tag names are in English; everything that teaches – subtitle, steps, notes – is in Swedish.

### Exercise fields

| field | |
|---|---|
| `id` | must match image names (`<id>-1.webp`, `<id>-2.webp`…) |
| `name`, `subtitle` | |
| `style` | `kungfu` or `taichi` |
| `animals` | Kung Fu only: one or more of `apa`, `bjorn`, `tiger` – not shown in the app for now |
| `tags` | ids from `tags` in index.json. Kung Fu: `stretch`, `mobility`, `core`, `strength`, `stance`, `kick`, `punch`, `combo`, `staff`, `kettlebell`. Tai Chi (the course's six parts): `opening`, `breathing`, `chi`, `application`, `form`, `meditation` |
| `images` | number of illustrations; `0` = no pictures (video only, if it has a `video`) |
| `video`, `extraVideos` | YouTube ids |
| `steps` | optional; text per numbered picture in the illustration, e.g. `{ "bild": [3, 4], "title": …, "text": … }`. `title` is optional; without `bild` the steps count 1, 2, 3 |
| `text`, `focus`, `variations`, `dose` | optional. With `steps`, `text` is shown as notes after them. `dose` is the amount from the PDF; a pass can set its own (see `passes`) |

## Adding exercises from a new PDF

1. **Extract the illustrations** from the PDF and add them to `app/img/` as
   `<exercise-id>-1.webp` (and `-2`, `-3`… if an exercise has several):

   ```sh
   mkdir -p /tmp/kf && pdfimages -png "Ny.pdf" /tmp/kf/p      # one PNG per illustration
   python tools/add-illustration.py /tmp/kf/p-000.png app/img/<exercise-id>-1.webp
   ```

   The script turns the paper pure white so the drawing blends into the page
   (needs `pip install pillow numpy`).

2. **Add the exercise(s) to `exercises.json`.** For an exercise that already exists as video-only, just set `images` and add the text.
3. **Optionally add a pass** to `passes` in `index.json` (an ordered list of exercises, see above).

Installed apps pick up new content on their next launch (one extra launch at most, since the service worker refreshes in the background).

When you change `app.js`, `style.css` or `index.html`, bump `VERSION` in `app/sw.js`.

## Guided sessions (voice)

"Starta pass" on a pass page opens `#/kor/<pass>`, and tapping one of its exercises opens the same session at that exercise (`#/kor/<pass>/<n>`, counted from 0): many students go for the numbered list rather than the button, and this way they still get the real pass. A session shows everything the exercise page has (pictures, video, steps, Anpassa), one exercise at a time, guided by a recorded coach voice (ElevenLabs clips; lines that aren't recorded yet are silent). The student moves on with the on-screen buttons: Färdig, back, listen again, pause.

- `app/speech.js` – every sentence the session says (shared by the app and the recorder).
- **Coach scripts:** an exercise with a `coach` block in `exercises.json` is taught like a sensei – `intro`, `guide` (each line can light up a step card with `"step": n`) and `cues` (encouragement while you work, first after 20 s, then every 25 s). Session framing (welcome, transitions, how "färdig" works, finish) lives under `coach` in `index.json` and per pass. Exercises without a script fall back to reading their steps.
- `app/voice.js` – the speaker: plays recorded clips from `app/audio/`; lines without a clip are skipped.
- **Recording the voice with ElevenLabs:** copy `.env.example` to `.env`, add your API key and voice id, then
  ```sh
  node tools/generate-voice.mjs --voices    # list voices
  node tools/generate-voice.mjs --dry-run   # what will be recorded
  node tools/generate-voice.mjs             # record, then bump VERSION in app/sw.js
  ```
  Re-run after changing any exercise text – only changed sentences are re-recorded.
- The screen is kept awake during a session.
- **Background music:** a pass can have a `music` block in `index.json`:
  ```json
  "music": { "file": "music/<name>.mp3", "delay": 8,
             "credit": { "by": "…", "byUrl": "…", "from": "Pixabay", "fromUrl": "…" } }
  ```
  It starts `delay` seconds after Starta pass, loops, and stops with a fade at the end. It plays in Tyst and Inspelad röst, never with the live coach (the microphone would hear it). Students turn it off with the Musik switch (saved as `music` in `localStorage["jkk-voice"]`). The credit is listed at the bottom of Inställningar.
  Prepare a track at a quiet, fixed level, because iPhones ignore volume set from code:
  ```sh
  ffmpeg -i track.mp3 -map 0:a -map_metadata -1 -af volume=-24dB -b:a 64k app/music/<name>.mp3
  ```
  Keep it stereo: 64 kbps is plenty under a voice, but mono can make wide-mixed tracks lose whole layers. The service worker caches it offline automatically. Bump `VERSION` in `app/sw.js`.

## Design

Warm paper and dark ink, rounded cards, Alegreya for headings and Alegreya Sans for text (chosen 2026-11-04 after trying five sets on the whole app; Alegreya comes from broad-pen writing, so it sits with the ink drawings). All tokens are at the top of `app/style.css`.

- **Four themes** (Inställningar → Utseende): **Papper** (default, `:root`), **Siden** (`:root[data-theme="siden"]`, the colours of Ming-era silk coats: ivory page, mauve cards, lacquer-red actions, a jade tab bar with a gold pill, the logo as a red seal), **Lotus** (`[data-theme="lotus"]`, a lotus pond: misty page, leaf-green cards, lotus-pink actions, a pond-green tab bar with a petal pill, a green logo) and **Wudang** (`[data-theme="wudang"]`, dark: the mountain of tai chi, and of the Wu-Tang Clan's name, at night, with lantern-yellow actions and a yellow seal logo). A dark theme also sets `--shadow` (black), `--raised` (the chosen option, lighter than the cards) and `--field`; the illustrations are black ink, so `--paper` stays light (parchment). A new theme needs its token block in `style.css`, an entry in `THEMES` in `app.js`, its preview colours (`[data-theme-choice="<id>"]` in `style.css`) and its id in the script in `index.html`. A theme only remaps tokens (`--bg`, `--surface`, `--ink`, `--accent`, `--muted`, the `--chrome*` set for the tab bar/banner, `--logo`, `--emblem`), so style new components with tokens and both themes follow. Check text contrast (≥4.5:1) when changing a value. The choice is saved in `localStorage["jkk-theme"]`; a one-line script in `index.html` applies it before the first paint.
- **Navigation:** floating bottom tab bar – Hem, Pass, Övningar, Inställningar.
- **Glossary words** (`match` in `ordbok.json`) are underlined in exercise text; tapping one opens a small sheet with the definition.
- `app/icons/ui/regular/` – Phosphor Regular utility icons (MIT), drawn as CSS masks so they take the text colour. `app/icons/ui/line/` – generated flowing line icons for the tab bar and section rows, matching the workout animals (the Inställningar cog is drawn in code to match: `design/line-icons/installningar.py`). Originals and prompts live in `design/line-icons/`; 256 px transparent exports ship in the app. The original Noun navigation SVGs are archived in `design/noun-navigation/`. The club's tiger logo and installed-app icons keep their existing identity.
- `app/icons/workouts/` – the Apa, Tiger and Björn line drawings for Kung Fu, and Trana, Koi and Sköldpadda for Tai Chi's Pass 1–3, selected by each pass's `emblem` field. Transparent 512 px exports are used as theme-coloured masks: faint in the background of the pass cards on the Pass tab, at the right edge and bleeding off it, with the text allowed on top (the whole card opens the pass; its page has the one Starta button), small on the pass page's heading and, for Kung Fu's animals, in "Innan du börjar". Every drawing is placed on its card by the same rule, from the box its lines fill in the 512 px canvas, so a new one needs one line in `style.css`: `--x1`, `--y0`, `--y1` (that box's right, top and bottom edges) and `--k` (512 / √(box width × height), which gives every animal the same area). The box is where the alpha is above 60. Originals live in `design/workout-animals/one-line/` and `design/taichi-art/`. The Tai Chi pictures are decorative; they do not rename the passes or add teaching claims. All navigation and workout artwork is cached offline by `sw.js`.
- `app/fonts/` – Alegreya and Alegreya Sans, self-hosted (SIL Open Font License; from Fontsource on npm). Alegreya Sans has `size-adjust: 109%` in its `@font-face`: its lowercase is short, so it's scaled to read at the size the app's text sizes were set for. The share card (`app/img/og-image.png`) uses them too, drawn by `design/noun-tiger/build.py`; DM Sans, the earlier text face, stays in `design/noun-tiger/fonts/` only for the logo's ring lettering.
