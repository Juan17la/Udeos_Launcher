# 3D models: the file, the texture and large blocks

Models are made for Minecraft 26.3 (`models.Version`). The Go side is
`internal/models` (storage, the game's files, importing) and the jar's models in
`internal/texpack/models.go`. The editor is `frontend/src/screens/models/`; all the
geometry is plain functions in `frontend/src/utils/model.ts`, tested in
`frontend/tests/model.test.ts`.

## One file

`models/<id>/model.json` holds everything, written to a temporary file and renamed:

| Field | What |
|-------|------|
| `shape` | The editor's own: size in spaces, solid shape, cubes and groups |
| `png`, `layers` | The texture, and its layers as the texture editor keeps them |
| `baked` | The same model as the game takes it, worked out on every save |

Shape and texture are together because a side's place on the texture is in the shape:
one without the other would show the paint in the wrong places. `baked` is there so
Go can write the files without the editor, which a mod's build will need.

## One undo

A texture `Doc` can carry the model it belongs to (`Doc.model`). Every change to the
cubes makes a new `Doc`, so the texture editor's undo, autosave and live drawing
(`useTexture`) work for cubes and paint alike. `useTexture` takes where to read and
save as a parameter (`TextureHome`).

## The texture lays itself out

Every cube has an unfolded box on the texture (`regionOf`). When a cube is added,
removed or gets another size, `rebuild` packs all boxes again, tallest first, into the
smallest square power of two that fits, up to 4096, and copies the paint of every side
to its new place on every layer. A side that grew repeats its last pixels. Moving and
turning change nothing on the texture.

## Turning

A cube turns around its pivot, then its group turns around its own. The game knows
only one turn per box, around one point, but by any angles on all three axes since
26.x. Two turns in a row are always one turn plus a move, so `placed` works out where
the cube's centre ends up and the combined angles. The file then has a straight box
around that centre, turned around it.

## Large blocks

The game accepts boxes from -16 to 32, so a model larger than a block is one file per
space (`bake`):

- A straight cube is cut where spaces meet. A turned one is cut along itself into
  pieces of at most 16, and each piece goes to the space its centre is in.
- The cut itself gets no side, and every piece keeps its part of the picture, so no
  seam shows. A test draws the pieces and the whole and compares them.
- `solid` is the straight box around each cube, cut to each space. The game's shapes
  cannot be turned, so a turned cube is a little more solid than it looks.

## The game's textures

A side can show one of the game's textures. It is stored as a path and never copied:
in the finished files it is a reference such as `minecraft:block/stone`. Pictures that
come with an imported file become the model's own paint instead.

In Paint, **Texture** copies instead (`cover`): the picture is drawn on the sides' places on the
active layer, and those sides show the model's own texture again. While a texture is in hand
`ModelEditor` gives both canvases a painter whose `down` covers the side under the pixel
(`sideOn`), so the flat picture and the model work the same. **Cubes** picks with the same
`Picked` as Build, on a `Stage` without handles (`tool` is null), and fills with `cover` too.

## Mobs

`utils/mob.ts` has the bodies, the animations and `bakeMob`; `internal/models/mob.go` checks
the result and writes the Java, for downloads and for mods alike.

The game has no file for a mob, only code, with its own directions: x and y point the other
way, the ground is at y 24 and the middle at 0. In the editor a mob stands on the middle of
its space and looks north. Its texture has the game's own layout (**box UV**), which is ours
seen from the north, with the top and bottom the other way round (`regionOf`). That layout
needs whole sizes, so a mob's cubes have no others.

- Every group is a **bone**, straight under the root. A cube with a turn of its own is a bone
  inside it, since the game only turns whole bones. Cubes in no group do not move.
- `group` in `utils/model.ts` never drops a movement: loose cubes join the group they are picked
  with, cubes taken out of a moving group keep its keys, and two moving groups are refused.
- An animation keeps, for each group, how much it is moved, turned and resized at some
  moments. `posed` gives the model as it stands at a moment, which is a model like any other,
  so the view, the picking and the handles need nothing else. Dragging a part in Animate goes
  the other way: `takePose` turns the new pose into keys.
- `valueAt` works a moment out exactly like the game, straight or smooth.

`frontend/tests/mob.test.ts` writes a mob with everything in it, and where each of its corners
is at ten moments, to `internal/modmaker/testdata/mob.json`. The sample mod builds that mob,
and a Go test compares the corners with those of the game's own model classes. After a change
in `mob.ts` or `model.ts`, write it anew with `UPDATE=1 npm test` and run the Go tests.

## The handles

`Stage` draws them over the picture and keeps where they are on the screen (`Handle`).

- The rings of Turn are the axes of the three angles one after another (`gimbal`), not the
  cube's own. So a ring changes exactly one of the numbers, and a mob's poses never jump.
- A ring seen from its edge is a line, where an angle cannot be read: there the drag along the
  line counts.
- The ball of Turn is `roll`. A turn can be written with two sets of angles; it takes the one
  nearer to the last. The ball of Move goes across the two axes that face the eye most.

## The 3D view

`utils/model3d.ts` draws it without WebGL. While something moves and a drawing takes
more than 12 ms, `Stage` draws at half the size and sharpens it at the end. 200 small
cubes were drawn 45 times a second on a laptop, and 29 with Chrome's processor slowed
down four times.
