package modmaker

import (
	"os"
	"path/filepath"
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

	@GameTest
	public void everythingIsThere(GameTestHelper h) {
		h.assertTrue(BuiltInRegistries.CREATIVE_MODE_TAB.containsKey(RubyMod.id("tab")), "tab");
		var recipes = h.getLevel().getServer().getRecipeManager().getRecipes().stream().filter(r -> r.id().identifier().getNamespace().equals("ruby_mod")).count();
		h.assertTrue(recipes == 4, "recipes: " + recipes);
		h.succeed();
	}
}
`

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

	// The same project with the tests in it, in the game's test server.
	gradle, _ := os.ReadFile(filepath.Join(dir, "build.gradle"))
	_ = os.WriteFile(filepath.Join(dir, "build.gradle"), append(gradle, "\nloom.runs { gameTest { server(); property 'fabric-api.gametest'; runDir 'build/gametest' } }\n"...), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "src/main/java/com/_new/ruby_mod/SampleTest.java"), []byte(gameTests), 0o644)
	meta := filepath.Join(dir, "src/generated/resources/fabric.mod.json")
	raw, _ := os.ReadFile(meta)
	_ = os.WriteFile(meta, []byte(strings.Replace(string(raw), `"main": [`, `"fabric-gametest": ["com._new.ruby_mod.SampleTest"], "main": [`, 1)), 0o644)
	log, err := b.gradle(t.Context(), dir, java, func(Progress) {}, "runGameTest")
	if err != nil || !strings.Contains(log, "All 5 required tests passed") {
		t.Fatalf("%v\n%s", err, tail(log, 9000))
	}
	for _, l := range strings.Split(log, "\n") {
		if strings.Contains(l, "ruby_mod") && (strings.Contains(l, "/ERROR]") || strings.Contains(l, "/WARN]")) {
			t.Error(l)
		}
	}
}
