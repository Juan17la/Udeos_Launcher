# Mod maker: projects, generated code and Gradle

`internal/modmaker` keeps the projects, writes their files and builds them;
`internal/core/testmod.go` is the test game; `app_mods.go` the bindings;
`frontend/src/screens/mods/` the editor. There is one pair of loader and Minecraft
version, in the constants at the top of `store.go`.

## A project on disk

| In `modprojects/<id>/` | What |
|------------------------|------|
| `udeos.json` | Name, mod ID, Java package, version, author, licence |
| `elements/<id>.json` | One block, item, mob, GUI or recipe each, with its events |
| `pictures/` | Flat pictures of items with the editor's layers, and the mod's icon |
| `models/`, `guis/` | The last copy of each model and GUI it uses, so the project is complete elsewhere |
| `src/generated/` | Java and data files, written on every build |
| `generated.json` | What was written in `src/generated/`, and the files there that are locked |
| `src/main/` | The creator's. A class per block and item is made once, then never touched |
| `build.gradle` and the rest | Made once. Only the `version=` line of `gradle.properties` is set again |

`modprojects/projects.json` has what the project must not say about itself: whose it
is, whether it is **trusted**, and its test instance.

A project can come from somebody else, so everything read from it is checked before it
reaches code or a path: IDs by pattern, settings against fixed lists (`check.go`), names
only ever into JSON. Links are not followed when a project is copied in. Building runs
the project's own scripts, so `Build` refuses one that is not trusted.

## The generated code

For a block `ruby_crate`: `RubyCrateBlockBase` in `src/generated` has everything chosen
in the launcher, and `RubyCrateBlock` in `src/main` extends it and is empty. Overriding a
method there replaces what was chosen; `super` keeps it. Deleting a block deletes its
class in `src/main` only while it is still as it was made.

**Names.** The main class is named after the mod, which can be called *Item* or *Event*. So no other
generated file uses it: names of the mod are written as `Identifier.parse("ruby_mod:…")`, and it writes
in full what it needs from the others. Only the few names its own file always has get `Main` after them
(`mainClass`). An element cannot take an ID the launcher uses itself: a block `large` or `memory`, a GUI
`all` (`reserved` in `store.go`), a mob `mod` or `mob`, an item `block`. Mods from before that can have a block `memory`;
in those the launcher's own `ModBlocks.MEMORY` is called `memory` (`generator.memory`).

A file beside an element's own, such as the post of a fence, goes in a folder with the element's name
(`models/block/x_fence/post.json`): no ID has a `/`, and there can be a block `x_fence_post`. The parts of a large block
go beside it (`sofa_1_0_0`) unless another element has that name (`beside`).

`ModBlocks`, `ModItems` and `ModTabs` register everything. `Boxes` turns the models'
solid boxes into shapes, one per direction. `Colors` finds the game's map color nearest to the average of a block's top.

**Direction.** `facings` in `check.go` has the Java for each way of pointing, and `turnsOf`
in `generate.go` how the model turns for each state. They follow the game's own blocks:
furnace, observer, end rod and log. A model's front is its north side, except for *On any
side* and *Like a log*, whose model is as it stands on the floor; their boxes are laid
down before `Boxes` gets them. The first projects have `true` or `false` here, which is still read.

**Large blocks** (`LargeBlock`) are one block with a `part` number, one per space that
has something in it. Placing checks every space first; removing any part, by hand, by an
explosion or by a command, removes the others, and only the one that was broken drops.
Its item shows all the parts together, brought down to the size of one block. An event places it
through `placeAt`: every part, or nothing when one has no room.

**See-through blocks.** A full cube painted with gaps, or see-through, extends what the game's glass is
(`TransparentBlock`): the sides between two are not drawn and skylight goes straight through. The game's own pictures are
looked at in its client jar (`picture`), which the launcher has since somebody chose one. A project that is built where the
jar is not there yet gets only the first of the two for them (`cubeClass`), and no map color. Any other shape is an
ordinary block with `noOcclusion`.

**Stairs and the like** (`shapes.go`) are blocks with a `shape` and the block they are made `of`
instead of a model. Their class extends the game's (`StairBlock`, `DoorBlock`…), and their models
only name the game's own as `parent`, with the block's sides as textures. Those want a whole
picture for each side, so a painted block's are cut out of its sheet into `textures/block/<of>/`.
Only stairs and slabs have a picture for the top and the bottom; the rest has the block's north side everywhere.
`TestShapesAreLikeTheGames` compares the states with the game's files. The launcher draws them from
`utils/shapes.ts`, which takes the same sides and also has the recipes. Two slabs of a block that is not a full cube
have a model of their own.

In the game every fence gate is for axes and every wall for pickaxes: its lists of those, which ours have to be in, are
part of `mineable/axe` and `mineable/pickaxe`. Ours made for another tool are taken out again with `fabric:remove`, which
Fabric API reads in tag files.

**Ores** (`ore.go`) are two data files, `worldgen/feature` and `worldgen/placed_feature`, and a
line in `ModBlocks.register()` that adds them to every biome of a dimension. One block takes
the place of stone, tuff and deepslate alike. Fortune and Silk Touch are in its loot table, and
experience in `spawnAfterBreak`, as in the game's `DropExperienceBlock`. The game puts ores in the ground without
their block entity, so they have no memory until something happens to them. An ore with *Every so often* is refused
(`oreTimer`): with the usual amount there are about 27,000 in the parts of the world that run around one player, and each
would be run twenty times a second and saved.

**Recipes** each come with an advancement that nobody sees (`unlock`), which is how the game puts one in the recipe book:
when the player gets something of this mod that it needs or, if it needs none, any of what it needs.

Things of 26.3 worth knowing: burning times are data files (`context_int_provider`), and
a block's model can only use textures of the `block/` folder, an item's only one folder at
a time. `check.go` finds models that mix them.

GUIs and events have [a page of their own](guis-and-events.md).

## Mobs

`mob.go` writes them. For a mob `golem`:

| Class | What |
|-------|------|
| `GolemMobBase` | Its health and the like, its goals (what it does, the first ones first), sounds and events |
| `GolemMob` | The creator's. Unlike other elements it has a constructor, because the game makes every mob itself |
| `GolemModel` | Its shape and animations, from the [model](models.md#mobs) |
| `ModMobs` | Registers every mob and its egg, with where they appear |
| `ModMob` | What all of them share: starting animations |
| `ModMobRenderer`, `ModMobModel`, `ModMobState`, `MobClient` | How the players see them |

Animations play on the players' side. The server only says which one, by its number, in the
game's own one-byte message about an entity (`ModMob.play`), so a mob has 20 at most. *idle* runs
with the mob's age and *walk* with its steps; the others start when something happens.

*Appears* runs on a mob's first tick, not when the game makes it: that can be while the world
is still being generated, where nothing else may be touched. The egg is drawn by
`eggPicture` in the two colours the mob has most of. The test world is made peaceful, so the
test datapack sets it to easy when the mod has mobs.

## Tools and armor

`gear.go`. In 26.3 a tool is an ordinary `Item` with properties; there are no classes for axes
or shovels. The numbers are kept as the game shows them, and the starting ones are in
`utils/gear.ts`. The item's tag (`minecraft:swords`…) is what makes it enchantable. How armor
looks when worn is one of the game's pictures, which can be tinted, or `pictures/<id>-worn.png`.

## Custom code

`code.go` finds what was written by hand. The table `methods` says which of the game's
methods each event is; the generator writes those same methods, so the two cannot differ.
*Somebody steps on it* has two: nobody stands on a block with nothing solid, a pressure plate or a button, so the game
calls `entityInside` for those and never `stepOn` (`methodsOf`).

**Finding it.** Comments and texts are blanked out of the creator's class, and a method
right inside it with the name and types of the table makes its event **Custom**. A
`super` call in it means that what was chosen still runs too. Code anywhere else works,
but only shows as a file in the Custom code list.

**Write it in code** only ever adds: the method before the class's last `}`, and the
imports it needs. The method starts by calling `super`, so nothing changes until the
creator changes it.

**A block's memory.** A class that has `everyTick` or `barFull`, or uses `Event`, makes the
launcher give the block a memory. The `event` and `gui` classes are written as soon as
there is any code, so it can use them.

**The launcher's own files.** `generated.json` has the hash of each file it wrote. One that
differs, or one it did not write, is reported as a problem (`changed`) and nothing is
built until the creator keeps or restores it. Kept files are left alone from then on, and
lock their element. Line ends do not count, since Git may change them. Without
`generated.json` everything is written anew.

**What may not change.** A kept class stays as the version that wrote it left it, while the files it uses are written by
the version of now. The same goes for code in `src/main`. So these are only ever added to, and a change in what one does
is a change in mods that somebody has:

| Class | What others count on |
|-------|------|
| `Boxes` | `shapes(String...)` and the text of a box; `turns`; the order of the result: space, then south, west, north, east (the game's `get2DDataValue`, which older classes use as it is), then down and up (`at`) |
| `LargeBlock` | `FACING`, `part()`, `spaces()`, `facingFor()`, `turns()`, `firstOf()`, `powered()`, `placeAt()`, and that its constructor sets the first state |
| `EventBlock` | `everyTick`, `barFull`, `guis`, `placeAt`, each with a body, so a class without one still compiles |
| `Event`, `Memory`, `Gui` | Every public method and field, with its types. The code people write is mostly these |
| `ModBlocks`, `ModItems`, `ModMobs`, `ModGuis` | The constants, `ModBlocks.MEMORY` too, and the main class's `MOD_ID` and `id()` |
| `Colors` | `nearest(int)` |

What is saved in worlds may not change either: the names of states (`facing`, `axis`, `part`, `waterlogged`), and what
`Memory` writes. While a mod has a kept file, `Boxes` and `Colors` are always written. The other way round, a class of the
launcher's that somebody keeps lacks what is added later; then the build says so, and restoring the file is the way out.
`testdata/old_chair.java.txt` is a class of the first version, which `TestSampleModBuilds` keeps and tries.

The editor looks again when the window gets the focus and before a build. Editors are
found in `internal/sysopen/editor.go`. A mod that is not trusted is not opened in one,
because editors run the project's scripts too.

Limit: when only code opens a GUI, the block does not pass on that GUI's *A bar fills up*
events. Choose *Open a GUI* in the launcher too, or handle `barFull` in the block.

## Building

`Builder` starts Gradle's own wrapper directly with the Java that Mojang ships for 26.3,
which has a compiler. Gradle's home is `cache/gradle` in the launcher's folder, and
`GRADLE_*` and `JAVA_*` variables are left out, so a developer's own Gradle is neither
used nor changed. One build runs at a time. Gradle stays in memory for 10 minutes for the
next build and is stopped when the launcher closes.

Progress (`mod:progress`) comes from what Gradle prints: downloading Gradle, preparing the
game, building. `javac`'s errors are read from the log and matched to elements by file.
The whole log is in the project's `build/udeos-build.log`.

## The test game

An instance of its own (`Instance.TestMod`) with Fabric, Fabric API from Modrinth and the
built jar. The flat world is built once by Minecraft's own server, like the
[texture packs'](texture-packs.md), and copied. A small datapack in that world, never in
the mod, puts the blocks and items into the player's inventory once per test.

Adding an exported mod to one of the player's instances is `AddMod` and then `AddFabricAPI`, which
`TestMod` uses too: it looks for Fabric API inside the jars of `mods/`, whoever put it there, and
installs it when it is missing. Without a connection the mod is added all the same, and the
notice says what is left to do.

## Tests

`go test ./internal/modmaker` checks the files that are written, that nothing in
`src/main` ever changes, what is refused, and that code is found and added correctly. `TestSampleModBuilds` builds a mod with one
of everything, with every event written in code too, and tries it in the game's test server; see
[Building and running](../development/building.md#testing-the-backend-without-the-window).
