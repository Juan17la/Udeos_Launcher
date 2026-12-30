# Developer mode: plan

Status: the Play and Develop modes (phase 1), block and item models (phase 2) and
the first mods (phase 3) are built, the rest is planned. The
texture pack maker it builds on is done and merged. Phase 0 is done except for one check on Windows and
macOS: see its [results](phase-0.md) and the
[mockups](../design-planning/developer-mode.html).

The first version makes mods for **Fabric** on **Minecraft 26.3** only. NeoForge,
Forge and Quilt come [later](#later-the-other-loaders).

Udeos gets a second side. **Play** is the launcher as it is today. **Develop**
is a workshop for making things for Minecraft: textures, 3D models, GUIs and
mods. Everything made in one tool can be picked by name in the next one, without
leaving the launcher and without writing code. Whoever wants to write code can
open the project in their own editor at any time.

```mermaid
flowchart LR
  T["Texture packs"]
  M["Models"] -- "pick by name" --> Mod["Mods"]
  G["GUIs"] -- "pick by name" --> Mod
  Mod --> Test["Test in Minecraft"]
  Mod --> Jar["Finished .jar"]
  Mod <--> Ed["Your code editor"]
```

Contents: [Features in short](#1-features-in-short) ·
[Words we use](#2-words-we-use) · [Who it is for](#3-who-it-is-for) ·
[Use cases](#4-use-cases) · [Requirements](#5-functional-requirements) ·
[Quality](#6-non-functional-requirements) · [How it works](#7-how-it-works) ·
[Tasks](#8-tasks) · [Not included](#9-not-included) ·
[Decisions](#10-decisions) · [Sources](#11-sources)

Numbers continue from the existing docs: features from F-35, requirements from
FR-11 and NFR-44, use cases from UC-17. F-33, F-34 and FR-10 belong to the
texture pack maker.

## 1. Features in short

| ID | Feature | In one line |
|----|---------|-------------|
| F-35 | Play and Develop modes | A switch that changes the whole sidebar, so players never see creator tools |
| F-36 | Model maker | Build blocks, items and mobs from cubes, paint them, animate them. No Blender, no code |
| F-37 | Large blocks | One block that fills 2, 4, 5 or more spaces and still behaves as one |
| F-38 | Mod maker | Create a Fabric mod, add blocks, items and mobs, and set them up with menus |
| F-39 | Events and actions | "When right-clicked → open this GUI", chosen from lists |
| F-40 | GUI maker | Draw a screen, drop slots, buttons and bars on it, then pick it in a mod |
| F-41 | Custom code | Open the mod in an editor. What is written by hand shows as **Custom** in the launcher |
| F-42 | Test and export | One click to play the mod, one click to get the `.jar` |

### The example that must work

The first complete version is done when a person can do this with no code:

1. In **Models**, build a crate and name it "Ruby Crate".
2. In **GUIs**, make a screen with nine slots and name it "Crate Screen".
3. In **Mods**, create a mod, add a block and pick the "Ruby Crate" model.
4. Turn on **Interactable**, choose **Right-click**, then **Open a GUI**, then
   "Crate Screen".
5. Press **Test in Minecraft**, place the crate, right-click it and store items.

## 2. Words we use

The launcher uses the words modders already use, with a short explanation beside
each one. Those words come from Minecraft's own code, the Fabric and NeoForge
docs, Blockbench (the best-known model maker) and MCreator (the best-known
no-code mod maker).

| Your words | Word in the launcher | What it means |
|------------|----------------------|---------------|
| Package (Fabric, Forge…) | **Mod loader** | What lets the game load mods. Udeos already uses this word. The mod maker starts with Fabric |
| 3D model | **Model** | The shape and texture of a block, item or mob |
| Piece of a model | **Cube** | One box. Minecraft models are made of cubes |
| | **Group** | Cubes that move together, like an arm. Also called a bone |
| | **Pivot point** | The point a cube or group turns around |
| | **UV** | Which part of the texture goes on each face |
| Making it move | **Animation**, **keyframe** | A keyframe is a pose at a moment; the game fills in the rest |
| Item, block, mob in a mod | **Mod element** | Anything a mod adds |
| Living things | **Entity**, **mob** | An entity is anything that is not a block; a mob is a living one |
| 2, 4 or 5 space block | **Large block** | One object that fills several spaces, like a bed or a door |
| Interaction | **Event** | Something that happens: right-click, step on, break |
| What it does | **Action** | What the mod does in answer: open a GUI, play a sound |
| Only if… | **Condition** | A check before the action, such as "holding a key" |
| UI, menu | **GUI** | A screen in the game |
| | **Slot** | A place in a GUI that holds an item |
| Block that remembers things | **Block entity** | What lets a block store items or numbers. Created automatically when needed |
| Project name in code | **Mod ID** | The mod's unique name, such as `ruby_mod` |
| | **Creative tab**, **loot table**, **recipe**, **tag** | The game's own words, kept as they are |
| Changed by hand | **Custom** | Written in code instead of chosen in the launcher |

Two words that are easy to mix up:

- **Multiblock** usually means a machine the player builds out of several
  separate blocks. Ours is one block that fills several spaces, so the launcher
  says **Large block**.
- In code, a GUI with slots has two halves: the **Menu** (its items and data, on
  the server) and the **Screen** (what is drawn, on the client). The launcher
  shows one thing, a GUI, and writes both halves.

## 3. Who it is for

| Person | What they want | What they get |
|--------|----------------|---------------|
| Player | To play | Play mode, unchanged |
| Beginner creator | To see an idea in the game today | Menus, explanations, templates, Test in Minecraft |
| Artist | To make models and textures | Models and texture packs, useful without ever making a mod |
| Modder who codes | To skip the repetitive part | A normal Gradle project, opened in their own editor |

## 4. Use cases

| ID | Name | Actor | Priority |
|----|------|-------|----------|
| [UC-17](../product/use-cases.md#uc-17-switch-between-play-and-develop) | Switch between Play and Develop (built) | Player | Must |
| [UC-18](../product/use-cases.md#uc-18-make-a-block-or-item-model) | Make a block or item model (built) | Creator | Must |
| UC-19 | Make a large block | Creator | Must |
| UC-20 | Make and animate a mob model | Creator | Should |
| [UC-21](../product/use-cases.md#uc-21-create-a-mod) | Create a mod (built) | Creator | Must |
| [UC-22](../product/use-cases.md#uc-22-add-a-block-with-a-model-from-models) | Add a block with a model from Models (built) | Creator | Must |
| UC-23 | Make a block react to the player | Creator | Must |
| UC-24 | Make a GUI and use it in a mod | Creator | Must |
| UC-25 | Add behaviour by hand | Modder | Must |
| [UC-26](../product/use-cases.md#uc-26-test-the-mod-in-minecraft) | Test the mod in Minecraft (built) | Creator | Must |
| [UC-27](../product/use-cases.md#uc-27-export-the-finished-mod) | Export the finished mod (built) | Creator | Must |

### UC-19 Make a large block

Requirements: FR-12.10 to FR-12.12, FR-14.6

1. The creator chooses a Block model and sets its size, for example 2 × 1 × 1 or
   5 × 3 × 1 spaces.
2. The editor shows one outlined space per block and marks the one that is placed.
3. They build across the spaces as if they were one.
4. In a mod, the block is placed only when every space is free, breaks as one,
   drops one item and reacts the same wherever it is clicked.

- 4a. There is no room: nothing is placed, like a bed against a wall.

### UC-20 Make and animate a mob model

Requirements: FR-12.13 to FR-12.16, FR-14.7

1. The creator starts from a body type: two legs, four legs, flying, fish or empty.
2. They shape the parts, which are already grouped with their pivot points.
3. They add an animation (idle, walk, attack), move the timeline, pose the parts
   and press Play to see it.
4. In a mod they add a mob, pick the model and choose which animation goes with
   which state.

### UC-23 Make a block react to the player

Requirements: FR-15

1. In the block, the creator turns on **Interactable**. The Events section opens.
2. They press **Add event** and choose **Right-click**.
3. They choose an action, for example **Open a GUI**, and pick one of theirs.
4. If they want, they add a condition ("only when holding a Ruby Key") or a second
   action ("and play a sound").

- 3a. The GUI has slots: the launcher gives the block storage by itself and says so.
- 3b. No action fits: **Write it in code** goes to UC-25 with the right place
  already prepared.

### UC-24 Make a GUI and use it in a mod

Requirements: FR-16

1. In **GUIs**, the creator presses **New GUI** and chooses **With slots** (chest,
   machine) or **Without slots** (book, menu, settings).
2. They choose a background: the game's look, their own image or one painted here.
3. They drag slots, labels, buttons, progress bars and images onto it. Pieces snap
   to Minecraft's 18-pixel slot grid.
4. **Preview** shows it at the game's size with sample items.
5. In a mod it appears in the list of **Open a GUI**. There the creator links each
   button to an action and each bar to a value.

- 5a. The GUI is deleted while a mod uses it: the launcher names those mods and
  asks first. They keep their last copy.

### UC-25 Add behaviour by hand

Requirements: FR-17

1. The creator presses **Open in editor**. VS Code, IntelliJ IDEA or the editor
   they chose opens the whole mod project.
2. They write a right-click of their own in the block's file and save.
3. Back in the launcher, the Right-click row of that block says **Custom**, with
   the file and line, and an Open button.
4. The other options of the block still work from the launcher.

- 2a. They delete their code: the row goes back to what was chosen in the launcher.
- 2b. They add files the launcher does not know: those are listed under **Custom
  code** and are part of the build.
- 2c. They change a file that the launcher writes: it is not overwritten. The
  launcher asks to keep the change (the element becomes **Locked**) or to restore
  the file.
- 1a. No editor is found: the launcher offers to choose one or open the folder.

## 5. Functional requirements

Must: the feature does not work without it. Should: important, but it can come
later. Could: nice to have.

FR-11 (the two modes) is built: see the
[functional requirements](../product/functional-requirements.md#fr-11-play-and-develop).

### FR-12 Model maker (F-36, F-37)

Block and item models are built: see the
[functional requirements](../product/functional-requirements.md#fr-12-model-maker).
Left to do:

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-12.1 | The system shall also create mob models. | Must |
| FR-12.6 | Moving a side's place on the texture by hand shall be possible. | Must |
| FR-12.9 | The editor shall set how the model looks in the hand, in the inventory, on the ground and in an item frame. Until then it looks like any block of the game. | Should |
| FR-12.13 | Mob models shall start from body types whose groups and pivot points are ready. | Should |
| FR-12.14 | The editor shall animate groups with keyframes for position, rotation and size, on a timeline with playback and looping. | Should |
| FR-12.15 | The editor shall suggest the animation names the mod maker knows: idle, walk, attack, hurt. | Should |
| FR-12.16 | The editor shall play an animation without opening the game. | Should |
| FR-12.18 | The system shall export mob models as `.java`. | Should |
| FR-12.20 | The system shall import Blockbench `.bbmodel` files. | Could |

### FR-13 Mod projects and FR-14 Mod elements (F-38)

Creating, opening, building and exporting Fabric mods with blocks, items and
recipes is built: see the
[functional requirements](../product/functional-requirements.md#fr-13-mod-projects).
Left to do:

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-13.6 | The system shall keep versions of a project and go back to one, as texture packs do. | Should |
| FR-13.7 | Later: the system shall create mods for NeoForge, Forge and Quilt, and copy a mod to another loader or version, listing what will not carry over. | Could |
| FR-14.7 | The system shall add mobs: model, animations, health, speed, damage, behaviours from a list, drops, sounds, where it appears, spawn egg. | Should |
| FR-14.9 | The system shall add tools, weapons and armor. | Should |

### FR-15 Events and actions (F-39)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-15.1 | An element shall have an Interactable switch that shows its events. | Must |
| FR-15.2 | Each event shall run one or more actions in order, each with optional conditions. | Must |
| FR-15.3 | Only events and actions that work on that element shall be offered. | Must |
| FR-15.4 | Each event shall read as a sentence: "When right-clicked, if holding Ruby Key, open Crate Screen". | Must |
| FR-15.5 | An event or action that is missing something shall say what, before building. | Must |
| FR-15.6 | Every event shall offer Write it in code (FR-17). | Must |

The first lists:

| Element | Events |
|---------|--------|
| Block | Right-click, right-click with an item, left-click, step on, placed, broken, redstone changes, every so often |
| Item | Right-click in the air, right-click a block, right-click a mob, hit a mob, eaten, while held |
| Mob | Right-click, hurt, dies, appears, attacks |
| GUI | Button pressed, item put in a slot, item taken out, opened, closed |

| Group | Actions |
|-------|---------|
| Player | Open a GUI, close it, send a message, give or take an item, heal, hurt, give an effect, teleport |
| World | Place, change or break a block, summon a mob, drop an item, explode, change the weather or time |
| Look and sound | Play a sound, show particles, play an animation |
| Data | Set, add to or take from a stored number; start or stop a progress bar |
| Other | Run a command, wait, write it in code |

Conditions: item in hand, sneaking, chance, time of day, block next to it, stored
number, item in a slot, redstone on.

### FR-16 GUI maker (F-40)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-16.1 | The system shall create GUIs with slots and without slots. No mod shall be needed. | Must |
| FR-16.2 | The editor shall place, move, resize, align and layer pieces, with snapping, undo and redo. | Must |
| FR-16.3 | Pieces shall include: slot, slot grid, player inventory, label, button, image, progress bar, gauge, text box, on/off switch, tooltip. | Must |
| FR-16.4 | A slot shall have a role: storage, input, output (take only) or fuel, and may accept only some items. | Must |
| FR-16.5 | The background shall be the game's look, an image or a painting made with the texture pack maker's tools and slot looks. | Must |
| FR-16.6 | The editor shall start from templates: chest, furnace-like machine, crafting, dialog, blank. | Should |
| FR-16.7 | Preview shall show the GUI as the game draws it, at each GUI scale, with sample items. | Must |
| FR-16.8 | Each piece shall have a name, and the mod shall link its button or value by that name. | Must |
| FR-16.9 | A GUI with slots opened from a block shall keep its items when closed, and drop them when the block is broken. | Must |
| FR-16.10 | Shift-click shall move items between the GUI and the player's inventory. | Must |
| FR-16.11 | The library shall show every GUI as a card with the mods that use it. | Must |

### FR-17 Custom code (F-41)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-17.1 | Open in editor shall open the project in a detected editor or one the creator chooses. | Must |
| FR-17.2 | Open folder shall show the project in the file manager. | Must |
| FR-17.3 | The system shall never overwrite, move or delete a file the creator wrote. | Must |
| FR-17.4 | When the creator's code handles an event, that event shall show as Custom with its file and line. | Must |
| FR-17.5 | Custom shall apply to that event only. Everything else about the element shall stay editable in the launcher. | Must |
| FR-17.6 | Removing the code shall bring back what was chosen in the launcher. | Must |
| FR-17.7 | Write it in code shall create the method in the creator's file, with a short comment, and open it there. | Must |
| FR-17.8 | Java files the launcher does not know shall be listed under Custom code. | Must |
| FR-17.9 | If a file written by the launcher was changed by hand, the system shall ask to keep it (Locked) or restore it. | Must |
| FR-17.10 | The launcher shall notice changes made outside when its window is focused again, and before a build. | Must |

### FR-18 Test and export (F-42)

Built: see the
[functional requirements](../product/functional-requirements.md#fr-18-test-and-export).
Left to do:

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-18.6 | Texture and block model changes shall reach the open game without a restart. | Could |

## 6. Non-functional requirements

The existing ones still apply: English and Spanish, keyboard use, light and dark
themes, 960 × 640 minimum window.

| ID | Requirement | Criterion |
|----|-------------|-----------|
| NFR-44 | Play mode must not get slower or heavier. | Develop screens load only when opened; no new work at start |
| NFR-45 | The model editor must feel smooth on a weak PC. | 30 frames per second while turning or moving 200 cubes that overlap little, drawn at half resolution until it stops ([measured](phase-0.md#1-the-3d-view)) |
| NFR-46 | It must work in every system web view. | No feature depends on WebGL |
| NFR-47 | Work must never be lost. | Saved by itself within a second; written to a temporary file, then renamed |
| NFR-48 | Hand-written code must be safe. | A test proves that no build, update or setting changes a file in `src/main` |
| NFR-49 | Opening someone else's mod project must not run code by surprise. | Gradle runs the project's own scripts, so the launcher asks for trust before the first build |
| NFR-50 | Names typed by the creator must not break or inject code. | IDs follow Minecraft's rules; text is escaped in Java and JSON; paths cannot leave the project |
| NFR-51 | Downloads must be announced. | The size of the build tools is shown before the first build: about 360 MB, and 650 MB on disk |
| NFR-52 | Building must work offline after the first time. | A second build works without a connection |
| NFR-53 | New services must be listed. | `services.gradle.org`, `maven.fabricmc.net` and `repo.maven.apache.org`, which are new, added to Networking and the privacy terms |
| NFR-54 | Generated code must be readable. | A modder can follow it: normal names, normal structure, no dependency on Udeos |
| NFR-55 | Every template must be tested. | A sample Fabric mod with one of each element builds in every test run |
| NFR-56 | A beginner must understand each option. | No code word on the surface without its explanation |
| NFR-57 | Exported mods must follow Mojang's terms. | Game textures and code are referenced, never copied into the `.jar` |

## 7. How it works

### What already exists and is reused

| Piece | Where | Used for |
|-------|-------|----------|
| Java with its compiler | `internal/jre` | Building. The Java that Mojang ships for Minecraft 26.x includes `javac` on Windows, macOS and Linux, so no extra JDK is needed |
| Loader installs, instances, launch | `internal/loader`, `instance`, `launch` | The test game |
| Addon installs | `internal/modinstall` | Fabric API in the test instance |
| 3D drawing without WebGL | `utils/model3d.ts` | The model editor's view |
| Pixel editor and layers | `utils/pixels.ts`, `usePainter` | Painting models and GUI backgrounds |
| Screen layouts and slot looks | `utils/guiTemplates.ts`, `slots.ts` | GUI templates and slots |
| Test instance, test world, live reload | `internal/core/testpack.go`, `internal/texpack` | Test in Minecraft |
| Saved versions | `internal/texpack/versions.go` | Versions of a mod |

### Projects on disk

```
models/<id>/            model.json: cubes, texture and what the game takes
guis/<id>/              gui.json, background.png
modprojects/<id>/
├── udeos.json          name, mod ID, loader, version, and which models and GUIs it uses
├── elements/           one settings file per block, item or mob
├── src/generated/      written by the launcher on every build; not meant to be edited
├── src/main/           the creator's code; the launcher creates a file once and never touches it again
└── build.gradle …      a normal Gradle project
```

A mod points to its models and GUIs, and each build copies their latest version
into `src/generated`. The project is therefore complete when opened elsewhere.

### How custom code is noticed

For each block, item or mob the launcher writes a **base class** in
`src/generated`, with everything chosen in the menus. Beside it, in `src/main`,
there is a small class that extends it and belongs to the creator:

```java
public class RubyCrateBlock extends RubyCrateBlockBase {
    // Your code goes here.
}
```

The base class has a constructor without parameters that fills in the block's
settings and ID. That is what lets the creator's class stay this short.

To change the right-click, the creator overrides the game's own method for it,
`useWithoutItem`. The launcher has a table that says which method belongs to which
event. It looks for those methods in the creator's class, and when it finds one,
that event shows as **Custom**.

- Java already gives the creator's method priority, so nothing has to be merged.
- Calling `super` inside the method also runs what was chosen in the launcher.
- Code in any other place still works. It appears under Custom code, but the
  launcher cannot say which event it belongs to.

MCreator, by comparison, locks the whole element once its code is edited by hand.
Here only that one event leaves the menus.

### Large blocks

A Minecraft block model can reach one block past each side, so it covers 3 × 3 × 3
at most, and the game treats the block as one space. A large block is therefore
one block with a **part** number, the way a door has two halves: every space holds
it with another number and draws its own cubes. They are placed and break together.
The creator never sees the parts.

### Mob models

The game uses a different kind of model for mobs: Java code instead of `.json`,
with its own way of laying out the texture (**box UV**). The type is therefore
chosen when the model is created, and turning a block into a mob is not offered.

### Fabric first

Every pair of loader and Minecraft version needs its own code templates, and new
Minecraft versions keep breaking them. This is the largest cost of the project, so
the first version has exactly one pair: Fabric on Minecraft 26.3.

- From 26.1 the game's code is no longer scrambled and Fabric uses Mojang's own
  names, so the code is easier to write, to read and to carry to other loaders.
- 26.3 also has builds of the other loaders, which keeps that door open. Check the
  version again when phase 3 starts: 26.4.1 was already out on 29 December 2026.
- Models, recipes, drops and names are game files, the same for every loader. They
  are written apart from the Fabric code. Nothing else is prepared for other
  loaders in advance.

## 8. Tasks

Each phase ends with something that can be used. Phases 1 to 5 give the example in
section 1.

### Phase 0: Prepare

- [x] Finish and merge the texture pack maker.
- [x] Try `model3d.ts` with 200 cubes on a weak PC. Decide if it is fast enough.
      Yes, with two changes in phase 2. Tried on a laptop's slowest cores, not on
      a real weak PC.
- [x] By hand, build a mod with one block using only the Java that Udeos downloads,
      on Linux. Write down the download size, disk use and time.
- [ ] The same on Windows and macOS. Their Java includes `javac`, but no build has
      run there yet.
- [x] By hand, write the base class and creator class of one block for Fabric, to
      confirm the custom code design.
- [x] Draw mockups of the mode switch, the three editors and the event rows.

### Phase 1: Play and Develop (F-35)

- [x] Add the switch to the sidebar, with both page lists and their main button.
      GUIs says "Soon" and cannot be opened until their phase
      gives them a `page` in `Sidebar.tsx` and `utils/modes.ts`.
- [x] Remember the mode and page per profile.
- [x] Move Texture packs from its own sidebar entry into Develop.
- [x] Update Back, the glossary and the navigation page.

### Phase 2: Block and item models (F-36, F-37)

- [x] Make `model3d.ts` faster: visit only the pixels of each side, draw near sides
      first, half resolution while moving.
- [x] Storage and library page.
- [x] Editor: cubes, groups, pivot points, undo, mirror.
- [x] Painting on the model, with automatic UV.
- [x] Large blocks: size in spaces and splitting, with a test for the split.
- [x] Ready-made shapes, starting from game models, `.json` import and export.
- [ ] What was left out: moving a side on the texture by hand (FR-12.6) and how the
      model looks in the hand and the inventory (FR-12.9).

### Phase 3: First mod (F-38, F-42)

- [x] Project creation for Fabric on Minecraft 26.3.
- [x] Blocks, items, recipes, drops, names, creative tab.
- [x] Choosing a model from the library.
- [x] Building, with progress, errors in plain words and Cancel. Stop Gradle when the
      launcher closes.
- [x] Test in Minecraft and Export.
- [x] The sample mod that builds in every test run (NFR-55), once its tools are
      downloaded with `UDEOS_MOD_TEST=1`.
- [x] Trust question, networking page and privacy terms.

### Phase 4: GUIs and events (F-39, F-40)

- [ ] GUI editor, templates and preview.
- [ ] Event rows with actions and conditions.
- [ ] Open a GUI, with storage and shift-click.
- [ ] Buttons and bars linked to actions and values.

### Phase 5: Custom code (F-41)

- [ ] Open in editor and Open folder.
- [ ] The table of events and methods, and finding them in the code.
- [ ] Custom rows, the Custom code list and Write it in code.
- [ ] Locked elements.
- [x] The test that proves creator files are never changed (NFR-48).

### Phase 6: Mobs

- [ ] Mob models, body types and the animation timeline.
- [ ] Mob element: behaviours, animations, drops, spawning, spawn egg.
- [ ] Tools, weapons and armor.

### Later: the other loaders

Not part of the first version. To decide once the Fabric one is in use.

- [ ] A second Minecraft version, to learn what an update really costs.
- [ ] NeoForge, then Forge. Quilt runs Fabric mods and has retired its own
      libraries, so it would be the Fabric project tested on Quilt.
- [ ] Copy a mod to another loader or version.

### With every phase

- [ ] English and Spanish text, a user guide page and an internals page.
- [ ] Move the finished requirements to `docs/product/`.

## 9. Not included

| Not included | Reason |
|--------------|--------|
| Blockbench inside the launcher | Its code is GPL v3 and Udeos is MIT. Opening its files is possible, using its code is not |
| A code editor inside the launcher | VS Code and IntelliJ IDEA already do it well |
| Programming with puzzle blocks | Events, actions and conditions cover the common cases; code covers the rest |
| Machines built from many separate blocks | A different feature. Large blocks cover what was asked |
| Map, biome and dimension makers | Not asked for: "maps" in the first request meant mobs |
| Bedrock Edition add-ons | Udeos is for Java Edition |
| Publishing to Modrinth from the launcher | Needs an account and a login. Export first |

## 10. Decisions

Agreed on 29 December 2026:

| Question | Answer |
|----------|--------|
| Names of the modes | Play and Develop |
| Loader in the first version | Fabric only |
| Minecraft versions in the first version | One, 26.3 |
| "Maps" in the first request | Mobs. No world editor |

Still open:

| Question | Suggested answer |
|----------|------------------|
| Should Blockbench files open in Udeos? | Later. The format has no full public description, so it can break |

## 11. Sources

Checked on 29 December 2026.

- [Minecraft Wiki: Model](https://minecraft.wiki/w/Model): model limits and rotation by version
- [Blockbench formats](https://www.blockbench.net/wiki/blockbench/formats), [`.bbmodel` format](https://www.blockbench.net/wiki/docs/bbmodel) and [source and licence](https://github.com/JannisX11/blockbench)
- [Fabric: container menus](https://docs.fabricmc.net/develop/blocks/container-menus), [first entity](https://docs.fabricmc.net/develop/entities/first-entity) and [the end of obfuscation](https://fabricmc.net/2025/10/31/obfuscation.html)
- [NeoForge: interactions](https://docs.neoforged.net/docs/items/interactions), [menus](https://docs.neoforged.net/docs/inventories/menus) and [26.1 release](https://neoforged.net/news/26.1release/)
- [Quilt: non-obfuscated updates](https://quiltmc.org/en/blog/2026-02-03-non-obfuscated-updates/)
- [MCreator: interface overview](https://mcreator.net/wiki/interface-overview): mod elements and locked code
- [Minecraft EULA](https://www.minecraft.net/en-us/eula): what a mod may contain. Read through search results only; read the full text before the first export ships
