# Program: the look (Notion × Stoic × Liquid Glass)

_Proposed 2026-11-30, **built 2026-11-30 (commit `f9f9668`)**. Mockups: [LifeOS redesign canvas](https://claude.ai/artifact/WoeomhEj6pyKxMhd6LGnTx) (Today morning/light, Today evening/dark, Review/light, Today on desktop)._

## Goal (user, 2026-11-30)
The app should look and feel like Notion and Stoic, with Liquid Glass elements so it feels at home on iOS 27, and **the same look on Android and desktop** (web, and later Mac/Windows).

## Direction
- **Pages, not cards (Notion):** white "paper" ground, ink text, hairline dividers, small uppercase section labels, square checkboxes, property chips (date, area) on rows, callout blocks (spark), toggles for collapsible sections. No coloured header band, no filled cards.
- **Calm and literary (Stoic):** serif display for titles, prompts and the spark (Newsreader); sans for UI and body (Inter). Near-monochrome. **Evening mode:** Today flips to a dark, reflection-first layout.
- **Glass only on controls that float over content:** tab bar / sidebar, quick-capture button, week switcher, settings/back buttons, sheets. Content stays flat and readable.
- **One accent:** ember `#C2492A` (dark: `#E26A45`), used sparingly: spark icon, "now" shape on the wheel, biggest-gap labels, overdue task meta, delete.

## What's built (where it lives)
- **Tokens** `src/tokens.ts`: `palettes.light/dark` (ground, block, ink, ink2, mute, faint, line, lineSoft, field, box, ember, onInk, selected, backdrop, glass.{fill, fillStrong, border, edge, highlight, shadow, solid, tint}), `font` (family per weight: weight lives in the family, never `fontWeight`), `type` scale (display, displayWide, title, prompt, quote, number, label, eyebrow, body, small, meta, nav…), `radius`, `WIDE = 900`, `PAGE = 680`.
- **Hooks** `src/theme.ts`: `useTheme()` (evening forces dark; else Settings → Appearance System/Light/Dark), `useEvening()`, `useWide()`.
- **Fonts:** Newsreader 400, 400 italic, 500; Inter 400/500/600/700, loaded with `useFonts` in `src/app/_layout.tsx` (per-weight imports). The app waits for fonts (or a font error) before rendering.
- **`<Glass>`** `src/components/Glass.tsx`: iOS 26+ → `GlassView` (`regular`, `colorScheme` follows the theme, light tint for legibility; guarded by `isGlassEffectAPIAvailable()`); web → `backdrop-filter: blur(22px) saturate(1.8)` + translucent fill + light border + inner highlight (`strong` = 28px / denser fill for sheets); Android and Reduce Transparency → near-solid `glass.solid` with border and shadow.
- **Navigation** `src/components/NavBar.tsx` via `Tabs` from `expo-router/js-tabs` with `tabBar`: phones get a floating glass pill (5 tabs) + round glass "+" (quick capture) with a soft fade behind; ≥ 900 px gets a glass sidebar (`tabBarPosition: 'left'`) with LifeOS mark, tabs, Quick capture (⌘K / Ctrl K) and Settings. Today's icon becomes a moon in evening mode. On phones the bar hides while the keyboard is open (`useKeyboardOpen` in `src/lib/keyboard.ts`), so it doesn't ride on top of the keyboard.
- **Sheets** `src/components/Sheet.tsx`: transparent-modal routes; `KeyboardAvoidingView` with `padding` on iOS and Android (edge-to-edge Android doesn't resize the window for the keyboard); bottom sheet on phones, centred dialog on wide screens; backdrop tap, × and Escape (web) close. Used by `/capture` (Task / Bugged me / Spark, live parser preview, "More details" → task editor with the title) and `/task`.
- **UI kit** `src/components/ui.tsx`: `T` (typed text), `Screen` (eyebrow, serif title, sub, `right`, `back`, `aside` → side column on wide), `Section`, `Divider`, `Callout`, `Toggle`, `Btn` (primary = ink fill, ghost, quiet, danger), `GlassIconButton`, `ConfirmBtn`, `Field` (`box` / `bare` Notion inline / `line` serif-italic underline), `Chip`, `Segmented`, `Check` (square), `Progress` (4 px ink), `Tag` (property chip tinted by area colour), `Scale`, `TaskRow` (one meta line, ember when overdue), `RemoveX`.
- **Wheel**: ember fill 12 % + 2 px ember stroke = now; dashed ink 60 % = target; biggest-gap numbers (and names in `compact`) in ember. `compact` variant for the desktop side column.

## Screens
- **Today (morning):** eyebrow date, "Good morning.", stats; spark callout; Big three (square checks, inline text); On deck (+ inline "Add for today"); Habits pills; Check-in (mood, energy, win, grateful, bugged me); Wheel. Desktop: Habits, Wheel and "Something bugged me" in the side column.
- **Today (evening):** "… · Evening", "Good evening." ("Still up." after midnight; the day stays the previous date until 04:00); Tonight's question (fixed: "What went right today, and what did you do to make it happen?" → saved as the day's win) + grateful line; How was today? (mood); Something bugged me; **Tomorrow's big three** (written into tomorrow's journal, so it's there in the morning); "Today's list" toggle with On deck and habits.
- **Journal (tab):** serif "Journal" with the streak as the sub line; three buttons (the time of day's one filled, small on phones so they fit in a row); quote as a serif line with a 2 px ember rule on the left and the source in meta; Weekly review as a plain section with one muted line and a ghost button; search box; timeline days as a semibold label over a hairline, check-in in muted lines, entries as tappable rows (meta "Morning · 09:00", three lines of body; quote reflections show the quote in serif italic). Entry page: free writing is a bare, borderless 17/26 text area under the prompt in serif; guides show each question in serif 19 with a muted hint and a boxed answer. Today links into the guides with a quiet book-icon button under the check-in (morning) and under tonight's question (evening).
- **Weekly review** (page, was the Review tab): glass week switcher, 4-up stat strip with hairlines and serif numbers, friction log with date/area tags, Reflect, Coach's read as a serif callout, wheel with a Now/Target stepper table (side column on desktop), journal.
- **Goals:** Sparks toggle; goals as pages (area/date tags, days left, serif title, italic why, progress, step checklist with inline add, quiet actions); Achieved toggle.
- **Habits, Tasks, Settings** in the same system. Settings adds **Appearance** (System / Light / Dark) and **Evening mode** (Off, 17–21:00; default 18:00).

## Decided defaults (open questions not yet answered by the user)
- UI fully monochrome + ember. **App icon: "Buddy" (user's pick, 2026-11-30):** a wobbly ember `#E26A45` blob, tilted slightly, with two paper googly eyes looking up-right (ink pupils) and a small ink grin, on ink `#1F1E1C`. Android adaptive icon: Buddy at 78% on a transparent foreground over an ink background; the monochrome layer is a white silhouette with the eyes and grin cut out (themed icons). Notification colour ember `#C2492A`. All drawn by `scripts/make-icons.py`. The in-app mark (desktop sidebar "L" square) is unchanged; Buddy could appear in the app later (empty states, coach).
- Evening mode at a set hour (default 18:00), forcing dark. Sunset-based switching not built.
- Goals and Habits built from the system without separate mockups.

## Known gaps / next
- **Android:** glass is a near-solid surface. Real blur needs `expo-blur` `BlurView` with `blurMethod="dimezisBlurViewSdk31Plus"` and `blurTarget` = ref of a `BlurTargetView` wrapping the screen content behind the bar (SDK 58 API). Not wired because it can't be verified without a device.
- **iOS:** checked in Expo Go on the user's iPhone (2026-11-30): tab bar, + button, sheets over the backdrop, Reduce Transparency fallback and evening mode all looked good; no changes.
- **Status bar on phones:** apps draw edge to edge, so `Screen` lays a `t.ground` strip of height `insets.top` over the top of the scroll view; content scrolls under it, not under the clock.
- **iPhone home-screen web app (PWA):** glass is the CSS blur version, as on web. The status bar uses `apple-mobile-web-app-status-bar-style: default` and takes `theme-color`, which the root layout keeps on `t.ground` (white, `#0C0C0D` in dark and evening). Not yet seen on the phone.
- No haptics or press animations on the glass yet.
