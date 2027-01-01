# Develop mode: backlog

What is known to be missing or wrong in Develop mode, the most needed first. Each improvement
cycle takes from here and writes here. Bigger plans are in the [plan](README.md).

## Bugs

- Code in `src/main` that uses the old name of a renamed GUI piece has to be corrected by hand; nothing warns about it.
- When another block's event replaces a part of a large block that is not its first, its items still fall out.
- Deleting an item that a GUI's slots accept does not warn that the GUI uses it.
- A GUI shared by several mods: a slot limited to one mod's item takes nothing in the others, and nothing says so.
- Blocks with a hand-changed copy of a shared class that was kept (`LargeBlock`, `EventBlock`) may not build after an update of the launcher.

## UI

- After exporting, *New Instance* opens the create screen on Vanilla: it cannot be opened with Fabric 26.3 chosen.
- At 960 wide, the hint about glass is at the bottom of the painter's panel.

## Missing

What people look for in a mod maker, the most needed first.

- **Game items by their Spanish name**: the names are in Mojang's asset index (`minecraft/lang/es_es.json`), which `internal/install` already reads.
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

- 31 December 2026: **stairs, slabs, walls, fences, gates, doors, trapdoors, buttons and plates** from any block, with recipes.
- 31 December 2026: grouping and ungrouping cubes of a mob no longer lose an animation without a word.
- 31 December 2026: machines keep their items when they change their look or their GUI is changed, redstone lights go off, renamed pieces of a GUI are followed.
- 31 December 2026: painting starts from the picture that was there, mirror stays on one side, dialogs give the keyboard back, custom themes are readable.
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
