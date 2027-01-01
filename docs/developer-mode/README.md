# Developer mode: plan

Status: the Play and Develop modes (phase 1), block and item models (phase 2),
the first mods (phase 3), GUIs and events (phase 4), custom code (phase 5) and mobs, tools and armor (phase 6) are built.
What each phase left out, and the other loaders, are planned. The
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
| [UC-20](../product/use-cases.md#uc-20-make-and-animate-a-mob-model) | Make and animate a mob model (built) | Creator | Should |
| [UC-21](../product/use-cases.md#uc-21-create-a-mod) | Create a mod (built) | Creator | Must |
| [UC-22](../product/use-cases.md#uc-22-add-a-block-with-a-model-from-models) | Add a block with a model from Models (built) | Creator | Must |
| [UC-23](../product/use-cases.md#uc-23-make-a-block-react-to-the-player) | Make a block react to the player (built) | Creator | Must |
| [UC-24](../product/use-cases.md#uc-24-make-a-gui-and-use-it-in-a-mod) | Make a GUI and use it in a mod (built) | Creator | Must |
| [UC-25](../product/use-cases.md#uc-25-add-behaviour-by-hand) | Add behaviour by hand (built) | Modder | Must |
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

## 5. Functional requirements

Must: the feature does not work without it. Should: important, but it can come
later. Could: nice to have.

FR-11 (the two modes) is built: see the
[functional requirements](../product/functional-requirements.md#fr-11-play-and-develop).

### FR-12 Model maker (F-36, F-37)

Block, item and mob models are built: see the
[functional requirements](../product/functional-requirements.md#fr-12-model-maker).
Left to do:

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-12.6 | Moving a side's place on the texture by hand shall be possible. | Must |
| FR-12.9 | The editor shall set how the model looks in the hand, in the inventory, on the ground and in an item frame. Until then it looks like any block of the game. | Should |
| FR-12.20 | The system shall import Blockbench `.bbmodel` files. | Could |

### FR-13 Mod projects and FR-14 Mod elements (F-38)

Creating, opening, building and exporting Fabric mods with blocks, items, mobs, tools,
armor and recipes is built: see the
[functional requirements](../product/functional-requirements.md#fr-13-mod-projects).
Left to do:

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-13.6 | The system shall keep versions of a project and go back to one, as texture packs do. | Should |
| FR-13.7 | Later: the system shall create mods for NeoForge, Forge and Quilt, and copy a mod to another loader or version, listing what will not carry over. | Could |

### FR-15 Events and actions (F-39)

Built: see the
[functional requirements](../product/functional-requirements.md#fr-15-events-and-actions).

### FR-16 GUI maker (F-40)

Built: see the
[functional requirements](../product/functional-requirements.md#fr-16-gui-maker).

### FR-17 Custom code (F-41)

Built: see the
[functional requirements](../product/functional-requirements.md#fr-17-custom-code).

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
guis/<id>/              gui.json: pieces, paint and what the game draws
modprojects/<id>/
├── udeos.json          name, mod ID, loader, version, and which models and GUIs it uses
├── elements/           one settings file per block, item or mob
├── src/generated/      written by the launcher on every build; not meant to be edited
├── generated.json      what was written there, to notice changes made by hand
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

- [x] GUI editor, templates and preview.
- [x] Event rows with actions and conditions.
- [x] Open a GUI, with storage and shift-click.
- [x] Buttons and bars linked to actions and values.

### Phase 5: Custom code (F-41)

- [x] Open in editor and Open folder.
- [x] The table of events and methods, and finding them in the code.
- [x] Custom rows, the Custom code list and Write it in code.
- [x] Locked elements.
- [x] The test that proves creator files are never changed (NFR-48).

### Phase 6: Mobs

- [x] Mob models, body types and the animation timeline.
- [x] Mob element: behaviours, animations, drops, spawning, spawn egg.
- [x] Tools, weapons and armor.
- [ ] What was left out: groups inside groups, seeing painted armor on a player before the
      game opens, and opening Blockbench files (FR-12.20).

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
