package modmaker

import (
	"errors"
	"fmt"
	"strings"
)

// Ore is how a block appears in the ground of new parts of a world, in groups like the game's ores.
type Ore struct {
	Where string `json:"where"` // "" nowhere | overworld | nether | end
	Veins int    `json:"veins"` // groups in every 16 × 16 blocks
	Size  int    `json:"size"`  // about how many blocks each has
	Low   int    `json:"low"`   // heights they are between
	High  int    `json:"high"`
}

// grounds are the places it can appear in, by their name in biomes, and what it takes the place of there.
var grounds = map[string]obj{
	"overworld": {"predicate_type": "minecraft:any_of", "rules": []any{
		obj{"predicate_type": "minecraft:tag_match", "tag": "minecraft:stone_ore_replaceables"},
		obj{"predicate_type": "minecraft:tag_match", "tag": "minecraft:deepslate_ore_replaceables"},
		obj{"predicate_type": "minecraft:tag_match", "tag": "minecraft:height_specific_ore_replaceables"}}},
	"nether": {"predicate_type": "minecraft:tag_match", "tag": "minecraft:base_stone_nether"},
	"end":    {"predicate_type": "minecraft:block_match", "block": "minecraft:end_stone"},
}

func (o Ore) check() error {
	if o.Where == "" {
		return nil
	}
	if _, ok := grounds[o.Where]; !ok {
		return errors.New("unknown place to appear in")
	}
	// The game leaves out groups of fewer than 3.
	return errors.Join(between("how many groups", float64(o.Veins), 1, 100), between("the group size", float64(o.Size), 3, 64),
		between("the lowest height", float64(o.Low), -64, 320), between("the highest height", float64(o.High), float64(o.Low), 320))
}

// ore writes the files of a block that appears in the ground.
func (g *generator) ore(e Element) {
	data := "data/" + g.m.ModID + "/worldgen/"
	g.json(data+"feature/"+e.ID+".json", obj{"type": "minecraft:ore", "size": e.Ore.Size, "discard_chance_on_air_exposure": 0,
		"targets": []any{obj{"state": g.key(e.ID), "target": grounds[e.Ore.Where]}}})
	g.json(data+"placed_feature/"+e.ID+".json", obj{"feature": g.key(e.ID), "placement": []any{
		obj{"type": "minecraft:count", "count": e.Ore.Veins},
		obj{"type": "minecraft:in_square"},
		obj{"type": "minecraft:height_range", "height": obj{"type": "minecraft:uniform", "min_inclusive": obj{"absolute": e.Ore.Low}, "max_inclusive": obj{"absolute": e.Ore.High}}},
		obj{"type": "minecraft:biome"}}})
}

// ores is the Java that puts them in the world.
func (g *generator) ores(blocks []Element) (imports, body string) {
	for _, e := range blocks {
		if e.Ore.Where != "" {
			body += fmt.Sprintf("\t\tBiomeModifications.addFeature(BiomeSelectors.tag(ConventionalBiomeTags.%s), GenerationStep.Decoration.UNDERGROUND_ORES, ResourceKey.create(Registries.PLACED_FEATURE, %s));\n", biomes[e.Ore.Where], g.ident(e.ID))
		}
	}
	if body == "" {
		return "", ""
	}
	return strings.Join([]string{"import net.fabricmc.fabric.api.biome.v1.BiomeModifications;", "import net.fabricmc.fabric.api.biome.v1.BiomeSelectors;", "import net.fabricmc.fabric.api.tag.convention.v2.ConventionalBiomeTags;", "import net.minecraft.world.level.levelgen.GenerationStep;", ""}, "\n"), "\n" + body + "\t"
}
