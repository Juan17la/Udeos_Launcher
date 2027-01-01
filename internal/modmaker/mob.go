package modmaker

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"math"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"udeos/launcher/internal/models"
)

// Mob is what a mob is like. Its shape and animations are the model's.
type Mob struct {
	Health float64 `json:"health"` // half hearts
	Speed  float64 `json:"speed"`
	Damage float64 `json:"damage"` // half hearts
	Armor  float64 `json:"armor"`
	Moves  string  `json:"moves"` // walk | fly | swim
	// Width and Height are its hitbox in blocks; 0 = as large as the model.
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
	// Does are its behaviours, see behaviours. Follow is the item it comes for.
	Does   []string `json:"does"`
	Follow string   `json:"follow"`
	Voice  string   `json:"voice"` // whose sounds of the game it makes, "" for none
	Drops  []Loot   `json:"drops"`
	// Biomes are where it appears by itself; none: only from its egg.
	Biomes []string `json:"biomes"`
	Often  int      `json:"often"` // against the game's own: a pig is 10, a zombie 95
	Min    int      `json:"min"`
	Max    int      `json:"max"`
	Light  string   `json:"light"` // any | day | dark
	// Plays says which of the model's animations goes with idle, walk, attack, hurt and death, when it is not the one of that name. "-" is none.
	Plays map[string]string `json:"plays"`
}

// Loot is something a mob leaves when it dies.
type Loot struct {
	Item   string  `json:"item"`
	Min    int     `json:"min"`
	Max    int     `json:"max"`
	Chance float64 `json:"chance"` // percent
}

var (
	// behaviours in the order the mob thinks of them, each with its goal; "" are for more than one line, see mobGoals.
	behaviours = strings.Fields("flee avoid leap attack defend follow wander look")
	moves      = strings.Fields("walk fly swim")
	lights     = strings.Fields("any day dark")
	mobStates  = strings.Fields("idle walk attack hurt death")
	voices     = strings.Fields("bat blaze camel cat chicken cow dolphin donkey enderman fox frog ghast goat hoglin horse llama ocelot panda parrot phantom pig piglin polar_bear rabbit ravager salmon sheep silverfish skeleton spider squid strider vex villager warden witch wither wolf zombie")
	// biomes by the launcher's name, and Fabric's for that group.
	biomes = map[string]string{"overworld": "IS_OVERWORLD", "plains": "IS_PLAINS", "forest": "IS_FOREST", "taiga": "IS_TAIGA", "jungle": "IS_JUNGLE", "savanna": "IS_SAVANNA", "desert": "IS_DESERT", "badlands": "IS_BADLANDS", "swamp": "IS_SWAMP", "snowy": "IS_SNOWY", "mountain": "IS_MOUNTAIN",
		"mushroom": "IS_MUSHROOM", "cave": "IS_CAVE", "beach": "IS_BEACH", "river": "IS_RIVER", "ocean": "IS_OCEAN", "nether": "IS_NETHER", "end": "IS_END"}
)

func newMob() Mob {
	return Mob{Health: 10, Speed: 0.25, Damage: 2, Moves: "walk", Does: []string{"wander", "look"}, Drops: []Loot{}, Biomes: []string{}, Often: 10, Min: 1, Max: 3, Light: "any", Plays: map[string]string{}}
}

func (m Mob) check() error {
	if !slices.Contains(moves, m.Moves) || !slices.Contains(lights, m.Light) || !in(voices, m.Voice) {
		return errors.New("unknown mob setting")
	}
	for i, d := range m.Does {
		if !slices.Contains(behaviours, d) || slices.Contains(m.Does[:i], d) {
			return errors.New("unknown behaviour")
		}
	}
	for i, b := range m.Biomes {
		if biomes[b] == "" || slices.Contains(m.Biomes[:i], b) {
			return errors.New("unknown biome")
		}
	}
	for state, a := range m.Plays {
		if !slices.Contains(mobStates, state) || a != "-" && !models.AnimationRe.MatchString(a) {
			return errors.New("unknown animation")
		}
	}
	if len(m.Drops) > 20 {
		return errors.New("a mob can drop 20 things at most")
	}
	errs := []error{between("health", m.Health, 1, 1024), between("speed", m.Speed, 0, 2), between("damage", m.Damage, 0, 1000), between("armor", m.Armor, 0, 30), between("the width", m.Width, 0, 16), between("the height", m.Height, 0, 16),
		ref(m.Follow), between("how often it appears", float64(m.Often), 1, 200), between("the smallest group", float64(m.Min), 1, 16), between("the largest group", float64(m.Max), float64(max(1, m.Min)), 16)}
	for _, d := range m.Drops {
		errs = append(errs, ref(d.Item), between("the smallest drop", float64(d.Min), 0, 64), between("the largest drop", float64(d.Max), float64(max(1, d.Min)), 64), between("the chance", d.Chance, 0, 100))
	}
	return errors.Join(errs...)
}

func (m Mob) does(what ...string) bool {
	return slices.ContainsFunc(what, func(w string) bool { return slices.Contains(m.Does, w) })
}

// plays is the animation for a state, "" for none.
func (m Mob) plays(shape *models.Mob, state string) string {
	name := state
	if a := m.Plays[state]; a != "" {
		name = a
	}
	if !shape.Has(name) {
		return ""
	}
	return name
}

// animation is one as the editor keeps it, in the shape. ID stays when the name changes.
type animation struct {
	ID   int                                `json:"id"`
	Name string                             `json:"name"`
	Keys map[string]map[string][]models.Key `json:"keys"`
}

// same tells whether a was made from was. The editor gives the number of the last one, when that is deleted, to the next: nothing in it moves the same.
func (a animation) same(was animation) bool {
	moves := false
	for group, channels := range was.Keys {
		for channel, keys := range channels {
			for _, k := range keys {
				if k.V == [3]float64{} || k.V == [3]float64{1, 1, 1} { // at rest, as at the start and end of most
					continue
				}
				if moves = true; slices.Contains(a.Keys[group][channel], k) {
					return true
				}
			}
		}
	}
	return !moves
}

// renamedAnimations tells which animations of a model have another name in the library than in the project's copy: the old name of each and the new one.
func (s *Store) renamedAnimations(id, model string) map[string]string {
	now, err := s.Models.Get(model)
	if err != nil { // the copy is all there is
		return nil
	}
	raw, err := os.ReadFile(filepath.Join(s.Dir(id), "models", model+".json"))
	var was models.Model
	if err != nil || json.Unmarshal(raw, &was) != nil {
		return nil
	}
	var a, b struct{ Animations []animation }
	if json.Unmarshal(was.Shape, &a) != nil || json.Unmarshal(now.Shape, &b) != nil {
		return nil
	}
	out := map[string]string{}
	for _, o := range a.Animations {
		if i := slices.IndexFunc(b.Animations, func(n animation) bool { return n.ID == o.ID }); i >= 0 && b.Animations[i].Name != o.Name && now.Baked.Mob.Has(b.Animations[i].Name) && b.Animations[i].same(o) {
			out[o.Name] = b.Animations[i].Name
		}
	}
	return out
}

func (s *Store) mobProblems(id string, e Element, add func(Element, string, string), gone func(Element, string)) {
	if e.Model != "" {
		if m, err := s.model(id, e.Model); err == nil && m.Baked.Kind == "mob" {
			for _, state := range mobStates {
				if a := e.Mob.Plays[state]; a != "" && a != "-" && !m.Baked.Mob.Has(a) {
					add(e, "animation", a)
				}
			}
			for _, ev := range e.live() {
				for _, st := range ev.Do {
					if st.Is == "animate" && st.Animation != "" && !m.Baked.Mob.Has(st.Animation) {
						add(e, "eventAnimation", st.Animation)
					}
				}
			}
		}
	}
	if e.Mob.does("follow") {
		if e.Mob.Follow == "" {
			add(e, "follow", "")
		}
		gone(e, e.Mob.Follow)
	}
	for _, d := range e.Mob.Drops {
		if d.Item == "" {
			add(e, "drop", "")
			break
		}
		gone(e, d.Item)
	}
}

// ── Code ──

func eggID(e Element) string { return e.ID + "_spawn_egg" }

func (m Mob) category() string {
	switch {
	case m.does("attack"):
		return "MONSTER"
	case m.Moves == "swim":
		return "WATER_CREATURE"
	}
	return "CREATURE"
}

// mobGoals is the body of registerGoals. A lower number goes first.
func mobGoals(m Mob) (imports []string, body string) {
	goal := func(selector string, at int, class, args string) {
		pkg := "net.minecraft.world.entity.ai.goal."
		if selector == "targetSelector" {
			pkg += "target."
		}
		imports = append(imports, pkg+strings.TrimSuffix(class, "<>"))
		body += fmt.Sprintf("\t\t%s.addGoal(%d, new %s(this%s));\n", selector, at, class, args)
	}
	player := func() { imports = append(imports, "net.minecraft.world.entity.player.Player") }
	if m.Moves == "walk" {
		goal("goalSelector", 0, "FloatGoal", "")
	}
	if m.does("flee") {
		goal("goalSelector", 1, "PanicGoal", ", 1.4")
	}
	if m.does("avoid") {
		player()
		goal("goalSelector", 2, "AvoidEntityGoal<>", ", Player.class, 8, 1, 1.4")
	}
	if m.does("attack", "defend") {
		if m.does("leap") {
			goal("goalSelector", 3, "LeapAtTargetGoal", ", 0.4F")
		}
		goal("goalSelector", 4, "MeleeAttackGoal", ", 1.2, true")
	}
	if m.does("follow") {
		imports = append(imports, "net.minecraft.core.registries.BuiltInRegistries", "net.minecraft.resources.Identifier")
		goal("goalSelector", 5, "TemptGoal", ", 1.1, stack -> stack.is(BuiltInRegistries.ITEM.getValue(Identifier.parse("+q(m.Follow)+"))), false")
	}
	if m.does("wander") {
		switch m.Moves {
		case "fly":
			goal("goalSelector", 6, "WaterAvoidingRandomFlyingGoal", ", 1")
		case "swim":
			goal("goalSelector", 6, "RandomSwimmingGoal", ", 1, 10")
		default:
			goal("goalSelector", 6, "WaterAvoidingRandomStrollGoal", ", 1")
		}
	}
	if m.does("look") {
		player()
		goal("goalSelector", 7, "LookAtPlayerGoal", ", Player.class, 8")
		goal("goalSelector", 8, "RandomLookAroundGoal", "")
	}
	if m.does("defend", "attack") {
		goal("targetSelector", 1, "HurtByTargetGoal", "")
	}
	if m.does("attack") {
		player()
		goal("targetSelector", 2, "NearestAttackableTargetGoal<>", ", Player.class, true")
	}
	return
}

// mob writes a mob: its shape, its class, its picture, its egg and what it leaves.
func (g *generator) mob(e Element) error {
	model, err := g.s.model(g.m.ID, e.Model)
	if err != nil {
		return err
	}
	shape, m, base, pkg := model.Baked.Mob, e.Mob, "assets/"+g.m.ModID+"/", g.m.Package+".mob"
	raw, err := base64.StdEncoding.DecodeString(model.PNG)
	if err != nil {
		return err
	}
	egg, err := eggPicture(raw)
	if err != nil {
		return err
	}
	g.files[res+base+"textures/entity/"+e.ID+".png"] = raw
	g.files[res+base+"textures/item/"+eggID(e)+".png"] = egg
	g.json(base+"models/item/"+eggID(e)+".json", obj{"parent": "minecraft:item/generated", "textures": obj{"layer0": g.key("item/" + eggID(e))}})
	g.json(base+"items/"+eggID(e)+".json", obj{"model": obj{"type": "minecraft:model", "model": g.key("item/" + eggID(e))}})
	g.name("entity", e)
	eggs := map[string]string{}
	for locale, n := range e.Names {
		if n = strings.TrimSpace(n); n != "" {
			eggs[locale] = n + " Spawn Egg"
			if word, ok := map[string]string{"es": "Huevo generador de ", "pt": "Ovo gerador de ", "fr": "Œuf d'apparition de ", "it": "Uovo generatore di ", "de": "Spawn-Ei: "}[locale[:2]]; ok {
				eggs[locale] = word + n
			}
		}
	}
	g.nameAs("item."+g.m.ModID+"."+eggID(e), eggs)

	pools := []any{}
	for _, d := range m.Drops {
		var count any = d.Min
		if d.Max > d.Min {
			count = obj{"type": "minecraft:uniform", "min": d.Min, "max": d.Max}
		}
		pool := obj{"rolls": 1, "entries": []any{obj{"type": "minecraft:item", "name": d.Item, "modifier": []any{obj{"type": "minecraft:set_count", "count": count}}}}}
		if d.Chance < 100 {
			pool["condition"] = obj{"type": "minecraft:random_chance", "chance": d.Chance / 100}
		}
		pools = append(pools, pool)
	}
	g.json("data/"+g.m.ModID+"/loot_table/entities/"+e.ID+".json", obj{"type": "minecraft:entity", "pools": pools, "random_sequence": g.key("entities/" + e.ID)})

	g.files[javaPath(pkg, pascal(e.ID)+"Model")] = shape.Java(pkg, pascal(e.ID)+"Model")
	mc := "net.minecraft."
	imports := []string{"java.util.List", "java.util.Map", mc + "world.entity.EntityType", mc + "world.level.Level", mc + "world.entity.ai.attributes.AttributeSupplier", mc + "world.entity.ai.attributes.Attributes"}
	names, when := []string{}, []string{}
	for _, a := range shape.Animations {
		names = append(names, q(a.Name))
	}
	for _, state := range mobStates[2:] {
		if a := m.plays(shape, state); a != "" {
			when = append(when, q(state), q(a))
		}
	}
	// On the ground a mob goes 44 × speed² blocks a second. What it gains each tick lasts 5 times as long in the air and 2.3 times in water
	// (0.91 and 0.8 of it stay, against 0.546), so there it gets that much less: 0.198 and 0.44. Then a speed is as fast everywhere.
	control := ""
	switch m.Moves {
	case "fly":
		imports = append(imports, mc+"world.entity.ai.control.FlyingMoveControl")
		control = "\t\tmoveControl = new FlyingMoveControl<>(this, 20, true);\n"
	case "swim":
		imports = append(imports, mc+"world.entity.ai.control.SmoothSwimmingMoveControl", mc+"world.entity.ai.control.SmoothSwimmingLookControl")
		control = "\t\tmoveControl = new SmoothSwimmingMoveControl<>(this, 85, 30, 0.44F, 0.1F, false);\n\t\tlookControl = new SmoothSwimmingLookControl(this, 10);\n"
	}
	xp := 2
	if m.does("attack") {
		xp = 5
	}
	body := fmt.Sprintf("\n\tprotected %sBase(EntityType<? extends %sBase> type, Level level) {\n\t\tsuper(type, level, List.of(%s), Map.of(%s));\n%s\t\txpReward = %d;\n\t}\n", className(e), className(e), strings.Join(names, ", "), strings.Join(when, ", "), control, xp)
	body += fmt.Sprintf("\n\tpublic static AttributeSupplier.Builder attributes() {\n\t\treturn createMobAttributes().add(Attributes.MAX_HEALTH, %s).add(Attributes.MOVEMENT_SPEED, %s).add(Attributes.ATTACK_DAMAGE, %s).add(Attributes.ARMOR, %s)\n\t\t\t.add(Attributes.FLYING_SPEED, %s).add(Attributes.TEMPT_RANGE, 10);\n\t}\n",
		number(m.Health), number(m.Speed), number(m.Damage), number(m.Armor), number(m.Speed))
	goalImports, goals := mobGoals(m)
	imports = append(imports, goalImports...)
	body += "\n\t@Override\n\tprotected void registerGoals() {\n" + goals + "\t}\n"
	switch m.Moves {
	case "fly":
		imports = append(imports, mc+"world.entity.ai.navigation.FlyingPathNavigation", mc+"world.entity.ai.navigation.PathNavigation", mc+"world.damagesource.DamageSource", mc+"world.phys.Vec3")
		body += `
	@Override
	protected PathNavigation createNavigation(Level level) {
		return new FlyingPathNavigation(this, level);
	}

	@Override
	public void travel(Vec3 input) {
		travelFlying(input, getSpeed() * 0.198F);
	}

	@Override
	public boolean causeFallDamage(double distance, float multiplier, DamageSource source) {
		return false;
	}
`
	case "swim":
		imports = append(imports, mc+"world.entity.ai.navigation.WaterBoundPathNavigation", mc+"world.entity.ai.navigation.PathNavigation", mc+"world.level.LevelReader", mc+"world.phys.Vec3")
		body += `
	@Override
	protected PathNavigation createNavigation(Level level) {
		return new WaterBoundPathNavigation(this, level);
	}

	@Override
	public void travel(Vec3 input) {
		if (isInWater()) travelFlying(input, getSpeed(), getSpeed(), getSpeed());
		else super.travel(input);
	}

	@Override
	public boolean canBreatheUnderwater() {
		return true;
	}

	@Override
	public boolean isPushedByFluid() {
		return false;
	}

	@Override
	public boolean checkSpawnObstruction(LevelReader level) {
		return level.isUnobstructed(this);
	}
`
	}
	if i := slices.IndexFunc(shape.Animations, func(a models.Animation) bool { return a.Name == m.plays(shape, "death") }); i >= 0 {
		body += fmt.Sprintf("\n\t@Override\n\tprotected int deathTicks() {\n\t\treturn %d;\n\t}\n", int(math.Ceil(shape.Animations[i].Seconds*20)))
	}
	if m.Voice != "" {
		imports = append(imports, mc+"sounds.SoundEvent", mc+"world.damagesource.DamageSource")
		for _, s := range [][2]string{{"getAmbientSound()", "ambient"}, {"getHurtSound(DamageSource source)", "hurt"}, {"getDeathSound()", "death"}} {
			body += fmt.Sprintf("\n\t@Override\n\tprotected SoundEvent %s {\n\t\treturn sound(%q);\n\t}\n", s[0], "minecraft:entity."+m.Voice+"."+s[1])
		}
	}
	more, events := g.mobEvents(e)
	g.class(e, append(imports, more...), "ModMob", body+events)
	return nil
}

// mobEvents writes a mob's events as the game's own methods.
func (g *generator) mobEvents(e Element) (imports []string, body string) {
	events := e.live()
	if len(events) == 0 {
		return nil, ""
	}
	mc := "net.minecraft."
	level, player, source := mc+"server.level.ServerLevel", mc+"world.entity.player.Player", mc+"world.damagesource.DamageSource"
	imports = []string{g.m.Package + ".event.Event", level}
	const in = "\t\t\t"
	add := func(on, before, cond, who, after string, more ...string) {
		if !has(events, on) {
			return
		}
		imports = append(imports, more...)
		body += "\n\t@Override\n\t" + methods["mob"][on] + " {\n" + before + "\t\tif (" + cond + ") {\n" + in + "Event event = Event.at(server, blockPosition(), " + who + ", this);\n" + whenAll(events, on, in, "") + "\t\t}\n" + after + "\t}\n"
	}
	if has(events, "use") {
		imports = append(imports, player, mc+"world.InteractionHand", mc+"world.InteractionResult")
		const pass = "super.mobInteract(player, hand);\n"
		body += "\n\t@Override\n\t" + methods["mob"]["use"] + " {\n\t\tif (level() instanceof ServerLevel server) {\n" + in + "Event event = Event.at(server, blockPosition(), player, this);\n" + in + "boolean did = false;\n" +
			whenAll(events, "use", in, "did = true;") + in + "return did ? InteractionResult.SUCCESS : " + pass + "\t\t}\n"
		if can := mayRun(events); can != "" {
			body += "\t\t// The player's own game only knows this much. What the mob does not use, the item in the hand can be used for.\n\t\tif (!(" + can + ")) return " + pass
		}
		body += "\t\treturn InteractionResult.SUCCESS;\n\t}\n"
	}
	const attacker = "source.getEntity() instanceof Player player ? player : null"
	add("hurt", "\t\tboolean hurt = super.hurtServer(server, source, amount);\n", "hurt && isAlive()", attacker, "\t\treturn hurt;\n", player, source)
	add("dies", "\t\tsuper.die(source);\n", "level() instanceof ServerLevel server", attacker, "", player, source)
	add("appears", "\t\tsuper.appeared();\n", "level() instanceof ServerLevel server", "null", "")
	add("attacks", "\t\tboolean hit = super.doHurtTarget(server, target);\n", "hit", "target instanceof Player player ? player : null", "\t\treturn hit;\n", player, mc+"world.entity.Entity")
	return
}

// mayRun is when one of the right-click events could run, as far as a player's own game knows before the server answers; "" for always.
func mayRun(events []Event) string {
	var some []string
	for _, ev := range events {
		if ev.On != "use" {
			continue
		}
		var all []string
		for _, s := range ev.If {
			c := map[string]string{"holding": "player.isHolding(Event.item(" + q(s.Item) + "))", "sneaking": "player.isShiftKeyDown()"}[s.Is]
			if c == "" {
				continue
			}
			if s.Not {
				c = "!" + c
			}
			all = append(all, c)
		}
		if len(all) == 0 {
			return ""
		}
		some = append(some, strings.Join(all, " && "))
	}
	return strings.Join(some, " || ")
}

// mobRegistry writes the classes that tell the game about every mob: what it is, and how the players see it.
func (g *generator) mobRegistry(mobs []Element) error {
	pkg := g.m.Package
	entries, _ := templates.ReadDir("project/mob")
	for _, f := range entries {
		raw := strings.ReplaceAll(string(template("mob/"+f.Name())), "PACKAGE", pkg)
		g.files[javaPath(pkg+".mob", strings.TrimSuffix(f.Name(), ".java.txt"))] = []byte(strings.ReplaceAll(raw, "MODID", g.m.ModID))
	}
	imports, body, spawns, client := "", "", "", ""
	needs := map[string]bool{}
	for _, e := range mobs {
		model, err := g.s.model(g.m.ID, e.Model)
		if err != nil {
			return err
		}
		shape, m, field, class := model.Baked.Mob, e.Mob, strings.ToUpper(e.ID), className(e)
		w, h := m.Width, m.Height
		if w == 0 {
			w = max(0.2, shape.Width)
		}
		if h == 0 {
			h = max(0.2, shape.Height)
		}
		place, rule := "ON_GROUND", map[string]string{"any": "Mob::checkMobSpawnRules", "day": "ModMob::inTheLight", "dark": "Monster::checkMonsterSpawnRules"}[m.Light]
		if m.Moves == "swim" {
			place, rule = "IN_WATER", "ModMob::inWater"
		}
		needs[strings.Split(rule, ":")[0]] = true
		peace := ""
		if m.does("attack") {
			peace = ".notInPeaceful()"
		}
		imports += "import " + pkg + ".mob." + class + ";\n"
		body += fmt.Sprintf("\tpublic static final EntityType<%s> %s = register(%q, FabricEntityType.Builder.createMob(%s::new, MobCategory.%s, mob -> mob\n\t\t.defaultAttributes(%s::attributes)\n\t\t.spawnPlacement(SpawnPlacementTypes.%s, Heightmap.Types.MOTION_BLOCKING_NO_LEAVES, %s))\n\t\t.sized(%s, %s)%s);\n\tpublic static final Item %s_SPAWN_EGG = egg(%q, %s);\n",
			class, field, e.ID, class, m.category(), class, place, rule, float(w), float(h), peace, field, eggID(e), field)
		if len(m.Biomes) > 0 {
			var where []string
			for _, b := range m.Biomes {
				where = append(where, "BiomeSelectors.tag(ConventionalBiomeTags."+biomes[b]+")")
			}
			any := where[0]
			for _, w := range where[1:] {
				any += "\n\t\t\t.or(" + w + ")"
			}
			spawns += fmt.Sprintf("\t\tBiomeModifications.addSpawn(%s,\n\t\t\tMobCategory.%s, %s, %d, %d, %d);\n", any, m.category(), field, m.Often, m.Min, m.Max)
		}
		looks := ""
		for _, b := range shape.Bones {
			if b.Look {
				looks += ", " + q(b.Name)
			}
		}
		clear, err := seeThrough(model.PNG)
		if err != nil {
			return err
		}
		client += fmt.Sprintf("\t\tModMobRenderer.register(ModMobs.%s, %q, %s%s, %sModel::createBodyLayer, %sModel.ANIMATIONS, %s, %s%s);\n", field, e.ID, map[bool]string{true: "true, "}[clear], float(min(1, w/2)), pascal(e.ID), pascal(e.ID), q(m.plays(shape, "idle")), q(m.plays(shape, "walk")), looks)
	}
	if spawns != "" {
		imports += "import net.fabricmc.fabric.api.biome.v1.BiomeModifications;\nimport net.fabricmc.fabric.api.biome.v1.BiomeSelectors;\nimport net.fabricmc.fabric.api.tag.convention.v2.ConventionalBiomeTags;\n"
	}
	for name, class := range map[string]string{"Mob": "net.minecraft.world.entity.Mob", "ModMob": pkg + ".mob.ModMob", "Monster": "net.minecraft.world.entity.monster.Monster"} {
		if needs[name] || name == "Mob" {
			imports += "import " + class + ";\n"
		}
	}
	lines := strings.Split(strings.TrimSpace(imports+`import net.fabricmc.fabric.api.object.builder.v1.entity.FabricEntityType;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.Identifier;
import net.minecraft.resources.ResourceKey;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.MobCategory;
import net.minecraft.world.entity.SpawnPlacementTypes;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.SpawnEggItem;
import net.minecraft.world.level.levelgen.Heightmap;`), "\n")
	slices.Sort(lines)
	g.java(pkg, "ModMobs", strings.Join(lines, "\n")+fmt.Sprintf(`

/** Every mob of the mod, each with its egg. */
public final class ModMobs {
%s
	private ModMobs() {}

	private static <T extends Mob> EntityType<T> register(String name, EntityType.Builder<T> mob) {
		ResourceKey<EntityType<?>> key = ResourceKey.create(Registries.ENTITY_TYPE, Identifier.fromNamespaceAndPath(%q, name));
		return Registry.register(BuiltInRegistries.ENTITY_TYPE, key, mob.build(key));
	}

	private static Item egg(String name, EntityType<? extends Mob> mob) {
		ResourceKey<Item> key = ResourceKey.create(Registries.ITEM, Identifier.fromNamespaceAndPath(%q, name));
		return Registry.register(BuiltInRegistries.ITEM, key, new SpawnEggItem(new Item.Properties().spawnEgg(mob).setId(key)));
	}

	/** Reading this class registers everything above. This is where they appear by themselves. */
	static void register() {
%s	}
}
`, body, g.m.ModID, g.m.ModID, spawns))
	g.java(pkg+".mob", "MobClient", "import net.fabricmc.api.ClientModInitializer;\n\nimport "+pkg+".ModMobs;\n\n/** The player's side of the mobs starts here. */\npublic final class MobClient implements ClientModInitializer {\n\t@Override\n\tpublic void onInitializeClient() {\n"+client+"\t}\n}\n")
	return nil
}

// seeThrough tells whether a picture has half-transparent pixels, as the launcher shows them: less than a tenth is a gap.
func seeThrough(picture string) (bool, error) {
	img, err := png.Decode(base64.NewDecoder(base64.StdEncoding, strings.NewReader(picture)))
	if err != nil {
		return false, err
	}
	for y := img.Bounds().Min.Y; y < img.Bounds().Max.Y; y++ {
		for x := img.Bounds().Min.X; x < img.Bounds().Max.X; x++ {
			if _, _, _, a := img.At(x, y).RGBA(); a>>8 >= 26 && a>>8 < 250 {
				return true, nil
			}
		}
	}
	return false, nil
}

// eggPicture draws a spawn egg in the two colours a mob has most of.
func eggPicture(skin []byte) ([]byte, error) {
	img, err := png.Decode(bytes.NewReader(skin))
	if err != nil {
		return nil, err
	}
	count := map[color.NRGBA]int{}
	for y := img.Bounds().Min.Y; y < img.Bounds().Max.Y; y++ {
		for x := img.Bounds().Min.X; x < img.Bounds().Max.X; x++ {
			if c := color.NRGBAModel.Convert(img.At(x, y)).(color.NRGBA); c.A > 200 {
				count[color.NRGBA{c.R &^ 15, c.G &^ 15, c.B &^ 15, 255}]++ // shades of one colour are one
			}
		}
	}
	most := func(not func(color.NRGBA) bool) color.NRGBA {
		best, n := color.NRGBA{200, 200, 200, 255}, 0
		for c, k := range count {
			// The same egg every time, also when two colours are as common.
			if !not(c) && (k > n || k == n && (c.R > best.R || c.R == best.R && (c.G > best.G || c.G == best.G && c.B > best.B))) {
				best, n = c, k
			}
		}
		return best
	}
	diff := func(a, b uint8) int { return max(int(a), int(b)) - min(int(a), int(b)) }
	first := most(func(color.NRGBA) bool { return false })
	second := most(func(c color.NRGBA) bool { return diff(c.R, first.R)+diff(c.G, first.G)+diff(c.B, first.B) < 60 })
	// Rows of an egg: # outline, o its light side, . its colour, x its spots.
	rows := []string{"      ####      ", "     #oo..#     ", "    #oo....#    ", "   #oo..xx..#   ", "   #o...xx..#   ", "  #o.........#  ", "  #oxx.......#  ", " #o.xx....x...# ", " #............# ", " #......xx....# ", " #.x....xx....# ", " #...........x# ", "  #...x......#  ", "  #..........#  ", "   ##......##   ", "     ######     "}
	out := image.NewNRGBA(image.Rect(0, 0, 16, 16))
	shade := func(c color.NRGBA, k float64) color.NRGBA {
		by := func(v uint8) uint8 { return uint8(min(255, float64(v)*k)) }
		return color.NRGBA{by(c.R), by(c.G), by(c.B), 255}
	}
	for y, row := range rows {
		for x, c := range row {
			switch c {
			case '#':
				out.Set(x, y, shade(first, 0.45))
			case 'o':
				out.Set(x, y, shade(first, 1.25))
			case '.':
				out.Set(x, y, first)
			case 'x':
				out.Set(x, y, second)
			}
		}
	}
	var b bytes.Buffer
	err = png.Encode(&b, out)
	return b.Bytes(), err
}
