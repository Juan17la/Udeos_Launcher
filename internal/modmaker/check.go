package modmaker

import (
	"errors"
	"fmt"
	"slices"
	"strings"

	"udeos/launcher/internal/models"
	"udeos/launcher/internal/texpack"
)

// What the player can choose from. Everything an element says goes into code
// or data files, so only values of these lists are let through.
var (
	sounds   = strings.Fields("wood stone metal glass wool sand gravel grass snow slime_block honey_block ladder anvil bamboo coral_block netherrack nether_bricks bone_block amethyst copper deepslate mud moss sculk chain lantern cherry_wood")
	tools    = strings.Fields("pickaxe axe shovel hoe")
	levels   = strings.Fields("stone iron diamond")
	rarities = strings.Fields("common uncommon rare epic")
	tabs     = strings.Fields("own building_blocks colored_blocks natural_blocks functional_blocks redstone_blocks tools_and_utilities combat food_and_drinks ingredients spawn_eggs")
	recipes  = strings.Fields("shaped shapeless smelting stonecutting")
	cookers  = strings.Fields("blasting smoking campfire_cooking")
	// groups are the game's lists of things of a kind, for recipes that take any of them.
	groups = strings.Fields("planks logs wooden_slabs stone_crafting_materials coals wool sand small_flowers leaves saplings dyes eggs fishes")
)

// facings is the direction a block gets when it is placed, in Java. The model's north side is its front, but
// one that comes out of a side stands on it, and a pillar lies along it.
var facings = map[Facing]string{
	"player":    "context.getHorizontalDirection().getOpposite()",
	"away":      "context.getHorizontalDirection()",
	"wall":      "context.getClickedFace().getAxis().isHorizontal() ? context.getClickedFace() : context.getHorizontalDirection().getOpposite()",
	"playerAll": "context.getNearestLookingDirection().getOpposite()",
	"awayAll":   "context.getNearestLookingDirection()",
	"side":      "context.getClickedFace()",
	"pillar":    "context.getClickedFace().getAxis()",
}

// upright tells that a block can also point up and down. A large one cannot.
func (f Facing) upright() bool {
	return slices.Contains([]Facing{"playerAll", "awayAll", "side", "pillar"}, f)
}

func in(list []string, v string) bool { return v == "" || slices.Contains(list, v) }

func between(what string, v, lo, hi float64) error {
	if !(v >= lo && v <= hi) { // also refuses NaN
		return fmt.Errorf("%s must be between %g and %g", what, lo, hi)
	}
	return nil
}

func ref(v string) error {
	if v != "" && !refRe.MatchString(v) {
		return fmt.Errorf("%q is not an item", v)
	}
	return nil
}

func (e Element) check() error {
	if !idRe.MatchString(e.ID) {
		return errors.New("the ID must start with a letter and have only small letters, digits or _")
	}
	for l, n := range e.Names {
		if !localeRe.MatchString(l) || len([]rune(n)) > 64 {
			return errors.New("a name must have at most 64 characters")
		}
	}
	if !in(tabs, e.Tab) {
		return errors.New("unknown creative tab")
	}
	if err := e.checkEvents(); err != nil {
		return err
	}
	switch e.Kind {
	case "gui":
		for piece, number := range e.Links {
			if !numberRe.MatchString(piece) || !numberRe.MatchString(number) {
				return errors.New("a number's name has only small letters, digits and _")
			}
		}
		return nil
	case "block":
		if e.Sound == "" || !in(sounds, e.Sound) || !in(tools, e.Tool) || !in(levels, e.Level) || !slices.Contains([]string{"self", "none", "item"}, e.Drop.What) {
			return errors.New("unknown block setting")
		}
		if _, ok := shapes[e.Shape]; !ok && e.Shape != "" || e.Of != "" && !idRe.MatchString(e.Of) {
			return errors.New("unknown shape")
		}
		if _, ok := facings[e.Facing]; !ok && e.Facing != "" {
			return errors.New("unknown direction")
		}
		if e.Hardness != -1 {
			if err := between("hardness", e.Hardness, 0, 1000); err != nil {
				return err
			}
		}
		return errors.Join(e.Ore.check(), between("blast resistance", e.Blast, 0, 3600000), between("light", float64(e.Light), 0, 15), ref(e.Drop.Item),
			between("the smallest drop", float64(e.Drop.Min), 0, 64), between("the largest drop", float64(e.Drop.Max), float64(max(1, e.Drop.Min)), 64),
			between("the least experience", float64(e.Drop.XPMin), 0, 1000), between("the most experience", float64(e.Drop.XPMax), float64(e.Drop.XPMin), 1000))
	case "item":
		if e.ID == "block" {
			return errors.New("an item cannot be called block: the game has a BlockItem already")
		}
		if e.Rarity == "" || !in(rarities, e.Rarity) {
			return errors.New("unknown rarity")
		}
		if e.Picture != "" && e.Picture != "own" && !texpack.ValidTexture(e.Picture) {
			return errors.New("not a texture: " + e.Picture)
		}
		return errors.Join(e.checkGear(), between("the stack", float64(e.Stack), 1, 99), between("durability", float64(e.Durability), 0, 100000), between("food", float64(e.Food), 0, 20),
			between("saturation", e.Saturation, 0, 10), between("fuel", float64(e.Fuel), 0, 100000))
	case "mob":
		if slices.Contains([]string{"mod", "mob", "mod_mob"}, e.ID) {
			return errors.New("a mob cannot be called " + e.ID + ": the mod has a class of that name")
		}
		return e.Mob.check()
	case "recipe":
		r := e.Recipe
		if !slices.Contains(recipes, r.Type) || len(r.Grid) != 9 {
			return errors.New("unknown recipe")
		}
		errs := []error{ref(r.Result), between("the amount", float64(r.Count), 1, 99), between("the time", float64(r.Seconds), 1, 3600), between("experience", r.XP, 0, 1000)}
		for _, g := range r.Grid {
			if !slices.Contains(groups, strings.TrimPrefix(g, "#minecraft:")) || !strings.HasPrefix(g, "#") {
				errs = append(errs, ref(g))
			}
		}
		for i, c := range r.Also {
			if !slices.Contains(cookers, c) || slices.Contains(r.Also[:i], c) {
				errs = append(errs, errors.New("unknown place to cook"))
			}
		}
		return errors.Join(errs...)
	}
	return errors.New("unknown kind of element")
}

// Problem is something the player has to choose or repair before the mod can be built.
type Problem struct {
	Element string `json:"element"`
	Code    string `json:"code"`   // see the frontend's t.mods.problems
	Detail  string `json:"detail"` // what it is about, when the code needs it
}

// stops tells whether the mod cannot be built with it. An event that only never happens harms nothing, and older mods have some.
func (p Problem) stops() bool { return p.Code != "notFood" }

// Problems checks a mod without building it.
func (s *Store) Problems(id string) ([]Problem, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	m, err := s.get(id)
	if err != nil {
		return nil, err
	}
	all, err := s.elements(id)
	if err != nil {
		return nil, err
	}
	code, err := s.code(m, all)
	if err != nil {
		return nil, err
	}
	return s.problems(m, all, code), nil
}

func (s *Store) problems(m Mod, all []Element, code Code) []Problem {
	out := []Problem{}
	for _, at := range code.Changed {
		out = append(out, Problem{at.Element, "changed", strings.TrimPrefix(at.File, generated)})
	}
	add := func(e Element, code, detail string) {
		if p := (Problem{e.ID, code, detail}); !slices.Contains(out, p) { // once, however often it uses what is missing
			out = append(out, p)
		}
	}
	own := map[string]bool{}
	for _, e := range all {
		switch e.Kind {
		case "block", "item":
			own[m.ModID+":"+e.ID] = true
		case "mob":
			own[m.ModID+":"+eggID(e)] = true
		}
	}
	// An item of this mod that is not there (any more).
	gone := func(e Element, item string) {
		if strings.HasPrefix(item, m.ModID+":") && !own[item] {
			add(e, "gone", strings.TrimPrefix(item, m.ModID+":"))
		}
	}
	for _, e := range all {
		if e.Kind != "recipe" && strings.TrimSpace(e.Names["en_us"]) == "" {
			add(e, "name", "")
		}
		s.eventProblems(m, e, all, add, gone)
		switch e.Kind {
		case "gui":
			if e.Gui == "" {
				add(e, "gui", "")
			} else if _, err := s.gui(m.ID, e.Gui); err != nil {
				add(e, "guiGone", "")
			}
		case "block":
			if e.Shape != "" {
				if !slices.ContainsFunc(all, func(o Element) bool { return o.ID == e.Of && o.Kind == "block" && o.Shape == "" }) {
					add(e, "ofGone", e.Of)
				}
				if e.Shape == "door" && (&generator{s: s, m: m, all: all, code: code}).remembers(e) { // its halves would each have their own
					add(e, "doorMemory", "")
				}
			} else if e.Model == "" {
				add(e, "model", "")
			} else {
				s.checkModel(m.ID, e, add)
			}
			if e.Shape == "" && e.Falls && (&generator{s: s, m: m, all: all, code: code}).remembers(e) { // the game would spill it on the way
				add(e, "fallsMemory", "")
			}
			// The game puts ores in the ground without telling them, and waking up thousands of them in every part of the world would slow it down.
			if e.Shape == "" && e.Ore.Where != "" && (has(e.live(), "timer") || slices.ContainsFunc(code.Events, func(at Spot) bool { return at.Element == e.ID && at.On == "timer" })) {
				add(e, "oreTimer", "")
			}
			if e.Drop.What == "item" {
				if e.Drop.Item == "" {
					add(e, "drop", "")
				}
				gone(e, e.Drop.Item)
			}
		case "mob":
			if e.Model == "" {
				add(e, "model", "")
			} else {
				s.checkModel(m.ID, e, add)
			}
			s.mobProblems(m.ID, e, add, gone)
		case "item":
			gone(e, e.Gear.Repair)
			if e.Gear.What != "" && gears[e.Gear.What].armor != "" && e.Gear.Worn == "own" && !exists(s.picture(m.ID, wornName(e.ID))) {
				add(e, "worn", "")
			}
			switch {
			case e.Model != "":
				s.checkModel(m.ID, e, add)
			case e.Picture == "":
				add(e, "picture", "")
			case e.Picture == "own":
				if !exists(s.picture(m.ID, e.ID)) {
					add(e, "picture", "")
				}
			}
			if e.Durability > 0 && e.Stack > 1 {
				add(e, "stack", "")
			}
			// Unless there is code in its class, which can make it something to drink.
			if e.Food == 0 && has(e.live(), "eaten") && !slices.ContainsFunc(code.Files, func(at Spot) bool { return at.Element == e.ID }) {
				add(e, "notFood", "")
			}
		case "recipe":
			grid := e.Recipe.Grid
			if e.Recipe.Type == "smelting" || e.Recipe.Type == "stonecutting" {
				grid = grid[:1]
			}
			if !slices.ContainsFunc(grid, func(g string) bool { return g != "" }) {
				add(e, "ingredients", "")
			}
			if e.Recipe.Result == "" {
				add(e, "result", "")
			}
			for _, g := range append(slices.Clone(grid), e.Recipe.Result) {
				gone(e, g)
			}
		}
	}
	return out
}

func (s *Store) checkModel(id string, e Element, add func(Element, string, string)) {
	m, err := s.model(id, e.Model)
	if err != nil {
		add(e, "modelGone", "")
		return
	}
	if e.Kind != "item" && m.Baked.Kind != e.Kind || e.Kind == "item" && m.Baked.Kind == "mob" {
		add(e, "modelKind", m.Name)
		return
	}
	block, item := usesSheets(m)
	if e.Kind == "block" && item || block && item {
		add(e, "sheets", m.Name)
	}
	if e.Kind == "block" && len(m.Baked.Parts) > 1 {
		if e.Facing.upright() {
			add(e, "largeFacing", "")
		}
		if e.Ore.Where != "" {
			add(e, "largeOre", "")
		}
		if e.Falls || e.Water {
			add(e, "largeMore", "")
		}
	}
}

// usesSheets tells which of the game's two texture sheets a model's game textures are on.
func usesSheets(m models.Model) (block, item bool) {
	for _, p := range m.Baked.Textures {
		block = block || strings.Contains(p, "/textures/block/")
		item = item || p != "" && !strings.Contains(p, "/textures/block/")
	}
	return
}
