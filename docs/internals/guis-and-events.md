# GUIs and events: from the editor to the game

`internal/guis` keeps the GUIs; `internal/modmaker/events.go` checks events and writes
their Java. In the frontend, `screens/guis/` is the editor, `screens/mods/Events.tsx` the
event rows, and `utils/gui.ts` and `utils/events.ts` their logic, tested in
`frontend/tests/`.

## The file

`guis/<id>/gui.json` holds everything, written to a temporary file and renamed. Storage
is `internal/library`, shared with [models](models.md).

| Field | What |
|-------|------|
| `w`, `h`, `slots` | Size in the game's pixels, and whether it can have slots |
| `pieces` | The pieces from back to front. `name` is unique in the GUI |
| `look` | The panel and the look of the slots, only for the editor |
| `png`, `layers` | What was painted |
| `background`, `filled` | What the game draws: everything still, and the bars as they are when full |

A texture `Doc` can carry the GUI it belongs to (`Doc.gui`), so pieces and paint share one
undo and one autosave. `render` makes the two pictures; the editor, the cards and the game
all use them. A bar is cut out of `filled` (`barPart` in `utils/gui.ts`, and the same in
`GuiScreen`).

## In a mod

A GUI in a mod is an element that points to one of the library, with its events and
`links`: which stored number each bar and switch shows, when it is not the one of its own
name. A copy of the GUI is kept in the project's `guis/`, as with models.

In the game, one set of classes serves every GUI. The templates are in
`internal/modmaker/project/gui` and `project/event`:

| Class | What |
|-------|------|
| `ModGuis` | A `Gui` for each one: its size, slots, buttons, numbers and events |
| `GuiMenu` | The server's half: slots and their roles, shift-click, buttons, the numbers sent to the screen |
| `GuiScreen` | The player's half: pictures, bars, labels, buttons, tooltips |
| `Memory` | Stored numbers, running bars and the items of each GUI |
| `ModBlockEntity` | Keeps a `Memory` in a block, saves it, and runs its bars, also while nobody looks |
| `Event` | What an event can ask and do, one method per condition and action |

Only blocks that need a memory get a block entity. A large block has one, in its first
part, and every part uses it. Breaking the block drops its items. A GUI opened by an item
has a memory of its own while it is open, and gives its items back when it closes.

Buttons are pressed by number, not by what they do, so a player can only ask for
something the GUI has. What they type in a text box is only used as text.

## Events

An event is `on` (what happens), `if` (all must hold) and `do` (in order). Each becomes
Java in the element's base class, in the game's own method for it:

```java
if (event.holding("ruby_mod:ruby_key")) {
	event.openGui(ModGuis.PRESS);
	event.sound("minecraft:block.anvil.use");
}
```

**Place a block** keeps where the old block pointed (`facing` or `axis`) when the new one can point
there, and nothing else of it.

What comes after a **wait** is put in `event.later` and runs in the same place, even if the
player has gone or the block was broken. It is not saved: closing the world forgets it.

What exists is in two tables that must say the same: `happenings`, `conditions` and
`actions` in `events.go`, and `EVENTS`, `CONDITIONS` and `ACTIONS` in `utils/events.ts`. A
test reads the Go file and compares them. They also say where each works: a timer has no
player, so what needs one is neither offered nor accepted.

To add an action: a row in both tables, its method in `Event.java.txt`, and its texts
(name and sentence) in `en.ts` and `es.ts`. The sample mod runs every one of them.

## Limits

- Hoppers and comparators do not see the items of a GUI.
- Stored numbers are whole and go from -30000 to 30000, what the game sends to a screen.
- Items and mobs have no memory between uses, so they are not offered stored numbers.
- In a mob's event, *the mob* is the `other` of `Event`, and the player is whoever did it, or nobody.
