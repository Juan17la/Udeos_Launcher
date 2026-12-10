# Design

Udeos Launcher: a dark, game-native interface for casual players and modders,
playful in the details and quiet where you work. See
[docs/architecture/design-system.md](docs/architecture/design-system.md) for
the full rules and where each lives in code.

- **Palette:** deep night-blue canvas (`#0E1423`, dark but never black) with two soft accent glows, panels a step lighter (`#1A2335`) inside solid 2px lines (`#34425F`), wells a step darker (`#0B111E`), one blue accent (`#336CEB` dark, `#2563EB` light; white on it passes AA). Light theme is cool sky paper. Gold means "working or slow on purpose", green means "playing / on", red means failure.
- **Type:** Geist (UI), Geist Mono (numbers, versions, addresses), Pixelify Sans (wordmark, page titles, progress figure; never a label, a button or a name the player typed).
- **Shape:** everything is cut from one 2px pixel, the size the textures are drawn at. No radii anywhere: corners step (twice on panels, once on controls). No blur, no translucent hairlines. Controls come in one height scale, 32/40/48.
- **Buttons:** keycaps: a lit 2px top edge, a thick 4px lower face, a dark 2px outline with its corner pixels missing. Pressing sinks them. Ghost buttons are flat until hovered.
- **Tags:** neutral metadata on `tag-gray`, 24px tall, square; the version in Geist Mono. Green and gold are never spent on metadata: a green chip means live (In use, Playing, Online), a gold one means working or not final (starting, beta).
- **Selected** is one look everywhere a choice is picked from a set (chips, icon cells, list rows, theme cards, the current page): an accent tint with a 2px accent line (`selected`, or `panel-selected` on a panel), never a solid blue fill.
- **Pixel art** is drawn bare at 16, 32, 48 or 64px (whole multiples of the 16px textures), never inside a tinted rounded tile.
- **Decoration lives in moments:** a pixel item drops into each empty list, every loader is a hopping block (the 16px `Spinner` in buttons and status lines, `BlockHop` for regions), a status dot is a square pixel, success and failure notices carry an emerald and a redstone, the Create page drops in the icon you pick, Playing is a live green chip, closing a game says "GG". The canvas carries faint scattered items (sidebar middle and the page's open space, behind the cards), a grass strip at the sidebar's foot, pixel items beside headings and stats.
- **Motion:** exponential ease-out, colour-only hover, no entrance fades on pages, dialogs or popovers (WebKitGTK flickered on them); motion only where something needs noticing (loading, empty, error, playing).
- **Signature:** progress is cut into segments like the game's experience bar and lives where the work is (launch strip, then a green "Playing" chip with Close game), plus an always-present Activity tray in the sidebar.
- **Title bar:** our own, in the theme's colours (sidebar toggle, brand, minimize, maximize, close). The window opens without a system frame; macOS keeps its traffic lights.
- **The instance played last** is a panel beside the grid, tinted 14% toward the accent: "Last played 2 days ago", the icon at 96px in a well, its numbers, and the large Play. It is a shortcut: the same instance always keeps its card in the grid. It is there from the first instance on. Servers that are up, starting or stopping stand on the flat `--color-feature` tone; content on it takes the `on-feature` token scope.
- **Filters are never folded.** Addons shows every filter in a column beside the results, starting with "Add to" (pick an instance: version and loader are answered at once).
- **Sidebar** folds to an icon rail below 1000px or with the toggle in the title bar (remembered); the `rail:` variant styles both.
- **Blue is for going.** Play, Start, Create and the sidebar's New are solid blue. Add, Copy, the toolbar's Add and per-row installs are quiet: `secondary` with a blue glyph; a card itself opens its page.
