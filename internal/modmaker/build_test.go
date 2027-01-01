package modmaker

import (
	"fmt"
	"math"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"

	"udeos/launcher/internal/download"
	"udeos/launcher/internal/jre"
	"udeos/launcher/internal/loader"
	"udeos/launcher/internal/paths"
)

// gameTests run inside the game's own test server, against the sample mod.
const gameTests = `package com._new.ruby_mod;

import net.fabricmc.fabric.api.gametest.v1.GameTest;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.gametest.framework.GameTestHelper;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;

public class SampleTest {
	private static final BlockPos POS = new BlockPos(3, 2, 3);

	private static BlockState place(GameTestHelper h, float yaw) {
		Player player = h.makeMockPlayer(GameType.CREATIVE);
		player.setYRot(yaw);
		BlockPos pos = h.absolutePos(POS);
		var context = new BlockPlaceContext(player, InteractionHand.MAIN_HAND, new ItemStack(ModBlocks.SOFA), new BlockHitResult(Vec3.atCenterOf(pos), Direction.UP, pos, false));
		BlockState state = ModBlocks.SOFA.getStateForPlacement(context);
		if (state != null) {
			h.getLevel().setBlockAndUpdate(pos, state);
			ModBlocks.SOFA.setPlacedBy(h.getLevel(), pos, state, player, new ItemStack(ModBlocks.SOFA));
		}
		return state;
	}

	/** Yaw 180 looks north, so the sofa faces south and its second space, east of the first when it faces north, is to the west. */
	@GameTest
	public void largeBlockIsPlacedAndBreaksAsOne(GameTestHelper h) {
		h.assertTrue(place(h, 180) != null, "there is room");
		h.assertBlockPresent(ModBlocks.SOFA, POS.west());
		h.assertBlockPresent(ModBlocks.SOFA, POS.west().above());
		h.assertBlockPresent(Blocks.AIR, POS.east());
		h.getLevel().destroyBlock(h.absolutePos(POS.west()), true);
		h.assertBlockPresent(Blocks.AIR, POS);
		h.assertBlockPresent(Blocks.AIR, POS.west().above());
		h.assertItemEntityCountIs(ModBlocks.SOFA.asItem(), POS, 4, 1);
		h.succeed();
	}

	@GameTest
	public void largeBlockNeedsRoom(GameTestHelper h) {
		h.setBlock(POS.west().above(), Blocks.STONE);
		h.assertTrue(place(h, 180) == null, "one of its spaces is taken");
		h.succeed();
	}

	@GameTest
	public void shapes(GameTestHelper h) {
		BlockState wire = ModBlocks.WIRE.defaultBlockState(), chair = ModBlocks.CHAIR.defaultBlockState().setValue(com._new.ruby_mod.block.ChairBlockBase.FACING, Direction.EAST);
		h.assertTrue(wire.getCollisionShape(h.getLevel(), BlockPos.ZERO).isEmpty(), "the wire can be walked through");
		h.assertTrue(!wire.getShape(h.getLevel(), BlockPos.ZERO).isEmpty(), "and still be pointed at");
		// Facing north the back is at the south, so facing east it is at the west. max takes z before x.
		h.assertTrue(chair.getCollisionShape(h.getLevel(), BlockPos.ZERO).max(Direction.Axis.Y, 0.5, 0.1) == 1.0, "back at the west");
		h.assertTrue(chair.getCollisionShape(h.getLevel(), BlockPos.ZERO).max(Direction.Axis.Y, 0.5, 0.9) == 0.5, "seat at the east");
		h.succeed();
	}

	private static com._new.ruby_mod.gui.GuiMenu openPress(GameTestHelper h, net.minecraft.server.level.ServerPlayer player, BlockPos pos) {
		BlockPos at = h.absolutePos(pos);
		player.setPos(Vec3.atCenterOf(at.above()));
		h.getLevel().getBlockState(at).useWithoutItem(h.getLevel(), player, new BlockHitResult(Vec3.atCenterOf(at), Direction.UP, at, false));
		return (com._new.ruby_mod.gui.GuiMenu) player.containerMenu;
	}

	private static com._new.ruby_mod.event.Memory memory(GameTestHelper h, BlockPos pos) {
		return ((com._new.ruby_mod.event.ModBlockEntity) h.getLevel().getBlockEntity(h.absolutePos(pos))).memory;
	}

	@GameTest(maxTicks = 200)
	public void machineWorksAlsoWhenClosed(GameTestHelper h) {
		h.setBlock(POS, ModBlocks.MACHINE);
		var player = h.makeMockServerPlayerInLevel();
		var menu = openPress(h, player, POS);
		var gui = ModGuis.PRESS;
		int bag = gui.size(); // the first of the player's own slots
		player.getInventory().setItem(9, new ItemStack(ModItems.RUBY, 2));
		player.getInventory().setItem(10, new ItemStack(net.minecraft.world.item.Items.COAL));
		player.getInventory().setItem(11, new ItemStack(net.minecraft.world.item.Items.DIRT));
		for (int i = 0; i < 3; i++) menu.clicked(bag + i, 0, net.minecraft.world.inventory.ContainerInput.QUICK_MOVE, player);
		h.assertTrue(menu.getSlot(gui.slotsOf("input")[0]).getItem().is(ModItems.RUBY), "shift-click put the rubies in");
		h.assertTrue(menu.getSlot(gui.slotsOf("fuel")[0]).getItem().is(net.minecraft.world.item.Items.COAL), "and the coal where fuel goes");
		h.assertTrue(!menu.getSlot(bag + 2).getItem().isEmpty(), "nothing takes dirt");
		h.assertTrue(!menu.getSlot(gui.slotsOf("output")[0]).mayPlace(new ItemStack(ModItems.RUBY)), "nothing goes in the output");
		h.assertTrue(memory(h, POS).get("total") == 1 && memory(h, POS).get("seen") == 1, "put and opened ran");
		menu.clickMenuButton(player, 1);
		h.assertTrue(memory(h, POS).get("is_on") == 1, "the switch is on");
		menu.clickMenuButton(player, 0);
		player.closeContainer();
		h.runAfterDelay(20, () -> h.assertTrue(memory(h, POS).get("progress") > 20 && memory(h, POS).get("progress") < 80, "half way: " + memory(h, POS).get("progress")));
		h.runAfterDelay(60, () -> {
			var again = openPress(h, player, POS);
			h.assertTrue(again.getSlot(gui.slotsOf("output")[0]).getItem().is(ModItems.RUBY_APPLE), "an apple came out");
			h.assertTrue(again.getSlot(gui.slotsOf("input")[0]).getItem().getCount() == 1, "for one ruby");
			h.assertTrue(memory(h, POS).get("made") == 1 && memory(h, POS).get("progress") == 0, "counted");
			// What the world saves is what it loads.
			var entity = h.getLevel().getBlockEntity(h.absolutePos(POS));
			var copy = (com._new.ruby_mod.event.ModBlockEntity) net.minecraft.world.level.block.entity.BlockEntity.loadStatic(entity.getBlockPos(), entity.getBlockState(), entity.saveWithFullMetadata(h.getLevel().registryAccess()), h.getLevel().registryAccess());
			h.assertTrue(copy.memory.get("made") == 1 && copy.memory.items("press", gui.size()).getItem(gui.slotsOf("output")[0]).is(ModItems.RUBY_APPLE), "saved");
			again.clicked(gui.slotsOf("output")[0], 0, net.minecraft.world.inventory.ContainerInput.QUICK_MOVE, player);
			h.assertTrue(memory(h, POS).get("made") == 0, "taken ran");
			h.getLevel().destroyBlock(h.absolutePos(POS), false);
			h.assertTrue(!again.stillValid(player), "the screen closes with the block");
			h.assertItemEntityCountIs(ModItems.RUBY, POS, 3, 1);
			h.succeed();
		});
	}

	@GameTest(maxTicks = 200)
	public void timeAndRedstone(GameTestHelper h) {
		h.setBlock(POS, ModBlocks.MACHINE);
		h.setBlock(POS.east(), Blocks.REDSTONE_BLOCK);
		h.assertTrue(memory(h, POS).get("pulses") == 1, "on");
		h.setBlock(POS.east(), Blocks.AIR);
		h.assertTrue(memory(h, POS).get("pulses") == 11, "off");
		h.runAfterDelay(110, () -> {
			h.assertTrue(memory(h, POS).get("seconds") == 3, "counts to three and stops: " + memory(h, POS).get("seconds"));
			h.succeed();
		});
	}

	@GameTest
	public void largeBlockHasOneMemory(GameTestHelper h) {
		place(h, 180);
		var player = h.makeMockServerPlayerInLevel();
		var menu = openPress(h, player, POS.west().above());
		h.assertTrue(menu.pos.equals(h.absolutePos(POS)), "the first part has it");
		h.assertTrue(h.getLevel().getBlockEntity(h.absolutePos(POS.west())) == null, "and no other");
		h.setBlock(POS.west().west(), Blocks.REDSTONE_BLOCK);
		h.assertTrue(memory(h, POS).get("pulses") == 1, "redstone at another part");
		h.succeed();
	}

	/** Every action and condition there is, run once. */
	@GameTest(maxTicks = 3000)
	public void everyAction(GameTestHelper h) {
		h.setBlock(POS, ModBlocks.EVERY);
		var player = h.makeMockServerPlayerInLevel();
		player.setGameMode(GameType.SURVIVAL);
		player.setPos(Vec3.atCenterOf(h.absolutePos(POS.above(3))));
		double y = player.getY();
		var state = h.getBlockState(POS);
		state.getBlock().setPlacedBy(h.getLevel(), h.absolutePos(POS), state, player, ItemStack.EMPTY);
		h.assertBlockPresent(Blocks.STONE, POS.above());
		h.assertBlockPresent(Blocks.GOLD_BLOCK, POS.above(2));
		h.assertTrue(player.getY() > y + 0.9, "moved up by one");
		h.assertTrue(player.hasEffect(net.minecraft.world.effect.MobEffects.SPEED), "effect");
		h.assertTrue(memory(h, POS).get("seen") == 0, "started and stopped a bar");
		h.assertTrue(memory(h, POS).items("press", ModGuis.PRESS.size()).getItem(0).isEmpty(), "put in and taken out");
		h.assertEntityPresent(net.minecraft.world.entity.EntityTypes.PIG);
		player.setItemInHand(InteractionHand.MAIN_HAND, new ItemStack(net.minecraft.world.item.Items.STICK));
		state.useItemOn(player.getMainHandItem(), h.getLevel(), player, InteractionHand.MAIN_HAND, new BlockHitResult(Vec3.ZERO, Direction.UP, h.absolutePos(POS), false));
		h.assertTrue(memory(h, POS).get("poked") == 1, "used with a stick");
		state.attack(h.getLevel(), h.absolutePos(POS), player);
		state.getBlock().playerWillDestroy(h.getLevel(), h.absolutePos(POS), state, player);
		// Far from the middle of the world too, once it has loaded.
		var far = new BlockPos(12_000_000, 80, -12_000_000);
		h.getLevel().setChunkForced(far.getX() >> 4, far.getZ() >> 4, true);
		h.succeedWhen(() -> {
			com._new.ruby_mod.event.Event.at(h.getLevel(), far, null, null).summon("here", "minecraft:cow");
			h.assertTrue(!h.getLevel().getEntitiesOfClass(net.minecraft.world.entity.Entity.class, new net.minecraft.world.phys.AABB(far).inflate(2)).isEmpty(), "summoned far away");
		});
	}

	@GameTest(maxTicks = 100)
	public void aGuiWithoutABlockGivesItemsBack(GameTestHelper h) {
		var player = h.makeMockServerPlayerInLevel();
		player.setGameMode(GameType.SURVIVAL);
		player.setItemInHand(InteractionHand.MAIN_HAND, new ItemStack(ModItems.WAND));
		player.getMainHandItem().use(h.getLevel(), player, InteractionHand.MAIN_HAND);
		var menu = (com._new.ruby_mod.gui.GuiMenu) player.containerMenu;
		menu.getSlot(0).set(new ItemStack(ModItems.RUBY));
		menu.clickMenuButton(player, 0);
		menu.getSlot(0).set(new ItemStack(ModItems.RUBY));
		h.runAfterDelay(50, () -> {
			menu.broadcastChanges();
			player.closeContainer();
			h.assertTrue(player.getInventory().contains(new ItemStack(ModItems.RUBY)), "the ruby came back");
			h.assertTrue(player.getInventory().contains(s -> s.is(net.minecraft.world.item.Items.APPLE)), "use ran");
			h.succeed();
		});
	}

	private static <T extends net.minecraft.world.entity.Mob> T spawn(GameTestHelper h, net.minecraft.world.entity.EntityType<T> type) {
		for (int x = 0; x < 8; x++) for (int z = 0; z < 8; z++) h.setBlock(new BlockPos(x, 1, z), Blocks.STONE);
		return h.spawn(type, POS);
	}

	@GameTest(maxTicks = 200)
	public void mobDoesWhatWasChosen(GameTestHelper h) {
		h.getLevel().getServer().setDifficulty(net.minecraft.world.Difficulty.EASY, true);
		var golem = spawn(h, ModMobs.GOLEM);
		var stick = net.minecraft.world.item.Items.STICK;
		h.assertTrue(golem.getMaxHealth() == 40 && golem.getArmorValue() == 4, "health and armor");
		golem.setNoAi(true);
		var player = h.makeMockServerPlayerInLevel();
		player.setGameMode(GameType.SURVIVAL);
		player.setPos(golem.position().add(1, 0, 0));
		h.runAfterDelay(5, () -> {
			h.assertItemEntityCountIs(stick, POS, 5, 4); // appears
			h.assertBlockPresent(Blocks.GOLD_BLOCK, POS.below());
			golem.interact(player, InteractionHand.MAIN_HAND, Vec3.ZERO);
			h.assertItemEntityCountIs(stick, POS, 5, 5); // use
			golem.doHurtTarget(h.getLevel(), h.spawn(net.minecraft.world.entity.EntityTypes.PIG, POS));
			h.assertItemEntityCountIs(stick, POS, 5, 10); // attacks
			golem.hurtServer(h.getLevel(), h.getLevel().damageSources().playerAttack(player), 5);
			h.assertItemEntityCountIs(stick, POS, 5, 12); // hurt
		});
		h.runAfterDelay(40, () -> {
			h.assertTrue(golem.hasEffect(net.minecraft.world.effect.MobEffects.GLOWING), "them is the mob");
			golem.hurtServer(h.getLevel(), h.getLevel().damageSources().playerAttack(player), 1000);
			h.assertItemEntityCountIs(stick, POS, 5, 15); // dies, and not hurt again
			h.assertItemEntityCountIs(ModItems.RUBY, POS, 5, 2);
			h.assertItemEntityNotPresent(net.minecraft.world.item.Items.BONE);
			h.succeed();
		});
	}

	@GameTest(maxTicks = 300)
	public void mobsMove(GameTestHelper h) {
		var wisp = spawn(h, ModMobs.WISP);
		h.assertTrue(wisp.getBbWidth() == 0.5F, "its own width");
		h.assertTrue(ModMobs.GOLEM.getWidth() == 0.9F && ModMobs.GOLEM.getHeight() == 1.8F, "the model's size");
		Vec3 from = wisp.position();
		wisp.getNavigation().moveTo(from.x + 2, from.y + 3, from.z + 2, 1);
		for (int x = 5; x < 8; x++) for (int y = 1; y < 4; y++) for (int z = 5; z < 8; z++) h.setBlock(new BlockPos(x, y, z), Blocks.WATER);
		var carp = h.spawn(ModMobs.CARP, new BlockPos(6, 2, 6));
		h.assertTrue(carp.canBreatheUnderwater(), "breathes water");
		Vec3 start = carp.position();
		h.succeedWhen(() -> {
			h.assertTrue(wisp.position().distanceTo(from) > 1, "it flew " + wisp.position().distanceTo(from));
			h.assertTrue(carp.position().distanceTo(start) > 0.4, "it swam " + carp.position().distanceTo(start));
		});
	}

	@GameTest
	public void mobsAndGearAreKnownToTheGame(GameTestHelper h) {
		for (String voice : "VOICES".split(" ")) for (String what : new String[] {"ambient", "hurt", "death"})
			h.assertTrue(BuiltInRegistries.SOUND_EVENT.containsKey(net.minecraft.resources.Identifier.parse("minecraft:entity." + voice + "." + what)), voice + " " + what);
		h.assertTrue(net.minecraft.world.item.SpawnEggItem.getType(new ItemStack(ModMobs.GOLEM_SPAWN_EGG)) == ModMobs.GOLEM, "egg");
		var plains = h.getLevel().registryAccess().lookupOrThrow(net.minecraft.core.registries.Registries.BIOME).getOrThrow(net.minecraft.world.level.biome.Biomes.PLAINS).value();
		var spawns = plains.getAttributes().applyModifier(net.minecraft.world.attribute.EnvironmentAttributes.NATURAL_MOB_SPAWNS, net.minecraft.world.level.biome.MobSpawnSettings.EMPTY);
		h.assertTrue(spawns.getMobsInCategory(net.minecraft.world.entity.MobCategory.MONSTER).unwrap().stream().anyMatch(w -> w.value().type() == ModMobs.GOLEM), "it appears in plains");
		var pick = new ItemStack(ModItems.RUBY_PICKAXE);
		h.assertTrue(pick.getMaxDamage() == 321 && pick.isCorrectToolForDrops(Blocks.DIAMOND_ORE.defaultBlockState()) && !pick.isCorrectToolForDrops(Blocks.OBSIDIAN.defaultBlockState()), "an iron pickaxe");
		h.assertTrue(pick.getDestroySpeed(Blocks.STONE.defaultBlockState()) == 7, "its speed");
		h.assertTrue(new ItemStack(ModItems.RUBY_SWORD).is(net.minecraft.tags.ItemTags.SWORDS) && pick.isValidRepairItem(new ItemStack(ModItems.RUBY)), "tags and repair");
		var player = h.makeMockServerPlayerInLevel();
		player.setItemInHand(InteractionHand.MAIN_HAND, new ItemStack(ModItems.RUBY_SWORD));
		player.setItemSlot(net.minecraft.world.entity.EquipmentSlot.CHEST, new ItemStack(ModItems.RUBY_CHESTPLATE));
		player.doTick();
		h.runAfterDelay(1, () -> {
			h.assertTrue(player.getAttributeValue(net.minecraft.world.entity.ai.attributes.Attributes.ATTACK_DAMAGE) == 6.5 && Math.abs(player.getAttributeValue(net.minecraft.world.entity.ai.attributes.Attributes.ATTACK_SPEED) - 1.6) < 0.01, "a sword: " + player.getAttributeValue(net.minecraft.world.entity.ai.attributes.Attributes.ATTACK_DAMAGE));
			h.assertTrue(player.getArmorValue() == 5 && new ItemStack(ModItems.RUBY_CHESTPLATE).getMaxDamage() == 321, "a chestplate");
			h.succeed();
		});
	}

	@GameTest
	public void everythingIsThere(GameTestHelper h) {
		h.assertTrue(BuiltInRegistries.CREATIVE_MODE_TAB.containsKey(RubyMod.id("tab")), "tab");
		var recipes = h.getLevel().getServer().getRecipeManager().getRecipes().stream().filter(r -> r.id().identifier().getNamespace().equals("ruby_mod")).count();
		h.assertTrue(recipes == 4, "recipes: " + recipes);
		h.succeed();
	}
}
`

// mobCheck prints every corner of a mob's model, as the game itself places it, at the moments it is asked for.
const mobCheck = `package com._new.ruby_mod.mob;

import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.model.geom.ModelPart;

public class MobCheck {
	public static void main(String[] args) {
		// The class that draws it: at rest its head only turns to what it looks at, and a hit plays from its start.
		ModelPart body = GolemModel.createBodyLayer().bakeRoot(), head = body.getChild("cabeza_n");
		float still = head.yRot;
		var model = new ModMobModel(body, GolemModel.ANIMATIONS, "", "walk", "cabeza_n");
		var state = new ModMobState(2);
		state.yRot = 90;
		model.setupAnim(state);
		float look = head.yRot - still, y = head.y;
		state.playing[1].start(0);
		state.ageInTicks = 2;
		model.setupAnim(state);
		System.out.println("DRAWN " + (Math.abs(look - Math.PI / 2) < 1e-4 && Math.abs(y - head.y - 3) < 1e-3 && Math.abs(head.yRot - still - look) < 1e-4));
		for (String arg : args) {
			String[] at = arg.split(":", -1);
			ModelPart root = GolemModel.createBodyLayer().bakeRoot();
			if (!at[0].isEmpty()) GolemModel.ANIMATIONS.get(at[0]).bake(root).apply(Math.round(Double.parseDouble(at[1]) * 1000), 1);
			root.visit(new PoseStack(), (pose, path, index, cube) -> {
				for (var side : cube.polygons) for (var v : side.vertices()) {
					var p = pose.pose().transformPosition(v.worldX(), v.worldY(), v.worldZ(), new org.joml.Vector3f());
					System.out.println("CORNER " + arg + " " + p.x() * 16 + " " + p.y() * 16 + " " + p.z() * 16 + " " + v.u() + " " + v.v());
				}
			});
		}
	}
}
`

func quotedArgs(p probed) string {
	var out []string
	for _, at := range p.Probes {
		out = append(out, fmt.Sprintf("'%s:%g'", at.Animation, at.T))
	}
	return strings.Join(out, ", ")
}

// sameMob compares what the game made of a mob with what the editor showed.
func sameMob(t *testing.T, p probed, log string) {
	t.Helper()
	got := map[string][][5]float64{}
	for _, l := range strings.Split(log, "\n") {
		if w := strings.Fields(l); len(w) == 7 && w[0] == "CORNER" {
			var c [5]float64
			for i := range c {
				c[i], _ = strconv.ParseFloat(w[i+2], 64)
			}
			got[w[1]] = append(got[w[1]], c)
		}
	}
	for _, at := range p.Probes {
		name := fmt.Sprintf("%s:%g", at.Animation, at.T)
		left := got[name]
		if len(left) != len(at.Corners) {
			t.Errorf("%s has %d corners in the game and %d in the editor", name, len(left), len(at.Corners))
			continue
		}
		missing := 0
		for _, c := range at.Corners {
			i := slices.IndexFunc(left, func(o [5]float64) bool {
				for k := range c {
					if by := []float64{0.02, 0.02, 0.02, 1e-3, 1e-3}[k]; math.Abs(c[k]-o[k]) > by {
						return false
					}
				}
				return true
			})
			if i < 0 {
				if missing++; missing == 1 {
					t.Errorf("%s: the game has no corner at %v", name, c)
				}
				continue
			}
			left = slices.Delete(left, i, i+1)
		}
		if missing > 0 {
			t.Errorf("%s: %d of %d corners differ", name, missing, len(at.Corners))
		}
	}
}

// TestSampleModBuilds builds the sample mod for real and tries it in the game
// (NFR-55). Its tools take about 400 MB, so they are only downloaded when asked
// with UDEOS_MOD_TEST=1; once they are there it runs every time.
func TestSampleModBuilds(t *testing.T) {
	cache, err := os.UserCacheDir()
	if err != nil {
		t.Skip(err)
	}
	root := filepath.Join(cache, "udeos-mod-test")
	b := &Builder{Home: filepath.Join(root, "gradle")}
	if !b.Ready() && os.Getenv("UDEOS_MOD_TEST") == "" {
		t.Skip("the build tools are not here: run once with UDEOS_MOD_TEST=1 to download them (about 400 MB)")
	}
	java, err := jre.New(paths.FromRoot(root), func(download.Progress) {}).Ensure(t.Context(), "java-runtime-epsilon")
	if err != nil {
		t.Fatal(err)
	}
	java = loader.ConsoleJava(java)
	defer b.Stop()
	s, m := sample(t, t.TempDir())
	var steps []string
	run := func() Result {
		t.Helper()
		r, err := b.Build(t.Context(), s, m.ID, java, func(p Progress) {
			if len(steps) == 0 || steps[len(steps)-1] != p.Step {
				steps = append(steps, p.Step)
			}
		})
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	if r := run(); r.Jar == "" {
		t.Fatalf("problems %v, faults %v, %s\n%s", r.Problems, r.Faults, r.Message, r.Log)
	}
	t.Log("steps:", steps)

	dir := s.Dir(m.ID)
	broken := filepath.Join(dir, "src/main/java/com/_new/ruby_mod/item/RubyItem.java")
	good, _ := os.ReadFile(broken)
	_ = os.WriteFile(broken, []byte(strings.Replace(string(good), "// Your code goes here.", "int x = oops;", 1)), 0o644)
	if r := run(); r.Jar != "" || len(r.Faults) != 1 || r.Faults[0].Element != "ruby" || r.Faults[0].Line != 4 {
		t.Errorf("a mistake in the creator's code: %+v", r)
	}
	_ = os.WriteFile(broken, good, 0o644)

	// Every event written in code too: each method compiles, and what was chosen in the launcher still runs.
	all, _ := s.Elements(m.ID)
	for _, e := range all {
		for on := range happenings[e.Kind] {
			if _, err := s.WriteEvent(m.ID, e.ID, on); err != nil {
				t.Fatal(err)
			}
		}
	}
	if p, err := s.Generate(m.ID); err != nil || len(p) > 0 {
		t.Fatal(p, err)
	}

	p := probe(t)
	// The same project with the tests in it, in the game's test server.
	gradle, _ := os.ReadFile(filepath.Join(dir, "build.gradle"))
	_ = os.WriteFile(filepath.Join(dir, "build.gradle"), append(gradle, "\nloom.runs { gameTest { server(); property 'fabric-api.gametest'; runDir 'build/gametest' } }\ntasks.register('mobCheck', JavaExec) { classpath = sourceSets.main.runtimeClasspath; mainClass = 'com._new.ruby_mod.mob.MobCheck'; args "+quotedArgs(p)+" }\n"...), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "src/main/java/com/_new/ruby_mod/SampleTest.java"), []byte(strings.Replace(gameTests, "VOICES", strings.Join(voices, " "), 1)), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "src/main/java/com/_new/ruby_mod/mob/MobCheck.java"), []byte(mobCheck), 0o644)
	meta := filepath.Join(dir, "src/generated/resources/fabric.mod.json")
	raw, _ := os.ReadFile(meta)
	_ = os.WriteFile(meta, []byte(strings.Replace(string(raw), `"main": [`, `"fabric-gametest": ["com._new.ruby_mod.SampleTest"], "main": [`, 1)), 0o644)
	log, err := b.gradle(t.Context(), dir, java, func(Progress) {}, "mobCheck", "runGameTest")
	sameMob(t, p, log)
	if !strings.Contains(log, "DRAWN true") {
		t.Error("the class that draws mobs does not pose them")
	}
	if err != nil || !strings.Contains(log, "All 13 required tests passed") {
		t.Fatalf("%v\n%s", err, tail(log, 20000))
	}
	for _, l := range strings.Split(log, "\n") {
		if strings.Contains(l, "ruby_mod") && (strings.Contains(l, "/ERROR]") || strings.Contains(l, "/WARN]")) {
			t.Error(l)
		}
	}
}
