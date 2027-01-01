# Make a mod

Mods, in Develop, adds your own blocks, items and mobs to Minecraft without writing code.
Mods are for Minecraft 26.3 with Fabric, which lets Minecraft run mods.

## Start a mod

1. Press Develop at the top of the sidebar, then Mods, then New mod.
2. Give it a name. The mod ID is suggested from it: it is the mod's unique name in the
   game and cannot be changed later. A name without letters from a to z gives no ID, so type one.

## Add things

The buttons under the list add them.

| Button | What to do |
|--------|------------|
| Block | Choose a model from [Models](models.md), or make a new one and press Back when it is done. Then set how hard it is, its sound, its tool and what it drops |
| Item | Paint a picture, use an image or one of Minecraft's, or choose a 3D model. More options has food, fuel and durability |
| Mob | Choose a mob from Models, and say [what it is like](#mobs) |
| GUI | Choose one of your [GUIs](guis.md), or make a new one. Then say what its buttons do |
| Recipe | Click a place in the grid and choose an item. Right-click empties it. A place can also take **any of a kind**, such as any planks. What a furnace cooks can be cooked in a blast furnace, a smoker or a campfire too |

**Paint**, in an item, starts from the picture it has. One of Minecraft's stays as it is until you
paint on it. If you had painted one of your own before, it is still there, hidden, in Layers:
press its eye to see it again. **Use an image** keeps it there too.

**At least**, in a block with a best tool, says how good that tool must be. Choosing one also ticks
**Drops nothing without that tool**: without the tick, anything breaks it and gets the item.

**Direction**, in a block, says how it points when somebody places it:

| Direction | Like |
|-----------|------|
| Always the same way | A crafting table |
| Faces you | A furnace |
| Faces away | Stairs |
| On a wall | A ladder |
| On any side | An end rod: on the floor, a wall or the ceiling |
| Like a log | A log |
| Faces you, up and down | A dispenser |
| Faces away, up and down | An observer |

The front of a block is the side marked N in its model. A block larger than one space cannot
point up or down.

**Stairs, slabs and more**, in a block, makes its stairs, slab, wall, fence, fence gate, door,
trapdoor, button and pressure plate. Tick the ones you want and press Make: each is a block of its
own with the picture of this one, and with its recipe if you like. They work like Minecraft's: they
open, join other walls and fences, and can have water in them. When you change the picture of the
block, they change too. Their hardness, sound and tool start like the block's, and from then on each
has its own. A door cannot store items or numbers. Only a block of one space can have them.

**In the ground**, in a block, makes it appear in the world like an ore. Choose the Overworld,
the Nether or the End, how many groups there are, how big they are and between which heights.
A block in the ground cannot have the event *Every so often*: there are thousands of them.
It only appears in parts of a world nobody has been to yet, and not in the test world, which is
flat: to look for it, add the mod to one of your own instances and make a new world.

An ore usually leaves something else **When broken**: choose *Another item*. It can give more
with Fortune, the block itself with Silk Touch, and experience, like Minecraft's ores.

**More options** has the light, how well it stands explosions, and whether it falls like sand, is
slippery like ice or can have water in it. A block that falls cannot store items or numbers.

A yellow mark in the list means it still needs how it looks, or its recipe. It turns red if you try
to build without it, like anything else that has to be fixed first. Open it to read what.

Everything saves itself. When you change a model in Models, your mod gets the new one
the next time you build it. A block larger than one space is placed, turned and broken
as one.

**In other languages** gives a block or item its name in Spanish, French and others.
Players with another language see the English one.

## Tools, weapons and armor

In an item, **What it is** makes it a sword, a pickaxe, an axe, a shovel, a hoe or a piece of
armor. Choose which of Minecraft's it is **as good as**, then change any number.

For armor, **When worn** is how it looks on a player: like one of Minecraft's, in another
color if you want, or your own picture. That one starts from iron armor, so you can see which
part goes where.

## Mobs

1. Press Mob under the list, name it and choose its model. [Make one](models.md#mobs) if you have none.
2. Set its health, damage and speed, and whether it walks, flies or swims.
3. Tick **what it does**: wander, come for an item, attack, run away…
4. Add **what it drops**, each with its chance.
5. Choose **where it appears**. If you choose nothing, it only comes out of its spawn egg,
   which every mob has.

A mob that attacks players is a monster: it is not there in Peaceful. The test world is set to
Easy for it.

Its animations are found by their names. If yours have others, say which one goes with each
moment under **Animations**.

An animation that an event plays ends by itself. One that goes over and over stops with the action
*Stop the animation*.

## Make things happen

Turn on **Interactable** in a block, an item or a mob, and press **Add event**. An event reads as
a sentence: *When right-clicked, if holding Ruby Key: open Press, then play Anvil*.

| Part | What it is |
|------|------------|
| When | What happens: a right-click, somebody steps on it (or goes through it, when nothing of it is solid), redstone, every so often… |
| Only if | Conditions, if you want: holding an item, sneaking, by chance… All must be true. Tick **is not true** to turn one around |
| Do | One or more actions, in order. The arrow moves one up. **Wait** leaves time before the next |

Only what works there is offered. What is missing has a red border. If you delete an event by
mistake, press **Undo** where it was: it is there for five seconds.

**Open a GUI**: choose *Open a GUI* and pick one of yours, or *New GUI…* to draw it now.
If it has slots, the block keeps the items when you close it, and drops them when it is
broken. Opened from an item, what is left in the slots goes back to the player.

**Buttons**: open the GUI in the list of your mod and add an event *A button is pressed*.

**Stored numbers** are numbers a block remembers, like coins or fuel. Give one a name and
use *Set a number* or *Add to a number*. A label with `{coins}` in it shows it.

**A machine** that turns one thing into another:

1. Make a GUI from the Machine template and add a button to it.
2. When the button is pressed, only if the input slots have 1 ruby: *Start a bar*,
   `progress`, 5 seconds.
3. Add an event *A bar fills up*, `progress`: *Take items from a slot*, then *Put items in
   a slot*, then *Set a number*, `progress`, 0.

It works on its own while the GUI is closed. Hoppers cannot put things in it yet.

**To look different while it works**, make a second block with the same GUI and use *Place a
block*, here. The new block keeps the items, the numbers and the bars of the old one, and points
the same way. *Take items from a slot* leaves the empty bucket of a lava bucket, like a furnace.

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
can also add it straight to one of your own Fabric 26.3 instances: if it does not have Fabric API,
the launcher downloads it too. If you have none,
**New Instance** opens the form to make one.

## Use your own code

A mod is a normal Gradle project. **Open in editor** opens it in VS Code, IntelliJ IDEA or
the program you choose; **Open folder** shows its files.

Every block, item and GUI has a class in `src/main` that is yours: the launcher never
changes what you write there.

1. Open an event and press **Write it in code**. The launcher puts its method in your
   class and opens it.
2. Write your code, save, and come back. The event now says **Custom**, with the file and
   line.

The method starts with a line that calls `super`: it runs what you chose in the launcher.
Delete it, or return something else, and only your code runs. Delete the whole method and
the event is as before. Everything else about the block stays in the launcher.

`Event` has everything the launcher's own actions can do. Your editor adds the imports. In
a block's method:

```java
if (level instanceof ServerLevel server) {
	Event event = Event.at(server, pos, player, null);
	event.give("minecraft:diamond", 1);
}
```

**Custom code**, in the list on the left, has every file you wrote.

What is in `src/generated` is the launcher's. If you change a file there, it asks: **Keep**
leaves your change and locks that block, item or GUI in the launcher; **Restore** throws
the change away.

Test in Minecraft needs nothing installed. For your editor to understand the project it
needs Java 25, which editors usually offer to download.

## Open a project from another computer

Press Open a project and choose its folder. The launcher copies it, with the models and
GUIs it uses. Building a mod runs the code inside it, so the launcher asks first: only allow it
if you trust who gave it to you.
