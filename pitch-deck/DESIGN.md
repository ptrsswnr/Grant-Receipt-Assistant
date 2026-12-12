> **หมายเหตุ 2026-12-12:** เอกสารนี้อธิบายชุดสไลด์แบบ "กระดาษตรวจปากกาแดง" ซึ่งถูกแทนด้วยชุดใหม่แล้ว (สีครามแบบเว็บ, ฟอนต์ Anuphan + Unbounded, สลับพื้นขาว/พื้นไล่สีคราม, พื้นหลังเคลื่อนไหวเบาๆ) — ยังไม่ได้เขียนใหม่ ใช้ `index.html` เป็นแหล่งความจริง สำเนาชุดเดิมไม่ได้เก็บไว้ในโปรเจกต์

---
name: Grant Receipt Assistant · Demo Day deck
description: A 7-slide Thai pitch deck drawn as a stack of red-pen-marked exam sheets on an indigo desk.
colors:
  desk-light: "#34489F"
  desk-mid: "#1B245A"
  desk-deep: "#11173D"
  paper: "#F7F8FC"
  under-sheet: "#E6EAF5"
  under-sheet-top: "#EEF1F8"
  rule-blue: "#CBD5EE"
  margin-pink: "#E9A3AC"
  ink: "#1D2858"
  ink-soft: "#4B557E"
  red-pen: "#D42A3A"
  blue-pen: "#2546B5"
  stamp-green: "#178A5A"
  receipt-white: "#FFFFFF"
  receipt-edge: "#D5DBEC"
  clip-ground: "#0E1430"
typography:
  display:
    fontFamily: "Anuphan, system-ui, sans-serif"
    fontSize: "96px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Anuphan, system-ui, sans-serif"
    fontSize: "80px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Anuphan, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 700
    lineHeight: 1.35
  body:
    fontFamily: "Anuphan, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1.4
  label:
    fontFamily: "Anuphan, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.5
  hand:
    fontFamily: "Sriracha, cursive"
    fontSize: "38px"
    fontWeight: 400
    lineHeight: 1.15
  hand-giant:
    fontFamily: "Sriracha, cursive"
    fontSize: "360px"
    fontWeight: 400
    lineHeight: 1
rounded:
  sheet: "4px"
  box: "4px"
  stamp: "18px"
spacing:
  margin-left: "230px"
  row: "62px"
  sheet-inset-x: "120px"
  sheet-inset-y: "60px"
components:
  sheet:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sheet}"
    width: "1680px"
    height: "960px"
  answer-box:
    rounded: "{rounded.box}"
    size: "30px"
  ask-box:
    textColor: "{colors.ink}"
    padding: "24px 32px"
    width: "900px"
  receipt:
    backgroundColor: "{colors.receipt-white}"
    textColor: "{colors.ink}"
    padding: "30px 34px"
    width: "600px"
  stamp:
    textColor: "{colors.stamp-green}"
    rounded: "{rounded.stamp}"
    padding: "0 44px"
---

# Design System: Grant Receipt Assistant · Demo Day deck

Scope: `pitch-deck/index.html` only. The web app's system lives in `docs/02-design/DESIGN.md` and is not governed by this file.

## Overview

**Creative North Star: "The Marked Exam Sheet"**

The system checks reimbursement documents the way a lecturer marks an exam, so every slide is one ruled answer sheet lying on a deep-indigo desk. Printed content is the paper; judgement arrives afterwards as pen. Each slide change slides a fresh sheet over the last, and the pen then draws its marks in sequence, so the audience watches the sheet get marked rather than reading a finished slide.

The stage is a fixed 1920×1080 canvas scaled to fit the screen, built to run offline from this folder (fonts, clip, QR and poster are all local). Density is low: one headline, one proof, a source line at the foot. Everything sits right of a red double margin line on a left edge of 230px, like writing on real lined paper.

**Key Characteristics:**
- One cool-white ruled sheet per slide, tilted under 1° (per-sheet `--r`), two paler sheets stacked beneath.
- Printed text in indigo-ink Anuphan; marks and handwriting in Sriracha and SVG pen strokes.
- Ink colour carries meaning: red is the examiner, blue is the respondent, green appears once as the closing stamp.
- Motion is the signature: sheets slide over each other, handwriting writes on, pen strokes draw in timed order.

## Colors

An indigo desk under a cool white sheet, with three pen inks whose colours are reserved for meaning.

### Primary
- **Examiner's Red Pen** (red-pen): every judgement mark: circles, ticks, crosses, strike-throughs, underlines, and red handwritten notes. Also the presenter timer's overtime state (presenter chrome, not slide content).

### Secondary
- **Respondent's Blue Pen** (blue-pen): the survey respondent's voice only: the handwritten quote on slide 2 and the tally strokes counting survey answers.

### Tertiary
- **Stamp Green** (stamp-green): the single "ผ่าน" rubber stamp on the closing sheet.

### Neutral
- **Desk Indigo, light / mid / deep** (desk-light, desk-mid, desk-deep): a radial gradient (120% 90% at 50% 40%, stops 0% / 62% / 100%) plus a fractal-noise overlay at 22% opacity in overlay blend, so the desk reads as a surface, not a flat fill. desk-deep is also the page background outside the stage.
- **Answer Paper** (paper): the sheet itself.
- **Under-sheets** (under-sheet, under-sheet-top): the two sheets peeking out beneath the active one.
- **Rule Blue** (rule-blue): 1px horizontal rules every 62px, starting 110px from the top so the form header sits above them.
- **Margin Pink** (margin-pink): the printed double margin line (2px at x168, 1px at x176). It is part of the paper, not a pen mark.
- **Ink** (ink): headlines, bold figures, the ask box border.
- **Soft Ink** (ink-soft): form header, secondary lines, captions, source lines, unticked answer-box borders.
- **Receipt White / Receipt Edge** (receipt-white, receipt-edge): the specimen receipt on slide 4; its dividers are 1.5px dashed `#BAC3DD`.
- **Clip Ground** (clip-ground): behind the video inside its white mount.

### Named Rules
**The Three Inks Rule.** Red means the examiner judged something. Blue means a respondent said or chose something. Green means passed, and it appears exactly once, at the close. Printed facts are never red, and a respondent's words are never red.

**The Printed Paper Exception.** The pink margin line and the red-tinted text selection belong to the paper and the browser, not to the examiner; the rule above governs ink, not the sheet's own print.

**The Pinned Logo Exception.** The product logo (indigo square, white G, mint `#3BD69A` tick) keeps its own colours; its tick is not a second green stamp.

## Typography

**Printed Font:** Anuphan (variable 100–900, local `fonts/Anuphan-var.ttf`, fallback system-ui)
**Handwriting Font:** Sriracha (local `fonts/Sriracha-Regular.ttf`, fallback cursive)

**Character:** Anuphan is the form printed by the office, firm and Thai-native; Sriracha is the marker's hand, loose and quick. The two never swap roles. Both load with `font-display: block` so pen strokes are measured against final glyphs.

### Hierarchy
- **Display** (800, 96px, 1.1, -0.015em): slide 1 and closing headlines (closing raised to 104px).
- **Headline** (800, 80px; 72px on the denser slides 4 and 5): one per sheet.
- **Title** (700, 40px): to-do items, the ask, key statements.
- **Body** (500–600, 25–42px): facts (42px), check rows (31px), lists and options (28px), explanatory bands (27px).
- **Label** (600, 22px, soft ink): form header ("แผ่นที่ n / 7"), captions, source lines (24px), small notes.
- **Hand** (400 Sriracha, 34–58px; giant figures 110–360px): annotations, the quote, scores, verdicts.

### Named Rules
**The 22px Floor Rule.** No text on a sheet is smaller than 22px at stage scale; the deck is read from the back of a room.

**The Two Hands Rule.** Anything printed is Anuphan; anything that looks written is Sriracha in a pen colour. Never set handwriting in ink grey or printed text in a pen colour.

## Layout

A fixed 1920×1080 stage, scaled uniformly by script to fit the viewport and centred. The sheet is 1680×960 at (120, 60). Content is absolutely positioned on the paper: left edge 230px (just right of the margin line), form header at top 40px spanning 230px to 70px from the right, source line at bottom 30px. Vertical rhythm follows the 62px ruling; row heights (62, 72, 104, 108px) are chosen to sit on or across rules. Typical split: headline across the top, proof left (about 230–850px), supporting list right (about 900–1600px). A thin white-alpha progress bar (5px) runs along the stage foot.

## Elevation & Depth

Physical, paper-on-desk depth. The active sheet carries a tight contact shadow plus a long soft drop; the under-sheets carry a single soft drop; objects on the sheet (receipt, clip mount, tape) carry small low shadows. Nothing glows, nothing floats above the paper except the pen ink.

### Shadow Vocabulary
- **Sheet** (`box-shadow: 0 2px 3px rgba(4,8,32,.25), 0 40px 80px -30px rgba(4,8,32,.75)`): the active sheet.
- **Under-sheet** (`box-shadow: 0 24px 50px -24px rgba(4,8,32,.7)`): the two sheets beneath.
- **Mounted print** (`box-shadow: 0 2px 2px rgba(4,8,32,.2), 0 14px 26px -14px rgba(4,8,32,.5)`): the taped clip.
- **Loose paper** (`box-shadow: 0 8px 22px -14px rgba(4,8,32,.4)`): the specimen receipt.

### Named Rules
**The Paper Physics Rule.** Depth only comes from paper lying on paper. Every shadow is a cool indigo-black (rgba 4,8,32) falling downward.

## Shapes

Nearly square paper (4px corners) on everything that is paper; answer boxes are 4px-cornered outlined squares (30px, 40px on the to-do list, 3–3.5px soft-ink border). The ask box is an unrounded 3px ink rectangle. The only round form is the stamp's 18px-cornered double border. Pen strokes are round-capped, round-joined, 5.5px red (4.5px blue, 4px thin) and slightly irregular by seeded jitter.

## Components

### Sheet
The slide. Paper with ruling and margin drawn as layered backgrounds, header strip "Grant Receipt Assistant · …" left and "แผ่นที่ n / 7" right. States: waiting sheets sit off right (translate 115%, 6%; rotate 9deg; hidden); the active sheet settles to its own tilt (`--r`, -0.7° to 0.6°) over 0.9s with `cubic-bezier(.16,1,.3,1)`, on z-index 3; past sheets slide down-left (translate -4%, 3%; rotate -4deg; scale .97) and fade over 0.8s beneath. Two static under-sheets (rotated -1.8° and 1.4°) keep the stack visible.

### Pen strokes (signature)
Marks are declared in markup and drawn by script into each sheet's full-size `.ink` SVG after fonts load:
- `data-pen` kind: `circle` (wobbly closed loop around the element), `underline` (shallow curved stroke below), `tick` (inside a small box, or 20px right of wider text), `cross` (two diagonals over the box, the second 0.18s after the first), `strike` (slightly rising line through text at 55% height).
- `data-pd` start delay in seconds; `data-pad` extra circle clearance (default 12px); `data-uo` underline offset (default 8px); `data-pen-cls` adds a stroke class (`thin`, `blue`).
- Each stroke animates `stroke-dashoffset` with `cubic-bezier(.45,.05,.4,1)`, duration 0.16s + length/1400 capped at 0.9s, delayed by `data-pd` + 0.35s. Strokes reset when a sheet leaves, so they redraw on return.
- **Tallies:** `.tally data-n="N" data-pd` draws N blue strokes 13px apart, every fifth a diagonal gate, 0.05s apart.

### Handwriting
`.hand` text reveals left to right by `clip-path` in 18 steps (`--w` duration, default 0.9s; `--d` delay). Red by default, `.hand.blue` for respondents.

### Clip mount
The product clip (`media/clip.mp4`, poster `media/poster.jpg`) in a 10px white border, rotated 0.5°, held by two translucent cream tape strips (190×50, `rgba(236,232,214,.72)`, ±30°) across the top corners. Plays 0.9s after its sheet arrives, pauses on leave, click toggles.

### Stamp
"ผ่าน" at 120px weight 900 in stamp green with a 10px double border, rotated -11°. It lands 2.4s after the closing sheet arrives: scale 2.4 to 1, opacity to .88, overshoot easing `cubic-bezier(.5,1.8,.6,1)` over .45s. An SVG filter (`#ink`: fractal-noise holes composited into the glyphs, then a light displacement) makes it read as inked rubber, not type.

### Specimen receipt
White loose sheet, rotated -1.2°, dashed dividers, tabular figures, a dark "ตัวอย่างจำลอง" tag on its top edge so it is never mistaken for a real document.

### Controls
→ / PageDown / Space / Enter next; ← / PageUp / Backspace previous; Home / End first / last; F fullscreen; T presenter timer (top right, turns red at 4:00). The URL hash tracks the slide number and deep-links to it.

### Reduced motion
Under `prefers-reduced-motion: reduce`, sheet transitions, handwriting, stamp and pen strokes complete in 0.01s with no delay; the clip starts immediately. All marks are still shown.

## Do's and Don'ts

### Do:
- **Do** keep red for the examiner's judgement, blue for respondents' words and counts, and green for the one closing stamp.
- **Do** declare new marks with `data-pen` / `data-pd` and let the script draw them; order delays so marks follow reading order.
- **Do** keep every text size at or above 22px at stage scale.
- **Do** keep sources printed at the sheet foot in soft ink.
- **Do** tag any synthetic document as a specimen.
- **Do** keep all assets local so the deck runs offline. Fonts are OFL (licences in `fonts/`); clip, QR, poster and favicon in `media/` are the project's own; no generated raster imagery is used.

### Don't:
- **Don't** put a printed fact, a heading or a neutral label in red.
- **Don't** add a second green stamp or green success marks elsewhere.
- **Don't** replace sheets with floating cards, or add shadows that don't come from paper on paper.
- **Don't** set handwriting in Anuphan or printed copy in Sriracha.
