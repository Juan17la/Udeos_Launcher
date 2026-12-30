# Mod maker: projects, generated code and Gradle

`internal/modmaker` keeps the projects, writes their files and builds them;
`internal/core/testmod.go` is the test game; `app_mods.go` the bindings;
`frontend/src/screens/mods/` the editor. There is one pair of loader and Minecraft
version, in the constants at the top of `store.go`.

## A project on disk

| In `modprojects/<id>/` | What |
|------------------------|------|
| `udeos.json` | Name, mod ID, Java package, version, author, licence |
| `elements/<id>.json` | One block, item or recipe each |
| `pictures/` | Flat pictures of items with the editor's layers, and the mod's icon |
| `models/` | The last copy of each model it uses, so the project is complete elsewhere |
| `src/generated/` | Java and data files, written on every build |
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

`ModBlocks`, `ModItems` and `ModTabs` register everything. `Boxes` turns the models'
solid boxes into shapes, one per facing.

**Large blocks** (`LargeBlock`) are one block with a `part` number, one per space that
has something in it. Placing checks every space first; removing any part, by hand, by an
explosion or by a command, removes the others, and only the one that was broken drops.
Its item shows all the parts together, brought down to the size of one block.

Things of 26.3 worth knowing: burning times are data files (`context_int_provider`), and
a block's model can only use textures of the `block/` folder, an item's only one folder at
a time. `check.go` finds models that mix them.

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

## Tests

`go test ./internal/modmaker` checks the files that are written, that nothing in
`src/main` ever changes, and what is refused. `TestSampleModBuilds` builds a mod with one
of everything and tries it in the game's test server; see
[Building and running](../development/building.md#testing-the-backend-without-the-window).
