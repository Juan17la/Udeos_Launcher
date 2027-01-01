# Design system

The styling source of truth for the launcher. The second half maps each rule
to where it lives in the code.

## The world

Dark and game-native, for casual players and modders: playful in the
details, quiet where you work. Everything the player can touch is cut from the
same 2px pixel the textures are drawn with: corners step instead of curving,
edges are solid lines, buttons have a lit top and a thick lower face that sinks
when pressed, fields are wells cut into the panel. One blue accent carries every
primary action; the Minecraft textures supply the rest of the colour. The page
stays clean; the Minecraft flavour lives in moments (an item dropping into an
empty list, the hopping-block loader, the icon dropping in on the Create page,
the live Playing chip, "GG" when a game closes). Faint items are scattered on the
canvas (the sidebar's empty middle and the page's open space, behind the
cards; not on the page of Develop's editors, whose buttons and hints are on it) and a
grass strip closes the sidebar.
Dark is the reference theme. Light (cool sky paper, the same blue one step
deeper) and Custom (a light or dark base plus one accent, everything else
derived with contrast checked) use the same tokens with other values.

## Rules

- **Type.** Geist for everything you read, Geist Mono for versions, sizes,
  addresses and other numbers, Pixelify Sans for the wordmark, page titles
  (h1, h2) and the big progress figure; a name the player or Modrinth typed
  stays in Geist. Body 14px, headings tighter with a slight negative
  tracking and balanced wrapping. No eyebrow labels above headings. Element
  defaults sit in `@layer base`, so a utility on the element always wins.
- **Corners.** No radii. `edged` (controls, rows) drops the corner pixel of its
  2px line; `panel` and `glass` step twice. All of it is solid box-shadow drawn
  outside the box (2px, or 4px on panels): a scroll box needs that padding.
- **Control heights.** One scale, 32/40/48: `sm`, `md` and `lg` buttons, fields
  (40), the compact launch strip (40) and the Playing chip (40 or 48). A small
  square button keeps a 40px hit area through its `::after`.
- **Tags.** `tag` is 24px tall and square with a neutral `bg-tag-gray` fill for
  all metadata (version, loader, category, model). The version is Geist Mono.
  `bg-green-soft` only for a live state (In use),
  `bg-gold-soft` only for working or not final (beta).
- **Not finished is not wrong.** What was just added and still lacks something has a gold mark and
  one primary button that gives it; red waits until the player tries to build.
- **Selected.** The `selected` utility (accent tint plus a 2px accent line) marks
  the picked item in every set: filter chips, icon cells, profile and
  modpack rows, theme cards, the current page; `panel-selected` does it on a
  panel (the worn skin). Never solid blue.
- **Decoration.** Item sprites only (no full block textures, they read as
  missing images), pixel items beside page headings, instance stats and empty
  states. Decoration never sits behind a label. Sprites are drawn bare (no
  tinted tile around them) at 16, 32, 48 or 64px so their pixels stay square:
  16 in tags, stats and spinners, 32 for headings and rows, 48 for cards and
  empty states, 64 or 96 for side panels.
- **Surfaces.** `panel` (card, form, side panel), `glass` (dialog, popover,
  notice: a panel with a drop shadow, no blur), `well` (fields, the console, skin
  previews, the segmented track), `keycap` (anything that presses), `edged`,
  `tag` and `skeleton` are utility classes. `--fill` and `--edge` recolour one
  element without leaking into its children: `panel [--fill:var(--color-feature)]`
  is a live server's card (its content goes in `on-feature`), the Last played
  panel is a `panel` tinted 14% toward the accent.
- **Buttons.** `primary` is the solid accent, `secondary` a neutral (the quiet
  card action), `idle` a darker neutral, `danger` a red tint, all the same
  `keycap` in another `--fill`: its lit top and lower face are mixed from it, so
  custom themes get theirs for free. `ghost` is flat until hovered, with the same stepped corners. No gloss, no
  glow, no transform. Solid blue is for going: Play, Start, Create and the
  sidebar's New. Add, Copy, the toolbar's Add and per-row installs
  are quiet: `secondary` with a blue glyph. A card opens its page
  through `CardLink` (a real button stretched over it), so its own buttons
  are never nested inside a clickable element. Delete lives at the bottom of
  Settings, away from Play.
- **Filters.** Never folded. Addons keeps them in a column beside the results
  (`organisms/SearchFilters`): the instance to add to first, which settles
  version and loader at once, then version, loader, who needs it and Modrinth's
  own groups of topics. Sort sits over the results. Long mod lists start as rows
  with a filter box, and remove shows on hover or focus.
- **Motion.** Exponential ease-out, 160ms for states. No page, card, dialog or popover
  entrance: it replayed on every page change, and WebKitGTK flashed twice on a
  surface's first fade. Motion is
  for what needs noticing: the hopping block loader, an item dropping into an
  empty list, an error's one nudge, a pulse while something runs. Hover is
  colour only: no transforms on cards or buttons, no `will-change`, because a
  page of cards on layers made WebKitGTK scroll badly. Reduced motion stops
  the hops, drops and nudges.
- **Shell.** Our own title bar (`organisms/TitleBar`: sidebar toggle, brand,
  minimize, maximize, close; the whole bar drags the window, a double click
  maximizes it) over a left sidebar (the Play | Develop switch, the contextual New button, the
  pages of that mode, then Activity and the profile at the bottom). `main.go`
  opens the window frameless; macOS keeps its traffic lights over the bar. Under
  1000px, or with the toggle (remembered in
  `udeos.sideRail`; the texture editor starts folded and has its own, `udeos.editor.sideRail`), the sidebar folds to an icon rail; style both with the `rail:` variant. A page that has a parent shows a Back row
  over its content; top-level pages do not. The instance played last has a
  panel beside the grid and keeps its card in the grid.

## Waiting

Every wait shows where it happens.

- **In place.** Launching an instance replaces Play with the launch strip on
  that card or page: phase, one percentage, a bar and Cancel. Once the
  game runs, Play becomes a green "Playing · 12 min" chip with Close game
  (confirmed, for a frozen game), and a "Have fun" note appears once. A server
  that is starting or stopping shows a sliding bar and one line on its card
  and side panel. There is no launch modal.
- **Activity.** The sidebar item is always there. While work runs it shows the
  hopping block, a count and a thin bar; its popover lists every job with progress and
  Cancel, plus the open games (with Close game) and running servers. A
  finished or failed job also flashes a short notice beside the sidebar (a
  success clears itself, an error stays until read).
- **Undo, not confirm, for small removals.** Removing a mod, resource pack or
  shader, or deleting an event of a mod, hides it at once with "Removed X · Undo" for 5 seconds; worlds,
  instances, servers, backups and skins still ask first.
- **Measured or not.** Real progress (game files, downloads) is a filled bar, cut into
  segments like the experience bar.
  An unmeasurable wait is a sliding segment. A slow run that is expected
  (first install, loader patching) turns the bar gold and says so on the page.
  The bar is scaled, never given a CSS transition, because it is updated every
  frame.
- **Lists that are loading** show skeleton rows of their own shape
  (`SkeletonRows`, a flat fill that breathes, no shimmer), buttons that work
  take `loading` (the 16px hopping block, `aria-busy`, never a plain disabled
  look), and `AutoLoader` is for the few waits with no known shape. Every
  loader is the hopping block; there is no spinning ring.
- **Status dots** are the `StatusDot` atom: a square 8px pixel, green with a
  growing ring when live, gold and breathing when working, muted when off.
- **Shared shapes.** `row` (list rows: worlds, backups, players, versions,
  files, conflicts), `stat` (side-panel stat tiles) and `link` (text buttons)
  are utilities in tokens.css; screens use them instead of retyping the classes.

## Where it lives

| Rule | Where |
|---|---|
| Colours, surfaces, fonts, easing | `frontend/src/theme/tokens.css` (`@theme` plus the `:root` and `[data-theme]` blocks) |
| Custom theme derivation | `frontend/src/utils/theme.ts` (`customVars`, `paletteFrom`) |
| Fonts | `@fontsource-variable/geist`, `geist-mono`, `@fontsource/pixelify-sans`, imported in `main.tsx` |
| Buttons, fields, dialog, tabs, loaders | `frontend/src/components/atoms/`, `molecules/` |
| Title bar and sidebar | `components/organisms/TitleBar.tsx`, `Sidebar.tsx`, grid on `#root` in tokens.css |
| Launch strip | `components/molecules/LaunchStrip.tsx`, fed by `hooks/useLaunchProgress.ts` |
| Activity tray | `components/organisms/Activity.tsx` |
| Playing chip, Close game | `components/organisms/PlayButton.tsx`, `StopGame` in `app_play.go` |
| Canvas items | `frontend/src/components/templates/Backdrop.tsx`, `.backdrop` in tokens.css |
| Card click target | `frontend/src/components/atoms/CardLink.tsx` |
| Empty states, loaders | `components/molecules/Empty.tsx`, `components/atoms/Loader.tsx` (`BlockHop`) |
