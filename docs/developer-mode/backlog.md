# Develop mode: backlog

What is known to be missing or wrong in Develop mode, the most needed first. Each improvement
cycle takes from here and writes here. Bigger plans are in the [plan](README.md).

## Bugs

- A name in Español (España) does not reach players with Español (México), who see the English one. French spawn eggs read "de Anguille" instead of "d'Anguille".
- Deleting a block leaves the stairs and recipes made from it broken, to delete one by one. Deleting and making a piece again leaves two recipes.
- A name of 64 letters gives all pieces of a set the same name.
- Code in `src/main` that uses the old name of a renamed GUI piece has to be corrected by hand; nothing warns about it.
- When another block's event replaces a part of a large block that is not its first, its items still fall out.
- Deleting an item that a GUI's slots accept does not warn that the GUI uses it.
- A GUI shared by several mods: a slot limited to one mod's item takes nothing in the others, and nothing says so.
- A kept hand-changed `LargeBlock` of the first version may not build; restoring the file is the way out. What may not change in shared classes is in `docs/internals/mod-maker.md`.
- An imported project on a computer without the game's jar: blocks with Minecraft's pictures let light in and have no map color.

## UI

- After exporting, *New Instance* opens the create screen on Vanilla: it cannot be opened with Fabric 26.3 chosen.
- At 960 wide, the hint about glass is at the bottom of the painter's panel.

## Missing

What people look for in a mod maker, the most needed first.

- **Stonecutter recipes** for a set of stairs and slabs, and **glass panes and carpets** as shapes.
- **A door or gate that needs a key**: now the condition only stops the actions, and it opens anyway. And events for when it opens, closes or is pressed, also by redstone.
- **A direction for a block an event places.**
- **Wood that burns.**
- **A light that turns on and off**, by hand or by redstone, without making two blocks.
- **Duplicate** a block, item or mob.
- **Drinking** instead of eating, what is left afterwards, and effects beside Food.
- **Plants and crops**: a flat crossed model, needs soil, grows.
- **Taming, sitting and babies** for mobs, and starting from one of Minecraft's mobs.
- **Hoppers** that put things in and take them out of a GUI's slots.
- **Bows and other things that shoot.**
- **An own sound**, from a file.
- **A block that needs its wall**: *On a wall* stays in the air when the wall is broken, unlike a ladder.
- **Otherwise** in an event: what happens when the conditions are not met.
- **Wear out, use up or cool down** the item in the hand, as actions.
- **Where the player is looking** as a place for actions.
- **One worn picture for a whole set of armor**: now each piece is painted by itself.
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

- See-through mobs, a mob's own death animation and particles in front of the eyes: fixed on 31 December 2026 and tested where a test can, but not looked at in the real game since.
- Texture packs: that painting and scrolling no longer take more and more memory. The cause is fixed; it was not measured again.
- One launcher at a time, and saving on close, on Windows and macOS. On Linux both were tried in the real program.
- Mobs moving, particles and sounds in the real game. Still pictures of blocks, the building set, armor, items, a mob and a GUI were looked at on 31 December 2026 and are as the editor shows them.
- A block with storage after closing and starting the game (loading its chunk again works).
- An exported mod in an ordinary Fabric instance.

## To decide

## Done

- 31 December 2026: **Direction** of a block, eight ways instead of yes or no.
- 31 December 2026: **In the ground**, so a block can be an ore.

- 31 December 2026: one launcher at a time, work saved on close, window buttons that work with a dialog open.
- 31 December 2026: mobs are as fast in the air and in water as on the ground, animations of events end, ordinary items wear out, events of one moment are all asked before the first runs, a mod's own mobs and eggs can be used in it, renamed animations are followed. Flying and swimming mobs of mods made before move differently once rebuilt.
- 31 December 2026: a mod exported again takes the place of its old version in an instance.
- 31 December 2026: **Minecraft's items by their Spanish names**, in both of the game's translations. Not yet: textures and models, whose names are those of their files.
- 31 December 2026: the building set is right in light, blast, tools and map colors, recipes show in the recipe book, *Somebody steps on it* works on plates, and projects of the first version build as before.
- 31 December 2026: a beginner gets from nothing to an exported mod in 16 clicks instead of 21, and a new block no longer starts with an error.
- 31 December 2026: recipes that take **any of a kind**, and **blast furnace, smoker and campfire**.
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
- 31 December 2026: **Marble Town**. Two marbles with their sets, a statue, ice, sand and a lantern, 145 elements. And three projects made by earlier versions. All build and work; 15 findings.
- 31 December 2026: **Wild Magic**. Four animated mobs, a wand, a staff, food, armor, altars with a GUI, looked at in the real game. It builds and works; 14 findings.

## Screens reviewed

- 31 December 2026: the real launcher in WebKitGTK with its real backend, from the welcome screen to an exported mod. Not yet there: servers, skins, mobs and events, native Wayland, Windows and macOS.
- 31 December 2026: Play, next to how it was in 3.5.0, and a beginner's first hour in Develop (21 clicks from nothing to an exported mod with a block and its stairs).
- 31 December 2026: Mods, Models, GUIs.
- 31 December 2026: Texture packs, painting, dragging, the custom theme, keyboard only (one mod with a block and a recipe).
- Not yet: the real app window (WebKitGTK), reduced motion, screen readers, mobs and events with the keyboard only.
