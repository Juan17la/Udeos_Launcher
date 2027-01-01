# Make a GUI

A GUI is a screen in the game: a chest, a machine, a menu. GUIs, in Develop, is where
you draw one. To use it in the game, open it from a block or an item of a
[mod](mods.md#make-things-happen).

## Start a GUI

1. Press Develop at the top of the sidebar, then GUIs, then New GUI.
2. Choose **With slots** if it holds items (a chest, a machine) or **Without slots** if
   it only has words and buttons (a menu, a book).
3. Start from a chest, a machine, a crafting table, a dialog or an empty one.

## Edit: place the pieces

Press a piece on the left to add it. Click a piece to change it and drag it to move it.

| Piece | What it is for |
|-------|----------------|
| Slots | One place for an item, or a grid of them |
| Player inventory | The player's own items. Without it they cannot move anything |
| Label | Words. `{coins}` in them shows the number called `coins` |
| Button | Does something when pressed |
| Image | A picture that does not move |
| Progress bar | Fills as a number grows: an arrow, a tank, a health bar |
| Text box | Where the player can write |
| On/off switch | Turns a number on (1) and off (0) |
| Tooltip | Words that show when the pointer is over that area |

| To | Do this |
|----|---------|
| Move | Drag it. It snaps to the other pieces and to Minecraft's grid of slots; hold Alt to move freely |
| Move by one | Arrow keys. With Shift, by one slot |
| Resize | Drag the white square at its corner, or type the size |
| Copy | Ctrl+D |
| Delete | Delete |
| Let go of a piece without moving it | Escape, while you drag |
| Undo, redo | Ctrl+Z, Ctrl+Y |

Every piece has a **name**. The player does not see it; your mod finds the piece by it.

Slots have a purpose. **Storage** takes and gives anything, **Input** is what goes into
a machine, **Output** can only be taken from, and **Fuel** takes only what burns in a
furnace. You can also say which items they accept: Minecraft's, or those of
the mods that use the GUI.

Click where there is no piece to change the whole GUI: its size, its panel and how all
its slots look.

## Paint: the background

The same tools as the [texture packs](texture-packs.md). What you paint is behind the
pieces. You can also drop an image on it. Fit, or 0, shows all of it again after zooming.

## Preview

Shows it as the game does, with items its slots accept, at each GUI scale. Point at the buttons and
press the switches to see them change.

Your work saves itself. A mod that uses a GUI gets your changes the next time you build
it.
