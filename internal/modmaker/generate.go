package modmaker

import (
	"archive/zip"
	"bytes"
	"cmp"
	"embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/png"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"

	"udeos/launcher/internal/guis"
	"udeos/launcher/internal/models"
	"udeos/launcher/internal/paths"
	"udeos/launcher/internal/texpack"
)

//go:embed project
var templates embed.FS

func template(name string) []byte {
	raw, err := templates.ReadFile("project/" + name)
	if err != nil {
		panic(err) // embedded: cannot be missing
	}
	return raw
}

func exists(path string) bool { _, err := os.Stat(path); return err == nil }

// scaffold writes the files of a new project that are the creator's from then on.
func scaffold(dir string, p Project) error {
	files := map[string][]byte{
		"build.gradle":    template("build.gradle.txt"),
		"settings.gradle": []byte(fmt.Sprintf("pluginManagement {\n\trepositories {\n\t\tmaven { url = 'https://maven.fabricmc.net/' }\n\t\tgradlePluginPortal()\n\t}\n}\nrootProject.name = '%s'\n", p.ModID)),
		"gradle.properties": []byte(fmt.Sprintf("org.gradle.jvmargs=-Xmx1G\norg.gradle.configuration-cache=true\n\nminecraft_version=%s\nloader_version=%s\nloom_version=%s\nfabric_api_version=%s\n\nversion=%s\ngroup=%s\narchives_name=%s\n",
			p.Minecraft, LoaderVersion, loomVersion, fabricAPI, p.Version, p.Package, p.ModID)),
		".gitignore":                        []byte("/build/\n/.gradle/\n"),
		"gradlew":                           template("gradlew"),
		"gradlew.bat":                       template("gradlew.bat"),
		"gradle/wrapper/gradle-wrapper.jar": template("gradle/wrapper/gradle-wrapper.jar"),
		"gradle/wrapper/gradle-wrapper.properties": template("wrapper.properties"),
	}
	var errs []error
	for rel, raw := range files {
		errs = append(errs, texpack.WriteFile(filepath.Join(dir, filepath.FromSlash(rel)), raw))
	}
	return errors.Join(append(errs, os.Chmod(filepath.Join(dir, "gradlew"), 0o755))...)
}

// Generate writes src/generated anew and the classes in src/main that are missing.
// Problems come back instead when something has to be chosen first.
func (s *Store) Generate(id string) ([]Problem, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.generate(id)
}

func (s *Store) generate(id string) ([]Problem, error) {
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
	if p := s.problems(m, all, code); slices.ContainsFunc(p, Problem.stops) {
		return p, nil
	}
	g := &generator{s: s, m: m, all: all, code: code, owner: map[string]string{}, files: map[string][]byte{}, lang: map[string]map[string]string{}, tags: map[string][]string{}, not: map[string][]string{}, seen: map[string]image.Image{}}
	defer func() {
		if g.game != nil {
			_ = g.game.Close()
		}
	}()
	if err := g.run(); err != nil {
		return nil, err
	}
	dir := s.Dir(id)
	for _, e := range all {
		// The creator's class: made once, then theirs.
		if file, stub := creatorClass(m.Project, e); file != "" && !exists(filepath.Join(dir, filepath.FromSlash(file))) {
			if err := texpack.WriteFile(filepath.Join(dir, filepath.FromSlash(file)), stub); err != nil {
				return nil, err
			}
		}
	}
	w := written{Files: map[string]wrote{}, Kept: []string{}}
	for _, at := range code.Locked {
		w.Kept = append(w.Kept, strings.TrimPrefix(at.File, generated))
		w.Files[strings.TrimPrefix(at.File, generated)] = wrote{Element: at.Element}
	}
	for rel, raw := range g.files {
		w.Files[rel] = wrote{Sum: sum(raw), Element: g.owner[rel]}
	}
	return nil, errors.Join(replace(filepath.Join(dir, "src", "generated"), g.files, w.Kept), writeJSON(s.writtenFile(id), w), setVersion(filepath.Join(dir, "gradle.properties"), m.Version))
}

// replace makes dir hold exactly files, leaving alone those that did not change so Gradle has less to do, and those in kept.
func replace(dir string, files map[string][]byte, kept []string) error {
	for rel, raw := range files {
		if slices.Contains(kept, rel) {
			continue
		}
		dst := filepath.Join(dir, filepath.FromSlash(rel))
		if have, err := os.ReadFile(dst); err == nil && bytes.Equal(have, raw) {
			continue
		}
		if err := texpack.WriteFile(dst, raw); err != nil {
			return err
		}
	}
	return filepath.WalkDir(dir, func(file string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || strings.HasPrefix(d.Name(), ".") { // an editor's or the system's
			return err
		}
		rel, _ := filepath.Rel(dir, file)
		if _, ok := files[filepath.ToSlash(rel)]; !ok && !slices.Contains(kept, filepath.ToSlash(rel)) {
			return os.Remove(file)
		}
		return nil
	})
}

// setVersion changes the one line of gradle.properties that is the launcher's.
func setVersion(file, version string) error {
	raw, err := os.ReadFile(file)
	if err != nil {
		return err
	}
	lines := strings.Split(string(raw), "\n")
	for i, l := range lines {
		if strings.HasPrefix(l, "version=") && l != "version="+version {
			lines[i] = "version=" + version
			return texpack.WriteFile(file, []byte(strings.Join(lines, "\n")))
		}
	}
	return nil
}

// ── Names in code ──

// pascal turns ruby_crate into RubyCrate.
func pascal(id string) string {
	out := ""
	for _, p := range strings.Split(id, "_") {
		if p != "" {
			out += strings.ToUpper(p[:1]) + p[1:]
		}
	}
	return out
}

func className(e Element) string { return pascal(e.ID) + pascal(e.Kind) }

// mainClass is named after the mod, except when its own file or those next to it already mean something else by that name.
func mainClass(p Project) string {
	switch n := pascal(p.ModID); n {
	case "ModBlocks", "ModItems", "ModTabs", "ModGuis", "ModMobs", "ModInitializer", "Identifier", "String", "Override":
		return n + "Main"
	default:
		return n
	}
}

func javaPath(pkg, class string) string {
	return "java/" + strings.ReplaceAll(pkg, ".", "/") + "/" + class + ".java"
}

// creatorClass is an element's class in src/main as it is first written; "" for recipes, which have none.
func creatorClass(p Project, e Element) (file string, stub []byte) {
	if e.Kind == "recipe" {
		return "", nil
	}
	pkg, c := p.Package+"."+e.Kind, className(e)
	if e.Kind == "mob" { // the game makes each one, with these
		return "src/main/" + javaPath(pkg, c), []byte(fmt.Sprintf("package %s;\n\nimport net.minecraft.world.entity.EntityType;\nimport net.minecraft.world.level.Level;\n\npublic class %s extends %sBase {\n\tpublic %s(EntityType<? extends %s> type, Level level) {\n\t\tsuper(type, level);\n\t}\n\n\t// Your code goes here.\n}\n", pkg, c, c, c, c))
	}
	return "src/main/" + javaPath(pkg, c), []byte(fmt.Sprintf("package %s;\n\npublic class %s extends %sBase {\n\t// Your code goes here.\n}\n", pkg, c, c))
}

// ── Writing ──

type generator struct {
	s     *Store
	m     Mod
	all   []Element
	code  Code
	files map[string][]byte
	owner map[string]string // file → the element it is about
	lang  map[string]map[string]string
	tags  map[string][]string    // file → values
	not   map[string][]string    // file → what is not in it, although it is in one of the game's lists there
	seen  map[string]image.Image // what picture has read
	game  *zip.ReadCloser        // the game's own files, once they were needed
	// events: the mod has the classes that run events and GUIs.
	events bool
}

const res = "resources/"

func (g *generator) json(path string, v any) {
	var b bytes.Buffer
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", "  ")
	_ = enc.Encode(v) // maps, strings and numbers only
	g.files[res+path] = b.Bytes()
}

func (g *generator) java(pkg, class, body string) {
	g.files[javaPath(pkg, class)] = []byte("package " + pkg + ";\n\n" + body)
}

func (g *generator) key(id string) string { return g.m.ModID + ":" + id }

// shared writes one of the classes that blocks use.
func (g *generator) shared(class string) {
	g.files[javaPath(g.m.Package+".block", class)] = bytes.ReplaceAll(template(class+".java.txt"), []byte("PACKAGE"), []byte(g.m.Package))
}

// beside is what one more file of an element is called: id_rest, or id/rest when another element has that name.
func (g *generator) beside(id, rest string) string {
	if slices.ContainsFunc(g.all, func(o Element) bool { return o.ID == id+"_"+rest }) {
		return id + "/" + rest // no ID has a /
	}
	return id + "_" + rest
}

// ident is the Java for a name of this mod. The main class has a method for that, but only the creator uses it: that
// class can be called Item or Event, like the mod, so no other file may need it.
func (g *generator) ident(path string) string {
	return fmt.Sprintf("Identifier.parse(%q)", g.key(path))
}

type obj = map[string]any

func (g *generator) run() error {
	id := g.m.ModID
	g.events = g.eventClasses()
	for _, e := range g.all {
		var err error
		switch e.Kind {
		case "block":
			if e.Shape != "" {
				err = g.shaped(e)
			} else {
				err = g.block(e)
			}
		case "item":
			err = g.item(e)
		case "recipe":
			g.recipe(e)
		case "gui":
			err = g.gui(e)
		case "mob":
			err = g.mob(e)
		}
		if err != nil {
			return fmt.Errorf("%s: %w", e.ID, err)
		}
		base, shape := javaPath(g.m.Package+"."+e.Kind, className(e)+"Base"), javaPath(g.m.Package+".mob", pascal(e.ID)+"Model")
		for rel := range g.files {
			if g.owner[rel] == "" && (rel == base || e.Kind == "mob" && rel == shape || strings.HasPrefix(rel, res)) { // other classes are shared
				g.owner[rel] = e.ID
			}
		}
	}
	if len(g.code.Locked) > 0 { // a kept class may use what no other does any more
		g.shared("Boxes")
		g.shared("Colors")
	}
	mobs := slices.DeleteFunc(slices.Clone(g.all), func(e Element) bool { return e.Kind != "mob" })
	if len(mobs) > 0 {
		if err := g.mobRegistry(mobs); err != nil {
			return err
		}
	}
	g.registries()
	for locale, names := range g.lang {
		g.json("assets/"+id+"/lang/"+locale+".json", names)
	}
	for file, values := range g.tags {
		tag := obj{"values": values}
		if len(g.not[file]) > 0 {
			tag["fabric:remove"] = g.not[file]
		}
		g.json("data/minecraft/tags/"+file+".json", tag)
	}
	meta := obj{
		"id": id, "version": g.m.Version, "name": g.m.Name, "description": g.m.Description, "license": g.m.License, "environment": "*",
		"entrypoints": obj{"main": []string{g.m.Package + "." + mainClass(g.m.Project)}},
		"depends":     obj{"fabricloader": ">=" + LoaderVersion, "minecraft": "~" + g.m.Minecraft, "java": ">=25", "fabric-api": "*"},
	}
	client := []string{}
	if g.events {
		client = append(client, g.m.Package+".gui.GuiClient")
	}
	if len(mobs) > 0 {
		client = append(client, g.m.Package+".mob.MobClient")
	}
	if len(client) > 0 {
		meta["entrypoints"].(obj)["client"] = client
	}
	if g.m.Author != "" {
		meta["authors"] = []string{g.m.Author}
	}
	if raw, err := os.ReadFile(g.s.picture(g.m.ID, IconName)); err == nil {
		g.files[res+"assets/"+id+"/icon.png"] = raw
		meta["icon"] = "assets/" + id + "/icon.png"
	}
	g.json("fabric.mod.json", meta)
	// The loader wants this one first; the others are in the order of the alphabet.
	g.files[res+"fabric.mod.json"] = bytes.Replace(g.files[res+"fabric.mod.json"], []byte("{\n"), []byte("{\n  \"schemaVersion\": 1,\n"), 1)
	return nil
}

func (g *generator) name(prefix string, e Element) { g.nameAs(prefix+"."+g.m.ModID+"."+e.ID, e.Names) }

func (g *generator) nameAs(key string, names map[string]string) {
	for locale, n := range names {
		if n = strings.TrimSpace(n); n != "" {
			if g.lang[locale] == nil {
				g.lang[locale] = map[string]string{}
			}
			g.lang[locale][key] = n
		}
	}
}

// model puts a model's files in the mod under the element's name.
func (g *generator) model(e Element) (models.Model, error) {
	m, err := g.s.model(g.m.ID, e.Model)
	if err != nil {
		return m, err
	}
	files, err := m.Files(g.m.ModID, e.ID)
	folder := "assets/" + g.m.ModID + "/models/" + m.Baked.Kind + "/"
	for rel, raw := range files {
		if part, ok := strings.CutPrefix(rel, folder+e.ID+"_"); ok {
			rel = folder + g.beside(e.ID, strings.TrimSuffix(part, ".json")) + ".json"
		}
		g.files[res+rel] = raw
	}
	return m, err
}

func number(f float64) string { return strconv.FormatFloat(f, 'f', -1, 64) }
func float(f float64) string  { return number(f) + "F" }

func boxText(boxes [][6]float64) string {
	var out []string
	for _, b := range boxes {
		n := make([]string, 6)
		for i, v := range b {
			n[i] = number(v)
		}
		if t := strings.Join(n, " "); !slices.Contains(out, t) {
			out = append(out, t)
		}
	}
	return strings.Join(out, ";")
}

func quoted(list []string) string {
	q := make([]string, len(list))
	for i, s := range list {
		q[i] = strconv.Quote(s) // digits, spaces and ; only
	}
	return strings.Join(q, ",\n\t\t")
}

func (g *generator) block(e Element) error {
	m, err := g.model(e)
	if err != nil {
		return err
	}
	parts, base := m.Baked.Parts, "assets/"+g.m.ModID+"/"
	large, cube := len(parts) > 1, g.cubeClass(m)
	whole := cube == "Block" // the game can leave out what is behind it
	modelOf := func(p models.Part) string {
		if p.At == [3]int{} {
			return g.key("block/" + e.ID)
		}
		return g.key("block/" + g.beside(e.ID, fmt.Sprintf("%d_%d_%d", p.At[0], p.At[1], p.At[2])))
	}

	// Which model shows for which state.
	variants := obj{}
	for i, p := range parts {
		for _, t := range turnsOf(e.Facing, large) {
			v, state := obj{"model": modelOf(p)}, t.state
			if t.x > 0 {
				v["x"] = t.x
			}
			if t.y > 0 {
				v["y"] = t.y
			}
			if large {
				state += ",part=" + strconv.Itoa(i)
			}
			variants[state] = v
		}
	}
	g.json(base+"blockstates/"+e.ID+".json", obj{"variants": variants})
	item := g.key("block/" + e.ID)
	if large {
		item = g.key("item/" + e.ID)
		g.small(m, e.ID)
	}
	g.json(base+"items/"+e.ID+".json", obj{"model": obj{"type": "minecraft:model", "model": item}})
	g.name("block", e)

	g.loot(e)
	if e.Ore.Where != "" {
		g.ore(e)
	}

	// The class.
	props := g.props(e) + g.mapColor(m)
	if !whole {
		props += "\n\t\t\t.noOcclusion()"
	}
	if large {
		props += "\n\t\t\t.pushReaction(PushReaction.IMMOVEABLE)"
	}
	if e.Slippery {
		props += "\n\t\t\t.friction(0.98F)"
	}
	imports := blockImports()
	body, extends := "", "Block"
	if large {
		extends = "LargeBlock"
		imports = append(imports, "net.minecraft.core.Direction", "net.minecraft.world.item.context.BlockPlaceContext", "net.minecraft.world.level.block.state.properties.IntegerProperty", "net.minecraft.world.level.material.PushReaction")
		var spaces []string
		for _, p := range parts {
			spaces = append(spaces, fmt.Sprintf("{%d, %d, %d}", p.At[0], p.At[1], p.At[2]))
		}
		facing := "Direction.NORTH"
		if e.Facing != "" {
			facing = facings[e.Facing]
		}
		body += fmt.Sprintf(`
	public static final IntegerProperty PART = IntegerProperty.create("part", 0, %d);
	private static final int[][] SPACES = {%s};
`, len(parts)-1, strings.Join(spaces, ", "))
		body += g.shapes(parts, false)
		body += g.constructor(e, props, "")
		body += fmt.Sprintf(`
	@Override
	protected IntegerProperty part() {
		return PART;
	}

	@Override
	protected int[][] spaces() {
		return SPACES;
	}

	@Override
	protected Direction facingFor(BlockPlaceContext context) {
		return %s;
	}
`, facing)
		if e.Facing == "" {
			body += "\n\t@Override\n\tprotected boolean turns() {\n\t\treturn false;\n\t}\n"
		}
	} else {
		if cube != "" {
			extends = cube
		}
		turns := e.Facing != ""
		if e.Facing == "pillar" && extends == "Block" && !e.Water {
			extends, turns = "RotatedPillarBlock", false
		}
		field, way, property, first, rotated := "FACING", "Direction", "HORIZONTAL_FACING", "NORTH", "state.setValue(FACING, rotation.rotate(state.getValue(FACING)))"
		switch {
		case e.Facing == "pillar": // one like glass, which cannot be the game's own class for these too
			field, way, property, first, rotated = "AXIS", "Direction.Axis", "AXIS", "Y", "RotatedPillarBlock.rotatePillar(state, rotation)"
			imports = append(imports, "net.minecraft.world.level.block.RotatedPillarBlock")
		case e.Facing == "side":
			property, first = "FACING", "UP"
		case e.Facing.upright():
			property = "FACING"
		}
		imports = append(imports, "net.minecraft.world.level.block."+extends)
		if turns {
			imports = append(imports, "net.minecraft.core.Direction", "net.minecraft.world.item.context.BlockPlaceContext", "net.minecraft.world.level.block.Block", "net.minecraft.world.level.block.Rotation", "net.minecraft.world.level.block.state.StateDefinition", "net.minecraft.world.level.block.state.BlockState",
				"net.minecraft.world.level.block.state.properties.BlockStateProperties", "net.minecraft.world.level.block.state.properties.EnumProperty")
			body += fmt.Sprintf("\n\tpublic static final EnumProperty<%s> %s = BlockStateProperties.%s;\n", way, field, property)
		}
		if !whole {
			body += g.shapes(parts, e.Facing == "side" || e.Facing == "pillar")
		}
		// What the block remembers in its state, how it starts and what it is when somebody places it.
		has, start, placed := []string{}, "", ""
		if turns {
			has, start, placed = append(has, field), fmt.Sprintf(".setValue(%s, %s.%s)", field, way, first), fmt.Sprintf(".setValue(%s, %s)", field, facings[e.Facing])
		}
		if e.Water {
			has, start = append(has, "WATERLOGGED"), start+".setValue(WATERLOGGED, false)"
			placed += ".setValue(WATERLOGGED, context.getLevel().getFluidState(context.getClickedPos()).isSourceOfType(Fluids.WATER))"
			imports = append(imports, "net.minecraft.world.item.context.BlockPlaceContext", "net.minecraft.world.level.block.Block", "net.minecraft.world.level.block.SimpleWaterloggedBlock", "net.minecraft.world.level.block.state.StateDefinition", "net.minecraft.world.level.block.state.BlockState",
				"net.minecraft.world.level.block.state.properties.BlockStateProperties", "net.minecraft.world.level.block.state.properties.BooleanProperty", "net.minecraft.world.level.material.FluidState", "net.minecraft.world.level.material.Fluids")
			body += "\n\tpublic static final BooleanProperty WATERLOGGED = BlockStateProperties.WATERLOGGED;\n"
		}
		after := ""
		if len(has) > 0 {
			after = "\n\t\tregisterDefaultState(stateDefinition.any()" + start + ");"
		}
		body += g.constructor(e, props, after)
		if len(has) > 0 {
			body += fmt.Sprintf(`
	@Override
	protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
		builder.add(%s);
	}

	@Override
	public BlockState getStateForPlacement(BlockPlaceContext context) {
		return defaultBlockState()%s;
	}
`, strings.Join(has, ", "), placed)
		}
		if turns {
			body += fmt.Sprintf(`
	@Override
	protected BlockState rotate(BlockState state, Rotation rotation) {
		return %s;
	}
`, rotated)
		}
		more, moving := movement(e)
		imports, body = append(imports, more...), body+moving
	}
	if !whole {
		imports = append(imports, "net.minecraft.core.BlockPos", "net.minecraft.world.level.BlockGetter", "net.minecraft.world.level.block.state.BlockState", "net.minecraft.world.phys.shapes.CollisionContext", "net.minecraft.world.phys.shapes.VoxelShape")
		at := "[0][Direction.NORTH.get2DDataValue()]"
		if large {
			at = "[state.getValue(PART)][state.getValue(FACING).get2DDataValue()]"
		} else if e.Facing == "pillar" {
			at = "[0][Boxes.at(state.getValue(AXIS).getPositive())]"
		} else if e.Facing.upright() {
			at = "[0][Boxes.at(state.getValue(FACING))]"
		} else if e.Facing != "" {
			at = "[0][state.getValue(FACING).get2DDataValue()]"
		}
		imports = append(imports, "net.minecraft.core.Direction")
		body += fmt.Sprintf(`
	@Override
	protected VoxelShape getShape(BlockState state, BlockGetter level, BlockPos pos, CollisionContext context) {
		return OUTLINE%s;
	}

	@Override
	protected VoxelShape getCollisionShape(BlockState state, BlockGetter level, BlockPos pos, CollisionContext context) {
		return SOLID%s;
	}
`, at, at)
		g.shared("Boxes")
	}
	if e.Drop.What != "self" && e.Drop.XPMax > 0 {
		imports = append(imports, "net.minecraft.core.BlockPos", "net.minecraft.server.level.ServerLevel", "net.minecraft.util.valueproviders.UniformInt", "net.minecraft.world.item.ItemStack", "net.minecraft.world.level.block.state.BlockState")
		body += fmt.Sprintf(`
	@Override
	protected void spawnAfterBreak(BlockState state, ServerLevel level, BlockPos pos, ItemStack tool, boolean dropExperience) {
		super.spawnAfterBreak(state, level, pos, tool, dropExperience);
		if (dropExperience) tryDropExperience(level, pos, tool, UniformInt.of(%d, %d));
	}
`, e.Drop.XPMin, e.Drop.XPMax)
	}
	if large {
		g.shared("LargeBlock")
	}
	more, events := g.blockEvents(e, large)
	imports = append(imports, more...)
	does := []string{}
	if g.remembers(e) {
		does = append(does, "EntityBlock", "EventBlock")
	} else if large && g.events { // so events can place all of it
		does = append(does, "EventBlock")
		imports = append(imports, g.m.Package+".event.EventBlock")
	}
	if e.Water {
		does = append(does, "SimpleWaterloggedBlock")
	}
	if len(does) > 0 {
		extends += " implements " + strings.Join(does, ", ")
	}
	g.class(e, imports, extends, body+events)
	return nil
}

// loot writes what a block drops and which tool is quick at it.
func (g *generator) loot(e Element) {
	if e.Drop.What != "none" {
		entry := obj{"type": "minecraft:item", "name": g.key(e.ID)}
		if e.Drop.What == "item" {
			entry["name"] = e.Drop.Item
			var count any = e.Drop.Min
			if e.Drop.Max > e.Drop.Min {
				count = obj{"type": "minecraft:uniform", "min": e.Drop.Min, "max": e.Drop.Max}
			}
			modifiers := []any{obj{"type": "minecraft:set_count", "count": count}}
			if e.Drop.Fortune {
				modifiers = append(modifiers, obj{"type": "minecraft:apply_bonus", "enchantment": "minecraft:fortune", "formula": "minecraft:ore_drops"})
			}
			entry["modifier"] = append(modifiers, obj{"type": "minecraft:explosion_decay"})
			if e.Drop.Silk {
				entry = obj{"type": "minecraft:alternatives", "children": []any{obj{"type": "minecraft:item", "condition": "minecraft:tool/can_silk_touch", "name": g.key(e.ID)}, entry}}
			}
		}
		pool := obj{"rolls": 1, "entries": []any{entry}}
		if e.Drop.What == "self" {
			pool["condition"] = obj{"type": "minecraft:survives_explosion"}
		}
		switch e.Shape {
		case "door": // once, for its two halves
			entry["condition"] = obj{"type": "minecraft:match_block", "blocks": g.key(e.ID), "state": obj{"half": "lower"}}
		case "slab":
			if e.Drop.What == "self" {
				entry["modifier"] = obj{"type": "minecraft:set_count", "condition": obj{"type": "minecraft:match_block", "blocks": g.key(e.ID), "state": obj{"type": "double"}}, "count": 2}
			}
		}
		g.json("data/"+g.m.ModID+"/loot_table/blocks/"+e.ID+".json", obj{"type": "minecraft:block", "pools": []any{pool}, "random_sequence": g.key("blocks/" + e.ID)})
	}
	if e.Tool != "" {
		g.tags["block/mineable/"+e.Tool] = append(g.tags["block/mineable/"+e.Tool], g.key(e.ID))
		if e.Level != "" {
			g.tags["block/needs_"+e.Level+"_tool"] = append(g.tags["block/needs_"+e.Level+"_tool"], g.key(e.ID))
		}
	}
}

// props are the settings every block has.
func (g *generator) props(e Element) string {
	props := fmt.Sprintf("\n\t\t\t.setId(ResourceKey.create(Registries.BLOCK, %s))\n\t\t\t.strength(%s, %s)\n\t\t\t.sound(SoundType.%s)", g.ident(e.ID), float(e.Hardness), float(e.Blast), strings.ToUpper(e.Sound))
	if e.Light > 0 {
		props += fmt.Sprintf("\n\t\t\t.lightLevel(state -> %d)", e.Light)
	}
	if e.NeedsTool && e.Tool != "" {
		props += "\n\t\t\t.requiresCorrectToolForDrops()"
	}
	return props
}

// blockImports are what those settings need.
func blockImports() []string {
	return []string{"net.minecraft.core.registries.Registries", "net.minecraft.resources.Identifier", "net.minecraft.resources.ResourceKey", "net.minecraft.world.level.block.SoundType", "net.minecraft.world.level.block.state.BlockBehaviour"}
}

func (g *generator) constructor(e Element, props, after string) string {
	from := "BlockBehaviour.Properties.of()"
	if e.Kind == "item" {
		from = "new Item.Properties()"
	}
	return fmt.Sprintf("\n\tprotected %sBase() {\n\t\tsuper(%s%s);%s\n\t}\n", className(e), from, props, after)
}

// movement is the Java of a block that falls or has water in it, as the game's FallingBlock and fences do it.
func movement(e Element) (imports []string, body string) {
	if !e.Falls && !e.Water {
		return nil, ""
	}
	mc := "net.minecraft."
	imports = []string{mc + "core.BlockPos", mc + "core.Direction", mc + "util.RandomSource", mc + "world.level.LevelReader", mc + "world.level.ScheduledTickAccess", mc + "world.level.block.state.BlockState"}
	ticks := ""
	if e.Water {
		ticks += "\t\tif (state.getValue(WATERLOGGED)) ticks.scheduleTick(pos, Fluids.WATER, Fluids.WATER.getTickDelay(level));\n"
		body += `
	@Override
	protected FluidState getFluidState(BlockState state) {
		return state.getValue(WATERLOGGED) ? Fluids.WATER.getSource(false) : super.getFluidState(state);
	}
`
	}
	if e.Falls {
		imports = append(imports, mc+"server.level.ServerLevel", mc+"world.entity.item.FallingBlockEntity", mc+"world.level.Level", mc+"world.level.block.FallingBlock")
		ticks += "\t\tticks.scheduleTick(pos, this, 2);\n"
		body += `
	@Override
	protected void onPlace(BlockState state, Level level, BlockPos pos, BlockState old, boolean movedByPiston) {
		super.onPlace(state, level, pos, old, movedByPiston);
		level.scheduleTick(pos, this, 2);
	}

	@Override
	protected void tick(BlockState state, ServerLevel level, BlockPos pos, RandomSource random) {
		if (pos.getY() >= level.getMinY() && FallingBlock.isFree(level.getBlockState(pos.below()))) FallingBlockEntity.fall(level, pos, state);
	}
`
	}
	return imports, body + `
	@Override
	protected BlockState updateShape(BlockState state, LevelReader level, ScheduledTickAccess ticks, BlockPos pos, Direction side, BlockPos otherPos, BlockState other, RandomSource random) {
` + ticks + `		return super.updateShape(state, level, ticks, pos, side, otherPos, other, random);
	}
`
}

// turn is one state of a block, and how far its model is turned for it.
type turn struct {
	state string
	x, y  int
}

// turnsOf lists the ways a block can point, as the game's own blocks have them (furnace, observer, end rod, log).
func turnsOf(f Facing, large bool) []turn {
	flat := []turn{{"facing=north", 0, 0}, {"facing=east", 0, 90}, {"facing=south", 0, 180}, {"facing=west", 0, 270}}
	switch {
	case large:
		return flat
	case f == "":
		return []turn{{}}
	case f == "pillar":
		return []turn{{"axis=y", 0, 0}, {"axis=z", 90, 0}, {"axis=x", 90, 90}}
	case f == "side":
		for i := range flat {
			flat[i].x = 90
		}
		return append(flat, turn{"facing=up", 0, 0}, turn{"facing=down", 180, 0})
	case f.upright():
		return append(flat, turn{"facing=up", 270, 0}, turn{"facing=down", 90, 0})
	}
	return flat
}

// shapes are what the player bumps into, and what is outlined when they look at
// it: the same, or the cubes themselves where nothing is solid. Boxes wants them
// looking north, so what stands upright is laid down first.
func (g *generator) shapes(parts []models.Part, upright bool) string {
	var solid, outline []string
	for _, p := range parts {
		s, o := boxText(p.Solid), p.Solid
		if len(o) == 0 {
			for _, el := range p.Elements {
				b := [6]float64{}
				for i := range 3 {
					b[i], b[i+3] = min(max(el.From[i], 0), 15), max(min(el.To[i], 16), 1)
					b[i+3] = max(b[i+3], b[i]+1)
				}
				o = append(o, b)
			}
		}
		if len(o) == 0 {
			o = [][6]float64{{0, 0, 0, 16, 16, 16}}
		}
		if upright {
			s, o = boxText(lay(p.Solid)), lay(o)
		}
		solid, outline = append(solid, s), append(outline, boxText(o))
	}
	if slices.Equal(solid, outline) {
		return fmt.Sprintf("\tprivate static final VoxelShape[][] SOLID = Boxes.shapes(\n\t\t%s);\n\tprivate static final VoxelShape[][] OUTLINE = SOLID;\n", quoted(solid))
	}
	return fmt.Sprintf("\tprivate static final VoxelShape[][] SOLID = Boxes.shapes(\n\t\t%s);\n\tprivate static final VoxelShape[][] OUTLINE = Boxes.shapes(\n\t\t%s);\n", quoted(solid), quoted(outline))
}

// lay turns boxes so that their top looks north.
func lay(boxes [][6]float64) [][6]float64 {
	out := make([][6]float64, len(boxes))
	for i, b := range boxes {
		out[i] = [6]float64{b[0], b[2], 16 - b[4], b[3], b[5], 16 - b[1]}
	}
	return out
}

// class writes an element's base class.
func (g *generator) class(e Element, imports []string, extends, body string) {
	if strings.Contains(body, "ModGuis.") {
		imports = append(imports, g.m.Package+".ModGuis")
	}
	slices.Sort(imports)
	b := ""
	for _, i := range slices.Compact(imports) {
		b += "import " + i + ";\n"
	}
	g.java(g.m.Package+"."+e.Kind, className(e)+"Base", fmt.Sprintf("%s\n/** What was chosen in the launcher, which writes this file on every build. Your own code goes in %s. */\npublic abstract class %sBase extends %s {%s}\n", b, className(e), className(e), extends, body))
}

// small is a large block as its item: all its spaces together, brought down to one.
func (g *generator) small(m models.Model, id string) {
	high := 1
	for _, p := range m.Baked.Parts {
		for _, n := range p.At {
			high = max(high, n+1)
		}
	}
	size := [3]float64{}
	for _, p := range m.Baked.Parts {
		for i, n := range p.At {
			size[i] = max(size[i], float64(n+1)*16)
		}
	}
	k := 1 / float64(high)
	to := func(v float64, at, axis int) float64 {
		n := (v+float64(at)*16-size[axis]/2)*k + 8
		return float64(int(n*1e4+0.5*sign(n))) / 1e4
	}
	elements := []models.Element{}
	for _, p := range m.Baked.Parts {
		for _, e := range p.Elements {
			for i := range 3 {
				e.From[i], e.To[i] = to(e.From[i], p.At[i], i), to(e.To[i], p.At[i], i)
			}
			if len(e.Rotation) > 0 {
				r := obj{}
				_ = json.Unmarshal(e.Rotation, &r)
				if o, ok := r["origin"].([]any); ok && len(o) == 3 {
					for i := range o {
						if v, ok := o[i].(float64); ok {
							o[i] = to(v, p.At[i], i)
						}
					}
				}
				e.Rotation, _ = json.Marshal(r)
			}
			faces := maps.Clone(e.Faces)
			for side, f := range faces {
				f.Cull = ""
				faces[side] = f
			}
			e.Faces = faces
			elements = append(elements, e)
		}
	}
	var main struct {
		Textures map[string]string `json:"textures"`
	}
	_ = json.Unmarshal(g.files[res+"assets/"+g.m.ModID+"/models/block/"+id+".json"], &main)
	g.json("assets/"+g.m.ModID+"/models/item/"+id+".json", obj{"parent": "minecraft:block/block", "textures": main.Textures, "elements": elements})
}

// pictures puts a GUI's pictures in the mod. No ID has a dash, so no other GUI has the second name.
func (g *generator) pictures(d guis.GUI, id string) error {
	for name, data := range map[string]string{id: d.Background, id + "-filled": d.Filled} {
		raw, err := base64.StdEncoding.DecodeString(data)
		if err != nil {
			return err
		}
		g.files[res+"assets/"+g.m.ModID+"/textures/gui/"+name+".png"] = raw
	}
	return nil
}

func sign(n float64) float64 {
	if n < 0 {
		return -1
	}
	return 1
}

// cubeClass is the game's class for a block that is one full cube, by what can be seen through it: Block when its pictures have
// no gaps, TransparentBlock, which glass is, when one has any. Where the game's own pictures are not here to look at, only the
// sides between two of the same block are left out (HalfTransparentBlock). "" is any other shape.
func (g *generator) cubeClass(m models.Model) string {
	if len(m.Baked.Parts) != 1 || len(m.Baked.Parts[0].Elements) != 1 || len(m.Baked.Parts[0].Solid) != 1 {
		return ""
	}
	full := [6]float64{0, 0, 0, 16, 16, 16}
	e := m.Baked.Parts[0].Elements[0]
	if m.Baked.Parts[0].Solid[0] != full || e.From != [3]float64{} || e.To != [3]float64{16, 16, 16} || len(e.Rotation) > 0 || len(e.Faces) != 6 {
		return ""
	}
	class := "Block"
	for _, f := range e.Faces {
		switch img := g.picture(m, f); {
		case img == nil:
			class = "HalfTransparentBlock"
		case !img.Opaque():
			return "TransparentBlock"
		}
	}
	return class
}

// gamePicture is the picture of the game's that a side shows, as a path in its files; "" when it is painted.
func gamePicture(m models.Model, f models.Face) string {
	return m.Baked.Textures[strings.TrimPrefix(f.Texture, "#")]
}

// picture is what a side of a model shows; nil for one of the game's pictures while the launcher does not have its files.
func (g *generator) picture(m models.Model, f models.Face) *image.NRGBA {
	path := gamePicture(m, f)
	key := cmp.Or(path, m.PNG)
	img, known := g.seen[key]
	if !known {
		raw, err := base64.StdEncoding.DecodeString(m.PNG)
		if path != "" {
			raw, err = g.gameFile(path)
		}
		if err == nil {
			img, _ = png.Decode(bytes.NewReader(raw))
		}
		if img != nil && path != "" { // one that moves has its pictures below each other
			side := min(img.Bounds().Dx(), img.Bounds().Dy())
			img = img.(interface {
				SubImage(image.Rectangle) image.Image
			}).SubImage(image.Rect(0, 0, side, side))
		}
		g.seen[key] = img
	}
	if img == nil {
		return nil
	}
	return cutOut(img, f)
}

// gameFile reads one of the game's own files. The launcher has them since the first time somebody chose one of its pictures.
func (g *generator) gameFile(path string) ([]byte, error) {
	if g.game == nil {
		r, err := zip.OpenReader(paths.FromRoot(filepath.Dir(g.s.dir)).ClientJar(Minecraft))
		if err != nil {
			return nil, err
		}
		g.game = r
	}
	return fs.ReadFile(g.game, path)
}

// mapColor is the setting for how a block looks on a map: the game's color that is nearest to what its top shows.
func (g *generator) mapColor(m models.Model) string {
	f, ok := sideOf(m, "top")
	if !ok {
		return ""
	}
	img := g.picture(m, f)
	if img == nil {
		return ""
	}
	var red, green, blue, all uint64
	size := img.Bounds().Dx() // cutOut's are square
	for i := range size * size {
		r, g, b, a := img.At(i%size, i/size).RGBA()
		red, green, blue, all = red+uint64(r), green+uint64(g), blue+uint64(b), all+uint64(a)
	}
	if all == 0 {
		return ""
	}
	g.shared("Colors")
	return fmt.Sprintf("\n\t\t\t.mapColor(Colors.nearest(0x%02X%02X%02X))", red*255/all, green*255/all, blue*255/all)
}

func (g *generator) item(e Element) error {
	base := "assets/" + g.m.ModID + "/"
	if e.Model != "" {
		m, err := g.model(e)
		if err != nil {
			return err
		}
		model := g.key(m.Baked.Kind + "/" + e.ID)
		if len(m.Baked.Parts) > 1 {
			model = g.key("item/" + e.ID)
			g.small(m, e.ID)
		}
		g.json(base+"items/"+e.ID+".json", obj{"model": obj{"type": "minecraft:model", "model": model}})
	} else {
		layer := g.key("item/" + e.ID)
		if e.Picture == "own" {
			raw, err := os.ReadFile(g.s.picture(g.m.ID, e.ID))
			if err != nil {
				return err
			}
			g.files[res+base+"textures/item/"+e.ID+".png"] = raw
		} else {
			ns, ref, _ := strings.Cut(strings.TrimPrefix(e.Picture, "assets/"), "/textures/")
			layer = ns + ":" + strings.TrimSuffix(ref, ".png")
		}
		parent := "minecraft:item/generated"
		if e.Durability > 0 && gears[e.Gear.What].armor == "" {
			parent = "minecraft:item/handheld"
		}
		g.json(base+"models/item/"+e.ID+".json", obj{"parent": parent, "textures": obj{"layer0": layer}})
		g.json(base+"items/"+e.ID+".json", obj{"model": obj{"type": "minecraft:model", "model": g.key("item/" + e.ID)}})
	}
	g.name("item", e)

	props := fmt.Sprintf("\n\t\t\t.setId(ResourceKey.create(Registries.ITEM, %s))", g.ident(e.ID))
	imports := []string{"net.minecraft.core.registries.Registries", "net.minecraft.resources.Identifier", "net.minecraft.resources.ResourceKey", "net.minecraft.world.item.Item"}
	if e.Gear.What != "" {
		more, gear, err := g.gear(e)
		if err != nil {
			return err
		}
		imports, props = append(imports, more...), props+gear
	}
	if e.Durability > 0 { // after the gear, whose material has another
		props += fmt.Sprintf("\n\t\t\t.durability(%d)", e.Durability)
		if e.wears() { // by 1 with each hit
			imports = append(imports, "net.minecraft.core.component.DataComponents", "net.minecraft.world.item.component.Weapon")
			props += "\n\t\t\t.component(DataComponents.WEAPON, new Weapon(1))"
		}
	} else {
		props += fmt.Sprintf("\n\t\t\t.stacksTo(%d)", e.Stack)
	}
	if e.Rarity != "common" {
		imports = append(imports, "net.minecraft.world.item.Rarity")
		props += "\n\t\t\t.rarity(Rarity." + strings.ToUpper(e.Rarity) + ")"
	}
	if e.Food > 0 {
		imports = append(imports, "net.minecraft.world.food.FoodProperties")
		always := ""
		if e.AlwaysEat {
			always = ".alwaysEdible()"
		}
		props += fmt.Sprintf("\n\t\t\t.food(new FoodProperties.Builder().nutrition(%d).saturationModifier(%s)%s.build())", e.Food, float(e.Saturation), always)
	}
	if e.Fuel > 0 {
		// The game reads burning times from data files, and halves them itself in fast furnaces.
		props += fmt.Sprintf("\n\t\t\t.cookingFuel(ResourceKey.create(Registries.CONTEXT_INT_PROVIDER, %s))", g.ident("cooking/"+e.ID))
		g.json("data/"+g.m.ModID+"/context_int_provider/cooking/"+e.ID+".json", obj{"type": "minecraft:div", "left": e.Fuel * 20, "right": obj{
			"type": "minecraft:conditional", "condition": "minecraft:block/fast_cooking", "on_true": "minecraft:cooking/fast_burn_time_reduction_factor", "on_false": "minecraft:cooking/normal_burn_time_reduction_factor"}})
	}
	more, events := g.itemEvents(e)
	g.class(e, append(imports, more...), "Item", g.constructor(e, props, "")+events)
	return nil
}

func (g *generator) recipe(e Element) {
	r := e.Recipe
	result := obj{"id": r.Result}
	if r.Count > 1 {
		result["count"] = r.Count
	}
	out := obj{"result": result}
	switch r.Type {
	case "shaped":
		// Only the part of the grid that is used, so it can be laid anywhere in it.
		x0, y0, x1, y1 := 3, 3, -1, -1
		for i, item := range r.Grid {
			if item != "" {
				x0, y0, x1, y1 = min(x0, i%3), min(y0, i/3), max(x1, i%3), max(y1, i/3)
			}
		}
		key, letters, pattern := obj{}, map[string]string{}, []string{}
		for y := y0; y <= y1; y++ {
			row := ""
			for x := x0; x <= x1; x++ {
				item := r.Grid[y*3+x]
				if item == "" {
					row += " "
					continue
				}
				if letters[item] == "" {
					letters[item] = string(rune('A' + len(letters)))
					key[letters[item]] = item
				}
				row += letters[item]
			}
			pattern = append(pattern, row)
		}
		out["type"], out["key"], out["pattern"] = "minecraft:crafting_shaped", key, pattern
	case "shapeless":
		out["type"], out["ingredients"] = "minecraft:crafting_shapeless", slices.DeleteFunc(slices.Clone(r.Grid), func(s string) bool { return s == "" })
	case "smelting":
		out["type"], out["ingredient"], out["cookingtime"], out["experience"] = "minecraft:smelting", r.Grid[0], r.Seconds*20, r.XP
		for _, c := range r.Also {
			more := maps.Clone(out)
			more["type"] = "minecraft:" + c
			if c == "campfire_cooking" { // the game's take three times as long; the fast furnaces are faster by themselves
				more["cookingtime"] = r.Seconds * 60
			}
			g.json("data/"+g.m.ModID+"/recipe/"+e.ID+"/"+c+".json", more)
		}
	case "stonecutting":
		out["type"], out["ingredient"] = "minecraft:stonecutting", r.Grid[0]
	}
	g.json("data/"+g.m.ModID+"/recipe/"+e.ID+".json", out)
	g.unlock(e)
}

// unlock puts a recipe in the recipe book of who gets something it needs, as the game does for its own: with an advancement nobody sees.
func (g *generator) unlock(e Element) {
	made, needs := []string{g.key(e.ID)}, slices.DeleteFunc(slices.Compact(slices.Sorted(slices.Values(e.Recipe.Grid))), func(i string) bool { return i == "" })
	if e.Recipe.Type == "smelting" || e.Recipe.Type == "stonecutting" {
		needs = e.Recipe.Grid[:1]
	}
	if e.Recipe.Type == "smelting" {
		for _, c := range e.Recipe.Also {
			made = append(made, g.key(e.ID+"/"+c))
		}
	}
	// What only this mod has says more than a stick.
	if own := slices.DeleteFunc(slices.Clone(needs), func(i string) bool { return !strings.HasPrefix(i, g.m.ModID+":") }); len(own) > 0 {
		needs = own
	}
	when, either := obj{"has_the_recipe": obj{"trigger": "minecraft:recipe_unlocked", "conditions": obj{"recipes": g.key(e.ID)}}}, []string{"has_the_recipe"}
	for _, item := range needs {
		when[item] = obj{"trigger": "minecraft:inventory_changed", "conditions": obj{"items": []any{obj{"items": item}}}}
		either = append(either, item)
	}
	g.json("data/"+g.m.ModID+"/advancement/recipes/"+e.ID+".json", obj{"parent": "minecraft:recipes/root", "criteria": when, "requirements": []any{either}, "rewards": obj{"recipes": made}})
}

// registries writes the classes that tell the game about everything.
func (g *generator) registries() {
	pkg, main := g.m.Package, mainClass(g.m.Project)
	kinds := map[string][]Element{}
	inTab := map[string][]string{}
	for _, e := range g.all {
		kinds[e.Kind] = append(kinds[e.Kind], e)
		if in := map[string]string{"block": "ModBlocks.", "item": "ModItems.", "mob": "ModMobs."}[e.Kind]; in != "" && e.Tab != "" {
			id := e.ID
			if e.Kind == "mob" {
				id = eggID(e)
			}
			inTab[e.Tab] = append(inTab[e.Tab], in+strings.ToUpper(id))
		}
	}
	fields := func(kind, class string) (imports, body string) {
		for _, e := range kinds[kind] {
			imports += "import " + pkg + "." + kind + "." + className(e) + ";\n"
			body += fmt.Sprintf("\tpublic static final %s %s = register(%q, new %s());\n", class, strings.ToUpper(e.ID), e.ID, className(e))
		}
		return
	}
	imports, body := fields("block", "Block")
	if g.events {
		var remember []string
		for _, e := range kinds["block"] {
			if g.remembers(e) {
				remember = append(remember, strings.ToUpper(e.ID))
			}
		}
		imports += "import " + pkg + ".event.ModBlockEntity;\nimport net.fabricmc.fabric.api.object.builder.v1.block.entity.FabricBlockEntityTypeBuilder;\nimport net.minecraft.world.level.block.entity.BlockEntityType;\n"
		body += fmt.Sprintf("\n\t/** What gives the blocks that need it a memory. */\n\tpublic static final BlockEntityType<ModBlockEntity> %s = Registry.register(BuiltInRegistries.BLOCK_ENTITY_TYPE, %s,\n\t\tFabricBlockEntityTypeBuilder.create(%s).build());\n", g.memory(), g.ident("memory"), strings.Join(append([]string{"ModBlockEntity::new"}, remember...), ", "))
	}
	oreImports, ores := g.ores(kinds["block"])
	g.java(pkg, "ModBlocks", imports+oreImports+fmt.Sprintf(`import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.Identifier;
import net.minecraft.resources.ResourceKey;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.level.block.Block;

/** Every block of the mod, each with its item. */
public final class ModBlocks {
%s
	private ModBlocks() {}

	private static Block register(String name, Block block) {
		Identifier id = Identifier.fromNamespaceAndPath(%q, name);
		ResourceKey<Item> item = ResourceKey.create(Registries.ITEM, id);
		Registry.register(BuiltInRegistries.ITEM, item, new BlockItem(block, new Item.Properties().setId(item).useBlockDescriptionPrefix()));
		return Registry.register(BuiltInRegistries.BLOCK, id, block);
	}

	/** Reading this class registers everything above. */
	static void register() {%s}
}
`, body, g.m.ModID, ores))
	imports, body = fields("item", "Item")
	g.java(pkg, "ModItems", imports+fmt.Sprintf(`import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.Identifier;
import net.minecraft.world.item.Item;

/** Every item of the mod that is not a block. */
public final class ModItems {
%s
	private ModItems() {}

	private static Item register(String name, Item item) {
		return Registry.register(BuiltInRegistries.ITEM, Identifier.fromNamespaceAndPath(%q, name), item);
	}

	/** Reading this class registers everything above. */
	static void register() {}
}
`, body, g.m.ModID))

	imports, body = "", ""
	if own := inTab["own"]; len(own) > 0 {
		imports += "import net.fabricmc.fabric.api.creativetab.v1.FabricCreativeModeTab;\nimport net.minecraft.core.Registry;\nimport net.minecraft.core.registries.BuiltInRegistries;\nimport net.minecraft.network.chat.Component;\nimport net.minecraft.resources.Identifier;\nimport net.minecraft.world.item.ItemStack;\n"
		body += fmt.Sprintf("\t\tRegistry.register(BuiltInRegistries.CREATIVE_MODE_TAB, %s, FabricCreativeModeTab.builder()\n\t\t\t.title(Component.translatable(\"itemGroup.%s\"))\n\t\t\t.icon(() -> new ItemStack(%s))\n\t\t\t.displayItems((parameters, output) -> {\n", g.ident("tab"), g.m.ModID, own[0])
		for _, f := range own {
			body += "\t\t\t\toutput.accept(" + f + ");\n"
		}
		body += "\t\t\t}).build());\n"
		if g.lang["en_us"] == nil {
			g.lang["en_us"] = map[string]string{}
		}
		g.lang["en_us"]["itemGroup."+g.m.ModID] = g.m.Name
	}
	theirs := slices.DeleteFunc(slices.Sorted(maps.Keys(inTab)), func(t string) bool { return t == "own" })
	if len(theirs) > 0 {
		imports += "import net.fabricmc.fabric.api.creativetab.v1.CreativeModeTabEvents;\nimport net.minecraft.world.item.CreativeModeTabs;\n"
	}
	for _, t := range theirs {
		body += fmt.Sprintf("\t\tCreativeModeTabEvents.modifyOutputEvent(CreativeModeTabs.%s).register(tab -> {\n", strings.ToUpper(t))
		for _, f := range inTab[t] {
			body += "\t\t\ttab.accept(" + f + ");\n"
		}
		body += "\t\t});\n"
	}
	if imports != "" {
		imports += "\n"
	}
	g.java(pkg, "ModTabs", imports+fmt.Sprintf("/** Where things are in the creative inventory. */\npublic final class ModTabs {\n\tprivate ModTabs() {}\n\n\tstatic void register() {\n%s\t}\n}\n", body))

	start := ""
	if g.events {
		imports, body = "", ""
		var names []string
		for _, e := range kinds["gui"] {
			names = append(names, strings.ToUpper(e.ID))
			imports += "import " + pkg + ".gui." + className(e) + ";\n"
			body += fmt.Sprintf("\tpublic static final Gui %s = new %s().register();\n", strings.ToUpper(e.ID), className(e))
		}
		g.java(pkg, "ModGuis", "import java.util.List;\n\nimport "+pkg+".gui.Gui;\n"+imports+"\n/** Every GUI of the mod. */\npublic final class ModGuis {\n"+body+"\n\tpublic static final List<Gui> ALL = List.of("+strings.Join(names, ", ")+");\n\n\tprivate ModGuis() {}\n\n\t/** Reading this class registers everything above. */\n\tstatic void register() {}\n}\n")
		// In full: this class may be called Event itself.
		start = "\t\tModGuis.register();\n\t\t" + pkg + ".event.Event.register();\n\t\t" + pkg + ".gui.GuiText.register();\n"
	}
	if len(kinds["mob"]) > 0 {
		start = "\t\tModMobs.register();\n" + start
	}
	g.java(pkg, main, fmt.Sprintf(`import net.fabricmc.api.ModInitializer;
import net.minecraft.resources.Identifier;

/** The mod starts here. */
public final class %s implements ModInitializer {
	public static final String MOD_ID = %q;

	/** A name of this mod, such as %s:something. */
	public static Identifier id(String name) {
		return Identifier.fromNamespaceAndPath(MOD_ID, name);
	}

	@Override
	public void onInitialize() {
		ModBlocks.register();
		ModItems.register();
%s		ModTabs.register();
	}
}
`, main, g.m.ModID, g.m.ModID, start))
}
