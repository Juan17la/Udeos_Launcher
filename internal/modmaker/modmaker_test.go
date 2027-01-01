package modmaker

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"testing"

	"udeos/launcher/internal/guis"
	"udeos/launcher/internal/models"
)

func pic() string { return picOf(255) }

func picOf(alpha uint8) string {
	img := image.NewNRGBA(image.Rect(0, 0, 16, 16))
	for i := range 256 {
		img.Set(i%16, i/16, color.NRGBA{180, 30, 40, alpha})
	}
	var b bytes.Buffer
	_ = png.Encode(&b, img)
	return base64.StdEncoding.EncodeToString(b.Bytes())
}

func cube(from, to [3]float64) models.Element {
	faces := map[string]models.Face{}
	for _, s := range []string{"up", "down", "north", "south", "west", "east"} {
		faces[s] = models.Face{UV: [4]float64{0, 0, 16, 16}, Texture: "#own"}
	}
	return models.Element{From: from, To: to, Faces: faces}
}

func work(kind string, parts ...models.Part) models.Work {
	return models.Work{Shape: json.RawMessage(`{}`), PNG: pic(), Baked: models.Baked{Kind: kind, Parts: parts, Textures: map[string]string{"own": ""}}}
}

// sample is a mod with one of everything: a full cube, a chair that looks at the player, a large block, a wire to
// walk through, and items with a picture, a game texture, a model, food, fuel and wear, and every kind of recipe.
func sample(t *testing.T, dir string) (*Store, Mod) {
	t.Helper()
	lib, _ := models.Open(filepath.Join(dir, "models"))
	s, err := Open(filepath.Join(dir, "mods"), lib, guis.Open(filepath.Join(dir, "guis")))
	if err != nil {
		t.Fatal(err)
	}
	m, err := s.Create("New", "Ruby $Mod \"x\"", "ruby_mod")
	if err != nil {
		t.Fatal(err)
	}
	full := [6]float64{0, 0, 0, 16, 16, 16}
	designs := map[string]models.Work{
		"ruby_block": work("block", models.Part{Elements: []models.Element{cube([3]float64{}, [3]float64{16, 16, 16})}, Solid: [][6]float64{full}}),
		"chair":      work("block", models.Part{Elements: []models.Element{cube([3]float64{0, 0, 0}, [3]float64{16, 8, 16}), cube([3]float64{0, 8, 12}, [3]float64{16, 16, 16})}, Solid: [][6]float64{{0, 0, 0, 16, 8, 16}, {0, 8, 12, 16, 16, 16}}}),
		"sofa": work("block", models.Part{Elements: []models.Element{cube([3]float64{}, [3]float64{16, 8, 16})}, Solid: [][6]float64{{0, 0, 0, 16, 8, 16}}},
			models.Part{At: [3]int{1, 0, 0}, Elements: []models.Element{cube([3]float64{}, [3]float64{16, 8, 16})}, Solid: [][6]float64{{0, 0, 0, 16, 8, 16}}},
			models.Part{At: [3]int{1, 1, 0}, Elements: []models.Element{{To: [3]float64{4, 4, 4}, Rotation: json.RawMessage(`{"origin":[2,2,2],"x":0,"y":45,"z":0}`), Faces: cube([3]float64{}, [3]float64{}).Faces}}}),
		"table": work("block", models.Part{Elements: []models.Element{cube([3]float64{}, [3]float64{16, 4, 16})}, Solid: [][6]float64{{0, 0, 0, 16, 4, 16}}},
			models.Part{At: [3]int{1, 0, 0}, Elements: []models.Element{cube([3]float64{}, [3]float64{16, 4, 16})}, Solid: [][6]float64{{0, 0, 0, 16, 4, 16}}},
			models.Part{At: [3]int{2, 0, 0}, Elements: []models.Element{cube([3]float64{}, [3]float64{16, 4, 16})}, Solid: [][6]float64{{0, 0, 0, 16, 4, 16}}}),
		"wire": work("block", models.Part{Elements: []models.Element{cube([3]float64{0, 0, 7}, [3]float64{16, 0, 9})}}),
	}
	for id, w := range designs {
		made, err := lib.Create("New", id, w)
		if err != nil {
			t.Fatal(err)
		}
		e, err := s.AddElement(m.ID, "block", id, strings.ToUpper(id[:1])+id[1:]+` "it's" \n`)
		if err != nil {
			t.Fatal(err)
		}
		e.Model = made.ID
		switch id {
		case "ruby_block":
			e.Tool, e.Level, e.NeedsTool, e.Tab, e.Light = "pickaxe", "iron", true, "building_blocks", 7
			e.Drop = Drop{What: "item", Item: "ruby_mod:ruby", Min: 1, Max: 3}
		case "chair", "sofa":
			e.Facing, e.Sound, e.Tool = "player", "wood", "axe"
		case "wire":
			e.Hardness, e.Drop.What, e.Tab = -1, "none", ""
		}
		if err := s.SaveElement(m.ID, e); err != nil {
			t.Fatal(err)
		}
	}
	tool, _ := lib.Create("New", "Hammer", work("item", models.Part{Elements: []models.Element{cube([3]float64{6, 0, 6}, [3]float64{10, 16, 10})}}))
	item := func(id string, fn func(*Element)) {
		e, err := s.AddElement(m.ID, "item", id, id)
		if err != nil {
			t.Fatal(err)
		}
		fn(&e)
		if err := s.SaveElement(m.ID, e); err != nil {
			t.Fatal(err)
		}
	}
	item("ruby", func(e *Element) { e.Picture, e.Rarity, e.Names["es_es"] = "own", "rare", "Rubí" })
	if err := s.SavePicture(m.ID, "ruby", pic(), ""); err != nil {
		t.Fatal(err)
	}
	item("ruby_apple", func(e *Element) {
		e.Picture, e.Food, e.Saturation, e.AlwaysEat, e.Tab = "assets/minecraft/textures/item/apple.png", 6, 0.8, true, "food_and_drinks"
	})
	item("ruby_coal", func(e *Element) { e.Picture, e.Fuel = "assets/minecraft/textures/item/coal.png", 90 })
	item("hammer", func(e *Element) { e.Model, e.Durability, e.Stack = tool.ID, 250, 1 })
	recipe := func(id string, r Recipe) {
		e, err := s.AddElement(m.ID, "recipe", id, "")
		if err != nil {
			t.Fatal(err)
		}
		e.Recipe = r
		if err := s.SaveElement(m.ID, e); err != nil {
			t.Fatal(err)
		}
	}
	// A machine: rubies in, apples out after two seconds, at the press of a button.
	design, err := s.Guis.Create("New", "Press", guis.Work{W: 176, H: 166, Slots: true, Look: json.RawMessage(`{}`), PNG: pic(), Background: pic(), Filled: pic(), Pieces: []guis.Piece{
		{Name: "title", Kind: "label", X: 8, Y: 6, W: 80, H: 9, Text: `100% "Press" {made} of {total}`, Color: "#404040", Align: "left"},
		{Name: "input", Kind: "slots", X: 40, Y: 30, W: 18, H: 18, Cols: 1, Rows: 1, Role: "input", Accepts: []string{"ruby_mod:ruby"}},
		{Name: "fuel", Kind: "slots", X: 40, Y: 50, W: 18, H: 18, Cols: 1, Rows: 1, Role: "fuel"},
		{Name: "output", Kind: "slots", X: 100, Y: 30, W: 36, H: 18, Cols: 2, Rows: 1, Role: "output"},
		{Name: "progress", Kind: "bar", X: 64, Y: 32, W: 24, H: 16, Dir: "right", Shape: "arrow", Max: 100, Color: "#ffffff"},
		{Name: "start", Kind: "button", X: 100, Y: 52, W: 60, H: 18, Text: "Go"},
		{Name: "power", Kind: "switch", X: 6, Y: 30, W: 30, H: 18},
		{Name: "note", Kind: "textbox", X: 100, Y: 6, W: 60, H: 14},
		{Name: "help", Kind: "tooltip", X: 64, Y: 32, W: 24, H: 16, Text: "It takes\ntwo seconds"},
		{Name: "bag", Kind: "inventory", X: 7, Y: 83, W: 162, H: 76}}})
	if err != nil {
		t.Fatal(err)
	}
	add := func(kind, id string, fn func(*Element)) {
		t.Helper()
		e, err := s.AddElement(m.ID, kind, id, id)
		if err != nil {
			t.Fatal(err)
		}
		fn(&e)
		if err := s.SaveElement(m.ID, e); err != nil {
			t.Fatal(id, err)
		}
	}
	add("gui", "press", func(e *Element) {
		e.Gui, e.Links = design.ID, map[string]string{"power": "is_on"}
		e.Events = []Event{
			{On: "pressed", Piece: "start", If: []Step{{Is: "slotHas", Slot: "press/input", Item: "ruby_mod:ruby", N: 1}}, Do: []Step{{Is: "slotTake", Slot: "press/input", N: 1}, {Is: "startBar", Number: "progress", N: 2}}},
			{On: "full", Number: "progress", Do: []Step{{Is: "slotPut", Slot: "press/output", Item: "ruby_mod:ruby_apple", N: 1}, {Is: "add", Number: "made", N: 1}, {Is: "sound", ID: "minecraft:block.anvil.use"}}},
			{On: "put", Piece: "input", Do: []Step{{Is: "add", Number: "total", N: 1}}},
			{On: "taken", Piece: "output", Do: []Step{{Is: "set", Number: "made", N: 0}}},
			{On: "opened", Do: []Step{{Is: "add", Number: "seen", N: 1}}},
			{On: "closed", Do: []Step{{Is: "message", Text: "Bye {note} {made} \\u0022 \"é\"", Mode: "chat"}, {Is: "closeGui"}}},
		}
	})
	open := Event{On: "use", Do: []Step{{Is: "openGui", Gui: "press"}}}
	one := s.block(t, m, "machine", designs["ruby_block"])
	one.Interactable, one.Events = true, []Event{open,
		{On: "redstoneOn", Do: []Step{{Is: "add", Number: "pulses", N: 1}}}, {On: "redstoneOff", Do: []Step{{Is: "add", Number: "pulses", N: 10}}},
		{On: "timer", Seconds: 1, If: []Step{{Is: "number", Number: "seconds", Mode: "less", N: 3}, {Is: "number", Number: "is_on", Mode: "same", N: 1, Not: true}}, Do: []Step{{Is: "add", Number: "seconds", N: 1}}},
		{On: "step", Do: []Step{{Is: "add", Number: "steps", N: 1}, {Is: "hurt", Them: true, N: 1}}},
		{On: "attack", If: []Step{{Is: "number", Number: "mana", Mode: "more", N: 19}}, Do: []Step{{Is: "add", Number: "mana", N: -20}}},
		{On: "attack", If: []Step{{Is: "number", Number: "mana", Mode: "more", N: 19, Not: true}}, Do: []Step{{Is: "add", Number: "poor", N: 1}}}}
	if err := s.SaveElement(m.ID, one); err != nil {
		t.Fatal(err)
	}
	// Every condition and every action once, so each is compiled and run.
	every := s.block(t, m, "every", designs["ruby_block"])
	every.Interactable = true
	checks := Event{On: "placed", Do: []Step{{Is: "set", Number: "never", N: 1}}}
	for is, def := range conditions {
		if !def.gui && !def.mob {
			checks.If = append(checks.If, sampleStep(is, def), func() Step { st := sampleStep(is, def); st.Not = true; return st }())
		}
	}
	every.Events = append(every.Events, checks)
	do := Event{On: "placed"}
	for _, is := range slices.Sorted(maps.Keys(actions)) {
		if def := actions[is]; !def.gui && !def.mob && is != "explode" {
			do.Do = append(do.Do, sampleStep(is, def))
		}
	}
	every.Events = append(every.Events, do, Event{On: "attack", Do: []Step{{Is: "explode", N: 1, Mode: "safe"}}}, Event{On: "broken", Do: []Step{{Is: "drop", Item: "minecraft:stick", N: 100}}},
		Event{On: "useItem", If: []Step{{Is: "holding", Item: "minecraft:stick"}}, Do: []Step{{Is: "set", Number: "poked", N: 1}}})
	if err := s.SaveElement(m.ID, every); err != nil {
		t.Fatal(err)
	}
	// One block for every way to point: a plate on its front, or on its bottom for those that stand on a side.
	for facing := range facings {
		box := [6]float64{4, 4, 0, 12, 12, 4}
		if facing == "side" {
			box = [6]float64{4, 0, 4, 12, 4, 12}
		} else if facing == "pillar" {
			box = [6]float64{4, 0, 4, 12, 16, 12}
		}
		e := s.block(t, m, "points_"+strings.ToLower(string(facing)), work("block", models.Part{Elements: []models.Element{cube([3]float64(box[:3]), [3]float64(box[3:]))}, Solid: [][6]float64{box}}))
		e.Falls, e.Slippery, e.Water = facing == "away", facing == "away", facing == "away" || facing == "wall" || facing == "pillar"
		e.Facing, e.Interactable, e.Events = facing, true, []Event{{On: "placed", Do: []Step{{Is: "setBlock", Block: "minecraft:gold_block", Where: "front"}}}}
		if err := s.SaveElement(m.ID, e); err != nil {
			t.Fatal(err)
		}
	}
	// Full cubes that can be seen through, for every way to point too, and one with a picture of the game's.
	glass := map[string]Facing{"still": "", "game": ""}
	for facing := range facings {
		glass[string(facing)] = facing
	}
	for name, facing := range glass {
		w := designs["ruby_block"]
		w.PNG = picOf(100)
		if name == "game" {
			w.Baked.Textures = map[string]string{"own": "assets/minecraft/textures/block/glass.png"}
		}
		e := s.block(t, m, "glass_"+strings.ToLower(name), w)
		e.Facing, e.Interactable, e.Events = facing, true, []Event{{On: "redstoneOn", Do: []Step{{Is: "add", Number: "pulses", N: 1}}}}
		if err := s.SaveElement(m.ID, e); err != nil {
			t.Fatal(err)
		}
	}
	// Blocks that redstone makes take each other's place: a light, and two that would never end.
	for id, swap := range map[string]struct{ on, to string }{"light": {"redstoneOn", "lit"}, "lit": {"redstoneOff", "light"}, "flip": {"redstoneOn", "flop"}, "flop": {"redstoneOn", "flip"}} {
		e := s.block(t, m, id, designs["wire"])
		e.Interactable, e.Events = true, []Event{{On: swap.on, Do: []Step{{Is: "add", Number: "swaps", N: 1}, {Is: "setBlock", Block: "ruby_mod:" + swap.to, Where: "here"}}}}
		if err := s.SaveElement(m.ID, e); err != nil {
			t.Fatal(err)
		}
	}
	step := Event{On: "step", Do: []Step{{Is: "drop", Item: "minecraft:stick", N: 1}}}
	for form := range shapes {
		add("block", "shape_"+form, func(e *Element) {
			e.Shape, e.Of, e.Interactable, e.Blast = form, "ruby_block", true, 9
			e.Events = []Event{{On: "use", Do: []Step{{Is: "give", Item: "minecraft:apple", N: 1}}}}
			if form == "plate" {
				e.Events = append(e.Events, step)
			}
			if form == "fence" || form == "gate" || form == "button" {
				e.Tool, e.Sound = "axe", "wood"
			}
			if form == "slab" {
				e.Events[0].Do = append(e.Events[0].Do, Step{Is: "add", Number: "pulses", N: 1})
			}
		})
	}
	// One with a picture of the game's that has no gaps, and what is made of it.
	oak := designs["ruby_block"]
	oak.Baked.Textures = map[string]string{"own": "assets/minecraft/textures/block/oak_planks.png"}
	if err := s.SaveElement(m.ID, s.block(t, m, "oak", oak)); err != nil {
		t.Fatal(err)
	}
	for _, form := range []string{"stairs", "slab", "gate"} {
		add("block", "shape_oak_"+form, func(e *Element) { e.Shape, e.Of, e.Tool = form, "oak", "pickaxe" })
	}
	rug := s.block(t, m, "rug", designs["wire"])
	rug.Interactable, rug.Events = true, []Event{step}
	if err := s.SaveElement(m.ID, rug); err != nil {
		t.Fatal(err)
	}
	sand := s.block(t, m, "powder", designs["ruby_block"])
	sand.Falls = true
	if err := s.SaveElement(m.ID, sand); err != nil {
		t.Fatal(err)
	}
	reef := s.block(t, m, "reef", designs["wire"])
	reef.Water, reef.Interactable, reef.Events = true, true, []Event{{On: "redstoneOn", Do: []Step{{Is: "add", Number: "pulses", N: 1}}}}
	if err := s.SaveElement(m.ID, reef); err != nil {
		t.Fatal(err)
	}
	for _, where := range slices.Sorted(maps.Keys(grounds)) {
		e := s.block(t, m, where+"_ore", designs["ruby_block"])
		e.Ore = Ore{Where: where, Veins: 20, Size: 12, Low: 5, High: 60}
		e.Drop = Drop{What: "item", Item: "ruby_mod:ruby", Min: 1, Max: 1, Fortune: true, Silk: where == "overworld", XPMin: 3, XPMax: 7}
		if err := s.SaveElement(m.ID, e); err != nil {
			t.Fatal(err)
		}
	}
	add("item", "wand", func(e *Element) {
		e.Picture, e.Food, e.Interactable = "assets/minecraft/textures/item/stick.png", 1, true
		for on := range happenings["item"] {
			e.Events = append(e.Events, Event{On: on, Seconds: 2, Do: []Step{{Is: "give", Item: "minecraft:apple", N: 1}}})
		}
		e.Events = append(e.Events, Event{On: "use", Do: []Step{{Is: "openGui", Gui: "press"}}}, Event{On: "hit", Do: []Step{{Is: "effect", Them: true, ID: "minecraft:glowing", N: 5, M: 1}}})
	})
	add("item", "staff", func(e *Element) {
		e.Picture, e.Durability, e.Stack, e.Interactable = "assets/minecraft/textures/item/stick.png", 3, 1, true
		e.Events = []Event{{On: "use", If: []Step{{Is: "sneaking", Not: true}}, Do: []Step{{Is: "particles", ID: "minecraft:heart", N: 5}}}, {On: "useBlock", Do: []Step{{Is: "particles", ID: "minecraft:heart", N: 5}}}, {On: "useMob", Do: []Step{{Is: "heal", Them: true, N: 1}}}}
	})
	// The mob of the editor's own test (frontend/tests/mob.test.ts), as one that fights, one that flies and one that swims.
	shape, fixture := work("mob"), probe(t)
	shape.Baked.Mob = &fixture.Mob
	made, err := lib.Create("New", "Golem", shape)
	if err != nil {
		t.Fatal(err)
	}
	mob := func(id string, fn func(*Element)) { add("mob", id, func(e *Element) { e.Model = made.ID; fn(e) }) }
	mob("golem", func(e *Element) {
		e.Mob.Does, e.Mob.Follow, e.Mob.Voice, e.Mob.Light, e.Mob.Health, e.Mob.Armor = behaviours, "ruby_mod:ruby", "zombie", "dark", 40, 4
		e.Mob.Drops = []Loot{{Item: "ruby_mod:ruby", Min: 2, Max: 2, Chance: 100}, {Item: "minecraft:bone", Min: 0, Max: 3, Chance: 0}}
		e.Mob.Biomes, e.Names["es_es"], e.Mob.Plays = slices.Sorted(maps.Keys(biomes)), "Gólem", map[string]string{"hurt": "attack", "idle": "-"}
		e.Interactable = true
		tell := func(on string, n float64) Event {
			return Event{On: on, Do: []Step{{Is: "setBlock", Block: "minecraft:gold_block", Where: "below"}, {Is: "animate", Animation: "attack"}, {Is: "drop", Item: "minecraft:stick", N: n}}}
		}
		e.Events = []Event{tell("use", 1), tell("hurt", 2), tell("dies", 3), tell("appears", 4), tell("attacks", 5), {On: "use", Do: []Step{{Is: "wait", N: 1}, {Is: "effect", ID: "minecraft:glowing", Them: true, N: 5, M: 1}, {Is: "animate", Animation: "walk"}, {Is: "wait", N: 1}, {Is: "stopAnimation"}}}}
	})
	mob("wisp", func(e *Element) {
		e.Mob.Moves, e.Mob.Light, e.Mob.Width, e.Mob.Biomes = "fly", "day", 0.5, []string{"plains"}
	})
	mob("carp", func(e *Element) { e.Mob.Moves, e.Tab, e.Mob.Does = "swim", "spawn_eggs", []string{"wander", "defend"} })
	mob("pike", func(e *Element) { e.Mob.Moves, e.Mob.Does = "swim", []string{"attack"} })
	// One that can be seen through, takes two seconds to die, and only answers to who has a golden apple.
	shape.PNG, shape.Baked.Mob = picOf(100), &models.Mob{Sheet: fixture.Mob.Sheet, Width: fixture.Mob.Width, Height: fixture.Mob.Height, Bones: fixture.Mob.Bones, Animations: append(slices.Clone(fixture.Mob.Animations), models.Animation{Name: "death", Seconds: 2})}
	if made, err = lib.Create("New", "Ghost", shape); err != nil {
		t.Fatal(err)
	}
	mob("ghost", func(e *Element) {
		e.Interactable, e.Events = true, []Event{{On: "use", If: []Step{{Is: "holding", Item: "minecraft:golden_apple"}, {Is: "chance", N: 100}}, Do: []Step{{Is: "summon", ID: "ruby_mod:wisp", Where: "above"}, {Is: "give", Item: "ruby_mod:wisp_spawn_egg", N: 1}}}}
	})
	for what, k := range gears {
		item("ruby_"+what, func(e *Element) {
			e.Picture, e.Durability, e.Stack, e.Tab = "assets/minecraft/textures/item/iron_ingot.png", 321, 1, "combat"
			e.Gear = Gear{What: what, Level: "iron", Speed: 7, Damage: 6.5, Attack: 1.6, Protection: 5, Toughness: 1, Enchant: 12, Repair: "ruby_mod:ruby", Worn: "iron", Color: "#c02030"}
			if k.armor == "HELMET" {
				e.Gear.Worn, e.Gear.Repair = "own", ""
			}
		})
	}
	if err := s.SavePicture(m.ID, "ruby_helmet-worn", pic(), ""); err != nil {
		t.Fatal(err)
	}
	sofa, _ := s.Elements(m.ID)
	for _, e := range sofa {
		if e.ID == "sofa" {
			e.Interactable, e.Events = true, []Event{open, {On: "redstoneOn", Do: []Step{{Is: "add", Number: "pulses", N: 1}}}, {On: "step", Do: []Step{{Is: "heal", N: 1}}}}
			if err := s.SaveElement(m.ID, e); err != nil {
				t.Fatal(err)
			}
		}
	}
	grid := func(items ...string) []string { return append(items, make([]string, 9-len(items))...) }
	recipe("block_from_rubies", Recipe{Type: "shaped", Grid: []string{"", "", "", "", "ruby_mod:ruby", "ruby_mod:ruby", "", "minecraft:stick", ""}, Result: "ruby_mod:ruby_block", Count: 2, Seconds: 1})
	recipe("rubies", Recipe{Type: "shapeless", Grid: grid("ruby_mod:ruby_block"), Result: "ruby_mod:ruby", Count: 9, Seconds: 1})
	recipe("melted", Recipe{Type: "smelting", Grid: grid("minecraft:apple"), Result: "ruby_mod:ruby_apple", Count: 1, Seconds: 10, XP: 0.5, Also: cookers})
	recipe("any_wood", Recipe{Type: "shapeless", Grid: grid("#minecraft:planks", "#minecraft:logs"), Result: "ruby_mod:hammer", Count: 1, Seconds: 1})
	for _, kind := range groups { // the game knows them all
		recipe("any_"+kind, Recipe{Type: "stonecutting", Grid: grid("#minecraft:" + kind), Result: "minecraft:stick", Count: 1, Seconds: 1})
	}
	recipe("cut", Recipe{Type: "stonecutting", Grid: grid("ruby_mod:ruby_block"), Result: "minecraft:redstone", Count: 4, Seconds: 1})
	return s, m
}

// probed is a mob the editor made, and where it says every corner of it is at some moments of its animations.
type probed struct {
	Mob    models.Mob `json:"mob"`
	Probes []struct {
		Animation string       `json:"animation"`
		T         float64      `json:"t"`
		Corners   [][5]float64 `json:"corners"` // x, y, z, u, v
	} `json:"probes"`
}

func probe(t *testing.T) probed {
	t.Helper()
	var p probed
	raw, err := os.ReadFile("testdata/mob.json")
	if err == nil {
		err = json.Unmarshal(raw, &p)
	}
	if err != nil {
		t.Fatal(err)
	}
	return p
}

// sampleStep fills in what a condition or action needs.
func sampleStep(is string, def step) Step {
	st := Step{Is: is, Item: "minecraft:apple", Block: "minecraft:stone", Text: "hi {made}", Number: "seen", Gui: "press", Slot: "press/input", Where: "above", N: max(def.lo, 1), M: 1, Y: 1}
	if def.modes != "" {
		st.Mode = strings.Fields(def.modes)[0]
	}
	st.ID = map[string]string{"effect": "minecraft:speed", "summon": "minecraft:pig", "sound": "minecraft:block.chest.open", "particles": "minecraft:happy_villager"}[is]
	if is == "command" {
		st.Text = "/setblock ~ ~2 ~ minecraft:gold_block"
	}
	return st
}

// block adds a block with a new model.
func (s *Store) block(t *testing.T, m Mod, id string, w models.Work) Element {
	t.Helper()
	made, err := s.Models.Create("New", id, w)
	if err != nil {
		t.Fatal(err)
	}
	e, err := s.AddElement(m.ID, "block", id, id)
	if err != nil {
		t.Fatal(err)
	}
	e.Model = made.ID
	return e
}

func files(t *testing.T, dir string) map[string]string {
	t.Helper()
	out := map[string]string{}
	_ = filepath.WalkDir(dir, func(f string, d fs.DirEntry, err error) error {
		if err == nil && !d.IsDir() {
			raw, _ := os.ReadFile(f)
			rel, _ := filepath.Rel(dir, f)
			out[filepath.ToSlash(rel)] = string(raw)
		}
		return nil
	})
	return out
}

func generate(t *testing.T, s *Store, m Mod) {
	t.Helper()
	if p, err := s.Generate(m.ID); err != nil || len(p) > 0 {
		t.Fatalf("generate: %v, %v", p, err)
	}
}

func TestGeneratedFiles(t *testing.T) {
	s, m := sample(t, t.TempDir())
	generate(t, s, m)
	all := files(t, filepath.Join(s.Dir(m.ID), "src", "generated"))
	for name, raw := range all {
		if strings.HasSuffix(name, ".json") && !json.Valid([]byte(raw)) {
			t.Errorf("%s is not JSON:\n%s", name, raw)
		}
	}
	for name, want := range map[string]string{
		"resources/fabric.mod.json":                                           `"name": "Ruby $Mod \"x\""`,
		"resources/assets/ruby_mod/lang/es_es.json":                           `"item.ruby_mod.ruby": "Rubí"`,
		"resources/assets/ruby_mod/blockstates/sofa.json":                     `"facing=east,part=2": {`,
		"resources/assets/ruby_mod/models/item/sofa.json":                     `"parent": "minecraft:block/block"`,
		"resources/data/ruby_mod/loot_table/blocks/ruby_block.json":           `"minecraft:uniform"`,
		"resources/data/minecraft/tags/block/needs_iron_tool.json":            `"ruby_mod:ruby_block"`,
		"resources/data/ruby_mod/context_int_provider/cooking/ruby_coal.json": `"left": 1800`,
		"java/com/_new/ruby_mod/block/SofaBlockBase.java":                     "extends LargeBlock",
		"java/com/_new/ruby_mod/RubyMod.java":                                 "ModTabs.register();",
	} {
		if !strings.Contains(all[name], want) {
			t.Errorf("%s has no %s:\n%s", name, want, all[name])
		}
	}
	if strings.Contains(all["java/com/_new/ruby_mod/block/RubyBlockBlockBase.java"], "noOcclusion") {
		t.Error("a full cube without gaps should hide what is behind it")
	}
	if _, ok := all["resources/data/ruby_mod/loot_table/blocks/wire.json"]; ok {
		t.Error("the wire drops nothing")
	}
	var r struct {
		Pattern []string          `json:"pattern"`
		Key     map[string]string `json:"key"`
	}
	_ = json.Unmarshal([]byte(all["resources/data/ruby_mod/recipe/block_from_rubies.json"]), &r)
	if !slices.Equal(r.Pattern, []string{"AA", "B "}) || r.Key["B"] != "minecraft:stick" {
		t.Errorf("recipe: %+v", r)
	}
}

// NFR-48: nothing the launcher does changes a file the creator wrote.
func TestCreatorFilesAreNeverTouched(t *testing.T) {
	s, m := sample(t, t.TempDir())
	generate(t, s, m)
	dir := s.Dir(m.ID)
	mine := map[string]string{
		"src/main/java/com/_new/ruby_mod/block/SofaBlock.java": "// mine\n",
		"src/main/java/com/_new/ruby_mod/Extra.java":           "// also mine\n",
		"src/main/resources/thing.json":                        "{}",
		"build.gradle":                                         "// changed\n",
	}
	for f, raw := range mine {
		_ = os.MkdirAll(filepath.Dir(filepath.Join(dir, f)), 0o755)
		if err := os.WriteFile(filepath.Join(dir, f), []byte(raw), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	before := files(t, filepath.Join(dir, "src", "main"))
	if err := s.SetInfo(m.ID, Info{Name: "Other", Version: "2.0.0"}); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteElement(m.ID, "sofa"); err == nil || !strings.Contains(err.Error(), "SofaBlock.java") {
		t.Fatalf("deleting a block with code in it: %v", err)
	}
	generate(t, s, m)
	after := files(t, filepath.Join(dir, "src", "main"))
	for f, raw := range before {
		if after[f] != raw {
			t.Errorf("%s changed", f)
		}
	}
	if raw, _ := os.ReadFile(filepath.Join(dir, "build.gradle")); string(raw) != mine["build.gradle"] {
		t.Error("build.gradle changed")
	}
	if raw, _ := os.ReadFile(filepath.Join(dir, "gradle.properties")); !strings.Contains(string(raw), "\nversion=2.0.0\n") {
		t.Errorf("the version was not set:\n%s", raw)
	}
	// One nobody wrote in goes with its block.
	if err := s.DeleteElement(m.ID, "chair"); err != nil {
		t.Fatal(err)
	}
	if exists(filepath.Join(dir, "src/main/java/com/_new/ruby_mod/block/ChairBlock.java")) {
		t.Error("the empty class of a deleted block stayed")
	}
	generate(t, s, m)
	if exists(filepath.Join(dir, "src/generated/java/com/_new/ruby_mod/block/ChairBlockBase.java")) {
		t.Error("a file nobody makes any more stayed in src/generated")
	}
}

func TestFacing(t *testing.T) {
	// Blocks saved when it was yes or no.
	for raw, want := range map[string]Facing{`{"facing":true}`: "player", `{"facing":false}`: "", `{}`: "", `{"facing":"side"}`: "side"} {
		var e Element
		if err := json.Unmarshal([]byte(raw), &e); err != nil || e.Facing != want {
			t.Errorf("%s is %q, %v", raw, e.Facing, err)
		}
	}
	// The same turns as the game's own observer, end rod and log.
	for f, want := range map[Facing]string{
		"playerAll": "[{facing=north 0 0} {facing=east 0 90} {facing=south 0 180} {facing=west 0 270} {facing=up 270 0} {facing=down 90 0}]",
		"side":      "[{facing=north 90 0} {facing=east 90 90} {facing=south 90 180} {facing=west 90 270} {facing=up 0 0} {facing=down 180 0}]",
		"pillar":    "[{axis=y 0 0} {axis=z 90 0} {axis=x 90 90}]",
	} {
		if got := fmt.Sprint(turnsOf(f, false)); got != want {
			t.Errorf("%s: %s", f, got)
		}
	}
	s, m := sample(t, t.TempDir())
	all, _ := s.Elements(m.ID)
	sofa := all[slices.IndexFunc(all, func(e Element) bool { return e.ID == "sofa" })]
	sofa.Facing = "north; evil()"
	if err := s.SaveElement(m.ID, sofa); err == nil {
		t.Error("a direction that is not in the list was let through")
	}
	sofa.Facing, sofa.Ore = "pillar", Ore{Where: "nether", Veins: 1, Size: 3, Low: 10, High: 10}
	if err := s.SaveElement(m.ID, sofa); err != nil {
		t.Fatal(err)
	}
	if got, err := s.Problems(m.ID); err != nil || !slices.Contains(got, Problem{"sofa", "largeFacing", ""}) || !slices.Contains(got, Problem{"sofa", "largeOre", ""}) {
		t.Errorf("a large block that lies like a log and is an ore: %v, %v", got, err)
	}
	// Nobody wakes an ore up, so it cannot do something every few seconds: neither by an event nor by its own code.
	ore := all[slices.IndexFunc(all, func(e Element) bool { return e.ID == "end_ore" })]
	ore.Interactable, ore.Events = true, []Event{{On: "timer", Seconds: 1, Do: []Step{{Is: "add", Number: "seconds", N: 1}}}}
	if err := s.SaveElement(m.ID, ore); err != nil {
		t.Fatal(err)
	}
	if got, err := s.Problems(m.ID); err != nil || !slices.Contains(got, Problem{"end_ore", "oreTimer", ""}) {
		t.Errorf("an ore with a timer: %v, %v", got, err)
	}
	ore.Events[0] = Event{On: "redstoneOn", Do: ore.Events[0].Do}
	if err := s.SaveElement(m.ID, ore); err != nil {
		t.Fatal(err)
	}
	if got, err := s.Problems(m.ID); err != nil || slices.ContainsFunc(got, func(p Problem) bool { return p.Code == "oreTimer" }) {
		t.Errorf("an ore with another event: %v, %v", got, err)
	}
	code := filepath.Join(s.Dir(m.ID), "src/main/java/com/_new/ruby_mod/block/NetherOreBlock.java")
	write(t, code, "class NetherOreBlock { public void everyTick(Event event) {} }")
	if got, err := s.Problems(m.ID); err != nil || !slices.Contains(got, Problem{"nether_ore", "oreTimer", ""}) {
		t.Errorf("an ore with a timer in code: %v, %v", got, err)
	}
	_ = os.Remove(code)
	// What a block that falls remembers would be lost.
	sofa.Facing, sofa.Ore, sofa.Falls = "player", Ore{}, true
	if err := s.SaveElement(m.ID, sofa); err != nil {
		t.Fatal(err)
	}
	if got, err := s.Problems(m.ID); err != nil || !slices.Equal(got, []Problem{{"sofa", "largeMore", ""}, {"sofa", "fallsMemory", ""}}) && !slices.Equal(got, []Problem{{"sofa", "fallsMemory", ""}, {"sofa", "largeMore", ""}}) {
		t.Errorf("a large block with a memory that falls: %v, %v", got, err)
	}
	for _, bad := range []Ore{{Where: "moon", Veins: 1, Size: 3}, {Where: "end", Size: 3}, {Where: "end", Veins: 1, Size: 2}, {Where: "end", Veins: 1, Size: 3, Low: 20, High: 10}} {
		if bad.check() == nil {
			t.Errorf("%+v was let through", bad)
		}
	}
}

func TestRecipeChecks(t *testing.T) {
	grid := func(first string) []string { return append([]string{first}, make([]string, 8)...) }
	good := Recipe{Type: "smelting", Grid: grid("#minecraft:logs"), Result: "minecraft:charcoal", Count: 1, Seconds: 10, Also: []string{"smoking"}}
	for what, r := range map[string]Recipe{
		"":                    good,
		"a list it is not":    {Type: "shaped", Grid: grid("#minecraft:beds"), Count: 1, Seconds: 1},
		"a list of a mod":     {Type: "shaped", Grid: grid("#evil:planks"), Count: 1, Seconds: 1},
		"a list without #":    {Type: "shaped", Grid: grid("planks"), Count: 1, Seconds: 1},
		"a list as a result":  {Type: "shaped", Grid: grid("minecraft:stick"), Result: "#minecraft:planks", Count: 1, Seconds: 1},
		"cooked in nothing":   {Type: "smelting", Grid: grid("minecraft:stick"), Count: 1, Seconds: 1, Also: []string{"../x"}},
		"cooked twice in one": {Type: "smelting", Grid: grid("minecraft:stick"), Count: 1, Seconds: 1, Also: []string{"smoking", "smoking"}},
	} {
		if err := (Element{ID: "r", Kind: "recipe", Recipe: r}).check(); (err == nil) != (what == "") {
			t.Errorf("%s: %v", what, err)
		}
	}
}

func TestShapes(t *testing.T) {
	s, m := sample(t, t.TempDir())
	generate(t, s, m)
	all := files(t, filepath.Join(s.Dir(m.ID), "src", "generated", "resources"))
	for form := range shapes {
		for suffix := range shapeModels(form) {
			var model struct {
				Textures map[string]string `json:"textures"`
			}
			if err := json.Unmarshal([]byte(all["assets/ruby_mod/models/block/shape_"+form+strings.Replace(suffix, "_", "/", 1)+".json"]), &model); err != nil || len(model.Textures) == 0 {
				t.Fatal(form, suffix, err)
			}
			for _, tex := range model.Textures {
				if _, ok := all["assets/ruby_mod/textures/"+strings.TrimPrefix(tex, "ruby_mod:")+".png"]; !ok {
					t.Errorf("%s%s: no picture %s", form, suffix, tex)
				}
			}
		}
	}
	// What a side shows is cut out of the sheet, turned the way it is.
	sheet := image.NewNRGBA(image.Rect(0, 0, 4, 2)) // the side is the right half
	sheet.Set(2, 0, color.NRGBA{255, 0, 0, 255})
	sheet.Set(3, 1, color.NRGBA{0, 0, 255, 255})
	for turn, want := range map[int][2]image.Point{0: {{0, 0}, {1, 1}}, 90: {{1, 0}, {0, 1}}, 180: {{1, 1}, {0, 0}}} {
		got := cutOut(sheet, models.Face{UV: [4]float64{8, 0, 16, 16}, Rotation: turn})
		r, _, _, _ := got.At(want[0].X, want[0].Y).RGBA()
		_, _, b, _ := got.At(want[1].X, want[1].Y).RGBA()
		if got.Bounds().Dx() != 2 || got.Bounds().Dy() != 2 || r == 0 || b == 0 {
			t.Errorf("turned %d: %v", turn, got)
		}
	}
	if got := cutOut(sheet, models.Face{UV: [4]float64{0, 0, 1e12, 16}}); got.Bounds().Dx() != 4 {
		t.Errorf("a side that shows more than there is: %v", got.Bounds())
	}
	// What can be wrong.
	_, _ = s.AddElement(m.ID, "block", "lost", "Lost")
	elements, _ := s.Elements(m.ID)
	for _, e := range elements {
		switch e.ID {
		case "lost":
			e.Shape, e.Of = "slab", "shape_stairs"
		case "shape_door":
			e.Events = []Event{{On: "use", Do: []Step{{Is: "add", Number: "pulses", N: 1}}}}
		default:
			continue
		}
		if err := s.SaveElement(m.ID, e); err != nil {
			t.Fatal(err)
		}
		e.Shape = "roof"
		if s.SaveElement(m.ID, e) == nil {
			t.Error("a shape that is not in the list was let through")
		}
	}
	got, err := s.Problems(m.ID)
	if err != nil || len(got) != 2 || !slices.Contains(got, Problem{"lost", "ofGone", "shape_stairs"}) || !slices.Contains(got, Problem{"shape_door", "doorMemory", ""}) {
		t.Errorf("%v, %v", got, err)
	}
}

// TestShapesAreLikeTheGames compares which model shows when with the game's own blocks, where its files are (see TestSampleModBuilds).
func TestShapesAreLikeTheGames(t *testing.T) {
	cache, _ := os.UserCacheDir()
	jar, err := zip.OpenReader(filepath.Join(cache, "udeos-mod-test/gradle/caches/fabric-loom", Minecraft, "minecraft-merged.jar"))
	if err != nil {
		t.Skip(err)
	}
	defer jar.Close()
	read := func(name string) (v any) {
		f, err := jar.Open("assets/minecraft/" + name + ".json")
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		if err := json.NewDecoder(f).Decode(&v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	for form, theirs := range map[string]string{"stairs": "stone_brick_stairs", "slab": "stone_brick_slab", "wall": "stone_brick_wall", "fence": "oak_fence", "gate": "oak_fence_gate", "door": "oak_door", "trapdoor": "oak_trapdoor", "button": "oak_button", "plate": "oak_pressure_plate"} {
		want, got := read("blockstates/"+theirs).(map[string]any), map[string]any{}
		raw, _ := json.Marshal(shapeStates(form, func(suffix string) string { return "minecraft:block/" + theirs + suffix }, "minecraft:block/stone_bricks"))
		_ = json.Unmarshal(raw, &got)
		for _, v := range []map[string]any{want, got} { // the order of the parts says nothing
			if parts, ok := v["multipart"].([]any); ok {
				slices.SortFunc(parts, func(a, b any) int { return strings.Compare(fmt.Sprint(a), fmt.Sprint(b)) })
			}
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("%s:\n%v\nthe game:\n%v", form, got, want)
		}
		for suffix, parent := range shapeModels(form) {
			if p := read("models/block/" + theirs + suffix).(map[string]any)["parent"]; p != "minecraft:block/"+parent {
				t.Errorf("%s%s is made from %s, the game's from %v", form, suffix, parent, p)
			}
		}
	}
}

// Every model that is named is there, and is the one that was meant, whatever the blocks are called.
func TestModelsOfTheirOwn(t *testing.T) {
	s, m := sample(t, t.TempDir())
	all, _ := s.Elements(m.ID)
	chair := all[slices.IndexFunc(all, func(e Element) bool { return e.ID == "chair" })]
	taken := []string{"shape_fence_post", "shape_wall_post", "shape_slab_top", "shape_stairs_inner", "shape_button_inventory", "sofa_1_0_0"}
	for _, id := range taken {
		if _, err := s.AddElement(m.ID, "block", id, id); err != nil {
			t.Fatal(err)
		}
		chair.ID = id
		if err := s.SaveElement(m.ID, chair); err != nil {
			t.Fatal(err)
		}
	}
	// Two slabs of something that is not a full cube fill the space all the same.
	e, _ := s.AddElement(m.ID, "block", "chair_slab", "x")
	e.Shape, e.Of = "slab", "chair"
	if err := s.SaveElement(m.ID, e); err != nil {
		t.Fatal(err)
	}
	generate(t, s, m)
	res := files(t, filepath.Join(s.Dir(m.ID), "src", "generated", "resources", "assets", "ruby_mod"))
	for name, raw := range res {
		if !strings.HasPrefix(name, "blockstates/") && !strings.HasPrefix(name, "items/") {
			continue
		}
		for _, used := range regexp.MustCompile(`"model": "ruby_mod:([^"]+)"`).FindAllStringSubmatch(raw, -1) {
			if _, ok := res["models/"+used[1]+".json"]; !ok {
				t.Errorf("%s: there is no model %s", name, used[1])
			}
		}
	}
	for _, id := range taken {
		if want := strings.ReplaceAll(res["models/block/chair.json"], "block/chair", "block/"+id); res["models/block/"+id+".json"] != want {
			t.Errorf("%s looks like something else:\n%s", id, res["models/block/"+id+".json"])
		}
	}
	if part := res["models/block/sofa/1_0_0.json"]; !strings.Contains(part, `"ruby_mod:block/sofa"`) {
		t.Errorf("a part of the sofa: %s", part)
	}
	double := res["models/block/chair_slab/double.json"]
	if !strings.Contains(res["blockstates/chair_slab.json"], `"ruby_mod:block/chair_slab/double"`) || !strings.Contains(double, "cube_bottom_top") || !strings.Contains(double, `"ruby_mod:block/chair/top"`) {
		t.Errorf("two slabs of a chair: %s\n%s", res["blockstates/chair_slab.json"], double)
	}
	if !strings.Contains(res["blockstates/shape_slab.json"], `"ruby_mod:block/ruby_block"`) {
		t.Errorf("two slabs of a full block: %s", res["blockstates/shape_slab.json"])
	}
}

// Which of the game's pictures have gaps is seen in its files, and not guessed when they are not there.
func TestGamePictures(t *testing.T) {
	dir := t.TempDir()
	s, m := sample(t, dir)
	class := func(name string) string {
		generate(t, s, m)
		return files(t, filepath.Join(s.Dir(m.ID), "src/generated/java/com/_new/ruby_mod/block"))[pascal(name)+"BlockBase.java"]
	}
	look := func(oak, oakSlab, glass string) {
		t.Helper()
		if got := class("oak"); !strings.Contains(got, "extends "+oak+" ") || strings.Contains(got, "noOcclusion") != (oak != "Block") {
			t.Errorf("planks: %s", got)
		}
		if got := class("shape_oak_slab"); strings.Contains(got, "noOcclusion") != (oakSlab != "") {
			t.Errorf("a slab of planks: %s", got)
		}
		if got := class("glass_game"); !strings.Contains(got, "extends "+glass+" ") || !strings.Contains(got, "noOcclusion") {
			t.Errorf("glass: %s", got)
		}
	}
	look("HalfTransparentBlock", "open", "HalfTransparentBlock")
	if got := class("oak"); strings.Contains(got, "mapColor") {
		t.Errorf("a color on maps for a picture nobody saw: %s", got)
	}

	// Planks that move, as a strip of pictures: only the first is looked at, and the color is its own.
	strip := image.NewNRGBA(image.Rect(0, 0, 16, 32))
	for i := range 256 {
		strip.Set(i%16, i/16, color.NRGBA{160, 130, 80, 255})
	}
	var planks bytes.Buffer
	_ = png.Encode(&planks, strip)
	glass, _ := base64.StdEncoding.DecodeString(picOf(100))
	var jar bytes.Buffer
	z := zip.NewWriter(&jar)
	for name, raw := range map[string][]byte{"oak_planks": planks.Bytes(), "glass": glass} {
		f, _ := z.Create("assets/minecraft/textures/block/" + name + ".png")
		_, _ = f.Write(raw)
	}
	_ = z.Close()
	write(t, filepath.Join(dir, "versions", Minecraft, Minecraft+".jar"), jar.String())
	look("Block", "", "TransparentBlock")
	if got := class("oak"); !strings.Contains(got, ".mapColor(Colors.nearest(0xA08250))") {
		t.Errorf("no color on maps: %s", got)
	}
}

func TestProblems(t *testing.T) {
	s, m := sample(t, t.TempDir())
	if err := s.DeleteElement(m.ID, "ruby"); err != nil {
		t.Fatal(err)
	}
	_, _ = s.AddElement(m.ID, "block", "empty", "Empty")
	_, _ = s.AddElement(m.ID, "item", "plain", "")
	_, _ = s.AddElement(m.ID, "recipe", "nothing", "")
	got, err := s.Generate(m.ID)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []Problem{{"empty", "model", ""}, {"plain", "name", ""}, {"plain", "picture", ""}, {"nothing", "ingredients", ""}, {"nothing", "result", ""}, {"rubies", "gone", "ruby"}, {"ruby_block", "gone", "ruby"}} {
		if !slices.Contains(got, want) {
			t.Errorf("no %v in %v", want, got)
		}
	}
	if len(got) != 21 { // the ruby is used by nearly everything
		t.Errorf("%d problems: %v", len(got), got)
	}
	// "When eaten" of something nobody can eat.
	all, _ := s.Elements(m.ID)
	wand, want := all[slices.IndexFunc(all, func(e Element) bool { return e.ID == "wand" })], Problem{"wand", "notFood", ""}
	wand.Food = 0
	if err := s.SaveElement(m.ID, wand); err != nil {
		t.Fatal(err)
	}
	if got, _ := s.Problems(m.ID); !slices.Contains(got, want) {
		t.Errorf("no %v in %v", want, got)
	}
	// It harms nothing, so a mod that only has that is built.
	old, mod := sample(t, t.TempDir())
	wand.Food = 0
	if err := old.SaveElement(mod.ID, wand); err != nil {
		t.Fatal(err)
	}
	if got, _ := old.Problems(mod.ID); !slices.Equal(got, []Problem{want}) {
		t.Errorf("got %v", got)
	}
	generate(t, old, mod)
	write(t, filepath.Join(s.Dir(m.ID), "src/main/java/com/_new/ruby_mod/item/WandItem.java"), "class WandItem { /* drinks */ }")
	if got, _ := s.Problems(m.ID); slices.Contains(got, want) {
		t.Error("its own code may make it something to drink")
	}
}

// Events and links go on with a piece of a GUI that is called something else in the library, and say once which one they miss.
func TestRenamedPieces(t *testing.T) {
	s, m := sample(t, t.TempDir())
	generate(t, s, m)
	find := func(id string) Element {
		all, err := s.Elements(m.ID)
		if err != nil {
			t.Fatal(err)
		}
		return all[slices.IndexFunc(all, func(e Element) bool { return e.ID == id })]
	}
	press, every := find("press"), find("every")
	design, _ := s.Guis.Get(press.Gui)
	edit := func(names map[string]string) {
		t.Helper()
		w := design.Work
		w.Pieces = slices.Clone(w.Pieces)
		for i, p := range w.Pieces {
			if names[p.Name] != "" {
				w.Pieces[i].Name, w.Pieces[i].X = names[p.Name], p.X+2
			}
		}
		if err := s.Guis.Save(press.Gui, w); err != nil {
			t.Fatal(err)
		}
	}
	before := files(t, filepath.Join(s.Dir(m.ID), "src", "main"))
	edit(map[string]string{"input": "ore", "output": "input", "progress": "arrow", "power": "engine", "start": "go", "note": "memo"})
	if p, err := s.Problems(m.ID); err != nil || len(p) > 0 {
		t.Fatalf("after renaming six pieces: %v, %v", p, err)
	}
	now := find("press")
	if want := map[string]string{"engine": "is_on", "arrow": "progress"}; !maps.Equal(now.Links, want) {
		t.Errorf("links: %v", now.Links) // the bar shows the number the events fill, which worlds have too
	}
	pressed, full, text := now.Events[0], now.Events[1], now.Events[5].Do[0].Text
	if pressed.Piece != "go" || pressed.If[0].Slot != "press/ore" || pressed.Do[0].Slot != "press/ore" || full.Do[0].Slot != "press/input" || now.Events[2].Piece != "ore" || now.Events[3].Piece != "input" {
		t.Errorf("events: %+v", now.Events)
	}
	if full.Number != "progress" || !strings.HasPrefix(text, "Bye {memo} {made}") {
		t.Errorf("%s, %s", full.Number, text)
	}
	if got := fmt.Sprintf("%+v", find("every")); got != strings.ReplaceAll(fmt.Sprintf("%+v", every), "press/input", "press/ore") {
		t.Errorf("another element's events: %s", got)
	}
	generate(t, s, m)
	if raw := files(t, filepath.Join(s.Dir(m.ID), "src", "generated"))["java/com/_new/ruby_mod/gui/PressGuiBase.java"]; !strings.Contains(raw, `Way.RIGHT, 100, "progress")`) {
		t.Errorf("the bar shows another number:\n%s", raw)
	}
	if after := files(t, filepath.Join(s.Dir(m.ID), "src", "main")); !maps.Equal(before, after) {
		t.Error("something in src/main changed")
	}
	edit(nil) // and back
	if now := find("press"); !maps.Equal(now.Links, press.Links) || fmt.Sprintf("%+v", now.Events) != fmt.Sprintf("%+v", press.Events) {
		t.Errorf("renamed back: %+v", now)
	}

	// A bar nothing fills yet is simply called something else, and so is its number.
	press.Links["heat"] = "total" // left by a piece that was deleted
	if err := s.SaveElement(m.ID, press); err != nil {
		t.Fatal(err)
	}
	w := design.Work
	w.Pieces = append(slices.Clone(w.Pieces), guis.Piece{Name: "bar", Kind: "bar", X: 1, Y: 1, W: 9, H: 9, Dir: "up", Shape: "bar", Max: 10})
	for _, name := range []string{"bar", "heat"} {
		if err := s.Guis.Save(press.Gui, w); err != nil {
			t.Fatal(err)
		}
		if p, err := s.Problems(m.ID); err != nil || len(p) > 0 { // takes the copy, as opening the mod does
			t.Fatal(p, err)
		}
		if name == "heat" {
			delete(press.Links, "heat")
		}
		if now := find("press"); !maps.Equal(now.Links, press.Links) {
			t.Errorf("a bar called %s: %v", name, now.Links)
		}
		g, _ := s.Guis.Get(press.Gui)
		w = g.Work
		w.Pieces[len(w.Pieces)-1].Name = "heat"
	}

	// One that is deleted is missed once by each element that used it, however often.
	w = design.Work
	w.Pieces = slices.DeleteFunc(slices.Clone(w.Pieces), func(p guis.Piece) bool { return p.Name == "input" })
	if err := s.Guis.Save(press.Gui, w); err != nil {
		t.Fatal(err)
	}
	if got, _ := s.Problems(m.ID); !slices.Equal(got, []Problem{{"every", "eventPiece", "input"}, {"press", "eventPiece", "input"}}) {
		t.Errorf("without the input: %v", got)
	}
}

// What plays an animation goes on with it when it is called something else in the library, and says once which one it misses.
func TestRenamedAnimations(t *testing.T) {
	s, m := sample(t, t.TempDir())
	find := func() Element {
		all, err := s.Elements(m.ID)
		if err != nil {
			t.Fatal(err)
		}
		return all[slices.IndexFunc(all, func(e Element) bool { return e.ID == "golem" })]
	}
	// As the editor keeps them: those on the list have this number and turn a group this much.
	save := func(all ...animation) {
		t.Helper()
		lib, err := s.Models.Get(find().Model)
		if err != nil {
			t.Fatal(err)
		}
		mob := *lib.Baked.Mob
		mob.Animations = []models.Animation{{Name: "walk", Seconds: 1, Loop: true}}
		for _, a := range all {
			mob.Animations = append(mob.Animations, models.Animation{Name: a.Name, Seconds: 1})
		}
		lib.Shape, _ = json.Marshal(map[string]any{"animations": all})
		lib.Baked.Mob = &mob
		if err := s.Models.Save(lib.ID, lib.Work); err != nil {
			t.Fatal(err)
		}
	}
	named := func(id int, name string, turn float64) animation {
		return animation{ID: id, Name: name, Keys: map[string]map[string][]models.Key{"1": {"turn": {{T: 0, V: [3]float64{turn}}, {T: 1}}}}}
	}
	check := func(why string, want ...Problem) {
		t.Helper()
		if p, err := s.Problems(m.ID); err != nil || !slices.Equal(p, want) {
			t.Errorf("%s: %v, %v", why, p, err)
		}
	}
	save(named(1, "attack", 30), named(2, "dance", 60))
	check("before")
	save(named(1, "dance", 30), named(2, "bite", 60)) // one takes the name of the other
	check("after renaming")
	e := find()
	if e.Events[0].Do[1].Animation != "dance" || e.Mob.Plays["hurt"] != "dance" || e.Mob.Plays["idle"] != "-" {
		t.Errorf("%+v, %v", e.Events[0].Do[1], e.Mob.Plays)
	}
	generate(t, s, m)
	// Deleted: another one that has its number now is not the same one.
	save(named(1, "jump", 5), named(2, "bite", 60))
	check("after deleting it", Problem{"golem", "animation", "dance"}, Problem{"golem", "eventAnimation", "dance"})
}

// The mod's own mobs can be summoned and their eggs used like any item, until they are gone.
func TestOwnMobsInEvents(t *testing.T) {
	s, m := sample(t, t.TempDir())
	generate(t, s, m)
	if err := s.DeleteElement(m.ID, "wisp"); err != nil {
		t.Fatal(err)
	}
	if p, _ := s.Problems(m.ID); !slices.Equal(p, []Problem{{"ghost", "gone", "wisp"}, {"ghost", "gone", "wisp_spawn_egg"}}) {
		t.Errorf("without the wisp: %v", p)
	}
}

// What events do is in the game's own methods, and how is tried in the game (build_test.go). This is what only the player's side sees.
func TestEventCode(t *testing.T) {
	s, m := sample(t, t.TempDir())
	generate(t, s, m)
	all := files(t, filepath.Join(s.Dir(m.ID), "src", "generated", "java", "com", "_new", "ruby_mod"))
	for name, want := range map[string]string{
		"item/StaffItemBase.java": `execute at @s anchored eyes positioned ^ ^ ^1.5 run particle minecraft:heart`, // used in the air, in front of the eyes
		"mob/GhostMobBase.java":   `if (!(player.isHolding(Event.item("minecraft:golden_apple")))) return super.mobInteract(player, hand);`,
		"mob/GolemMobBase.java":   "\t\t}\n\t\treturn InteractionResult.SUCCESS;", // always answers
		"mob/MobClient.java":      `register(ModMobs.GHOST, "ghost", true, `,
	} {
		if !strings.Contains(all[name], want) {
			t.Errorf("%s has no %s:\n%s", name, want, all[name])
		}
	}
	if staff := all["item/StaffItemBase.java"]; !strings.Contains(staff, `"particle minecraft:heart ~ ~0.5 ~`) {
		t.Errorf("used on a block, particles are at the block:\n%s", staff)
	}
	if strings.Contains(all["mob/MobClient.java"], `"golem", true`) {
		t.Error("the golem's picture is solid")
	}
	// One button's events, another's between them: all are asked before the first one runs.
	more := func(not bool) []Step { return []Step{{Is: "number", Number: "mana", Mode: "more", N: 19, Not: not}} }
	got := whenEach([]Event{{On: "pressed", Piece: "a", If: more(false), Do: []Step{{Is: "set", Number: "mana"}}}, {On: "opened"}, {On: "pressed", Piece: "b", Do: []Step{{Is: "closeGui"}}}, {On: "pressed", Piece: "a", If: more(true), Do: []Step{{Is: "wait", N: 1}, {Is: "closeGui"}}}},
		"pressed", "", "", func(ev Event) string { return "button.equals(" + q(ev.Piece) + ")" })
	want := `boolean when1 = button.equals("a") && event.number("mana") > 19;
boolean when2 = button.equals("b");
boolean when3 = button.equals("a") && !(event.number("mana") > 19);
if (when1) {
	event.set("mana", 0);
}
if (when2) {
	event.closeGui();
}
if (when3) {
	event.later(20, () -> {
		event.closeGui();
	});
}
`
	if got != want {
		t.Errorf("got\n%s", got)
	}
}

// Every GUI has pictures of its own, whatever the others are called.
func TestGuiPictures(t *testing.T) {
	s, m := sample(t, t.TempDir())
	other, err := s.Guis.Create("New", "Other", guis.Work{W: 16, H: 16, Look: json.RawMessage(`{}`), PNG: picOf(10), Background: picOf(20), Filled: picOf(30)})
	if err != nil {
		t.Fatal(err)
	}
	e, err := s.AddElement(m.ID, "gui", "press_filled", "Full press")
	if err != nil {
		t.Fatal(err)
	}
	e.Gui = other.ID
	if err := s.SaveElement(m.ID, e); err != nil {
		t.Fatal(err)
	}
	generate(t, s, m)
	all := files(t, filepath.Join(s.Dir(m.ID), "src", "generated"))
	for name, want := range map[string]string{"press": pic(), "press-filled": pic(), "press_filled": picOf(20), "press_filled-filled": picOf(30)} {
		if got := base64.StdEncoding.EncodeToString([]byte(all["resources/assets/ruby_mod/textures/gui/"+name+".png"])); got != want {
			t.Errorf("%s.png is another picture, or none", name)
		}
	}
	if !strings.Contains(all["java/com/_new/ruby_mod/gui/GuiScreen.java"], `"-filled.png"`) {
		t.Error("the game looks for the full bars somewhere else")
	}
}

// A mod can be called like any class its code uses: only the main class's own file knows that class.
func TestNames(t *testing.T) {
	s, m := sample(t, t.TempDir())
	generate(t, s, m)
	const main = "java/com/_new/ruby_mod/RubyMod.java"
	for name, raw := range files(t, filepath.Join(s.Dir(m.ID), "src", "generated")) {
		if strings.HasSuffix(name, ".java") && name != main && strings.Contains(blank(raw), "RubyMod") {
			t.Errorf("%s uses the main class", name)
		}
		if name != main {
			continue
		}
		for _, used := range regexp.MustCompile(`import [\w.]+;|(?:^|[^.\w])[A-Z]\w*`).FindAllString(blank(raw), -1) {
			used = regexp.MustCompile(`[A-Z]\w*`).FindString(used)
			id := strings.TrimPrefix(strings.ToLower(regexp.MustCompile(`[A-Z]`).ReplaceAllString(used, "_$0")), "_")
			if used != "RubyMod" && pascal(id) == used && mainClass(Project{ModID: id}) == used {
				t.Errorf("a mod called %s has two classes called %s", id, used)
			}
		}
	}
	for kind, ids := range reserved {
		for _, id := range ids {
			if _, err := s.AddElement(m.ID, kind, id, "x"); err == nil || !strings.Contains(err.Error(), id) {
				t.Errorf("a %s called %s: %v", kind, id, err)
			}
			if _, err := s.AddElement(m.ID, "item", id, "x"); err != nil {
				t.Error(err)
			}
		}
	}
	// A mod that had one before they were refused still opens.
	if err := (Element{ID: "large", Kind: "block", Sound: "stone", Drop: Drop{What: "self", Max: 1}}).check(); err != nil {
		t.Error(err)
	}
}

func TestNothingUnsafeGetsIn(t *testing.T) {
	s, m := sample(t, t.TempDir())
	for _, id := range []string{"", "Crate", "a b", "../x", "1st", "crate\"", strings.Repeat("a", 60)} {
		if _, err := s.AddElement(m.ID, "block", id, "x"); err == nil {
			t.Errorf("block %q was added", id)
		}
	}
	for _, id := range []string{"minecraft", "Ruby", "a", "ruby-mod", "ruby_mod"} { // the last one is taken
		if _, err := s.Create("New", "x", id); err == nil {
			t.Errorf("mod %q was made", id)
		}
	}
	if _, err := s.AddElement(m.ID, "item", "rubyblock", "x"); err == nil {
		t.Error("two files that differ only in capitals")
	}
	good, _ := s.AddElement(m.ID, "block", "good", "x")
	if good.Drop.Fortune || good.Drop.Silk {
		t.Error("a new block that drops another one would give more of it with Fortune")
	}
	for name, fn := range map[string]func(*Element){
		"sound":     func(e *Element) { e.Sound = "wood); evil(" },
		"tab":       func(e *Element) { e.Tab = "x" },
		"drop":      func(e *Element) { e.Drop.Item = "a b" },
		"hardness":  func(e *Element) { e.Hardness = -2 },
		"language":  func(e *Element) { e.Names["../x"] = "x" },
		"kind":      func(e *Element) { e.Kind = "item" },
		"light":     func(e *Element) { e.Light = 16 },
		"other one": func(e *Element) { e.ID = "nope" },
		"event":     func(e *Element) { e.Events = []Event{{On: "eaten"}} }, // an item's, not a block's
		"timer":     func(e *Element) { e.Events = []Event{{On: "timer"}} },
		"piece":     func(e *Element) { e.Events = []Event{{On: "use", Piece: `a"b`}} },
		"action":    func(e *Element) { e.Events = []Event{{On: "use", Do: []Step{{Is: "evil"}}}} },
		"item":      func(e *Element) { e.Events = []Event{{On: "use", Do: []Step{{Is: "give", Item: `a"b`, N: 1}}}} },
		"amount": func(e *Element) {
			e.Events = []Event{{On: "use", Do: []Step{{Is: "give", Item: "minecraft:coal", N: 1e9}}}}
		},
		"number": func(e *Element) { e.Events = []Event{{On: "use", Do: []Step{{Is: "set", Number: `a"b`}}}} },
		"mode":   func(e *Element) { e.Events = []Event{{On: "use", Do: []Step{{Is: "weather", Mode: "clear; op @a"}}}} },
		"player": func(e *Element) { e.Events = []Event{{On: "timer", Seconds: 1, Do: []Step{{Is: "heal", N: 1}}}} },   // nobody is there
		"mob's":  func(e *Element) { e.Events = []Event{{On: "use", Do: []Step{{Is: "animate", Animation: "walk"}}}} }, // only mobs have them
		"them":   func(e *Element) { e.Events = []Event{{On: "use", Do: []Step{{Is: "heal", N: 1, Them: true}}}} },
	} {
		e := good
		e.Names = map[string]string{"en_us": "x"}
		fn(&e)
		if s.SaveElement(m.ID, e) == nil {
			t.Errorf("a bad %s was saved", name)
		}
	}
}

func TestMobsAndGear(t *testing.T) {
	s, m := sample(t, t.TempDir())
	if _, err := s.AddElement(m.ID, "item", "golem_spawn_egg", "x"); err == nil {
		t.Error("an item with the name of a mob's egg")
	}
	all, _ := s.Elements(m.ID)
	find := func(id string) Element { return all[slices.IndexFunc(all, func(e Element) bool { return e.ID == id })] }
	for name, fn := range map[string]func(*Mob){
		"behaviour": func(m *Mob) { m.Does = []string{"fly away"} }, "twice": func(m *Mob) { m.Does = []string{"look", "look"} }, "voice": func(m *Mob) { m.Voice = `a"` }, "biome": func(m *Mob) { m.Biomes = []string{"moon"} },
		"animation": func(m *Mob) { m.Plays = map[string]string{"idle": `a"`} }, "state": func(m *Mob) { m.Plays = map[string]string{"x": "a"} }, "drop": func(m *Mob) { m.Drops = []Loot{{Item: "a b", Max: 1, Chance: 1}} },
		"chance": func(m *Mob) { m.Drops = []Loot{{Max: 1, Chance: 101}} }, "health": func(m *Mob) { m.Health = 0 }, "group": func(m *Mob) { m.Min, m.Max = 3, 2 }, "moves": func(m *Mob) { m.Moves = "" },
	} {
		e := find("wisp")
		fn(&e.Mob)
		if s.SaveElement(m.ID, e) == nil {
			t.Errorf("a mob with a bad %s was saved", name)
		}
	}
	for name, fn := range map[string]func(*Element){
		"kind": func(e *Element) { e.Gear.What = "wand" }, "level": func(e *Element) { e.Gear.Level = "" }, "repair": func(e *Element) { e.Gear.Repair = "a b" }, "color": func(e *Element) { e.Gear.Color = "red" }, "durability": func(e *Element) { e.Durability = 0 }, "attack": func(e *Element) { e.Gear.Attack = 0 },
	} {
		e := find("ruby_sword")
		fn(&e)
		if s.SaveElement(m.ID, e) == nil {
			t.Errorf("a sword with a bad %s was saved", name)
		}
	}
	// What a mob and armor still need.
	golem, wisp, helmet := find("golem"), find("wisp"), find("ruby_boots")
	golem.Mob.Plays["attack"], golem.Mob.Follow, golem.Mob.Drops[1].Item, golem.Events[0].Do[1].Animation = "gone", "", "", "gone"
	golem.Events[1].Do[1].Animation = "gone" // twice, and told once
	block, _ := s.Models.Create("New", "Block", work("block", models.Part{}))
	wisp.Model, helmet.Gear.Worn = block.ID, "own"
	for _, e := range []Element{golem, wisp, helmet} {
		if err := s.SaveElement(m.ID, e); err != nil {
			t.Fatal(err)
		}
	}
	got, err := s.Generate(m.ID)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []Problem{{"golem", "animation", "gone"}, {"golem", "follow", ""}, {"golem", "drop", ""}, {"golem", "eventAnimation", "gone"}, {"wisp", "modelKind", "Block"}, {"ruby_boots", "worn", ""}} {
		if !slices.Contains(got, want) {
			t.Errorf("no %v in %v", want, got)
		}
	}
	if len(got) != 6 {
		t.Errorf("%d problems: %v", len(got), got)
	}
	// A shape from somebody else's project goes into code: nothing but a shape may.
	for name, fn := range map[string]func(*models.Mob){
		"bone": func(m *models.Mob) { m.Bones[0].Name = `a", evil(), "` }, "parent": func(m *models.Mob) { m.Bones[0].Parent = "nobody" }, "side": func(m *models.Mob) { m.Bones[0].Boxes[0].Sides = []string{"evil"} },
		"name": func(m *models.Mob) { m.Animations[0].Name = `a"` }, "same name": func(m *models.Mob) { m.Animations[1].Name = "walk" }, "channel": func(m *models.Mob) { m.Animations[0].Bones["int"]["x"] = []models.Key{{}} }, "length": func(m *models.Mob) { m.Animations[0].Seconds = 0 },
	} {
		p := probe(t)
		fn(&p.Mob)
		w := work("mob")
		w.Baked.Mob = &p.Mob
		if w.Check() == nil {
			t.Errorf("a mob with a bad %s was taken", name)
		}
	}
	if work("mob").Check() == nil {
		t.Error("a mob without a shape")
	}
}

func TestImport(t *testing.T) {
	s, m := sample(t, t.TempDir())
	generate(t, s, m)
	dir := s.Dir(m.ID)
	_ = os.MkdirAll(filepath.Join(dir, "build"), 0o755)
	_ = os.WriteFile(filepath.Join(dir, "build", "x"), nil, 0o644)
	_ = os.Symlink(t.TempDir(), filepath.Join(dir, "link"))

	other := t.TempDir() // another computer: none of the models
	lib, _ := models.Open(filepath.Join(other, "models"))
	o, _ := Open(filepath.Join(other, "mods"), lib, guis.Open(filepath.Join(other, "guis")))
	got, err := o.Import("Bo", dir)
	if err != nil {
		t.Fatal(err)
	}
	if got.Trusted || got.Owner != "Bo" || exists(filepath.Join(o.Dir(got.ID), "build")) || exists(filepath.Join(o.Dir(got.ID), "link")) {
		t.Fatalf("imported: %+v", got)
	}
	generate(t, o, got) // with the copies it brought
	b := &Builder{Home: filepath.Join(other, "gradle")}
	if _, err := b.Build(t.Context(), o, got.ID, "java", func(Progress) {}); err != ErrUntrusted {
		t.Fatalf("a mod from elsewhere was built without asking: %v", err)
	}
	if _, err := o.Import("Bo", dir); err == nil {
		t.Error("the same mod ID twice")
	}
	evil := filepath.Join(other, "evil")
	_ = os.MkdirAll(evil, 0o755)
	raw, _ := os.ReadFile(filepath.Join(dir, "udeos.json"))
	_ = os.WriteFile(filepath.Join(evil, "udeos.json"), []byte(strings.Replace(strings.Replace(string(raw), "ruby_mod", "other_mod", 1), "com._new.ruby_mod", "x;evil()", 1)), 0o644)
	if _, err := o.Import("Bo", evil); err == nil {
		t.Error("a package with code in it")
	}
	if err := o.Adopt("Cy", "Bo"); err != nil || len(o.List("Bo")) != 0 || len(o.List("Cy")) != 1 {
		t.Error("adopt", err)
	}
	again, err := Open(filepath.Join(other, "mods"), lib, guis.Open(filepath.Join(other, "guis")))
	if err != nil || len(again.List("Cy")) != 1 {
		t.Error("reopen", err)
	}
}

func TestReadingTheLog(t *testing.T) {
	s, m := sample(t, t.TempDir())
	dir := s.Dir(m.ID)
	all, _ := s.Elements(m.ID)
	f := filepath.Join(dir, "src/main/java/com/_new/ruby_mod/block/SofaBlock.java")
	log := "> Task :compileJava FAILED\n" + f + ":15: error: cannot find symbol\n\t\tOops\n  " + f + ":15: error: cannot find symbol\n"
	if got := faults(log, dir, m.Project, all); len(got) != 1 || got[0] != (Fault{"sofa", "src/main/java/com/_new/ruby_mod/block/SofaBlock.java", 15, "cannot find symbol"}) {
		t.Errorf("%+v", got)
	}
	if got := reason("x\n* What went wrong:\nBad thing\n> because\n\n* Try:", os.ErrInvalid); got != "Bad thing\n> because" {
		t.Error(got)
	}
	if got := reason("java.net.UnknownHostException: services.gradle.org", os.ErrInvalid); !strings.HasPrefix(got, "no internet") {
		t.Error(got)
	}
}
