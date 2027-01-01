# Develop mode: backlog

What is known to be missing or wrong in Develop mode, the most needed first. Each improvement
cycle takes from here and writes here. Bigger plans are in the [plan](README.md).

## Bugs

Being fixed in cycle 2:

- A light that redstone turns on with *Place a block* stays on with a torch, a repeater or a pressure plate.
- A machine that changes its look with *Place a block* loses its items and numbers.
- An ore with *Every … seconds* never starts.
- Changing a GUI moves what machines already have stored into other slots.
- Renaming a bar or a slot of a GUI breaks the events that use it.
- *Another item* gives more with Fortune on blocks that are not ores.
- A lava bucket used as fuel is lost with its bucket.
- Painting over one of Minecraft's pictures loses it, mirror painting on a model paints other parts, and one keyframe can erase another.
- Grouping: *Ungroup one of them first* and Ctrl-click on a folder both lose an animation.

Not yet:

- *Place a block* probably places half of Minecraft's own doors and beds (from reading the code).
- GUIs named `x` and `x_filled` would overwrite each other's picture (from reading the code).
- Deleting an item that a GUI's slots accept does not warn that the GUI uses it.
- A GUI shared by several mods: a slot limited to one mod's item takes nothing in the others, and nothing says so.
- *Write it in code* on an empty event says the event was removed.
- The preview of a GUI shows items in slots that do not take them, and the delete dialog lists an item and its recipe by the same name.
- Blocks with a hand-changed copy of a shared class that was kept (`LargeBlock`, `EventBlock`) may not build after an update of the launcher.

## UI

- After exporting, *New Instance* opens the create screen on Vanilla: it cannot be opened with Fabric 26.3 chosen.
- *Ungroup* stops a mob group's animation without a word. Undo brings it back.
- At 960 wide, the hint about glass is at the bottom of the painter's panel.

## Missing

What people look for in a mod maker, the most needed first.

- **Stairs, slabs, fences, walls, doors** made from one block's picture.
- **Any wood in a recipe**: a slot takes one exact item, so planks need a recipe for each wood.
- **A light that turns on and off**, by hand or by redstone, without making two blocks.
- **Blast furnace, smoker and campfire** recipes.
- **Duplicate** a block, item or mob.
- **Drinking** instead of eating, what is left afterwards, and effects beside Food.
- **Plants and crops**: a flat crossed model, needs soil, grows.
- **Taming, sitting and babies** for mobs, and starting from one of Minecraft's mobs.
- **Hoppers** that put things in and take them out of a GUI's slots.
- **Bows and other things that shoot.**
- **An own sound**, from a file.
- **A block that needs its wall**: *On a wall* stays in the air when the wall is broken, unlike a ladder.
- **Words in a GUI that change**, such as "No fuel", and *Show a message* from a timer.
- **Fuel that lasts as long as it burns**, and a condition "there is room in the slot".
- **While worn**: events for armor, such as speed from a full set.
- **Experience** as an action, and how much a mob gives.
- **Boss settings** for mobs: a boss bar, resistance to knockback, how far it sees, staying when nobody is near.
- **Make a whole model larger or smaller.**
- **Blocks that look open** while they are used, like a chest.
- **Icon and order** of the mod's creative tab.
- **Armor on a body** while painting how it is worn.
- **Versions of a mod** to go back to (FR-13.6).
- **How a model looks in the hand and the inventory** (FR-12.9).
- **Different ore in deepslate**: today one block takes the place of stone and deepslate.

## To check

- How see-through blocks, tinted armor and mobs look in the real game: nobody has seen them in an open window yet.
- A block with storage after closing and starting the game (loading its chunk again works).
- An exported mod in an ordinary Fabric instance.

## To decide

## Done

- 31 December 2026: **Direction** of a block, eight ways instead of yes or no.
- 31 December 2026: **In the ground**, so a block can be an ore.

- 31 December 2026: **an ore drops like one**: Fortune, Silk Touch and experience.
- 31 December 2026: blocks that **fall like sand**, are **slippery** or can **have water in them**.
- 31 December 2026: the 15 findings of the first UI review, and the 12 of the first mod.

## Mods tried

- 31 December 2026: **Cozy Home**. Marble and its ore, a glass lamp, a wardrobe with storage, a mug, a sword, a chestplate and a cat. It builds and works; 12 findings.
- 31 December 2026: **Ruby Works**. Two ores, a crusher, a pipe, a wall lamp, a warning light, all tools and armor, a golem. It builds and works; 14 findings.

## Screens reviewed

- 31 December 2026: Mods, Models, GUIs.
- 31 December 2026: Texture packs, painting, dragging, the custom theme, keyboard only (one mod with a block and a recipe).
- Not yet: the real app window (WebKitGTK), reduced motion, screen readers, mobs and events with the keyboard only.
