# Make a 3D model

Models, in Develop, is where you build blocks, items and mobs out of cubes, paint
them and make them move. You do not need Blender or any code. Models are made for Minecraft 26.3.

## Start a model

1. Press Develop at the top of the sidebar, then Models, then New model.
2. Give it a name and choose Block, Item or [Mob](#mobs).
3. Start from a shape (cube, slab, chair, table, lamp or empty) or from one of
   Minecraft's own models. The first time, those take a moment to download.
4. Texture detail is how many pixels fit on one side of a block. 16 is
   Minecraft's own. It cannot be changed later.

Already have a Minecraft model? Press Open a model file, or drop its `.json` on the
page. Pictures next to it, or in its resource pack, come along. Your file is not
changed.

## Build

Click a cube to pick it, or pick it in the list. Ctrl-click picks several.

| To | Do this |
|----|---------|
| Move | Press Move (V) and drag an arrow, or the ball in the middle to move freely. The arrow keys follow what you see (Shift with up and down lifts and lowers) |
| Resize | Press Resize (S) and drag a square on the side you want to push or pull |
| Turn | Press Turn (R) and drag a ring, or the ball in the middle to turn any way |
| Be exact | Type the numbers on the right. 16 is one block |
| Copy | Duplicate, or Ctrl+C and Ctrl+V. You can paste into another model |
| Flip | Mirror swaps left and right |
| Keep parts together | Pick several cubes and press Group. They move and turn as one |
| Pick a whole group | Click its folder in the list. Ctrl-click adds its cubes to the ones you picked |

Hold Shift while dragging for smaller steps. The change shows beside the pointer, and Esc
while dragging puts it back. The eye hides a cube while you work, it
is still part of the model. The lock keeps it from changing by accident.

To look around:

| To | Do this |
|----|---------|
| Turn the view | Drag beside the model, or the ball in the corner |
| Look straight at a side | Click an end of the ball in the corner, again for the opposite side. Or press 1 (front), 3 (side) or 7 (top) |
| Go to what is picked | Press F. The view then turns around it |
| Zoom | Turn the wheel over the spot you want closer |
| Go back to the start | Press 0 |

**Sides** says what each side of the picked cube shows: your paint, a Minecraft
texture, or nothing.

A cube stops one block outside the model: Minecraft cannot show it further away.

## Paint

Paint has the same tools as the [texture packs](texture-packs.md). Paint on the model
or on the flat picture beside it. The flat picture arranges itself, and your paint
stays where it is when you change the cubes. Only the parts of it that have color at the start
are on the model: paint beside them does not show. **Mirror**, in More options, mirrors inside the
side you paint on.

**Texture** (T) puts a finished texture on the model, such as Minecraft's oak planks:

1. Choose one of Minecraft's, or press Use a picture of yours. You can also drop a picture on
   the model.
2. Click a side to put it there. Shift-click covers the whole cube, and Cover the whole model
   does them all.
3. *As in the game* keeps its size and repeats it. *Fill the side* stretches the whole picture
   over each side.

**Cubes** (C) fills the cubes you choose:

1. Click a cube on the model or in the list. Shift-click picks several. Cubes you had picked in
   Build are still picked.
2. Under Sides, leave All, or press the ones you want, such as Top and Bottom.
3. Press Fill with a texture and choose one of Minecraft's or a picture of yours. The button
   below it uses the same one again on other cubes.

A texture becomes your paint, so you can draw over it. It replaces what was on the side: to put a
picture with see-through parts over your paint, add a layer first. A picture with more pixels
than the model's texture detail loses some, so choose 32 or more in New model for a sharper pack.

**Glass**: *Opacity* mixes your color with the paint that is there, so it does not let you see
through. Paint the color first. Then choose the Eraser, set **How transparent** to about 60% and go
over it.

## Large blocks

In Build, under Model, set the size in spaces, for example 3 × 1 × 1 for a bench. Each
space gets a box, and the blue one is where the block is placed. Build across them as
if they were one.

Solid shape is what players bump into: the cubes, the whole space, or nothing.

## Mobs

Choose Mob in New model, and a body: two legs, four legs, flying, fish or empty. Its parts
are already grouped, with the point each one turns around, and it has a first animation.
The mob looks north, where the **N** is.

Shape and paint it like any other model. Only groups can move, so put new cubes in one: pick the
new cube, Ctrl-click a cube of the group and press **Group**. The group keeps its name, the point
it turns around and its animations.

To move a cube to another group, pick it, Ctrl-click a cube of the other group and press **Group**.
When both groups move and keep other cubes, the editor asks which one they go to. Two whole groups
that move cannot become one, because each has its own movement. Ungroup takes a group's movement away:
a notice says what stopped, and its Undo brings it back.

**Turns to what it looks at**, on a group, is for heads: the mob follows players with it.

**Animate** makes it move:

1. Choose an animation, or add one. The buttons say when a mod plays each by itself: *idle* all
   the time, *walk* when walking, *attack* when it hits, *hurt* when it is hurt and *death* when it
   dies. **Another** is for one that an event of your mod plays.
2. Go to a moment on the line at the bottom.
3. Click a part and drag it, or type the numbers. A yellow mark shows that the part has a pose
   there. The game fills in the rest.
4. Press Play, or Space.

Drag a mark to another moment, or move it with the arrow keys; it stops beside another mark. Press
Del to remove it. *Over and over* starts again at the
end: give the first and last moment the same pose. *Smooth* speeds up and slows down between
poses.

Download gives you a mob's Java code for Fabric and its picture. To see it in the game, add it
to a [mod](mods.md#mobs).

## Use it

Your work saves itself. Download puts a `.zip` with Minecraft's own files in your
Downloads folder: one `.json` per space and the `.png`, for people who make resource
packs. To put a model in the game as a block or item of its own, make a
[mod](mods.md).
