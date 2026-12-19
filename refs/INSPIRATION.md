# Inspiration — cinematic redesign research (2026-12-19)

Project: BulkPosting / Nightline, a daily load-posting and inquiry tool for a freight broker.
Feeling: artistic, cinematic, still professional and reliable.

Sources: Awwwards Sites of the Day and Godly (which now redirects to recent.design).
Land-book was skipped because it served a Cloudflare challenge page.
All 10 picks are from outside freight.

Each folder `refs/<site>/` holds:
- `d-*.png` at 1440×900 and `m-*.png` at 390×844 (hero, then scroll steps)
- hover shots
- `interaction.webm` and `frames/` (one frame every 2 s)
- `css.json` with measured values
- `_sheet.png`, a contact sheet of all of the above

---

## The 10 sites, one idea each

### 1. Ethiack — ethiack.com (offensive security) · KEPT
**Idea:** *diegetic annotation.* Red mono tags such as "RISK VALIDATED!" and "CVE-2025-55182" are pinned onto a real night photo of buildings. A live `Console.log` panel runs down the right edge. The data sits *inside* the scene rather than in cards on top of it.
**Why it works:** it feels like you are watching a live system, not reading a marketing page. The technical look earns trust.
**Measured:**
- Fonts: FK Grotesk Light for h1 (58px, lh 1.0, ls −2.3px) and FK Grotesk Mono for labels.
- Easing: `cubic-bezier(0.23,1,0.32,1)` at 0.3s (63 uses) and 0.5s (50 uses).
- Radius: 0 everywhere, 16px only on panels.
- Colours: page `#0B191B`, ink `#112529`, accent `#5EFF88`, alarm red.
- Stack: Lenis, 3 WebGL canvases, a dithered/raster display face.

### 2. Dwell — dwell.au (housing) · KEPT
**Idea:** *typographic choreography around media.* The hero line "a new · way · home" breaks into giant serif words, and a small video window sits in the gap. On scroll, single words ("rent … or … buy", "meet [pill] Dwell") hold the screen alone. Screen changes are full-bleed curtain wipes (see `frames/f08.png`).
**Why it works:** it is one thought per screen at film-title scale. The warm photographic grade (olive black `#161605`, sky-blue type `#AAD1EE`) reads like a film, not a website.
**Measured:**
- h1 160px, weight 360, lh 0.92, ls −4.8px. h2 141px with ls −8.45px (very tight).
- Mono UI labels at 14px.
- Easing: `cubic-bezier(0.19,1,0.22,1)` (expo-out) at 0.8s, 36 uses. Linear 0.3–0.4s for fades.
- Radii 4/8/12px. 13 video elements and 1 WebGL canvas.

### 3. Topology — topology.vc (venture firm) · KEPT
**Idea:** *one physical material carries every visual.* A white embossed surface is pushed into concentric ripples by an unseen force. Thin-film iridescence shows only on the ripple edges, and film grain covers everything.
**Why it works:** there are no illustrations and no icons, just a single tactile substance that reacts. It is abstract and calm, yet clearly alive.
**Measured:**
- Magnetik Light h1 at 135px, weight 300, lh 0.9. Body is LazareGrotesk 24px/300. Captions in Space Mono.
- Plain `ease` at 0.3s for UI. The motion budget all goes into the WebGL surface.
- Lenis with 1 WebGL canvas.
- The hero fades from light to `#151515` dark on scroll (the mobile shot shows the rainbow ripple filling the screen).

### 4. Interfere — interfere.com (developer tooling) · KEPT
**Idea:** *the real product is the hero.* A full, legible incident view (title, priority, assignee, code diff) is shown at 1:1 fidelity. It has hairline borders and 13/20 type, and a pink-to-blue light leak behind it is the only decoration.
**Why it works:** this is what "professional and reliable" looks like. Precise, dense but calm, and nothing is fake.
**Measured:**
- InterVariable: h1 56px weight 550 ls −0.56px; UI text 13px/20 weight 500.
- Text in black at four alpha steps (0.875, 0.608, 0.447, 0.267), plus a single accent `rgba(0,134,240)`.
- Easing: `cubic-bezier(0,0,0.2,1)` at 0.15–0.2s for UI. Radii 6/8px.
- Berkeley Mono for code and Heldane Text serif for quotes.

### 5. Monument — monument.tv (TV production) · rejected, one trick kept
**Idea:** diagonal masks slice a video into wedges, with ultra-condensed display type (Obviously Narrow 180px, lh 0.85).
**Rejected because:** it is loud, saturated red and orange, built to be seen once and not worked in for 8 hours. The diagonal mask wipe (`cubic-bezier(0.76,0,0.24,1)`, 0.5s) is worth borrowing for rare moments.

### 6. Threejspunk Drive — threejspunk.com (WebGPU racing game) · rejected
**Idea:** rain on glass over neon bokeh (see `m-05-scroll.png`). The loader is a single ring counter with tiny letter-spaced status words ("STREAMING MESHES", "WIRING WORLD").
**Rejected because:** on desktop the loader stopped at 85% in a headless browser, so a heavy scene is a reliability risk. The cyberpunk palette is also too much. The honest, minimal loader copy is a good pattern.

### 7. Continuance — continuance.ai (novel launch) · rejected
**Idea:** a grey HUD made of tiny Roboto Mono (11px), barcodes, timecodes and floating sketch windows.
**Rejected because:** you have to press "ENTER" before seeing anything, which a daily work tool can't do. The micro-HUD layer is pleasant but becomes noise at work density.

### 8. Area Technology — area.tech (3D studio) · rejected
**Idea:** a fixed giant wordmark with one 3D object swapped per scroll step.
**Rejected because:** the objects are a toy-like Y2K style with no system behind them. Nothing in it suits a professional tool.

### 9. Displace — displace.agency (web agency) · rejected
**Idea:** the plan picker ("How many products? / What do you need on day one?") answers itself with a dated promise. Suisse Intl, `cubic-bezier(0.22,1,0.36,1)`.
**Rejected because:** it is competent but plain, a standard agency grid with no cinematic idea.

### 10. Amie — amie.so (AI note taker) · rejected
**Idea:** the "Within 47 seconds:" highlighted-phrase headline.
**Rejected because:** it is the generic SaaS template (Inter, blue pill CTA, logo row, star reviews). This is exactly the "AI slop" look to avoid.

---

## Patterns to avoid (seen in this research)
- Purple-to-blue gradient blobs, glass cards stacked on glass cards, emoji icons, logo walls, bento grids, star reviews. Amie and half the gallery look like this.
- Gates or loaders before content (Continuance, Threejspunk). A work tool must open instantly.
- Saturated full-screen colour fields (Monument). They are tiring after an hour.

## Patterns that recur in the best four
- **One expressive layer and one sober layer.** Ethiack has the scene plus a mono console. Topology has the surface plus plain type. Interfere has the light leak plus precise UI.
- **Expo-out easing.** `0.23,1,0.32,1` and `0.19,1,0.22,1` at 0.3s for UI and 0.5–0.8s for scene changes.
- **Huge display type with negative tracking** (−2 to −8px) next to a small mono for labels.
- **Square or near-square corners** (0–8px). No pill soup.
- **Grain or texture over flat colour**, which is why these sites feel filmed rather than rendered.

---

# Three art directions (pick one)

These rules apply to all three:
- The US map stays and is never covered.
- Gold means a proven lane, orange means an inquiry.
- Dark first, low density.
- No literal trucks, no globe, no macOS copy.
- Motion has two speeds. Frequent actions take 150–300ms with expo-out `cubic-bezier(0.23,1,0.32,1)`. Cinematic 0.6–0.9s moves are kept for rare moments: opening the app, booking a load, hitting the daily goal.
- Everything respects reduced motion and has a fallback when WebGL is unavailable.

## A · Long Exposure
**From:** Ethiack (tags pinned into the scene, live console rail) + Dwell (warm film grade, expo-out 0.8s) + Threejspunk (night light and bokeh).
**Look:**
- The map is a night photograph of the US: city lights as bokeh points, a fine film grain, a soft vignette.
- Lanes are drawn as long-exposure light trails, white-gold for proven lanes and amber for inquiries.
- Load facts sit on the map as small mono tags pinned to cities, for example `CHI→ATL · $2,400 · 3 REGULARS`.
- A thin console rail on the right streams what is actually happening: "inquiry from J.B. Hunt 14:02", "posted 38 loads".
**Original idea, "the exposure":** every load you post or cover leaves a permanent trail on the map for the day. By evening the map is a long-exposure photo of your work day. The daily goal is how "exposed" the plate is, and you can save it as an image.
**Crazy features:**
- A lens focus-pull when you focus a load: the rest of the map blurs and the lane sharpens.
- A shutter-blink transition when a load is booked.
- Inquiries arrive as a light flare at the origin city.

## B · Relief
**From:** Topology (one tactile material, ripples, iridescence only on edges) + Interfere (product-grade UI, 13/20 type, hairlines, alpha ink steps).
**Look:**
- The US is a single graphite relief surface lit from the side.
- Places with more loads rise slightly, and lanes are pressed into it as grooves.
- The UI on top is precise and quiet: InterVariable-style 13/20 text, hairline borders, 6–8px corners, four ink alpha steps.
- A thin iridescent sheen appears only on the groove of a proven lane.
**Original idea, "market weather":** your own load and inquiry history is drawn as pressure contours (isobars) across the relief, so the map shows where demand is building this week. When a new inquiry lands, a single ripple goes out across the surface from its city.
**Crazy features:**
- Pressing a load physically dents the surface where its lane runs.
- Hovering a state shows its contour values.
- The surface tilts slightly with the cursor (parallax, max 3°).

## C · Title Sequence
**From:** Dwell (one thought per screen, words split apart around media) + Monument (diagonal mask wipe, for rare moments only) + Ethiack (corner-mark frames, mono labels).
**Look:**
- Editorial and filmic: a serif display face for lane names, a mono for data, near-black with a warm grade.
- Opening a load is a title card. The origin and destination become huge serif words that slide apart, and the load details open in the gap between them, framed by thin corner marks.
**Original idea, "kinetic lane type":** the lane title is set in a variable font whose width is driven by the real mileage. A 300-mile run is condensed and a 2,400-mile run is extra wide, so you feel the haul length before reading it.
**Crazy features:**
- Morning open plays a 1.5s "cold open": today's date, the daily goal, and the number of waiting inquiries as a title sequence. It can be skipped and plays once a day.
- Booking a load triggers a diagonal wipe to the confirmation.
- Ctrl K search results scroll like end credits.
