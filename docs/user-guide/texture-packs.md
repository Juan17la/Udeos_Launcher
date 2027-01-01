# Make a texture pack

Develop, at the top of the sidebar, is where you make your own things for
Minecraft; Play takes you back to your instances. The first tool in Develop is the
texture pack maker: repaint items, blocks and the game's screens, and see them in
Minecraft with one click. It works with Minecraft 1.8 and newer.

![The texture pack editor](../assets/screenshots/texture-pack.png)

## Start a pack

1. Press Develop at the top of the sidebar, then New texture pack.
2. Give it a name and choose the Minecraft version it is for.
3. Choose a texture size. 16×16 is Minecraft's own; larger sizes give you more
   pixels to draw with. Screens start at 1024 pixels wide at most. You can change
   the size of each texture later, in its Texture tab.

To keep working on a pack you already have, press Open an existing pack or drop
its `.zip` on the page. Your original file is not changed.

## Choose what to paint

The list has Items, Blocks, Screens and More (mobs, particles, the sky). You
start from Minecraft's own picture, so there is always something to change. Only
the textures you change go into the pack.

Some textures, like grass and leaves, get their colour from the game. The editor
tells you when that happens: paint those in greys.

## Find your way

- **Left**: what you want to do. Arrange is for whole things: add an image,
  change a screen's slots, select, move. Paint has the drawing tools. The small
  arrow at the bottom hides the names.
- **Right**: the options. Tool explains what you picked and has its settings and
  the color; click a title there to fold it. Layers and Texture are about the
  whole picture. When you select an area, what you can do with it is on top.
- **Middle**: the picture, with Undo and Redo above it. The buttons under it
  change how you see it.
- **More room**: press Options, or F, to hide the right side. Your colors and the
  brush size move under the picture, and so does Make transparent when something
  is selected. The launcher's own sidebar is folded while you paint; the button in
  the title bar opens it.
- **Back**: the texture you had open before, then the list, then Texture packs.

## Paint

Items and blocks open flat and in 3D side by side. You can paint on either one
and the other follows. The box above the model shows every block or item that
uses the texture.

| Action | How |
|--------|-----|
| Pencil, eraser | B, E |
| Fill, gradient | G, D |
| Pick a color | I, or right-click on the flat picture |
| Lighten, darken | J, K |
| Line, rectangle, ellipse | L, R, O (hold Shift for straight lines, squares and circles) |
| Straight line with the pencil | Click, then Shift-click |
| Select a box, a free shape, or by color | M, Q, W (Shift adds, Alt removes) |
| Move and resize | V, then drag; arrow keys move one pixel |
| Brush size | [ and ] |
| Swap the two colors | X |
| Copy, cut, paste, select all | Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+A |
| Deselect, invert the selection | Ctrl+D, Ctrl+I |
| Undo, redo | Ctrl+Z, Ctrl+Y |
| Zoom, fit to view | Mouse wheel or + and -, 0 |
| Move the view | Space-drag |
| Turn the 3D model | Drag beside it, or right-drag on it |

Layers let you paint details without touching what is under them.

## Paint a screen

Screens are the crafting table, the chest, the furnace, your inventory and so on.
You paint right on the screen, with a frame around each part and its name: the
crafting grid, the result, your hotbar. In game shows the screen as Minecraft
draws it, with items in the slots and the world behind it.

To change one part, press Slots on the left and choose it, or pick Select and click a slot.
Everything you paint then stays inside it, until you press Deselect.

## Change the slots

1. Press Slots, on the left.
2. Choose which ones: All slots, a group like your hotbar, or click one slot on
   the picture (Shift adds more).
3. Pick a look: Minecraft, Dark, Glass, Outline, Hidden, or Hole, where the game
   shows through.
4. Change its color, opacity and edge until you like it.

Open another screen of the pack and it asks if you want your slots there too:
press Apply and they look the same, with your hotbar or other groups as you made
them. If you said no, Same as my other screens is in Slots. Looks you gave to
single slots stay on their own screen.

Slots have a layer of their own that stays over your photos, so an image that
covers the whole screen no longer hides them. Images you put in a slot stay on
top. You cannot move slots: Minecraft decides where they are, not the pack.

## Make something transparent

1. Select it: a part from Slots, under Other parts (Background is everything around the
   slots), a slot with Select, or any area you drag around.
2. Press Make transparent. For glass, use the Partly transparent slider instead.

Tick With the edge around slots to include their border. The Eraser does the same
by hand, and its How transparent slider sets how much. Both work through all the
layers you can see.

## Use an image

Press Image, drop a file on the canvas, or paste one. PNG, JPG, SVG, WebP,
GIF and BMP work. The image arrives on its own layer: drag it to move it, pull
the corners to resize it, and turn or flip it with the buttons on the right. Select a
slot of a screen first and it fits itself into that slot. If it ends up too small,
press Fit.

If the image looks blocky, press Make it sharper. It gives the whole texture twice
the pixels: the image shows more of its detail and everything else looks the same.
Press it again for more. Do it before Done, which makes the image part of the
layer; until then the image keeps all its detail, also when you close the editor.

## See it in Minecraft

Press Play. The first time for each Minecraft version takes a minute or two,
because the launcher prepares a test world with every block and item in it. The
game opens with your pack already on.

Paint something else, press Update in game, and the open game shows it.

| Minecraft version | What you do |
|-------------------|-------------|
| 1.20 and newer | Nothing: the test world opens by itself |
| 1.14.4 to 1.19.4 | Choose Singleplayer, then "Texture test" |
| 1.8 to 1.14.3 | The same, and press F3+T in the game after each update |

The test world lives in its own instance with the name of your pack, so your
other worlds are not touched.

## Versions

Everything you paint saves itself. Versions lets you go back: one is saved each
time you press Play, Update in game or Download, and you can save one with a name
whenever you like. Going back to a version, or back to Minecraft's own texture,
first saves what you have now.

## Share it

Download puts the finished pack in your Downloads folder as a `.zip`. Give that
file to anyone: it goes in Minecraft's resource packs folder, or on the Resource
Packs tab of an instance in Udeos.
