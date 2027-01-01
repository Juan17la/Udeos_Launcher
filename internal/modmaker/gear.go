package modmaker

import (
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// Gear is what makes an item a tool, a weapon or armor. Its durability is the item's own.
type Gear struct {
	What       string  `json:"what"`       // "" an ordinary item, or see gears
	Level      string  `json:"level"`      // of a tool: what it can mine, see gearLevels
	Speed      float64 `json:"speed"`      // of a tool: how fast it mines
	Damage     float64 `json:"damage"`     // half hearts, as the game shows it
	Attack     float64 `json:"attack"`     // hits a second
	Protection int     `json:"protection"` // of armor: half shields
	Toughness  float64 `json:"toughness"`
	Enchant    int     `json:"enchant"` // how good its enchantments are
	Repair     string  `json:"repair"`  // the item that repairs it, "" for none
	Worn       string  `json:"worn"`    // of armor: "own" (pictures/<id>-worn.png) or whose of the game's it looks like
	Color      string  `json:"color"`   // tints the game's, "" for none
}

type gear struct{ tag, method, armor string }

// gears by name: the item tag that says what it can be enchanted with, and what the game makes of it.
var (
	gears = map[string]gear{
		"sword": {tag: "swords", method: "sword"}, "pickaxe": {tag: "pickaxes", method: "pickaxe"}, "axe": {tag: "axes", method: "axe"}, "shovel": {tag: "shovels", method: "shovel"}, "hoe": {tag: "hoes", method: "hoe"},
		"helmet": {tag: "head_armor", armor: "HELMET"}, "chestplate": {tag: "chest_armor", armor: "CHESTPLATE"}, "leggings": {tag: "leg_armor", armor: "LEGGINGS"}, "boots": {tag: "foot_armor", armor: "BOOTS"},
	}
	gearLevels = map[string]string{"wood": "WOODEN", "stone": "STONE", "iron": "IRON", "diamond": "DIAMOND", "netherite": "NETHERITE"}
	gearLooks  = strings.Fields("own leather copper chainmail iron gold diamond netherite")
	colorRe    = regexp.MustCompile(`^#[0-9a-f]{6}$`)
)

func (e Element) checkGear() error {
	r := e.Gear
	if r.What == "" {
		return nil
	}
	k, ok := gears[r.What]
	if !ok || r.Color != "" && !colorRe.MatchString(r.Color) {
		return errors.New("unknown kind of tool or armor")
	}
	if k.armor != "" && !slices.Contains(gearLooks, r.Worn) || k.armor == "" && gearLevels[r.Level] == "" {
		return errors.New("unknown setting of a tool or armor")
	}
	return errors.Join(ref(r.Repair), between("durability", float64(e.Durability), 1, 100000), between("the mining speed", r.Speed, 0, 100), between("damage", r.Damage, 0, 1000), between("attack speed", r.Attack, 0.1, 20),
		between("protection", float64(r.Protection), 0, 30), between("toughness", r.Toughness, 0, 20), between("enchanting", float64(r.Enchant), 1, 50))
}

func wornName(el string) string { return el + "-worn" }

// gear writes what makes an item a tool or armor, and returns it for its properties.
func (g *generator) gear(e Element) (imports []string, props string, err error) {
	r, k := e.Gear, gears[e.Gear.What]
	main, mc := mainClass(g.m.Project), "net.minecraft."
	g.tags["item/"+k.tag] = append(g.tags["item/"+k.tag], g.key(e.ID))
	repairs := []string{}
	if r.Repair != "" {
		repairs = append(repairs, r.Repair)
	}
	g.json("data/"+g.m.ModID+"/tags/item/repairs/"+e.ID+".json", obj{"values": repairs})
	imports = []string{mc + "tags.TagKey"}
	repair := fmt.Sprintf("TagKey.create(Registries.ITEM, %s.id(%q))", main, "repairs/"+e.ID)
	if k.armor == "" {
		imports = append(imports, mc+"tags.BlockTags", mc+"world.item.ToolMaterial")
		return imports, fmt.Sprintf("\n\t\t\t.%s(new ToolMaterial(BlockTags.INCORRECT_FOR_%s_TOOL, %d, %s, 0, %d,\n\t\t\t\t%s), %s, %s)", k.method, gearLevels[r.Level], e.Durability, float(r.Speed), r.Enchant, repair, float(r.Damage-1), float(float64(int((r.Attack-4)*1000))/1000)), nil
	}

	look := obj{"texture": "minecraft:" + r.Worn}
	layer := "humanoid"
	if r.What == "leggings" {
		layer = "humanoid_leggings"
	}
	if r.Worn == "own" {
		look["texture"] = g.key(e.ID)
		raw, _, err := g.s.pictureOf(g.m.ID, wornName(e.ID))
		if err != nil {
			return nil, "", err
		}
		g.files[res+"assets/"+g.m.ModID+"/textures/entity/equipment/"+layer+"/"+e.ID+".png"] = raw
	} else if r.Color != "" {
		n, _ := strconv.ParseUint(r.Color[1:], 16, 32)
		look["dyeable"] = obj{"color_when_undyed": int32(uint32(n) | 0xff000000)}
	}
	g.json("assets/"+g.m.ModID+"/equipment/"+e.ID+".json", obj{"layers": obj{layer: []any{look}}})
	sound := map[string]string{"leather": "LEATHER", "copper": "COPPER", "chainmail": "CHAIN", "gold": "GOLD", "diamond": "DIAMOND", "netherite": "NETHERITE"}[r.Worn]
	if sound == "" {
		sound = "IRON"
	}
	imports = append(imports, "java.util.Map", mc+"sounds.SoundEvents", mc+"world.item.equipment.ArmorMaterial", mc+"world.item.equipment.ArmorType", mc+"world.item.equipment.EquipmentAssets")
	return imports, fmt.Sprintf("\n\t\t\t.humanoidArmor(new ArmorMaterial(1, Map.of(ArmorType.%s, %d), %d, SoundEvents.ARMOR_EQUIP_%s, %s, 0,\n\t\t\t\t%s,\n\t\t\t\tResourceKey.create(EquipmentAssets.ROOT_ID, %s.id(%q))), ArmorType.%s)", k.armor, r.Protection, r.Enchant, sound, float(r.Toughness), repair, main, e.ID, k.armor), nil
}
