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
		BlockState wire = ModBlocks.WIRE.defaultBlockState();
		h.assertTrue(wire.getCollisionShape(h.getLevel(), BlockPos.ZERO).isEmpty(), "the wire can be walked through");
		h.assertTrue(!wire.getShape(h.getLevel(), BlockPos.ZERO).isEmpty(), "and still be pointed at");
		// Facing north the back is at the south, and so on. The old one's class was written by an earlier version, changed by hand and kept.
		for (var chair : new net.minecraft.world.level.block.Block[] {ModBlocks.CHAIR, ModBlocks.OLD_CHAIR}) for (Direction way : Direction.Plane.HORIZONTAL) {
			BlockState state = chair.defaultBlockState().setValue(net.minecraft.world.level.block.state.properties.BlockStateProperties.HORIZONTAL_FACING, way);
			double x = way.getStepX() * 0.4, z = way.getStepZ() * 0.4;
			var solid = state.getCollisionShape(h.getLevel(), BlockPos.ZERO);
			h.assertTrue(solid.max(Direction.Axis.Y, 0.5 - z, 0.5 - x) == 1 && solid.max(Direction.Axis.Y, 0.5 + z, 0.5 + x) == 0.5, state + " is solid at " + solid.toAabbs()); // max takes z before x
		}
		h.succeed();
	}

	/** Who steps on a block is seen by one that nobody can stand on too, and once, also by two at a time. What they drop is nobody. */
	@GameTest(maxTicks = 100)
	public void stepsAreSeenWhereNobodyStands(GameTestHelper h) {
		for (int x = 0; x < 8; x++) for (int z = 0; z < 8; z++) h.setBlock(new BlockPos(x, 1, z), Blocks.STONE);
		BlockPos plate = new BlockPos(3, 2, 2), rug = plate.south();
		h.setBlock(plate, ModBlocks.SHAPE_PLATE);
		h.setBlock(rug, ModBlocks.RUG);
		var stick = net.minecraft.world.item.Items.STICK;
		var pig = h.spawnWithNoFreeWill(net.minecraft.world.entity.EntityTypes.PIG, new Vec3(3.5, 2, 3)); // on both
		h.runAfterDelay(20, () -> {
			h.assertItemEntityCountIs(stick, plate, 6, 2);
			h.assertTrue(is(h.getBlockState(plate), "powered", true), "the plate still feels it");
			pig.discard();
		});
		h.runAfterDelay(30, () -> {
			h.spawnWithNoFreeWill(net.minecraft.world.entity.EntityTypes.PIG, new Vec3(3.5, 2, 3.7));
		});
		h.runAfterDelay(50, () -> {
			h.assertItemEntityCountIs(stick, plate, 6, 3);
			h.succeed();
		});
	}

	/** Places a block as a player who looks that way and clicks that side, and checks that what is solid of it is where the block should point. */
	private static BlockState points(GameTestHelper h, net.minecraft.world.level.block.Block block, float yaw, float pitch, Direction side, Direction solid) {
		Player player = h.makeMockPlayer(GameType.CREATIVE);
		player.setYRot(yaw);
		player.setYHeadRot(yaw); // what "also up and down" goes by
		player.setXRot(pitch);
		BlockPos pos = h.absolutePos(POS);
		BlockState state = block.getStateForPlacement(new BlockPlaceContext(player, InteractionHand.MAIN_HAND, new ItemStack(block), new BlockHitResult(Vec3.atCenterOf(pos), side, pos, false)));
		Vec3 off = state.getCollisionShape(h.getLevel(), BlockPos.ZERO).bounds().getCenter().subtract(0.5, 0.5, 0.5);
		h.assertTrue(off.distanceTo(new Vec3(solid.getStepX(), solid.getStepY(), solid.getStepZ()).scale(0.375)) < 0.001, state + " is solid at " + off + ", not " + solid);
		return state;
	}

	/** Yaw 180 looks north and -90 east; pitch 90 looks down. */
	@GameTest
	public void blocksPointWhereTheyShould(GameTestHelper h) {
		points(h, ModBlocks.POINTS_PLAYER, 180, 90, Direction.UP, Direction.SOUTH);
		points(h, ModBlocks.POINTS_PLAYER, -90, 0, Direction.UP, Direction.WEST);
		points(h, ModBlocks.POINTS_AWAY, 180, 90, Direction.UP, Direction.NORTH);
		points(h, ModBlocks.POINTS_WALL, 180, 0, Direction.EAST, Direction.EAST);
		points(h, ModBlocks.POINTS_WALL, 180, 0, Direction.UP, Direction.SOUTH);
		points(h, ModBlocks.POINTS_PLAYERALL, 180, 0, Direction.UP, Direction.SOUTH);
		points(h, ModBlocks.POINTS_PLAYERALL, 180, 90, Direction.UP, Direction.UP);
		points(h, ModBlocks.POINTS_PLAYERALL, 180, -90, Direction.UP, Direction.DOWN);
		points(h, ModBlocks.POINTS_AWAYALL, -90, 0, Direction.UP, Direction.EAST);
		points(h, ModBlocks.POINTS_AWAYALL, 180, 90, Direction.UP, Direction.DOWN);
		for (Direction side : Direction.values()) {
			BlockState state = points(h, ModBlocks.POINTS_SIDE, 180, 0, side, side.getOpposite());
			// "In front" is where it points, up and down too.
			h.setBlock(POS, state);
			state.getBlock().setPlacedBy(h.getLevel(), h.absolutePos(POS), state, h.makeMockPlayer(GameType.CREATIVE), ItemStack.EMPTY);
			h.assertBlockPresent(Blocks.GOLD_BLOCK, POS.relative(side));
			h.setBlock(POS.relative(side), Blocks.AIR);
			var log = ModBlocks.POINTS_PILLAR.defaultBlockState().setValue(net.minecraft.world.level.block.RotatedPillarBlock.AXIS, side.getAxis()).getCollisionShape(h.getLevel(), BlockPos.ZERO).bounds();
			for (Direction.Axis axis : Direction.Axis.values()) h.assertTrue(log.max(axis) - log.min(axis) == (axis == side.getAxis() ? 1 : 0.5), side + ": " + log);
		}
		h.succeed();
	}

	/** The files of the ores are read, their biomes have them, and they take the place of stone. */
	@GameTest
	public void oresAppear(GameTestHelper h) {
		var registries = h.getLevel().registryAccess();
		var biomes = registries.lookupOrThrow(net.minecraft.core.registries.Registries.BIOME);
		var placed = registries.lookupOrThrow(net.minecraft.core.registries.Registries.PLACED_FEATURE);
		java.util.Map.of("overworld", net.minecraft.world.level.biome.Biomes.PLAINS, "nether", net.minecraft.world.level.biome.Biomes.CRIMSON_FOREST, "end", net.minecraft.world.level.biome.Biomes.END_HIGHLANDS).forEach((where, biome) -> {
			var ore = placed.getOrThrow(net.minecraft.resources.ResourceKey.create(net.minecraft.core.registries.Registries.PLACED_FEATURE, RubyMod.id(where + "_ore"))).value();
			var having = biomes.listElements().filter(b -> b.value().getGenerationSettings().hasFeature(ore)).map(b -> b.key().identifier().getPath()).toList();
			h.assertTrue(having.contains(biome.identifier().getPath()), where + "_ore is in " + having);
			h.assertTrue(!biomes.getOrThrow(where.equals("end") ? net.minecraft.world.level.biome.Biomes.PLAINS : net.minecraft.world.level.biome.Biomes.END_HIGHLANDS).value().getGenerationSettings().hasFeature(ore), where + " only");
		});
		for (int x = 0; x < 8; x++) for (int y = 1; y < 8; y++) for (int z = 0; z < 8; z++) h.setBlock(new BlockPos(x, y, z), x < 4 ? Blocks.STONE : Blocks.DEEPSLATE);
		BlockPos at = h.absolutePos(new BlockPos(4, 4, 4));
		var server = h.getLevel().getServer();
		for (int i = 0; i < 5; i++) server.getCommands().performPrefixedCommand(server.createCommandSourceStack(), "place feature ruby_mod:overworld_ore " + at.getX() + " " + at.getY() + " " + at.getZ());
		int stone = 0, deep = 0;
		for (int x = 0; x < 8; x++) for (int y = 1; y < 8; y++) for (int z = 0; z < 8; z++) if (h.getBlockState(new BlockPos(x, y, z)).is(ModBlocks.OVERWORLD_ORE)) if (x < 4) stone++; else deep++;
		h.assertTrue(stone > 0 && deep > 0, "in stone " + stone + ", in deepslate " + deep);
		h.succeed();
	}

	private static void put(GameTestHelper h, BlockPos pos, String block) {
		com._new.ruby_mod.event.Event.at(h.getLevel(), h.absolutePos(pos), null, null).setBlock("here", block);
	}

	private static void isWhole(GameTestHelper h, net.minecraft.world.level.block.Block block, net.minecraft.world.level.block.state.properties.IntegerProperty part, BlockPos... spaces) {
		for (int i = 0; i < spaces.length; i++) {
			BlockState state = h.getBlockState(spaces[i]);
			h.assertTrue(state.is(block) && state.getValue(part) == i, "part " + i + " is " + state);
		}
	}

	@GameTest
	public void anEventPlacesLargeBlocksWhole(GameTestHelper h) {
		var sofa = com._new.ruby_mod.block.SofaBlockBase.PART;
		var table = com._new.ruby_mod.block.TableBlockBase.PART;
		put(h, POS, "ruby_mod:sofa");
		isWhole(h, ModBlocks.SOFA, sofa, POS, POS.east(), POS.east().above());
		h.setBlock(POS.east(2), Blocks.STONE);
		put(h, POS, "ruby_mod:table");
		isWhole(h, ModBlocks.SOFA, sofa, POS, POS.east(), POS.east().above()); // no room: nothing happened
		h.setBlock(POS.east(2), Blocks.AIR);
		put(h, POS.east(), "ruby_mod:sofa"); // where another part of it is
		h.assertBlockPresent(Blocks.AIR, POS);
		h.assertBlockPresent(Blocks.AIR, POS.east().above());
		isWhole(h, ModBlocks.SOFA, sofa, POS.east(), POS.east(2), POS.east(2).above());
		put(h, POS.east(), "ruby_mod:table"); // the room the sofa leaves counts
		h.assertBlockPresent(Blocks.AIR, POS.east(2).above());
		isWhole(h, ModBlocks.TABLE, table, POS.east(), POS.east(2), POS.east(3));
		put(h, POS.east(2), "minecraft:stone");
		h.assertBlockPresent(Blocks.AIR, POS.east());
		h.assertBlockPresent(Blocks.AIR, POS.east(3));
		// The game's own that are two blocks.
		var half = net.minecraft.world.level.block.state.properties.BlockStateProperties.DOUBLE_BLOCK_HALF;
		for (var door : new net.minecraft.world.level.block.Block[] {Blocks.OAK_DOOR, Blocks.IRON_DOOR}) { // the second in place of the first
			put(h, POS, BuiltInRegistries.BLOCK.getKey(door).toString());
			h.assertTrue(h.getBlockState(POS).is(door) && h.getBlockState(POS.above()).is(door) && h.getBlockState(POS.above()).getValue(half) == net.minecraft.world.level.block.state.properties.DoubleBlockHalf.UPPER, "a whole door: " + h.getBlockState(POS) + h.getBlockState(POS.above()));
		}
		h.setBlock(POS.above(), Blocks.AIR);
		h.setBlock(POS, ModBlocks.CHAIR.defaultBlockState().setValue(com._new.ruby_mod.block.ChairBlockBase.FACING, Direction.WEST));
		h.setBlock(POS.above(), Blocks.STONE);
		put(h, POS, "minecraft:oak_door");
		h.assertBlockPresent(ModBlocks.CHAIR, POS); // no room
		put(h, POS, "minecraft:straw_bed");
		h.assertTrue(h.getBlockState(POS).is(Blocks.STRAW_BED) && h.getBlockState(POS.west()).is(Blocks.STRAW_BED) && h.getBlockState(POS.west()).getValue(net.minecraft.world.level.block.BedBlock.PART) == net.minecraft.world.level.block.state.properties.BedPart.HEAD, "a whole bed: " + h.getBlockState(POS.west()));
		h.succeed();
	}

	@GameTest
	public void anEventKeepsTheDirection(GameTestHelper h) {
		var side = net.minecraft.world.level.block.state.properties.BlockStateProperties.HORIZONTAL_FACING;
		var any = net.minecraft.world.level.block.state.properties.BlockStateProperties.FACING;
		var axis = net.minecraft.world.level.block.state.properties.BlockStateProperties.AXIS;
		h.setBlock(POS, ModBlocks.CHAIR.defaultBlockState().setValue(side, Direction.EAST));
		put(h, POS, "ruby_mod:points_playerall");
		h.assertTrue(h.getBlockState(POS).getValue(any) == Direction.EAST, "one that also points up: " + h.getBlockState(POS));
		put(h, POS, "ruby_mod:points_player");
		h.assertTrue(h.getBlockState(POS).getValue(side) == Direction.EAST, "and back: " + h.getBlockState(POS));
		put(h, POS, "ruby_mod:sofa");
		h.assertTrue(h.getBlockState(POS).getValue(side) == Direction.EAST, "a large one: " + h.getBlockState(POS));
		isWhole(h, ModBlocks.SOFA, com._new.ruby_mod.block.SofaBlockBase.PART, POS, POS.south(), POS.south().above());
		put(h, POS, "ruby_mod:table");
		h.assertTrue(h.getBlockState(POS).getValue(side) == Direction.NORTH, "one that never turns: " + h.getBlockState(POS));
		h.setBlock(POS, ModBlocks.POINTS_SIDE.defaultBlockState().setValue(any, Direction.UP));
		put(h, POS, "ruby_mod:chair");
		h.assertTrue(h.getBlockState(POS).getValue(side) == Direction.NORTH, "a chair cannot point up: " + h.getBlockState(POS));
		h.setBlock(POS, Blocks.OAK_LOG.defaultBlockState().setValue(axis, Direction.Axis.X));
		put(h, POS, "ruby_mod:points_pillar");
		put(h, POS, "ruby_mod:glass_pillar");
		h.assertTrue(h.getBlockState(POS).getValue(axis) == Direction.Axis.X, "a pillar: " + h.getBlockState(POS));
		// Nothing else of the old block: a repeater starts anew.
		var delay = net.minecraft.world.level.block.state.properties.BlockStateProperties.DELAY;
		h.setBlock(POS, Blocks.REPEATER.defaultBlockState().setValue(side, Direction.WEST).setValue(delay, 3));
		put(h, POS, "minecraft:repeater");
		h.assertTrue(h.getBlockState(POS).getValue(side) == Direction.WEST && h.getBlockState(POS).getValue(delay) == 1, "a repeater: " + h.getBlockState(POS));
		h.succeed();
	}

	/** The sides between two of them are not drawn and skylight goes straight through, however they point. Other shapes are as they were. */
	@GameTest
	public void seeThroughCubesAreLikeGlass(GameTestHelper h) {
		BlockState glass = Blocks.GLASS.defaultBlockState();
		int found = 0;
		for (var block : BuiltInRegistries.BLOCK) {
			var id = BuiltInRegistries.BLOCK.getKey(block);
			if (!id.getNamespace().equals("ruby_mod") || id.getPath().startsWith("shape_")) continue;
			boolean like = id.getPath().startsWith("glass_");
			if (like) found++;
			for (BlockState state : block.getStateDefinition().getPossibleStates()) {
				for (Direction side : Direction.values()) h.assertTrue(state.skipRendering(block.defaultBlockState(), side) == like, state + " next to another, " + side);
				h.assertTrue(!state.skipRendering(glass, Direction.UP), state + " next to glass");
				if (like)
					h.assertTrue(state.propagatesSkylightDown() && state.getLightDampening() == glass.getLightDampening() && state.getShadeBrightness(h.getLevel(), BlockPos.ZERO) == glass.getShadeBrightness(h.getLevel(), BlockPos.ZERO), state + " in the light");
				h.assertTrue(state.canOcclude() == (block == ModBlocks.RUBY_BLOCK || block == ModBlocks.MACHINE || block == ModBlocks.EVERY || block == ModBlocks.POWDER || block == ModBlocks.OAK || id.getPath().endsWith("_ore")), state + " hides what is behind it");
			}
		}
		h.assertTrue(found == 9, "found " + found);
		// One with a picture of the game's keeps the light out like the game's own, and so does what is made of it.
		java.util.Map.of(ModBlocks.OAK, Blocks.OAK_PLANKS, ModBlocks.SHAPE_OAK_SLAB, Blocks.OAK_SLAB, ModBlocks.SHAPE_OAK_STAIRS, Blocks.OAK_STAIRS).forEach((ours, theirs) -> {
			BlockState a = ours.defaultBlockState(), b = theirs.defaultBlockState();
			h.assertTrue(a.canOcclude() == b.canOcclude() && a.getLightDampening() == b.getLightDampening() && a.propagatesSkylightDown() == b.propagatesSkylightDown(), a + " in the light");
			h.assertTrue(ours.defaultMapColor() == theirs.defaultMapColor(), a + " on a map is " + Integer.toHexString(ours.defaultMapColor().col));
		});
		h.assertTrue(ModBlocks.RUBY_BLOCK.defaultMapColor() == net.minecraft.world.level.material.MapColor.CRIMSON_NYLIUM, "a red one on a map");
		var axis = net.minecraft.world.level.block.state.properties.BlockStateProperties.AXIS;
		BlockPos pos = h.absolutePos(POS);
		BlockState pillar = ModBlocks.GLASS_PILLAR.getStateForPlacement(new BlockPlaceContext(h.makeMockPlayer(GameType.CREATIVE), InteractionHand.MAIN_HAND, new ItemStack(ModBlocks.GLASS_PILLAR), new BlockHitResult(Vec3.atCenterOf(pos), Direction.EAST, pos, false)));
		h.assertTrue(ModBlocks.GLASS_PILLAR.defaultBlockState().getValue(axis) == Direction.Axis.Y && pillar.getValue(axis) == Direction.Axis.X && pillar.rotate(net.minecraft.world.level.block.Rotation.CLOCKWISE_90).getValue(axis) == Direction.Axis.Z, "lies like a log: " + pillar);
		h.succeed();
	}

	@GameTest(maxTicks = 100)
	public void blocksFallAndAreSlippery(GameTestHelper h) {
		h.setBlock(POS, Blocks.STONE);
		h.setBlock(POS.east(), Blocks.STONE);
		h.setBlock(POS.above(4), ModBlocks.POWDER);
		h.setBlock(POS.east().above(4), ModBlocks.POINTS_AWAY.defaultBlockState().setValue(com._new.ruby_mod.block.PointsAwayBlockBase.FACING, Direction.WEST));
		h.assertTrue(ModBlocks.POINTS_AWAY.getFriction() == Blocks.ICE.getFriction() && ModBlocks.POWDER.getFriction() == Blocks.STONE.getFriction(), "slippery");
		h.succeedWhen(() -> {
			h.assertBlockPresent(ModBlocks.POWDER, POS.above());
			h.assertBlockPresent(Blocks.AIR, POS.above(4));
			h.assertTrue(h.getBlockState(POS.east().above()).equals(ModBlocks.POINTS_AWAY.defaultBlockState().setValue(com._new.ruby_mod.block.PointsAwayBlockBase.FACING, Direction.WEST)), "it still points west: " + h.getBlockState(POS.east().above()));
		});
	}

	@GameTest
	public void blocksHoldWater(GameTestHelper h) {
		var wet = net.minecraft.world.level.block.state.properties.BlockStateProperties.WATERLOGGED;
		for (var block : new net.minecraft.world.level.block.Block[] {ModBlocks.REEF, ModBlocks.POINTS_WALL, ModBlocks.POINTS_PILLAR, ModBlocks.POINTS_AWAY}) {
			Player player = h.makeMockPlayer(GameType.CREATIVE);
			BlockPos pos = h.absolutePos(POS);
			// A click decides where the block goes when it is made, so there is one for each.
			java.util.function.Supplier<BlockPlaceContext> click = () -> new BlockPlaceContext(player, InteractionHand.MAIN_HAND, new ItemStack(block), new BlockHitResult(Vec3.atCenterOf(pos), Direction.EAST, pos, false));
			h.setBlock(POS, Blocks.AIR);
			h.assertTrue(!block.getStateForPlacement(click.get()).getValue(wet), block + " is dry in the air");
			h.setBlock(POS, Blocks.WATER);
			BlockState state = block.getStateForPlacement(click.get());
			h.assertTrue(state.getValue(wet), block + " keeps the water it is placed in");
			h.setBlock(POS, state);
			h.assertTrue(h.getLevel().getFluidState(pos).isSourceOfType(net.minecraft.world.level.material.Fluids.WATER), block + " has water");
			h.assertTrue(((net.minecraft.world.level.block.BucketPickup) block).pickupBlock(player, h.getLevel(), pos, state).is(net.minecraft.world.item.Items.WATER_BUCKET), "a bucket takes it");
			h.assertTrue(!h.getBlockState(POS).getValue(wet), block + " is dry again");
		}
		h.assertTrue(ModBlocks.POINTS_PILLAR.defaultBlockState().hasProperty(net.minecraft.world.level.block.RotatedPillarBlock.AXIS), "a pillar with water still lies down");
		h.succeed();
	}

	private static boolean is(BlockState state, String property, Object value) {
		var p = state.getBlock().getStateDefinition().getProperty(property);
		return p != null && state.getValue(p).toString().equals(value.toString());
	}

	/** Stairs, fences and the like do what the game's do. */
	@GameTest(maxTicks = 100)
	public void shapesWorkLikeTheGames(GameTestHelper h) {
		for (int x = 0; x < 8; x++) for (int z = 0; z < 8; z++) h.setBlock(new BlockPos(x, 1, z), Blocks.STONE);
		// Walls and fences join their own and the game's.
		h.setBlock(new BlockPos(1, 2, 1), ModBlocks.SHAPE_WALL);
		h.setBlock(new BlockPos(2, 2, 1), ModBlocks.SHAPE_WALL);
		h.setBlock(new BlockPos(3, 2, 1), Blocks.COBBLESTONE_WALL);
		h.assertTrue(is(h.getBlockState(new BlockPos(2, 2, 1)), "west", "low") && is(h.getBlockState(new BlockPos(2, 2, 1)), "east", "low"), "walls join: " + h.getBlockState(new BlockPos(2, 2, 1)));
		h.setBlock(new BlockPos(1, 2, 3), ModBlocks.SHAPE_FENCE);
		h.setBlock(new BlockPos(2, 2, 3), ModBlocks.SHAPE_FENCE);
		h.setBlock(new BlockPos(3, 2, 3), Blocks.OAK_FENCE);
		h.setBlock(new BlockPos(1, 2, 4), ModBlocks.SHAPE_GATE.defaultBlockState().setValue(net.minecraft.world.level.block.state.properties.BlockStateProperties.HORIZONTAL_FACING, Direction.EAST));
		h.assertTrue(is(h.getBlockState(new BlockPos(2, 2, 3)), "west", true) && is(h.getBlockState(new BlockPos(2, 2, 3)), "east", true) && is(h.getBlockState(new BlockPos(1, 2, 3)), "south", true), "fences join, and gates: " + h.getBlockState(new BlockPos(1, 2, 3)));
		// Two slabs drop two, and a door one.
		var drop = (java.util.function.Function<BlockState, Integer>) state -> net.minecraft.world.level.block.Block.getDrops(state, h.getLevel(), h.absolutePos(POS), null).stream().mapToInt(ItemStack::getCount).sum();
		h.assertTrue(drop.apply(ModBlocks.SHAPE_SLAB.defaultBlockState()) == 1 && drop.apply(ModBlocks.SHAPE_SLAB.defaultBlockState().setValue(net.minecraft.world.level.block.SlabBlock.TYPE, net.minecraft.world.level.block.state.properties.SlabType.DOUBLE)) == 2, "slabs");
		var player = h.makeMockServerPlayerInLevel();
		BlockPos door = new BlockPos(5, 2, 1);
		h.setBlock(door, ModBlocks.SHAPE_DOOR);
		ModBlocks.SHAPE_DOOR.setPlacedBy(h.getLevel(), h.absolutePos(door), h.getBlockState(door), player, ItemStack.EMPTY);
		h.assertBlockPresent(ModBlocks.SHAPE_DOOR, door.above());
		h.assertTrue(drop.apply(h.getBlockState(door)) == 1 && drop.apply(h.getBlockState(door.above())) == 0, "one door");
		// A right-click opens them and runs the event too.
		h.setBlock(new BlockPos(5, 2, 3), ModBlocks.SHAPE_TRAPDOOR);
		h.setBlock(new BlockPos(5, 2, 5), ModBlocks.SHAPE_BUTTON.defaultBlockState().setValue(net.minecraft.world.level.block.state.properties.BlockStateProperties.ATTACH_FACE, net.minecraft.world.level.block.state.properties.AttachFace.FLOOR));
		int apples = 0;
		for (var at : new BlockPos[] {door, new BlockPos(5, 2, 3), new BlockPos(1, 2, 4), new BlockPos(5, 2, 5)}) {
			h.getBlockState(at).useWithoutItem(h.getLevel(), player, new BlockHitResult(Vec3.atCenterOf(h.absolutePos(at)), Direction.UP, h.absolutePos(at), false));
			h.assertTrue(is(h.getBlockState(at), h.getBlockState(at).is(ModBlocks.SHAPE_BUTTON) ? "powered" : "open", true), "a right-click works: " + h.getBlockState(at));
			h.assertTrue(player.getInventory().countItem(net.minecraft.world.item.Items.APPLE) == ++apples, "and the event ran: " + h.getBlockState(at));
		}
		h.assertTrue(is(h.getBlockState(door.above()), "open", true), "both halves");
		// The blast resistance that was chosen, and only the tool that was chosen, although the game has all gates in the axe's list and all walls in the pickaxe's.
		for (var block : BuiltInRegistries.BLOCK) if (BuiltInRegistries.BLOCK.getKey(block).toString().matches("ruby_mod:shape_[a-z]+")) h.assertTrue(block.getExplosionResistance() == 9, block + " has " + block.getExplosionResistance());
		var axe = net.minecraft.tags.BlockTags.MINEABLE_WITH_AXE;
		var pick = net.minecraft.tags.BlockTags.MINEABLE_WITH_PICKAXE;
		BlockState stone = ModBlocks.SHAPE_OAK_GATE.defaultBlockState(), wood = ModBlocks.SHAPE_GATE.defaultBlockState(), wall = ModBlocks.SHAPE_WALL.defaultBlockState();
		h.assertTrue(!stone.is(axe) && stone.is(pick) && stone.is(net.minecraft.tags.BlockTags.FENCE_GATES) && wood.is(axe) && !wood.is(pick), "a gate for pickaxes and one for axes");
		h.assertTrue(!wall.is(axe) && !wall.is(pick) && wall.is(net.minecraft.tags.BlockTags.WALLS), "a wall for no tool");
		h.assertTrue(Blocks.OAK_FENCE_GATE.defaultBlockState().is(axe) && Blocks.COBBLESTONE_WALL.defaultBlockState().is(pick), "the game's own are as they were");
		// A pressure plate feels what is on it, and stairs turn to the player.
		h.setBlock(new BlockPos(3, 2, 6), ModBlocks.SHAPE_PLATE);
		h.spawn(net.minecraft.world.entity.EntityTypes.PIG, new BlockPos(3, 2, 6)).setNoAi(true);
		h.runAfterDelay(50, () -> {
			h.assertTrue(is(h.getBlockState(new BlockPos(3, 2, 6)), "powered", true), "stepped on");
			h.assertTrue(is(h.getBlockState(new BlockPos(5, 2, 5)), "powered", false), "the button comes out again");
			h.succeed();
		});
	}

	private static int dropped(GameTestHelper h, net.minecraft.world.level.block.Block block, net.minecraft.world.item.Item item, ItemStack tool) {
		int n = 0;
		for (int i = 0; i < 40; i++) for (ItemStack s : net.minecraft.world.level.block.Block.getDrops(block.defaultBlockState(), h.getLevel(), h.absolutePos(POS), null, null, tool)) if (s.is(item)) n += s.getCount();
		return n;
	}

	/** Breaks one, and tells how much experience it leaves. */
	private static int experience(GameTestHelper h, net.minecraft.world.level.block.Block block, ItemStack tool) {
		var around = new net.minecraft.world.phys.AABB(h.absolutePos(POS)).inflate(2);
		net.minecraft.world.level.block.Block.dropResources(block.defaultBlockState(), h.getLevel(), h.absolutePos(POS), null, null, tool);
		int n = 0;
		for (var orb : h.getLevel().getEntitiesOfClass(net.minecraft.world.entity.ExperienceOrb.class, around)) {
			n += orb.getValue();
			orb.discard();
		}
		return n;
	}

	@GameTest
	public void oresDropLikeOres(GameTestHelper h) {
		var enchantments = h.getLevel().registryAccess().lookupOrThrow(net.minecraft.core.registries.Registries.ENCHANTMENT);
		ItemStack plain = new ItemStack(net.minecraft.world.item.Items.DIAMOND_PICKAXE), lucky = plain.copy(), silky = plain.copy();
		lucky.enchant(enchantments.getOrThrow(net.minecraft.world.item.enchantment.Enchantments.FORTUNE), 3);
		silky.enchant(enchantments.getOrThrow(net.minecraft.world.item.enchantment.Enchantments.SILK_TOUCH), 1);
		var ore = ModBlocks.OVERWORLD_ORE;
		h.assertTrue(dropped(h, ore, ModItems.RUBY, plain) == 40, "one each");
		h.assertTrue(dropped(h, ore, ModItems.RUBY, lucky) > 50, "more with Fortune: " + dropped(h, ore, ModItems.RUBY, lucky));
		h.assertTrue(dropped(h, ore, ore.asItem(), silky) == 40 && dropped(h, ore, ModItems.RUBY, silky) == 0, "itself with Silk Touch");
		h.assertTrue(dropped(h, ModBlocks.NETHER_ORE, ModItems.RUBY, silky) == 40, "not when that is off");
		int xp = experience(h, ore, plain);
		h.assertTrue(xp >= 3 && xp <= 7, "experience: " + xp);
		h.assertTrue(experience(h, ore, silky) == 0, "none with Silk Touch");
		h.assertTrue(experience(h, ModBlocks.RUBY_BLOCK, plain) == 0, "none unless it was chosen");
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

	/** Blocks that redstone makes take each other's place see every change, and the power there is where they are placed. */
	@GameTest(maxTicks = 100)
	public void blocksChangeWithRedstone(GameTestHelper h) {
		h.setBlock(POS, ModBlocks.LIGHT);
		for (var power : new net.minecraft.world.level.block.Block[] {Blocks.REDSTONE_BLOCK, Blocks.REDSTONE_TORCH}) for (int i = 0; i < 3; i++) {
			h.setBlock(POS.east(), power);
			h.assertBlockPresent(ModBlocks.LIT, POS);
			h.setBlock(POS.east(), Blocks.AIR);
			h.assertBlockPresent(ModBlocks.LIGHT, POS);
		}
		h.assertTrue(memory(h, POS).get("swaps") == 12, "every change once: " + memory(h, POS).get("swaps"));
		BlockPos light = new BlockPos(6, 2, 6), placed = new BlockPos(6, 2, 1), flip = new BlockPos(1, 2, 6), sofa = new BlockPos(1, 2, 1);
		for (BlockPos pos : new BlockPos[] {light, placed, flip}) h.setBlock(pos.below(), Blocks.REDSTONE_BLOCK);
		h.setBlock(sofa.east().north(), Blocks.REDSTONE_BLOCK);
		h.setBlock(light, ModBlocks.LIGHT);
		put(h, placed, "ruby_mod:light");
		h.setBlock(flip, ModBlocks.FLIP);
		put(h, sofa, "ruby_mod:sofa");
		h.runAfterDelay(20, () -> {
			h.assertBlockPresent(ModBlocks.LIT, light);
			h.assertBlockPresent(ModBlocks.LIT, placed);
			h.assertTrue(h.getBlockState(flip).is(ModBlocks.FLOP) && memory(h, flip).get("swaps") == 1, "two that place each other do it once: " + memory(h, flip).get("swaps"));
			h.assertTrue(memory(h, sofa).get("pulses") == 1, "power at another part of a large one");
			h.setBlock(light.below(), Blocks.AIR);
			h.assertBlockPresent(ModBlocks.LIGHT, light);
			h.succeed();
		});
	}

	/** What the slots of the press and the places after them hold. */
	private static String inside(com._new.ruby_mod.event.Memory memory) {
		var items = memory.items("press", ModGuis.PRESS.size());
		return java.util.stream.IntStream.range(0, items.getContainerSize()).mapToObj(items::getItem).map(s -> s.isEmpty() ? "-" : s.getCount() + " " + BuiltInRegistries.ITEM.getKey(s.getItem()).getPath()).collect(java.util.stream.Collectors.joining(", "));
	}

	@GameTest(maxTicks = 100)
	public void aMachineKeepsWhatItHasWhenItChanges(GameTestHelper h) {
		h.setBlock(POS, ModBlocks.MACHINE);
		var player = h.makeMockServerPlayerInLevel();
		var menu = openPress(h, player, POS);
		var memory = memory(h, POS);
		var items = memory.items("press", ModGuis.PRESS.size());
		items.setItem(0, new ItemStack(ModItems.RUBY, 5));
		items.setItem(1, new ItemStack(net.minecraft.world.item.Items.COAL, 3));
		memory.set("made", 7);
		memory.startBar("progress", 40);
		Runnable same = () -> {
			h.assertTrue(inside(memory(h, POS)).equals("5 ruby, 3 coal, -, -") && memory(h, POS).get("made") == 7, h.getBlockState(POS) + " has " + inside(memory(h, POS)) + ", made " + memory(h, POS).get("made"));
			h.assertTrue(menu.stillValid(player) && menu.getSlot(0).getItem() == memory(h, POS).items("press", 4).getItem(0), "the screen stays open");
			h.assertItemEntityNotPresent(ModItems.RUBY);
		};
		put(h, POS, "ruby_mod:sofa"); // a large one with the same GUI
		h.assertBlockPresent(ModBlocks.SOFA, POS.east());
		same.run();
		put(h, POS, "ruby_mod:machine");
		h.assertBlockPresent(Blocks.AIR, POS.east());
		same.run();
		h.setBlock(POS.east(), Blocks.STONE);
		put(h, POS, "ruby_mod:sofa"); // no room
		h.assertBlockPresent(ModBlocks.MACHINE, POS);
		same.run();
		h.setBlock(POS.east(), Blocks.AIR);
		put(h, POS, "ruby_mod:sofa");
		h.runAfterDelay(45, () -> {
			h.assertTrue(inside(memory(h, POS)).equals("5 ruby, 3 coal, 1 ruby_apple, -") && memory(h, POS).get("made") == 8, "the bar went on: " + inside(memory(h, POS)) + ", made " + memory(h, POS).get("made"));
			put(h, POS, "ruby_mod:glass_still"); // it remembers, but has no GUI
			h.assertTrue(memory(h, POS).get("made") == 8 && memory(h, POS).allItems().isEmpty() && !menu.stillValid(player), "numbers stay, and the screen closes");
			h.assertItemEntityCountIs(ModItems.RUBY, POS, 3, 5);
			h.assertItemEntityCountIs(net.minecraft.world.item.Items.COAL, POS, 3, 3);
			put(h, POS, "ruby_mod:machine");
			memory(h, POS).items("press", 4).setItem(0, new ItemStack(ModItems.RUBY, 2));
			put(h, POS, "minecraft:stone"); // it remembers nothing
			h.assertItemEntityCountIs(ModItems.RUBY, POS, 3, 7);
			h.succeed();
		});
	}

	/** A machine as a world has it, whose press had these slots when it was saved. */
	private static com._new.ruby_mod.event.ModBlockEntity saved(GameTestHelper h, String slots, String... items) {
		String list = "";
		for (int i = 0; i < items.length; i++) if (!items[i].isEmpty()) list += (list.isEmpty() ? "" : ",") + "{Slot:" + i + "b,count:" + (i + 1) + ",id:\"" + items[i] + "\"}";
		try {
			var tag = net.minecraft.nbt.TagParser.parseCompoundFully("{id:\"ruby_mod:memory\",guis:\"press\",gui_press:{size:" + items.length + "," + slots + "Items:[" + list + "]}}");
			return (com._new.ruby_mod.event.ModBlockEntity) net.minecraft.world.level.block.entity.BlockEntity.loadStatic(h.absolutePos(POS), ModBlocks.MACHINE.defaultBlockState(), tag, h.getLevel().registryAccess());
		} catch (com.mojang.brigadier.exceptions.CommandSyntaxException e) {
			throw new IllegalStateException(e);
		}
	}

	/** The press has input, fuel and two of output. */
	@GameTest
	public void slotsKeepTheirItems(GameTestHelper h) {
		java.util.function.BiConsumer<com._new.ruby_mod.event.ModBlockEntity, String> has = (entity, want) -> {
			h.assertTrue(inside(entity.memory).equals(want), inside(entity.memory) + ", not " + want);
			var again = (com._new.ruby_mod.event.ModBlockEntity) net.minecraft.world.level.block.entity.BlockEntity.loadStatic(entity.getBlockPos(), entity.getBlockState(), entity.saveWithFullMetadata(h.getLevel().registryAccess()), h.getLevel().registryAccess());
			h.assertTrue(inside(again.memory).equals(want), "saved and loaded: " + inside(again.memory) + ", not " + want);
		};
		has.accept(saved(h, "", "ruby_mod:ruby", "minecraft:coal", "minecraft:apple", ""), "1 ruby, 2 coal, 3 apple, -"); // before slots had names
		has.accept(saved(h, "slots:\"fuel output input\",counts:[I;1,2,1],", "minecraft:coal", "minecraft:apple", "minecraft:bread", "ruby_mod:ruby"), "4 ruby, 1 coal, 2 apple, 3 bread"); // brought forward
		has.accept(saved(h, "slots:\"output input fuel\",counts:[I;1,1,1],", "minecraft:apple", "ruby_mod:ruby", "minecraft:coal"), "2 ruby, 3 coal, 1 apple, -"); // made larger
		has.accept(saved(h, "slots:\"top input fuel output\",counts:[I;2,1,1,3],", "minecraft:dirt", "minecraft:stone", "ruby_mod:ruby", "", "", "", "minecraft:apple"), "3 ruby, -, -, -, 1 dirt, 2 stone, 7 apple"); // deleted, and made smaller
		has.accept(saved(h, "slots:\"ore fuel output\",counts:[I;1,1,2],", "ruby_mod:ruby", "", "", "minecraft:apple"), "1 ruby, -, -, 4 apple"); // called something else
		// Out of a slot: what the game leaves of an item stays, where a furnace would leave it.
		h.setBlock(POS, ModBlocks.MACHINE);
		var event = com._new.ruby_mod.event.Event.at(h.getLevel(), h.absolutePos(POS), null, null);
		var items = event.memory.items("press", ModGuis.PRESS.size());
		items.setItem(1, new ItemStack(net.minecraft.world.item.Items.LAVA_BUCKET));
		items.setItem(0, new ItemStack(net.minecraft.world.item.Items.HONEY_BOTTLE, 5));
		h.assertTrue(event.slotHas(ModGuis.PRESS, "fuel", "", 1), "lava is fuel");
		event.takeFromSlot(ModGuis.PRESS, "fuel", "", 1);
		event.takeFromSlot(ModGuis.PRESS, "input", "", 2);
		h.assertTrue(inside(event.memory).equals("3 honey_bottle, 1 bucket, -, -"), "the bucket stays: " + inside(event.memory));
		h.assertItemEntityCountIs(net.minecraft.world.item.Items.GLASS_BOTTLE, POS, 3, 2);
		h.assertTrue(!event.slotHas(ModGuis.PRESS, "fuel", "", 1) && event.slotHas(ModGuis.PRESS, "fuel", "minecraft:bucket", 1), "an empty bucket is not fuel");
		event.takeFromSlot(ModGuis.PRESS, "fuel", "", 1);
		event.takeFromSlot(ModGuis.PRESS, "input", "minecraft:honey_bottle", 3);
		h.assertTrue(inside(event.memory).equals("3 glass_bottle, 1 bucket, -, -"), "nor taken as such: " + inside(event.memory));
		h.succeed();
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

	/** How fast a mob goes at most over the ground, in blocks a second. */
	private static double[] fastest(GameTestHelper h, net.minecraft.world.entity.Mob mob) {
		double[] most = new double[1];
		Vec3[] was = {mob.position()};
		h.onEachTick(() -> {
			most[0] = Math.max(most[0], mob.position().subtract(was[0]).horizontalDistance() * 20);
			was[0] = mob.position();
		});
		return most;
	}

	/** The same number is as fast on the ground, in the air and in water: 0.25, like a pig, is 2.75 blocks a second. */
	@GameTest(maxTicks = 300)
	public void mobsAreAsFastWhereverTheyMove(GameTestHelper h) {
		h.getLevel().getServer().setDifficulty(net.minecraft.world.Difficulty.EASY, true);
		for (int x = 0; x < 8; x++) for (int z = 0; z < 8; z++) for (int y = 1; y < 8; y++)
			h.setBlock(new BlockPos(x, y, z), y == 1 || z == 2 || z == 7 || z > 2 && (x == 0 || x == 7) ? Blocks.STONE : z > 2 ? Blocks.WATER : Blocks.AIR);
		var golem = h.spawnWithNoFreeWill(ModMobs.GOLEM, new Vec3(0.7, 2, 1));
		var wisp = h.spawnWithNoFreeWill(ModMobs.WISP, new Vec3(0.7, 5, 1));
		var carp = h.spawnWithNoFreeWill(ModMobs.CARP, new Vec3(1.6, 3, 5));
		double[] walks = fastest(h, golem), flies = fastest(h, wisp), swims = fastest(h, carp);
		Vec3 end = h.absoluteVec(new Vec3(7.2, 2, 1));
		h.runAfterDelay(5, () -> { // once they stand and swim
			golem.getNavigation().moveTo(end.x, end.y, end.z, 1);
			wisp.getNavigation().moveTo(end.x, end.y + 3, end.z, 1);
			carp.getNavigation().moveTo(end.x - 0.9, end.y + 1, end.z + 4, 1);
		});
		h.runAfterDelay(80, () -> {
			h.assertTrue(java.util.stream.DoubleStream.of(walks[0], flies[0], swims[0]).allMatch(v -> v > 2.4 && v < 3.1), "walks " + walks[0] + ", flies " + flies[0] + ", swims " + swims[0]);
			for (var mob : new net.minecraft.world.entity.Mob[] {golem, wisp, carp}) mob.discard();
			// One that attacks comes down to who stands still at the bottom. A pig: mobs leave the players of tests alone.
			var pig = h.spawn(net.minecraft.world.entity.EntityTypes.PIG, new Vec3(5.8, 2, 5));
			pig.setNoAi(true);
			var pike = h.spawn(ModMobs.PIKE, new Vec3(1.6, 5.9, 5));
			pike.setTarget(pig);
			h.succeedWhen(() -> h.assertTrue(pig.getHealth() < pig.getMaxHealth(), "it is still at " + h.relativeVec(pike.position())));
		});
	}

	/** A mob is only used when an event of it runs: with something else the item does what it does. And it dies as long as its animation takes. */
	@GameTest(maxTicks = 100)
	public void mobsAnswerAndDie(GameTestHelper h) {
		var ghost = spawn(h, ModMobs.GHOST);
		ghost.setNoAi(true);
		var player = h.makeMockServerPlayerInLevel();
		player.setGameMode(GameType.SURVIVAL);
		player.setPos(ghost.position().add(1, 0, 0));
		player.setItemInHand(InteractionHand.MAIN_HAND, new ItemStack(ModItems.WAND));
		h.assertTrue(player.interactOn(ghost, InteractionHand.MAIN_HAND, Vec3.ZERO).consumesAction() && player.getInventory().countItem(net.minecraft.world.item.Items.APPLE) == 1, "the wand works on it");
		player.setItemInHand(InteractionHand.MAIN_HAND, new ItemStack(net.minecraft.world.item.Items.BREAD));
		h.assertTrue(!player.interactOn(ghost, InteractionHand.MAIN_HAND, Vec3.ZERO).consumesAction(), "bread can still be eaten");
		player.setItemInHand(InteractionHand.MAIN_HAND, new ItemStack(net.minecraft.world.item.Items.GOLDEN_APPLE));
		h.assertTrue(player.interactOn(ghost, InteractionHand.MAIN_HAND, Vec3.ZERO).consumesAction() && player.getInventory().countItem(ModMobs.WISP_SPAWN_EGG) == 1, "an event ran, and gave an egg of the mod's");
		h.assertEntityPresent(ModMobs.WISP);
		ghost.hurtServer(h.getLevel(), h.getLevel().damageSources().playerAttack(player), 1000);
		h.runAfterDelay(35, () -> h.assertTrue(ghost.isDeadOrDying() && !ghost.isRemoved(), "its animation goes on for two seconds"));
		h.runAfterDelay(45, () -> {
			h.assertTrue(ghost.isRemoved(), "and then it is gone");
			h.succeed();
		});
	}

	/** An ordinary item that wears out does so with each click that did something, and with each hit. */
	@GameTest
	public void itemsWearOut(GameTestHelper h) {
		var pig = spawn(h, net.minecraft.world.entity.EntityTypes.PIG);
		var player = h.makeMockServerPlayerInLevel();
		player.setGameMode(GameType.SURVIVAL);
		player.setPos(pig.position().add(1, 0, 0));
		ItemStack staff = new ItemStack(ModItems.STAFF);
		player.setItemInHand(InteractionHand.MAIN_HAND, staff);
		player.setShiftKeyDown(true);
		staff.use(h.getLevel(), player, InteractionHand.MAIN_HAND);
		h.assertTrue(staff.getDamageValue() == 0, "nothing happened, so nothing is worn");
		player.setShiftKeyDown(false);
		staff.use(h.getLevel(), player, InteractionHand.MAIN_HAND);
		h.assertTrue(staff.getDamageValue() == 1, "used in the air: " + staff.getDamageValue());
		staff.useOn(new net.minecraft.world.item.context.UseOnContext(player, InteractionHand.MAIN_HAND, new BlockHitResult(Vec3.ZERO, Direction.UP, h.absolutePos(POS.below()), false)));
		h.assertTrue(staff.getDamageValue() == 2, "used on a block: " + staff.getDamageValue());
		player.interactOn(pig, InteractionHand.MAIN_HAND, Vec3.ZERO);
		h.assertTrue(player.getMainHandItem().isEmpty(), "used on a mob, and broken");
		player.setItemInHand(InteractionHand.MAIN_HAND, new ItemStack(ModItems.HAMMER));
		player.attack(pig);
		h.assertTrue(player.getMainHandItem().getDamageValue() == 1, "one without events wears with a hit: " + player.getMainHandItem().getDamageValue());
		h.succeed();
	}

	/** What one event does is not what the next one of the same moment asks about. And two things events ask the world. */
	@GameTest
	public void eventsAskFirst(GameTestHelper h) {
		h.setBlock(POS, ModBlocks.MACHINE);
		var player = h.makeMockServerPlayerInLevel();
		memory(h, POS).set("mana", 20);
		for (int poor = 0; poor < 2; poor++) {
			h.getBlockState(POS).attack(h.getLevel(), h.absolutePos(POS), player);
			h.assertTrue(memory(h, POS).get("mana") == 0 && memory(h, POS).get("poor") == poor, "mana " + memory(h, POS).get("mana") + ", poor " + memory(h, POS).get("poor"));
		}
		var event = com._new.ruby_mod.event.Event.in(openPress(h, player, POS), player);
		h.assertTrue(event.texts.equals(java.util.Map.of("note", "")), "a text box with nothing in it: " + event.texts);
		// By the clock, also in a thunderstorm.
		var level = h.getLevel();
		float rain = level.getRainLevel(1), thunder = level.getThunderLevel(1);
		for (String time : new String[] {"noon", "midnight", "day"}) {
			event.command("time set " + time);
			level.setRainLevel(1);
			level.setThunderLevel(1);
			level.environmentAttributes().invalidateTickCache();
			level.updateSkyBrightness();
			h.assertTrue(!level.isBrightOutside(), "it is dark at " + time);
			h.assertTrue(event.day() != time.equals("midnight"), time + " in a thunderstorm");
		}
		level.setRainLevel(rain);
		level.setThunderLevel(thunder);
		h.succeed();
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
		h.assertTrue(recipes == 8 + GROUPS, "recipes: " + recipes);
		// The recipe book has one once its player has something of it, as with the game's own.
		var player = h.makeMockServerPlayerInLevel();
		java.util.function.Predicate<String> knows = name -> player.getRecipeBook().contains(net.minecraft.resources.ResourceKey.create(net.minecraft.core.registries.Registries.RECIPE, RubyMod.id(name)));
		player.getInventory().setItem(9, new ItemStack(net.minecraft.world.item.Items.STICK));
		player.inventoryMenu.broadcastChanges();
		h.assertTrue(!knows.test("block_from_rubies") && !knows.test("melted"), "a stick says nothing about rubies");
		player.getInventory().setItem(10, new ItemStack(ModItems.RUBY));
		player.getInventory().setItem(11, new ItemStack(net.minecraft.world.item.Items.APPLE));
		player.getInventory().setItem(12, new ItemStack(net.minecraft.world.item.Items.CHERRY_LOG));
		player.inventoryMenu.broadcastChanges();
		for (String name : new String[] {"block_from_rubies", "melted", "melted/blasting", "any_wood", "any_logs"}) h.assertTrue(knows.test(name), "the book has " + name);
		h.assertTrue(!knows.test("rubies"), "nobody has a block yet");
		long hidden = h.getLevel().getServer().getAdvancements().getAllAdvancements().stream().filter(a -> a.id().getNamespace().equals("ruby_mod")).count();
		h.assertTrue(hidden == 5 + GROUPS, "one for each recipe: " + hidden);
		// Any wood will do, and what a furnace cooks the others do too.
		var manager = h.getLevel().getServer().getRecipeManager();
		var wood = net.minecraft.world.item.crafting.CraftingInput.of(2, 1, java.util.List.of(new ItemStack(net.minecraft.world.item.Items.CHERRY_PLANKS), new ItemStack(net.minecraft.world.item.Items.CRIMSON_STEM)));
		h.assertTrue(manager.getRecipeFor(net.minecraft.world.item.crafting.RecipeType.CRAFTING, wood, h.getLevel()).get().value().assemble(wood).is(ModItems.HAMMER), "cherry planks and a crimson stem");
		var apple = new net.minecraft.world.item.crafting.SingleRecipeInput(new ItemStack(net.minecraft.world.item.Items.APPLE));
		h.assertTrue(manager.getRecipeFor(net.minecraft.world.item.crafting.RecipeType.BLASTING, apple, h.getLevel()).get().value().cookingTime() == 200, "blast furnace");
		h.assertTrue(manager.getRecipeFor(net.minecraft.world.item.crafting.RecipeType.SMOKING, apple, h.getLevel()).get().value().cookingTime() == 200, "smoker");
		h.assertTrue(manager.getRecipeFor(net.minecraft.world.item.crafting.RecipeType.CAMPFIRE_COOKING, apple, h.getLevel()).get().value().cookingTime() == 600, "campfire");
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
		boolean hit = Math.abs(look - Math.PI / 2) < 1e-4 && Math.abs(y - head.y - 3) < 1e-3 && Math.abs(head.yRot - still - look) < 1e-4;
		// After its half second it is over, unless it was the last thing the mob did.
		state.ageInTicks = 11;
		model.setupAnim(state);
		boolean over = head.y == y && head.xScale == 1;
		state.dying = true;
		model.setupAnim(state);
		System.out.println("DRAWN " + (hit && over && Math.abs(y - head.y - 3) < 1e-3));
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

// named makes a small mod with that ID from a few things of the sample, writes its code and returns its folder.
func named(t *testing.T, s *Store, sample Mod, id string) string {
	t.Helper()
	m, err := s.Create("New", id, id)
	if err != nil {
		t.Fatal(err)
	}
	all, _ := s.Elements(sample.ID)
	for _, e := range all {
		as := map[string]string{"chair": "gem", "ruby_apple": "m1", "hammer": "ruby", "press": "press", "wisp": "wisp"}[e.ID]
		if as == "" {
			continue
		}
		if e.ID = as; e.Kind == "block" {
			e.Interactable, e.Events = true, []Event{{On: "use", Do: []Step{{Is: "openGui", Gui: "press"}}}}
		}
		if _, err := s.AddElement(m.ID, e.Kind, as, as); err != nil {
			t.Fatal(err)
		}
		if err := s.SaveElement(m.ID, e); err != nil {
			t.Fatal(err)
		}
	}
	if id == "memory" { // a block could be called that once
		i := slices.IndexFunc(all, func(e Element) bool { return e.ID == "ruby_block" })
		all[i].ID, all[i].Drop = id, Drop{What: "self", Min: 1, Max: 1}
		if err := writeJSON(s.elementFile(m.ID, id), all[i]); err != nil {
			t.Fatal(err)
		}
	}
	generate(t, s, m)
	return s.Dir(m.ID)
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
	home := t.TempDir()
	s, m := sample(t, home)
	// One whose class an earlier version wrote, and somebody changed and kept.
	all, _ := s.Elements(m.ID)
	old := all[slices.IndexFunc(all, func(e Element) bool { return e.ID == "chair" })]
	if _, err := s.AddElement(m.ID, "block", "old_chair", "x"); err != nil {
		t.Fatal(err)
	}
	old.ID = "old_chair"
	if err := s.SaveElement(m.ID, old); err != nil {
		t.Fatal(err)
	}
	generate(t, s, m)
	kept, _ := os.ReadFile("testdata/old_chair.java.txt")
	const keptAt = "src/generated/java/com/_new/ruby_mod/block/OldChairBlockBase.java"
	write(t, filepath.Join(s.Dir(m.ID), keptAt), string(kept))
	if err := s.KeepFile(m.ID, keptAt); err != nil {
		t.Fatal(err)
	}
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

	// The game's own files, where the launcher has them.
	game, err := os.ReadFile(filepath.Join(b.Home, "caches/fabric-loom", Minecraft, "minecraft-client.jar"))
	if err != nil {
		t.Fatal(err)
	}
	write(t, paths.FromRoot(home).ClientJar(Minecraft), string(game))

	// Every event written in code too: each method compiles, and what was chosen in the launcher still runs.
	all, _ = s.Elements(m.ID)
	for _, e := range all {
		if e.Falls || e.Shape == "door" || e.ID == "old_chair" { // code can give a block a memory, which these cannot have
			continue
		}
		for on := range happenings[e.Kind] {
			if on == "timer" && e.Ore.Where != "" { // nor can an ore run with time
				continue
			}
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
	_ = os.WriteFile(filepath.Join(dir, "src/main/java/com/_new/ruby_mod/SampleTest.java"), []byte(strings.NewReplacer("VOICES", strings.Join(voices, " "), "GROUPS", strconv.Itoa(len(groups))).Replace(gameTests)), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "src/main/java/com/_new/ruby_mod/mob/MobCheck.java"), []byte(mobCheck), 0o644)
	meta := filepath.Join(dir, "src/generated/resources/fabric.mod.json")
	raw, _ := os.ReadFile(meta)
	_ = os.WriteFile(meta, []byte(strings.Replace(string(raw), `"main": [`, `"fabric-gametest": ["com._new.ruby_mod.SampleTest"], "main": [`, 1)), 0o644)
	// Mods called like what their own code uses, each in its own package: all of them must compile.
	for _, id := range strings.Fields("event item block boxes gui memory mob string override identifier mod_initializer properties m1 ruby_item gem_block") {
		other := named(t, s, m, id)
		for _, folder := range []string{"src/generated/java", "src/main/java"} {
			if err := os.CopyFS(filepath.Join(dir, "src/main/java"), os.DirFS(filepath.Join(other, folder))); err != nil {
				t.Fatal(err)
			}
		}
	}
	log, err := b.gradle(t.Context(), dir, java, func(Progress) {}, "mobCheck", "runGameTest")
	sameMob(t, p, log)
	if !strings.Contains(log, "DRAWN true") {
		t.Error("the class that draws mobs does not pose them")
	}
	if err != nil || !strings.Contains(log, "All 30 required tests passed") {
		t.Fatalf("%v\n%s", err, tail(log, 20000))
	}
	for _, l := range strings.Split(log, "\n") {
		if strings.Contains(l, "ruby_mod") && (strings.Contains(l, "/ERROR]") || strings.Contains(l, "/WARN]")) {
			t.Error(l)
		}
	}
}
