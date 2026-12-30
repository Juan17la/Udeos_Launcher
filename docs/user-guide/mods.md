# Make a mod

Mods, in Develop, adds your own blocks and items to Minecraft without writing code.
Mods are for Fabric on Minecraft 26.3.

## Start a mod

1. Press Develop at the top of the sidebar, then Mods, then New mod.
2. Give it a name. The mod ID is suggested from it: it is the mod's unique name in the
   game and cannot be changed later.

## Add things

| Button | What to do |
|--------|------------|
| Add block | Choose a model from [Models](models.md), or make a new one and press Back when it is done. Then set how hard it is, its sound, its tool and what it drops |
| Add item | Paint a picture, use an image or one of Minecraft's, or choose a 3D model. More options has food, fuel and durability |
| Add recipe | Click a place in the grid and choose an item. Right-click empties it |

A red mark in the list means something is still missing. Open it to read what.

Everything saves itself. When you change a model in Models, your mod gets the new one
the next time you build it. A block larger than one space is placed, turned and broken
as one.

**In other languages** gives a block or item its name in Spanish, French and others.
Players with another language see the English one.

## Try it

Press **Test in Minecraft**. The first time, the launcher asks before downloading the
tools it needs (about 360 MB, once). Building takes some seconds; then Minecraft opens
in a flat world with your blocks and items in your inventory. The first test also
builds that world, which can take a minute.

Change something and press **Test again**: the test game closes and opens with your
changes.

If the mod cannot be built, the launcher says what is missing, or which file and line
has the mistake.

## Share it

Press **Export**, check the name, version, author and licence, and the `.jar` is in your
Downloads folder. Whoever uses it needs Fabric and Fabric API for Minecraft 26.3. You
can also add it straight to one of your own Fabric 26.3 instances.

## Use your own code

**Open folder** shows the project, a normal Gradle project you can open in VS Code or
IntelliJ IDEA. Every block and item has a class in `src/main` that is yours: the
launcher makes it once and never changes it. What is in `src/generated` is written
again on every build, so do not change it there.

## Open a project from another computer

Press Open a project and choose its folder. The launcher copies it, with the models it
uses. Building a mod runs the code inside it, so the launcher asks first: only allow it
if you trust who gave it to you.
