# Frontend

## Design system

The UI follows the design system written down in
[Design system](design-system.md): a dark, flat, game-console look with one
grass-green accent, Geist type, hairline-separated surfaces, a sidebar shell,
and loaders that sit where the waiting happens. That page is the styling
source of truth.

How it is built:

- **Tokens**: `frontend/src/theme/tokens.css` registers the palette, the
  radii, the hairline shadows, the fonts and the easing once in
  a Tailwind `@theme` block, backed by runtime CSS variables for the values
  that differ between the light and dark theme. Switching theme only flips
  an attribute on the document root.
- **Atomic layout**: `frontend/src/components/` is split by atomic design
  level, and a level only imports from the levels below it:
  - `atoms/`: single elements (Button, Field, Loader, PixelIcon, icons, Logo,
    CardLink, InstanceIcon, ProjectIcon, SkinView).
  - `molecules/`: small groups of atoms (Dialog, StatusMessage, ErrorMessage,
    SegmentedControl, Tabs, DropZone, Empty, Tags, BackButton, CopyAddress,
    NewTile, IconPicker, LaunchStrip).
  - `organisms/`: sections with their own behaviour (TitleBar, Sidebar, SearchFilters, AccountMenu,
    Activity, PlayButton, ServerButton, SaveSettingsButton, ThemePicker,
    AISettings, and every `*Dialog` built on `Dialog`).
  - `templates/`: page layout with no content of its own (SidePanel's split
    page, Backdrop).
  - Pages are `frontend/src/screens/`.
- **Building blocks**: the atoms and molecules, only for
  things used in more than one place: `Button` (primary, idle, danger,
  ghost), `Field` (Label, Input, Select, Checkbox), `Dialog` (a native
  `<dialog>`: top layer, focus trap and Escape come from the browser;
  + `ConfirmDialog`), `Loader` (`AutoLoader`), `StatusMessage` (inline
  feedback and the toasts alike, with a native `<progress>` bar),
  `SegmentedControl`, `DropZone`. Each owns its class strings; nothing else
  spells out a button or an input. The three surfaces that carry no
  behaviour (`panel` (+ `panel-hover`), `glass`, `well`, `keycap`, `edged` and `tag` (plus a fill:
  `bg-tag-gray`, `bg-green-soft`, `bg-gold-soft`)) are `@utility` classes in
  `theme/tokens.css`, so a card is one `<div className="panel …">`.
- **Organisms, templates and screens** compose the blocks and only write layout classes (flex, grid, gap, width).
  Something used by one page stays in that page as a local function
  (`InstanceCard` in Dashboard, `ResultCard` in Search, `IconChoice` in
  Create Instance) instead of becoming a shared component, and reads the
  app/launch state itself rather than taking it as props. `PlayButton`
  (Dashboard cards, the last-played panel, the instance page) is the one
  shared piece of card behaviour.
- **Hooks and utils**: `hooks/useFileList` is the one implementation of what
  every instance tab does (list, drop/browse, remove, note, error) and
  `utils/instanceContent.ts` the table that tells it which backend calls a
  kind uses; `hooks/useAddAction` is the shared Add-to-instance flow.
  `utils/` holds logic with no React in it: `validation.ts` (`TextRule`, the
  nickname and instance-name rules), `format.ts` (ago via
  `Intl.RelativeTimeFormat`, hours, bytes),
  `errors.ts`, `compat.ts`, `search.ts`.
- **Errors**: the backend's messages are long; the UI shows a 1–3 word
  headline picked by `frontend/src/utils/errors.ts` with the message as detail.
- **Pixel icons**: Minecraft block and item textures (16×16 PNG) in
  `frontend/src/assets/icons/`, loaded by file name (`iconURL`) and drawn
  with `image-rendering: pixelated` so they stay crisp at any size. The
  same files drive the instance icon picker (`ICON_CHOICES`, also in the
  instance's *Edit name and icon* dialog), the stand-in brand mark and the
  faint decorative items floating behind pages (`THEME_DECOR`). Keys from
  the earlier hand-drawn set are aliased so saved instances keep an icon.
- **Fonts** are bundled with the app (`@fontsource/pt-mono`), so the launcher
  looks the same offline.

## Screens

- **Login** (setup, one step): nickname, language and theme (dark, light or
  custom colours, shown live), plus the consent checkbox the first time. It
  appears on first run and again for every added profile (`Add profile` in the
  profiles dialog), so each profile starts the way its player wants. The
  privacy links open the Privacy & Terms dialog. The nickname is
  validated with the same rule Minecraft uses (3–16 letters, digits or
  underscores: `NICKNAME` in `utils/validation.ts`).
- **Dashboard**: a card per instance (icon, name, version, loader, counts of
  packs and worlds, Play and Manage) and a "Last played" panel on the right
  with a big Play button. Mods counts only appear for non-vanilla instances.
- **Create instance**: name, the loader choice (Vanilla, Forge, NeoForge, Fabric, Quilt),
  version from Mojang's list (releases by default, a checkbox reveals
  snapshots and old versions; with a loader picked only the versions it
  supports are offered and a note names the build that will be installed),
  the icon grid, and "Play as soon as it is installed" (on by default:
  after Create, Play starts on the instance page, downloading then opening
  the game).
- **Instance page**: the sticky side card (icon, tags, install state, Play,
  Open folder, Delete with confirmation) and the tabs. The card is
  `components/templates/SidePanel` (shared with a server's page): as tall as the
  page, so it never moves or scrolls with the list. The page's `<main>` does
  not scroll either (`SPLIT_MAIN`): the tab bar stays put and only the
  content under it (`ScrollBody`) scrolls. The details are sized to fit the
  smallest window (944×600 px of page, what 960×640 gives once the title bar
  is taken); below 570 px of height the icon gives way before a scrollbar
  appears. The dashboard's Last played panel works the same way. A vanilla instance shows Resource Packs, Worlds, Screenshots and
  Settings; Mods and Shaders appear only for modded instances. Worlds,
  Resource Packs, Mods and Shaders share the same drop zone pattern (drag a
  file onto the window, or Browse) and a Remove button per item; worlds also
  have Save to Device and ask for confirmation before deleting. The file
  tabs have two views, remembered in `localStorage`: Cards (default:
  the Modrinth icon, title, version and description from `ListContent`;
  hand-added files show their name and "Added by hand") and Compact
  rows. Screenshots open in a preview dialog when clicked. Settings is
  the instance's launch settings: a memory slider (up to the machine's RAM,
  red in the danger zone), Java executable (with a file picker) and extra
  JVM arguments. Every file tab has an "Open folder" link.

**Fixed layout rule.** Panels, side cards, tab bars and the nav keep their
size in any window: one row, never wrapping (`SegmentedControl` gives up
padding, then cuts labels with "…" and a tooltip); tags and status lines are
one line; cards of a grid have the same height. The only things that scroll
are lists of cards (and long forms), inside their own `ScrollBody`, with the
title or tab bar fixed above. Check a screen by screenshotting it at 944×600
(`?screen=…` in `npm run dev`), in both languages.

Every page but the dashboard starts with a Back to … button above its
title (`components/molecules/BackButton`). It sticks under the nav on a strip of
canvas (`sticky top-[70px]`, tucked 2px under the 72px nav so no hairline shows), so it is in reach however far the page
scrolls; it must sit straight inside the page's `<main>` (a sticky element
only sticks within its parent), and its padding is taken back by negative
margins so it adds no height. It is dynamic: the app state keeps the
screens the player came through (`previous`/`back` in `state/`), so Back
from a project's Details returns to Addons with its instance lock intact,
and from there to the instance page. Login and the dashboard are roots:
nothing behind them, and Back never returns to the login screen.

The sidebar has two modes, Play and Develop, each with its own pages
(`utils/modes.ts`). The open mode is not stored in the state: it follows from the
screen, so Back crosses between them by itself. The mode and the last page of each
are kept per profile in `localStorage` (`udeos.place.<nickname>`), read at start and
after changing profile. Develop's pages are loaded when first opened (`lazy` in
`App.tsx`), so Play does not pay for them.

The navigation bar carries Instances, Addons, the account menu (theme,
language, Privacy & Terms) and New Instance. It is `sticky top-0` on the
canvas colour, so the main options stay in view while a page scrolls; the
sticky side panels sit under it (`top-24`), or under the back button on
pages that have one (`top-30`).

- **Mods** (`mods/Mods`, in Develop): a card per mod. The editor (`mods/ModEditor`)
  has the mod's elements on the left and the open one's form on the right
  (`mods/ElementForm`, with its events in `mods/Events`), and saves by itself. A build lives in `state/modBuild.ts`,
  outside the page, so it goes on while the player is elsewhere and Activity shows it.
- **Models** (`models/Models`, in Develop): a card per model. The editor
  (`models/ModelEditor`) has two steps, Build and Paint, over one 3D view
  (`models/Stage`); Paint reuses the texture editor's tools. See
  [3D models](../internals/models.md).
- **GUIs** (`guis/Guis`, in Develop): a card per GUI. The editor (`guis/GuiEditor`) has
  three steps: Edit and Preview over `guis/GuiStage`, and Paint with the texture editor's
  canvas and tools between what is behind the paint and the pieces over it. See
  [GUIs and events](../internals/guis-and-events.md).
- **Texture packs** (`development/Development`, in Develop): a card per texture pack, New texture pack, Open an existing
  pack. A pack opens the editor (`development/PackEditor`): named tools on
  the left (Arrange, Paint; the names fold away), the flat canvas and the 3D model
  (or the game screen) in the middle, and the options on the right, in tabs (Tool,
  Layers, Texture) under those of the selected area. Slots takes the place of the
  tool's options. Sections fold (`development/Fold`), and the options hide with
  their button or F: `QuickBar` then keeps color, size and the selection's actions
  under the canvas. What is folded is remembered (`hooks/useRemembered`). The texture list is a column from 1560 px wide and opens over the canvas
  below that. Each texture is a screen of its own in the history
  (`packEditor` with `texture`), so Back goes through them to the list. See
  [Texture packs](../internals/texture-packs.md).
- **Project details**: two columns. Left, in panels: every Minecraft
  version the project ever published for (the first twelve, "+N more"
  unfolds the rest), its loaders, and the player's instances that can take
  it, each with its own Add (installs straight away through the content
  queue). Right: the project page itself: icon, categories, client/server
  side, license, Source/Issues/Wiki links (opened in the system browser
  through `openExternal`), the gallery with captions, and the full body.
  Modrinth bodies are Markdown with HTML mixed in; `utils/markdown.tsx`
  turns the Markdown into HTML text, parses everything with `DOMParser`
  (an inert document where nothing runs) and rebuilds only whitelisted tags as
  React elements, links and images only with http(s) URLs. No HTML is ever
  handed to the DOM, so a `<script>` or `<iframe>` in a project page cannot
  reach the Wails bindings.

## State and data flow

`state/` holds one app context (profile, instance list, current screen and
the history behind it)
and two hooks it composes: `useLaunchController` owns the *launch state*,
`useContentQueue` the install queue behind the Addons toasts. Each is its
own context so progress ticks re-render only what shows them. The "game closed unexpectedly" dialog offers
"Open logs folder", which opens `.minecraft/logs/` where both the launcher's
and the game's logs live. Screens never call the backend for the
instance list themselves; they call `play`, `saveProfile` or `refreshInstances`
on the context and re-render when it changes. Backend events feed the same
context: progress updates the launch state while it is "preparing", a
"running" game event clears the overlay, an "exited with error" event opens
the error dialog.

The bridge to Go is a typed object whose methods mirror the exported Go
methods one to one. Outside the desktop shell the same object is backed by a
mock, which is what makes browser-only UI work possible.

## Internationalisation

All visible strings live in two dictionaries (English, Spanish) with the same
shape; the Spanish one is type-checked against the English one so a missing
key is a compile error. Placeholders like `{name}` are filled at render time.
The choice is stored in the profile and applied on startup.

## Accessibility and the younger audience

Buttons are large with high-contrast labels, the tab control is a real
`radiogroup`, dialogs close with Escape and trap the click on the backdrop,
keyboard focus is always visible, and every action has a text label next to
its icon. Error messages are written for players, not developers, and the
one technical detail shown (the log path) is only there so an adult can help.
