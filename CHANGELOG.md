# Changelog

All notable changes to Udeos Launcher are documented here. Format loosely
follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [Unreleased]

## [3.6.0-beta] - 2027-01-01

### Added

- Play and Develop: a switch at the top of the sidebar. Play is the launcher you
  know; Develop is for making your own things: mods, models, GUIs and texture packs. The
  launcher now opens where you left it, for each profile.
- Make your own GUIs. GUIs, in Develop, is where you draw the screens of your mod: chests,
  machines and menus, with slots, buttons, bars and a background you paint. See how it
  looks in the game before opening it.
- Make your blocks and items do things. Choose what happens and when, from lists that read
  as a sentence: when right-clicked, if holding a key, open this screen and play a sound.
- Make your own mobs. In Models, start from a body, shape and paint it, and make it move by
  dragging its parts along a timeline. In Mods, choose what it does, what it drops and where
  it appears. It comes with its spawn egg.
- Make swords, pickaxes and other tools, and armor, as good as Minecraft's own or with your
  own numbers.
- Add your own code to a mod. Open it in VS Code, IntelliJ IDEA or another editor, or press
  Write it in code on any event. What you write shows as Custom, and the rest stays in the menus.
- Make your own mods, without code. Mods, in Develop, adds blocks, items and recipes to
  Minecraft 26.3 with Fabric: choose a model, paint an item, lay out a recipe. Press
  Test in Minecraft to try it in a world of its own, and Export for a file to share.
- Choose where a block of your mod points when it is placed: towards you or away, up and
  down like a dispenser, on a wall like a ladder, on any side like an end rod, or lying like
  a log.
- Make ores. A block of your mod can appear in the ground of the Overworld, the Nether or the
  End: choose how many, how big and how deep. It can give more with Fortune, itself with
  Silk Touch, and experience.
- Make the stairs, slab, wall, fence, door, trapdoor, button and pressure plate of any block of
  your mod in one go, with its picture and with recipes.
- Recipes of your mod can take any planks, any log or any of another kind, and what a furnace
  cooks can also be cooked in a blast furnace, a smoker or a campfire.
- In Spanish, Minecraft's items, mobs and effects have their Spanish names in the mod maker, and can
  be found by the name used in Spain, in America or in English.
- Blocks of your mod can fall like sand, be slippery like ice, or have water in them like a fence.
- Make your own 3D models. Models, in Develop, builds blocks and items from cubes:
  start from a chair, a lamp or one of Minecraft's own, drag the cubes into shape and
  paint right on them. A block can be as large as you like, up to 8 blocks on each
  side. Put Minecraft's textures or your own pictures on it with a click. Download gives
  you Minecraft's own files, for 26.3.
- Make your own texture packs. Texture packs, in Develop, has a pixel editor
  for items, blocks and the game's screens, starting from Minecraft's own
  textures and at any size you like. Paint flat or right on the 3D model, use
  layers, shading and mirror painting, or drop in your own images and make them
  as sharp as you want.
- Screens like the crafting table and the chest show what each part is, so you
  know where to paint, and how the result looks in the game. Make a slot, a part
  or the whole background transparent with one button.
- The editor leaves the room to the picture: hide the options with F and keep your
  colors, brush size and Make transparent at hand, or fold the parts you do not use.
- Slots changes how the slots of a screen look: dark, glass, only an
  outline, hidden, or your own color and edge, for all of them or just one. They
  stay visible over a photo that covers the screen, and one press puts the same
  slots on your other screens.
- Press Play to see your pack in Minecraft, in a test world with every block and
  item. Update in game shows your latest changes without closing it (before
  1.14.4 you also press F3+T).
- Your work saves itself, you can go back to earlier versions, open packs you
  already have, and download the finished one to your Downloads folder.
- Find skins takes a player's nickname and shows the skins they wear and wore.
- Find skins looks up each word of a phrase nobody used as a tag ("samurai
  girl"), with the skins that fit most words first, and shows 48 at a time.

### Fixed

- A ticked checkbox is filled to the top, without a dark line.
- Closing a dialog with the keyboard takes you back to the button that opened it, and Escape in
  a question over another dialog closes only the question.
- If an update fails, the launcher always says so, also when you pressed Escape while it was
  being installed.
- The first start is in your computer's language, and a nickname that is not valid says why.
- With no instances yet, the Instances page says what to do first.
- The list of instances shows their full names in every window size.
- The help of the skin editor is no longer cut in Spanish or in a small window.
- Opening the launcher twice shows the window that is already open. Two at once could lose an
  instance made in one of them.
- Closing the launcher saves what you changed just before.
- The window's own buttons work while a dialog is open, instead of closing the dialog.
- The suggested name is selected when you rename an instance, so you can type right away.
- In Spanish, the numbers in Addons are written the Spanish way.
- The faint items in the sidebar stay clear of its buttons, the launcher's own lines in a server's
  console are easier to read, and the buttons over a list of mods stay together.
- In a custom theme, links, icons and the line around what the keyboard is on are easy to see
  with any color.

## [3.5.0-beta] - 2026-12-10

### Added

- Find skins without leaving the launcher. The Skins page has a new tab with
  public skins from laby.net: search by tag, see what is trending or most worn,
  try one on a turning model and wear it. Skins tagged as adult are left out.
- The launcher has its own title bar, in your theme's colours, with minimize,
  maximize and close. It replaces the white system bar some desktops show.
  macOS keeps its own buttons.
- Addons: pick an instance under "Add to" and you only see what works on it,
  with Add installing straight into it. New filters for who needs a mod (only
  you, or only the server), and "Most followed" as a sort order.

### Changed

- New look for every button, card, field, tag and dialog: stepped pixel
  corners, solid edges, and buttons with a thick lower face that sinks when
  pressed. Progress bars are cut into segments like the experience bar.
- Addons filters are always visible beside the results instead of behind a
  Filters button, with every topic shown and grouped (topics, features,
  resolution, how heavy a shader is).
- The instance you played last stays in the grid. The Last played panel is now
  a shortcut to it, not the only place to find it.
- The sidebar toggle moved to the title bar, and New is the last tile in every
  list.

### Fixed

- Server addresses no longer break in the middle of a number.
- The tabs of an instance no longer show a scrollbar under them in Spanish.

## [3.4.1-beta] - 2026-11-13

### Changed

- Play on every instance card, Start on every server card and New instance
  in the sidebar are solid blue again, so they no longer look disabled.
- The Delete area at the bottom of instance Settings has a light red tint.

## [3.4.0-beta] - 2026-11-11

### Changed

- Starting a server shows a real progress bar with about how long is left,
  instead of a bar sliding forever. It measures the download, then uses how
  long this server took to load last time.
- Servers cope with bad connections. Downloads that stall are retried and
  continue where they stopped instead of starting over, and big files no
  longer fail after 10 minutes on a slow line. A Fabric server that started
  once starts again without internet. The internet address comes back after
  1 second when the relay drops, and waits longer between tries during a
  long outage.
- Servers use less: new servers send 8 chunks of view and simulate 6 (was
  10 and 10), and Java gets garbage collection tuned for Minecraft unless you
  set your own flags.
- The whitelist is off on every new server, modpack servers included, so
  friends with the address can join. Turn it on in Players.

- Servers are simpler to host. New servers let friends on any launcher join,
  like a server made with any other launcher (Udeos Launcher only, with
  skins, is still in Settings → Advanced). Server cards show the whole
  address with Copy and where friends paste it, never cut with "…". Settings
  shows the few things most hosts change; who can join, port, seed, view
  distance and the rest are under Advanced. A new server only needs Start.
- New license: Udeos Launcher is now under the MIT License instead of the
  PolyForm Noncommercial License 1.0.0. Anyone can use, change, share and sell
  it, as long as the copyright and license notice stay with it.
- Buttons, tags and loaders look like part of the launcher now. Buttons are
  flat with a darker bottom edge, like a block, and they press in when
  clicked. Every loading mark is the hopping grass block, so the spinning
  ring is gone. Version and loader tags are neutral grey, so green and gold
  only show when something is live or working.
- Fewer blue buttons: on each screen only the main action is solid blue.
  Card buttons, Add, Copy and New are quiet with a blue icon. A picked chip,
  icon, row, theme or page is marked by a blue edge instead of a solid fill.
- Pixel items stand on their own at whole sizes (no tinted boxes around them).
  Notices show an emerald when something worked and redstone when it failed.
- Fixed: on a card that is launching, the progress bar now runs along the
  bottom edge, so the step name and Cancel fit again.
- Small buttons such as Stop and Close are easier to hit. Focus is easier to
  see on live server cards, and the gold progress text is easier to read in
  the light theme.

## [3.3.0-beta] - 2026-11-01

### New

- **Playing means playing:** after Play, the card shows "Opening…" with a
  spinner until the game window is actually on screen; "Playing", the play
  time and the "Have fun" note start only then.
- **Crash details:** when the game crashes, or closes before its window opens,
  the dialog says what most likely happened (out of memory, wrong Java
  version, a mod problem, graphics drivers), what to do about it, and the
  lines from the game that show it, with Copy, the crash report or logs, and
  Try again.
- **Activity shows what is installing:** each download has the mod's,
  modpack's or instance's icon, where it is going, how many files are done
  and the file being downloaded.
- **Modpacks on the way:** a modpack being turned into an instance shows as a
  grayed card with its progress in the library until it is ready.

### Changes

- Activity lists only downloads and installs; running games and servers stay
  on their own cards.

## [3.2.0-beta] - 2026-10-28

### New

- **Add menu:** on the Mods, Resource packs, Shaders and Datapacks tabs, Add
  opens a menu with Search in Addons or From my computer; the separate Browse
  files button is gone.

### Fixes

- Linux: the webview stays in GPU compositing mode, so the window stops
  flickering when dialogs open or pages load.
- Dialogs, popovers, loaders and skeletons appear at once instead of fading
  in, so they no longer flash the first time they open.
- Addons: skeleton cards from the first frame, the old grid stays while a new
  search runs, and cards no longer flip from Add to Added.

## [3.1.0-beta] - 2026-10-20

### New

- **Last played panel:** the instance you played last has its own full-height
  panel on the right of the library, with when you played, play time, what is
  in it, Play, Manage and Folder.
- **Collapsible sidebar:** it folds into a bar of icons and remembers it.
- **Live servers stand out:** servers that are running, starting or stopping
  get the accent tone, with a green online dot.

### Changes

- The dark theme is a deep night blue instead of near black.
- More faint Minecraft items across every page, a bit bigger.
- The library shows three columns of cards on a full screen and keeps two
  until the window is really narrow; tags wrap instead of being cut off.
- Less space around the library and the last played panel.

### Fixes

- Switching profiles changes the page once, instead of showing the new name
  over the old instances first.
- Opening a mod's details no longer blinks a loading message, and Install no
  longer shows as blue for a moment before turning into Installed.

## [3.0.0-beta] - 2026-10-19

### New

- **New look:** night-sky dark blue theme (and a matching light one), rounder
  corners, Minecraft items beside titles, stats and empty states.
- **Sidebar:** the pages live in a left bar with the page's New button on top
  and Activity and the profile at the bottom.
- **Library sorted by last played;** the first card is two rows tall with last
  played, play time and what is in the instance. The big top panel is gone.
- **Play in place:** the launch progress shows on the button; while the game
  runs it reads "Playing · N min" with Close game (asks first), and closing the
  game shows a short "GG" note.
- **Activity** lists downloads, installs, open games and running servers.
- **Undo** after removing a mod, resource pack or shader.
- **Addons:** one Filters button for version, loader, sort and topics; topics
  translated; whole cards open Details.
- **Long mod lists** start as rows, with a filter box.
- **Create Instance** shows a live preview of the icon and name.

### Changes

- Delete moved to the bottom of Settings for instances and servers.
- Memory shown in GB; play time shows "0 h" instead of "0.0 h".
- Server address never breaks mid-word and always shows its port.
- Instance tabs are grouped; Datapacks shows once the instance has a world.
- Blue buttons are darker so white text passes contrast checks.
- New license: Udeos Launcher now uses the PolyForm Noncommercial License
  1.0.0 instead of MIT. You can still use, study, change and share it for free
  for anything noncommercial; selling it or using it to make money is reserved
  to the author.
- New documentation: a user guide for players (getting started, instances,
  addons, Ask AI, servers, skins, troubleshooting) and reorganised technical
  pages, including how the launcher connects to Mojang, the mod loaders and
  Modrinth. The README now shows what the launcher can do, with screenshots.
- Some texts in the app read more naturally (no long dashes).

## [2.1.0-beta] - 2026-10-06

### Fixes

- **Ask AI no longer leaves a blank window.** When the AI could not write its
  answer (busy, rate limit) the picks came back without follow-ups and the page
  crashed; it now shows the picks. Any page that fails to draw shows the error
  instead of a blank window, and Back still works.

### Changes

- **Delete is next to Edit.** Instances and servers have Edit, Folder and Delete
  right under Play (Delete still asks first).
- **Skin editor built around the 3D model.** The model fills the page and you
  paint straight on it: the wheel zooms toward the pointer, right-drag turns,
  Shift- or middle-drag moves, a pixel grid shows when zoomed in, and the
  texel under the pointer is outlined. Hide parts (head, arms, legs…) to reach
  what is behind them. Strokes no longer skip pixels on quick moves. Colour
  palette with Minecraft's dye colours and skin tones; the flat skin moved to
  the side panel. Keys: + / − zoom, 0 resets the view.

## [2.0.0-beta] - 2026-10-02

### Changes

- **First start in steps.** The welcome screen asks one thing at a time:
  name, language, then theme (and the privacy agreement). Back and Next move
  between steps; the typed name survives a language change.
- **Clearer theme picker.** Dark, Light and Custom are a list with a short
  explanation each. Custom shows a light/dark switch and a round colour
  picker.
- The release title on GitHub is now only the version (`2.0.0-Beta`).

## [1.3.1-beta] - 2026-10-01

### Fixes

- **Windows: dropping files works.** Dropped files were never handed to the
  launcher on Windows (no drop zone reacted). Fixed for the Mods, Worlds,
  Skins and other drop zones.
- **Tight windows:** the instance and server tab bars stay on one row, side
  panels and cards keep their size, and only the cards scroll, with the
  panels and tab bars fixed. The skin editor fits the window too.

## [1.3.0-beta] - 2026-09-30

Includes everything meant for 1.2.1-beta, which was never published.

### Fixes

- **Windows: Minecraft 1.12 and older (1.8.9...) start again.** The bundled
  Java 8 crashed while reading the network adapters; those launches now use
  IPv4 only.
- **Windows: Update works.** The installer is started so Windows can ask for
  permission.
- **Servers:** a new server shows up at once; a starting server can be stopped.

### Added

- Themes: Dark (diamond blue), Light and Custom colours, saved per profile.
- Ask AI as a full page that advises with reasons.
- One-screen "Create & play" for instances and servers; Activity button in the nav.
- Servers from Modrinth modpacks; `.udeos` join file for friends.
- Datapacks, installed into a chosen world.
- Smoother scrolling and a steadier header.

## [1.2.1-beta] - 2026-09-29

A fix for updating from inside the launcher on Windows.

### Fixes

- **Windows: Update works again.** It found the new version but stopped with
  "The requested operation requires elevation". The installer is now started
  so Windows can ask for permission. Launchers older than 1.2.1-beta still
  have the bug: download this installer by hand once.

## [1.2.0-beta] - 2026-09-29

The fourth beta: each profile keeps its own skins, language and theme, new
instances can start playing right away, and old versions open on Windows
again. Optimization is still pending.

### Instances

- **Play as soon as it is installed** (on by default in New Instance):
  creating an instance starts Play right away, so the game downloads and
  then opens without another click. Untick it to only create the instance.

### Profiles

- **Each profile has its own skins, language and theme**, like it already
  had its own instances. Switching profile puts its skin library, language
  and theme back; a new profile starts with no skins and the current
  language and theme. Removing a profile moves its skins to the one that
  stays. Skins saved before this go to the profile wearing them, the rest to
  the active profile.
- **Skins**: the whole window is the drop zone while Skins is open (an
  overlay shows while a file is over it).

### Fixes

- **Windows: old versions (1.12 and older, e.g. 1.8.9) open again.** The
  game started but its window stayed hidden; the launcher now hides only the
  console, never the game window.
- A file dropped outside a drop zone is ignored: it no longer opens in
  place of the launcher, and an instance tab only takes files dropped on
  its drop zone.
- The project detail page's sidebar (versions, loaders, your instances)
  scrolls on its own, so a long instance list no longer scrolls the page.

## [1.1.0-beta] - 2026-09-28

The third beta. Everything from 1.0.0-beta, plus an AI helper for finding
addons, updates from inside the launcher and a round of visual polish.
Optimization is still pending (see the end of this section).

### Addons

- **Ask AI**: describe what you want ("performance mods for fabric
  1.20.1", "a skyblock modpack", "medieval textures") and the chat answers
  with its top picks from Modrinth. Each pick shows its name and icon, a
  short reason why it fits, and its own **Add** and **Details** buttons.
  Follow-ups refine the search ("only forge", "newer ones"). **See all N
  results** puts the search on the page, Modrinth categories included
  (shown as removable tags), and scrolls down to the cards.
- Works right away through Groq, free and with nothing to download. You
  can use your own Groq, Claude, OpenAI, Gemini or Grok API key instead,
  and pick a model from a list that marks which ones a free plan covers.
  The key stays on your computer. Projects, versions and compatibility
  still come from Modrinth, and an instance's version/loader stay locked.
- Also on an instance's Mods, Resource Packs and Shaders tabs, next to
  **Search in Addons**.

### Updates

- **Updates from inside the launcher**: on start the launcher checks
  GitHub for a newer release and asks. **Update** downloads the right file
  for your system and installs it (Windows runs the installer, macOS opens
  the .dmg, Linux installs the .deb/.rpm or swaps the portable binary and
  restarts); **Later** asks again next start. No more re-downloading from
  GitHub by hand.

### Slow first starts say so

- Play on a version that is not installed yet shows a gold **First
  install** note (with an hourglass) and a gold progress bar in the loading
  window and its notification: the first launch downloads the whole game.
  Forge/NeoForge's setup step gets the same note. Neither is frozen.
- A server's first start shows a notification (with a spinner) while it
  downloads its files and builds the world.

### Look and feel

- Search results and your instances rise in smoothly when they appear,
  and a search shows placeholder cards while it loads.
- Text fields and dropdowns always have a border: lighter at rest, deeper
  on hover, full colour with a soft glow when you click into them. The
  Addons search and the AI chat have a small icon in front.
- **Add** checks which instances fit with a small, quiet loader and
  placeholder rows instead of a big loading box; a card being added shows
  a small spinner.

### Pending

- **Optimization.** Not done yet in this beta: some screens can feel slow
  and the launcher can use more memory and CPU than it should. This is the
  next thing we work on.

## [1.0.0-beta] - 2026-09-25

The second beta. Everything from 0.10.0-beta, plus skins, servers,
profiles with their own instances and many fixes. Grouped by area below.

### Instances

- **Game loading window**: Play opens a window with the instance's block
  hopping, a striped progress bar, the version and the percentage. **Hide**
  shrinks it to a notification; **Cancel** stops the download quietly.
- **Instance page**: a side panel with name, tags, a 2×2 grid (mods, packs,
  worlds, play time), then Play, Edit + Folder and Delete. In small windows
  the details scroll inside the panel and the buttons stay visible.
- Whole instance cards are clickable. An instance reopens on the tab you
  left, and every page remembers its scroll when you come back.
- The **Back to …** button stays under the top bar while a page scrolls,
  and pages no longer scroll just because of it.

### Profiles

- **Each profile has its own instances** (and servers). Account menu →
  Switch profile lists every profile with its instance count: switch, add a
  new one (starts empty) or remove one. Its instances move to the profile
  that stays, so nothing is deleted. Instances from before this version go
  to the profile that is active the first time the launcher opens.
- A profile's avatar is the face of the skin it wears.

### Servers

- **New Servers page**: host a Minecraft world on this computer (Vanilla,
  Fabric, Forge or NeoForge; accept the EULA when creating). Each server has
  a name, a block icon for the multiplayer list, Start/Stop, a live console
  with one-click commands, and a Players tab (kick, admin, ban; whitelist,
  admins and bans lists). It also has world backups (made while running,
  restored after an automatic backup of the current world), mods from
  Addons and plain-language settings.
- **Play with friends anywhere**: servers are open to the internet by
  default through a free relay (bore.pub), so it works even without UPnP or
  behind a shared connection (CGNAT). Each server gets a named address such
  as `udeoslauncher.friends-smp.<ip>.nip.io:41234`. It is shown even while
  the server is stopped and stays the same across restarts. The Router mode
  (UPnP, less lag) and your own bore relay are options too. Same-Wi-Fi
  friends get a local address.
- **Who can join**: "Udeos players" (the default for new servers; skins
  show, other launchers cannot join), "Anyone" (any launcher, no skins) or
  "Microsoft accounts".
- **Safety checks**: a warning before a third server starts at once. Closing
  the launcher with servers running asks first, then saves and stops them.
  A running server can be deleted (it is saved and stopped first). Changing
  settings of a running server warns that it will stop. Ports another
  server uses and out-of-range values are refused. "Stopping…" shows while
  a server saves.
- **Servers always find a port**: a server left running from before is
  saved and stopped. If another program has the port, the server moves to
  the next free one and remembers it. A server whose console stops
  answering is killed when you press Stop.

### Skins

- **New Skins page** that fits the window: the skin you wear on a big 3D
  model you can turn, and a library of every skin you saved. Click a card
  to wear it; edit and delete are on hover.
- **Add downloaded skins**: drop a `.png` on the page (or browse). The
  launcher guesses Classic (4-pixel arms) or Slim (3-pixel arms), shows a
  preview while you choose, and upgrades old 64×32 skins.
- **Skin editor**: paint on the flat skin or right on the 3D model. It has
  pencil, eraser, fill, color picker (right-click too), undo/redo, recent
  colors and the second layer (hats, jackets, sleeves). Unsaved work is kept
  if you leave the page.
- The skin is used in **every instance of the profile** from the next Play,
  in singleplayer and on the servers you host. Until you pick one, you wear
  Steve. Public servers may show a default skin.

### Addons

- **Page numbers**: first/last/nearby pages, a "go to page" box and a
  "1–30 of N" count. The search box has a clear button.
- Addons cards and installed-mod cards open the project's Details page.
  Back from Details restores the search, filters, page and scroll.
- **One tag style everywhere**:
  - Minecraft versions in green ("1.20.1–1.21.1").
  - Loaders in gold with their proper names, at most two plus "+N".
  - Downloads in gray with a short number (42M; the exact count on hover).
- Download notifications show just the name and a percentage. **Cancel** on
  a download stops it (a waiting one just leaves the queue). A modpack
  cancelled mid-way leaves no half-made instance.

### Themes and languages

- **Two themes**: Pastel Overworld (light, the default) and Pastel End
  (dark), switched from the account menu.
- **Two languages**: English and Spanish, switched from the account menu.
- Gentle page transitions (a short fade and rise; only the fade with reduced
  motion), and one font everywhere.

### Device requirements

- **Windows** 10 or 11 (64-bit). **macOS** 10.13 or newer (Intel or Apple
  Silicon). **Linux** x86_64 with GTK 3 and WebKitGTK 4.1 (Debian/Ubuntu
  22.04 or newer, Fedora).
- **Memory**: 4 GB of RAM at least (the game gets 2 GB by default). 8 GB or
  more is recommended for modpacks or hosting a server while playing.
- **Disk**: about 1 GB for the first Minecraft version, plus your worlds and
  mods.
- **Internet** for the first Play of each version (the game and the right
  Java are downloaded then), for Addons and for friends reaching your
  servers. No Java install and no Microsoft account needed.

### Fixed

- Profiles modal: row shadows and the keyboard focus ring.
- A white flash on quick hover over instance cards and buttons.
- Progress bars no longer lag behind the percentage.
- Relayed players were disconnected about 10 seconds after joining.

### Known limitations

- Servers that require a Microsoft account will not let Udeos players in.
- The installers are not code-signed yet (Windows and macOS warn once).

## [0.10.0-beta] - 2026-09-18

First public release. Installers for Windows, macOS and Linux are on the
[Releases page](https://github.com/Juan17la/Udeos_Launcher/releases); notes
for players in [docs/releases/0.10.0-beta.md](docs/releases/0.10.0-beta.md).

### Added

- **No Microsoft account needed**: pick a nickname and play offline against
  Mojang's public CDN.
- **Instances** with their own Worlds, Screenshots and Resource Packs tabs;
  vanilla installs come straight from Mojang's version manifest.
- **Mod loaders**: Fabric and Forge instances, installed automatically on
  first Play (no separate installer to run), with writable Mods and Shaders
  tabs.
- **Content search** (Modrinth): browse mods, resource packs, shaders and
  modpacks, filtered by game version and loader, with results cached for
  offline use.
- **Add to instance**: install a search result directly into a compatible
  instance, with dependency resolution and incompatibility checks before
  anything downloads; a full project details page with every published
  version.
- **Automatic Java runtime**: the matching Mojang JRE is downloaded on first
  play; nothing to install by hand.
- Installers for Windows (NSIS + portable `.zip`), macOS (universal `.dmg`,
  Intel and Apple Silicon) and Linux (`.deb`, `.rpm`, portable `.tar.gz`),
  built and published automatically by GitHub Actions.
- **NeoForge** instances, installed like Forge on first Play. Most 1.21+ mods
  (Create, JEI, …) only publish NeoForge builds, which a Forge instance could
  not install; the refusal now also names the loaders the mod does ship for
  that version.
- **Launch settings** per instance (Settings tab): memory, Java executable,
  extra JVM arguments.
- **Cards / Compact** views on the Mods, Resource Packs and Shaders tabs;
  cards show the Modrinth icon, version and description of what was added
  from Addons.
- **Back to …** above every page title (except the dashboard), returning to
  the exact screen the player came from.
- **Quilt** instances; Quilt runs Fabric mods, so its search and installs
  take both.
- **Project details** in two columns: versions, loaders and the instances
  that can take the project (each with its own Add) on the left; the
  project page (categories, client/server side, license, links, gallery
  and the full description) on the right.
- **Memory slider** in the instance settings, capped at the machine's RAM
  and red in the danger zone (below 1 GB, or leaving less than 2 GB).
- The top bar stays in view while a page scrolls.
- **Modpacks**: a modpack's Add offers a new instance built from it (its
  loader and version come from the pack; configs and mods included, more
  mods can be added on top) or pours its mods into a compatible instance
  you already have. From an instance's page, the Modpacks tab shows only
  packs for its version and loader.
  An instance made from a modpack wears the pack's icon.
- **Profiles**: keep several nicknames and switch between them from the
  account menu (add, remove; the active one cannot be removed).
- **Edit name and icon** on the instance page.
- Instance icons and background decorations are now real Minecraft
  block/item textures (`frontend/src/assets/icons/`), a curated set of ~120.
- Art slots (`frontend/src/assets/`) for the logo and background
  decorations, falling back to the pixel icons until real assets land.

### Changed

- **Themes**: Pastel Overworld (light, now the default: birch cream canvas,
  mint primary, sky-blue secondary) and Pastel End (dark: obsidian canvas,
  ender-lavender primary, magenta glow behind the floating items).
- **Logo**: an ender pearl with a mace across it, the same in both themes.
- Projects without an icon show the stone block instead of an empty square.
- The active profile can be removed too (the next saved one takes over).

- Settings hints are shorter, larger and set apart from their inputs; *Use
  default* is a proper button.
- The Worlds tab no longer offers *Search in Addons* (Modrinth has no worlds).

### Fixed

- Mods, resource packs and shaders added before the launcher recorded icons
  now get their Modrinth icon and description (filled in once, then saved).
- Screenshot thumbnails were blank under `wails dev`.
- A long instance name no longer pushes the instance page's tabs off screen.

- Side panels (instance page, dashboard's Last played) no longer grow with
  the list next to them.
- The checked checkbox and the selected icon no longer fade into a gradient.

### Known limitations

- Builds are not code-signed: Windows SmartScreen and macOS Gatekeeper will
  warn on first launch (see the Download section in [README.md](README.md)
  for how to proceed).
- No skin page yet.
