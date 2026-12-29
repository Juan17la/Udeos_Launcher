# Texture packs: the editor and the test game

The Development page holds the creator tools. The first is the texture pack
maker. The Go side is `internal/texpack` (storage, the game's textures and
models, versions, the finished pack) and `internal/core/testpack.go` (the test
instance); the editor is `frontend/src/screens/development/`.

## The pack on disk

A pack only stores what the player changed. Everything else is read from the
version's client jar while painting, so opening a pack installs that version's
jar first.

| In `texturepacks/<id>/` | What |
|---|---|
| `project.json` | Name, description, version, starting size, owner, test instance |
| `pack/` | The pack's files, laid out as the game reads them |
| `layers/` | The editor's layers per texture, as `<texture path>.json` |
| `versions/<n>.json` | A saved version: every file and its SHA-1 |
| `objects/<sha1>` | The files of those versions, each kept once |

- `pack.mcmeta` is written when the pack goes to the game or to a `.zip`, from
  the pack format in the jar's `version.json` (jars before 1.14 have none, so
  their formats are a table in `jar.go`). An imported pack keeps the rest of its
  own `pack.mcmeta`. The description is written even when empty: the game
  refuses a pack without it.
- Animated textures keep Minecraft's own `.mcmeta` next to them.
- Writes go to a temporary file first and are then renamed, so a crash never
  leaves half a picture.
- A version is added on Play, Update, Download, by hand, and before a reset or a
  restore. If nothing changed, none is added. Versions are never pruned.

## The editor

`utils/pixels.ts` is the drawing engine: plain functions on a document of layers
(RGBA arrays), with no React or DOM, tested by `npm test`. `usePainter` turns
presses and drags at texture pixels into those functions. The flat canvas and the
3D model both feed it, so every tool works on both. `useTexture` holds the open
picture, its undo steps and the autosave, 0.6 seconds after the last change and
before anything that reads the pack (Play, Update, Download, Versions).

A screen at 16× is 4096×4096, 16.7 million pixels, so nothing that follows the
pointer may touch them all or wait for React:

- What changes while dragging (the picture, the hovered pixel, the brush's trace)
  goes through signals (`hooks/useSignal.ts`). The views listen and draw by hand,
  once per frame. React renders when a stroke ends, or a tool or selection changes.
- Each layer's pixels have a canvas of their own (`utils/picture.ts`) and a stroke
  repaints only the rectangle it touched. An image being moved is drawn by the
  canvas; the exact pixels (`drawFloat`) are worked out once, when it is let go.
- An imported picture keeps up to 2048 pixels on its longest side, more than the
  texture shows. Make it sharper doubles the texture (`resizeDoc`), up to 2048: images still
  on their own (`Float`) are sampled again from those pixels, the rest is repeated.
- Shapes, gradients and sliders restart from the original at every move. On a
  large picture they preview on a smaller copy (`lowRes`), and run at full size on
  release.
- Saving packs the PNGs in a worker (`utils/encodeAway.ts`), and only the layers
  that changed. Where workers do not start, it runs on the page.
- A texture opens at the pack's size up to 1024 pixels on its longest side
  (`START_SIDE`). Change size goes further.

`utils/model3d.ts` draws block and item models on a canvas and answers which
pixel of which texture is under the pointer. The shapes are the game's own model
files, resolved in Go (`models.go`). Shapes the game builds in code (chests,
beds, banners) have no model file, so those textures only have the flat view.

`utils/guiTemplates.ts` is a hand-made table of where the slots, arrows and
titles are on each screen. The game keeps those numbers in its code, so a screen
that is not in the table opens without guides.

`utils/slots.ts` draws the slots in a look on a layer marked `slots`, one per
texture. `raiseSlots` keeps that layer just over the highest picture that fills
the screen, and under small ones like an icon in a slot. A look replaces the
pixels of its slots, so trying several never adds up. The game's own slot is
painted over in the lowest layer with the color of the panel around it, but only
while it is still a flat slot: something painted there is left alone.
The last looks used in a pack are kept in `udeos.slots.<pack>` (`useSlotStyle`),
one for every slot and one per group, and offered on screens that have none.

## The test game

`TestPack` makes a Vanilla instance (its `testPack` field in `instances.json`
names the pack) and copies the pack into its `resourcepacks/`. At launch
`prepareTest` adds the rest. If a step fails, the reason goes to the launcher log
and the game still starts.

1. `options.txt` gets the pack switched on. The first time it also skips the
   welcome screens and keeps the game running while it is in the background.
2. The test world. The first pack of a version builds it with that version's own
   dedicated server, downloaded from Mojang: it generates a flat world, runs one
   command per block and item in the jar, and stops. A name the version does not
   know only fails its own line. The world is kept in
   `cache/testworlds/<version>.zip` and later packs get a copy. The new pack form
   says that creating a pack accepts the Minecraft EULA.
3. `--quickPlaySingleplayer` opens the world, on versions that have it (1.20 on).
4. A small Java agent (`internal/texpack/reload/`, embedded as `reload.jar`)
   watches the file `.udeos-reload` in the game folder. When Update touches it,
   the agent calls the method behind F3+T on the game's own thread.

The agent needs the names of that method. From 26.1 the game is not obfuscated;
from 1.14.4 to 1.21.11 they come from the mappings Mojang publishes, and only the
three names are kept, in `versions/<version>/texture-reload.txt`. Older versions
have no mappings, so the player presses F3+T.

After changing `Reload.java`, run `internal/texpack/reload/build.sh`. Its class
must stay in a package of its own: obfuscated versions keep signed classes in the
unnamed one, and Java refuses to mix them.
