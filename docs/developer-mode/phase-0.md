# Developer mode: phase 0 results

Checked on 29 December 2026, before writing any of [Developer mode](README.md).

| Question | Answer |
|----------|--------|
| Is the 3D view fast enough for 200 cubes? | Yes, after two changes to `model3d.ts`. No WebGL needed |
| Can a mod be built with only the Java that Udeos downloads? | Yes on Linux. Windows and macOS still have to be tried |
| Does the base class and creator class design work? | Yes, proved inside the game |
| What will it look like? | [Mockups](../design-planning/developer-mode.html) |

## 1. The 3D view

200 cubes with a 64 × 64 texture and the pixel grid on, in a view of 860 × 620.
Milliseconds to draw once, the middle of 15 tries:

| Model | Where | Today | Faster code | Faster code, half resolution |
|-------|-------|------:|------------:|-----------------------------:|
| Small cubes (1 to 5 pixels) | Linux web view, laptop | 31 | 20 | 6 |
| | Linux web view, slow cores | 66 | 40 | 14 |
| | Chrome, laptop | 18 | 15 | 4 |
| | Chrome, slow cores | 40 | 31 | 10 |
| Cubes that overlap a lot (2 to 10 pixels) | Linux web view, laptop | 93 | 55 | 17 |
| | Linux web view, slow cores | 192 | 102 | 35 |
| | Chrome, laptop | 47 | 38 | 11 |
| | Chrome, slow cores | 96 | 74 | 25 |

The laptop has a Core Ultra 5 125H. "Slow cores" are its two 2.5 GHz low-power
cores, standing in for a weak PC. Chrome shares its engine with the web view on
Windows. macOS was not measured.

`ModelView` rests after each drawing for as long as the drawing took, so 30 frames
per second needs about 16 ms per drawing. Today's code misses that even on the
laptop. Phase 2 therefore starts with:

1. **Faster code.** Work out where each row of a side starts and ends instead of
   testing every pixel of the rectangle around it, and draw near sides first so
   hidden ones are skipped. In a trial it changed 0.07 % of the pixels, where two
   sides meet at the same depth.
2. **Half resolution while something moves**, full resolution when it stops.

A model of many cubes stacked inside each other stays below 30 on a weak PC even
so. Building the sides from the cubes (3 ms at most) and lighting the hovered
pixel (2 ms) are not a problem.

## 2. Building a mod

A Fabric mod for 26.3 with three blocks, built with Gradle and the Java that Udeos
installs for the game (`java-runtime-epsilon`, 25.0.5.1). No other Java was used.

| Piece | Version |
|-------|---------|
| Gradle | 9.9.4 |
| Fabric Loom (`net.fabricmc.fabric-loom`) | 1.20.2 |
| Fabric Loader | 0.20.1 |
| Fabric API | 0.170.0+26.3 |

| What | Linux |
|------|-------|
| Download: Gradle | 135 MB |
| Download: the first build (game, Loom, libraries) | about 225 MB |
| Download: Java, if no 26.x version is installed yet | 116 MB (Windows 106, macOS 109 to 112) |
| Disk, shared by all mods | about 575 MB |
| Disk, each mod's `.gradle` folder | 77 MB |
| First build | 2 min 50 s, nearly all of it downloading at about 1.5 MB/s |
| Clean build, Gradle not running yet | 7 s (20 s on the slow cores) |
| Build after one change, Gradle running | 2 s (4 s on the slow cores) |
| Clean build with the network off | Works, with and without `--offline` |
| Memory Gradle keeps while it waits for the next build | about 500 MB |

What phase 3 has to do because of this:

- Run Gradle with `JAVA_HOME` set to the runtime's folder. On macOS that is
  `jre.bundle/Contents/Home` inside it.
- Give Gradle its own `GRADLE_USER_HOME` inside the launcher's data folder, so it
  never touches a developer's own `~/.gradle`.
- Stop Gradle when the launcher closes, because of the memory it keeps.
- `javac` errors come as `File.java:15: error: cannot find symbol`, so the file and
  line for FR-18.5 can be read from the output.

Hosts used: `services.gradle.org`, `maven.fabricmc.net`, `repo.maven.apache.org`,
`libraries.minecraft.net`, `piston-meta.mojang.com` and `piston-data.mojang.com`.

**Still to do:** the same build on Windows and macOS. Mojang's file lists for both
include `javac` and the files it needs, but that is all that is known.

## 3. Base class and creator class

The launcher writes this in `src/generated/java`:

```java
public abstract class RubyCrateBlockBase extends Block {
	protected RubyCrateBlockBase() {
		super(BlockBehaviour.Properties.of()
			.setId(ResourceKey.create(Registries.BLOCK, Identifier.fromNamespaceAndPath(RubyMod.MOD_ID, "ruby_crate")))
			.strength(2.5F)
			.sound(SoundType.WOOD));
	}

	@Override
	protected InteractionResult useWithoutItem(BlockState state, Level level, BlockPos pos, Player player, BlockHitResult hit) {
		// what was chosen in the menus
		return InteractionResult.SUCCESS;
	}
}
```

The creator owns this one, in `src/main/java`:

```java
public class RubyCrateBlock extends RubyCrateBlockBase {
	// Your code goes here.
}
```

`build.gradle` joins the two folders:

```groovy
sourceSets.main {
	java.srcDir 'src/generated/java'
	resources.srcDir 'src/generated/resources'
}
```

Fabric's game tests right-clicked three blocks in a running 26.3 server:

| Creator's class | What ran |
|-----------------|----------|
| Empty | What was chosen in the menus |
| Has its own `useWithoutItem` | Only the creator's code |
| Has its own, and calls `super.useWithoutItem(…)` | Both |
| Its `useWithoutItem` was deleted again | What was chosen in the menus |

The constructor without parameters matters. If the base class asked for the
settings instead, every creator class would need a constructor of its own.

These methods for block events exist in 26.3 with names that can go in the event
table: `useWithoutItem`, `useItemOn`, `attack`, `stepOn`, `setPlacedBy`,
`playerWillDestroy`, `neighborChanged`, `randomTick` and `tick`.
