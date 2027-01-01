package texpack

import (
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strings"
)

// WorldName is the test world's folder and name.
const WorldName = "Texture test"

// WorldProperties is the server.properties the test world is generated with.
// Nobody joins that server: it runs once, builds the world and stops.
func WorldProperties(j *Jar) map[string]string {
	level := "minecraft:flat"
	if j.World < 3105 { // 1.19
		level = "flat"
	}
	mode, difficulty := "creative", "peaceful"
	if j.Format <= 4 { // before 1.14 these are numbers, and a word quietly means Survival
		mode, difficulty = "1", "0"
	}
	return map[string]string{
		"level-name": WorldName, "level-type": level, "generate-structures": "false", "gamemode": mode, "difficulty": difficulty,
		"spawn-monsters": "false", "spawn-animals": "false", "spawn-npcs": "false", "allow-nether": "false",
		"online-mode": "false", "server-ip": "127.0.0.1", "server-port": "0", "max-tick-time": "-1", "sync-chunk-writes": "false",
	}
}

// stations stand in front of the player, the most used in the middle: every block with a screen of its own.
var stations = []string{"crafting_table", "furnace", "blast_furnace", "smoker", "chest", "barrel", "shulker_box", "hopper", "dispenser", "crafter",
	"brewing_stand", "enchanting_table", "anvil", "grindstone", "smithing_table", "stonecutter", "loom", "cartography_table", "beacon"}

// legacy blocks (before 1.13) keep their variants in a number.
var legacy = map[string]int{"stone": 7, "planks": 6, "log": 4, "log2": 2, "leaves": 4, "leaves2": 2, "wool": 16, "stained_glass": 16, "stained_hardened_clay": 16,
	"sand": 2, "dirt": 3, "sandstone": 3, "red_sandstone": 3, "stonebrick": 4, "prismarine": 3, "quartz_block": 3, "sponge": 2, "red_flower": 9, "sapling": 6,
	"concrete": 16, "concrete_powder": 16, "carpet": 16, "stone_slab": 8, "wooden_slab": 6, "tallgrass": 3, "cobblestone_wall": 2}

var (
	// Blocks that are not things to look at, or that would spill or burn.
	skipBlock = regexp.MustCompile(`(^|_)(air|water|lava|fire|portal|gateway)$|^(moving_piston|piston_extension|piston_head|barrier|light|structure_void|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass|spawner|mob_spawner|frosted_ice)$|(^|_)wall_(torch|sign|banner|head|skull|fan|hanging_sign)|_wall_(sign|banner|head|skull|fan|hanging_sign|torch)$|^potted_|_candle_cake$`)
	// Comes with water around it unless told not to, which would flood the rows.
	soaked = regexp.MustCompile(`^(sea_pickle|conduit)$|_coral(_fan)?$`)
	// Item models that are a state of another item.
	skipItem = regexp.MustCompile(`_pulling_\d$|_\d\d$|_trim$|_cast$|_throwing$|_blocking$|_in_hand$|_open_|_filled$|^tooting_|^crossbow_|^template_|^(generated|handheld|handheld_rod|air)$|^broken_`)
	// Hangs on the block behind it.
	needsWall = regexp.MustCompile(`_button$|^(ladder|lever|tripwire_hook)$`)
)

// ground is what some plants need under them instead of grass.
var ground = map[string]string{"wheat": "farmland", "carrots": "farmland", "potatoes": "farmland", "beetroots": "farmland", "melon_stem": "farmland", "pumpkin_stem": "farmland",
	"attached_melon_stem": "farmland", "attached_pumpkin_stem": "farmland", "torchflower_crop": "farmland", "pitcher_crop": "farmland",
	"nether_wart": "soul_sand", "cactus": "sand", "chorus_flower": "end_stone", "chorus_plant": "end_stone", "lily_pad": "water"}

// WorldCommands builds the test world, typed into the server's console: the
// blocks with a screen in front of the player, every block of the version in
// rows behind them, and every item in frames on the walls at the player's back.
// A name a version does not know only fails its own line.
func WorldCommands(j *Jar) []string {
	flat := j.Format >= 4 // 1.13 gave every block its own name
	y := 4
	if j.World >= 2825 { // 1.18 lowered the floor of the world
		y = -60
	}
	var out []string
	add := func(format string, a ...any) { out = append(out, fmt.Sprintf(format, a...)) }
	add("forceload add -48 -48 47 95")
	for _, r := range [][2]string{{"doDaylightCycle", "advance_time"}, {"doWeatherCycle", "advance_weather"}, {"doMobSpawning", "spawn_mobs"}, {"doFireTick", ""}} {
		add("gamerule %s false", r[0])
		if r[1] != "" { // renamed in 1.21.11
			add("gamerule %s false", r[1])
		}
	}
	for _, r := range []string{"randomTickSpeed", "random_tick_speed", "spawnRadius", "respawn_radius"} {
		add("gamerule %s 0", r)
	}
	add("time set 6000")
	add("weather clear")
	add("setworldspawn 0 %d 0", y)

	for i, b := range stations {
		x := (i + 1) / 2 * 2 // 0, 2, -2, 4, -4…
		if i%2 == 0 {
			x = -x
		}
		add("setblock %d %d 4 minecraft:%s", x, y, b)
	}

	const cols = 41 // x -40…40
	n := 0
	at := func() (x, z int) { x, z = (n%cols)*2-40, 8+n/cols*2; n++; return }
	blocks := j.names("assets/minecraft/blockstates/")
	if !flat {
		ids := make([]string, 0, len(legacy))
		for id := range legacy {
			ids = append(ids, id)
		}
		slices.Sort(ids)
		for _, id := range ids {
			for d := range legacy[id] {
				x, z := at()
				add("setblock %d %d %d minecraft:%s %d", x, y, z, id, d)
			}
		}
	}
	for _, b := range blocks {
		if skipBlock.MatchString(b) || legacy[b] > 0 && !flat {
			continue
		}
		x, z := at()
		if g := ground[b]; g != "" {
			add("setblock %d %d %d minecraft:%s", x, y-1, z, g)
		}
		if needsWall.MatchString(b) {
			add("setblock %d %d %d minecraft:stone", x, y, z+1)
		}
		state := ""
		if flat && soaked.MatchString(b) {
			state = "[waterlogged=false]"
		}
		add("setblock %d %d %d minecraft:%s%s", x, y, z, b, state)
		if flat && j.tall(b) {
			add("setblock %d %d %d minecraft:%s[half=upper]", x, y+1, z, b)
		}
	}
	// Two pools at the sides: water and lava in the ground, where they cannot flow.
	for i, b := range []string{"water", "lava"} {
		x := 44 * (1 - 2*i)
		add("fill %d %d 8 %d %d 11 minecraft:%s", x-1, y-1, x+1, y-1, b)
	}

	items := j.names("assets/minecraft/items/")
	if len(items) == 0 {
		items = j.names("assets/minecraft/models/item/")
	}
	facing, entity := 3, "item_frame"
	if !flat {
		facing = 0
	}
	if j.Format < 3 {
		entity = "ItemFrame"
	}
	n = 0
	for _, it := range items {
		if slices.Contains(blocks, it) || skipItem.MatchString(it) {
			continue
		}
		const rows = 4
		x, up, z := n/rows%(2*cols)-41, 1+rows-1-n%rows, -8-n/rows/(2*cols)*8
		if n%(rows*2*cols) == 0 {
			add("fill -41 %d %d 40 %d %d minecraft:stone", y, z-1, y+rows, z-1)
		}
		n++
		// Counts became numbers and the frame's own position moved over the versions; each reads the keys it knows.
		add(`summon %s %d %d %d {Facing:%db,TileX:%d,TileY:%d,TileZ:%d,block_pos:[I;%d,%d,%d],Item:{id:"minecraft:%s",Count:1b,count:1}}`, entity, x, y+up, z, facing, x, y+up, z, x, y+up, z, it)
	}
	return out
}

// tall reports whether the block is two blocks high (doors, lilacs).
func (j *Jar) tall(block string) bool {
	raw, err := j.Read("assets/minecraft/blockstates/" + block + ".json")
	var s struct {
		Variants map[string]json.RawMessage `json:"variants"`
	}
	if err != nil || json.Unmarshal(raw, &s) != nil {
		return false
	}
	for k := range s.Variants {
		if strings.Contains(k, "half=upper") {
			return true
		}
	}
	return false
}
