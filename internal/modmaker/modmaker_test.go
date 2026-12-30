package modmaker

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"udeos/launcher/internal/models"
)

func pic() string {
	img := image.NewRGBA(image.Rect(0, 0, 16, 16))
	for i := range 256 {
		img.Set(i%16, i/16, color.RGBA{180, 30, 40, 255})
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
	s, err := Open(filepath.Join(dir, "mods"), lib)
	if err != nil {
		t.Fatal(err)
	}
	m, err := s.Create("New", "Ruby $Mod \"x\"", "ruby_mod")
	if err != nil {
		t.Fatal(err)
	}
	full := [6]float64{0, 0, 0, 16, 16, 16}
	shapes := map[string]models.Work{
		"ruby_block": work("block", models.Part{Elements: []models.Element{cube([3]float64{}, [3]float64{16, 16, 16})}, Solid: [][6]float64{full}}),
		"chair":      work("block", models.Part{Elements: []models.Element{cube([3]float64{0, 0, 0}, [3]float64{16, 8, 16}), cube([3]float64{0, 8, 12}, [3]float64{16, 16, 16})}, Solid: [][6]float64{{0, 0, 0, 16, 8, 16}, {0, 8, 12, 16, 16, 16}}}),
		"sofa": work("block", models.Part{Elements: []models.Element{cube([3]float64{}, [3]float64{16, 8, 16})}, Solid: [][6]float64{{0, 0, 0, 16, 8, 16}}},
			models.Part{At: [3]int{1, 0, 0}, Elements: []models.Element{cube([3]float64{}, [3]float64{16, 8, 16})}, Solid: [][6]float64{{0, 0, 0, 16, 8, 16}}},
			models.Part{At: [3]int{1, 1, 0}, Elements: []models.Element{{To: [3]float64{4, 4, 4}, Rotation: json.RawMessage(`{"origin":[2,2,2],"x":0,"y":45,"z":0}`), Faces: cube([3]float64{}, [3]float64{}).Faces}}}),
		"wire": work("block", models.Part{Elements: []models.Element{cube([3]float64{0, 0, 7}, [3]float64{16, 0, 9})}}),
	}
	for id, w := range shapes {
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
			e.Facing, e.Sound, e.Tool = true, "wood", "axe"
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
	grid := func(items ...string) []string { return append(items, make([]string, 9-len(items))...) }
	recipe("block_from_rubies", Recipe{Type: "shaped", Grid: []string{"", "", "", "", "ruby_mod:ruby", "ruby_mod:ruby", "", "minecraft:stick", ""}, Result: "ruby_mod:ruby_block", Count: 2, Seconds: 1})
	recipe("rubies", Recipe{Type: "shapeless", Grid: grid("ruby_mod:ruby_block"), Result: "ruby_mod:ruby", Count: 9, Seconds: 1})
	recipe("melted", Recipe{Type: "smelting", Grid: grid("minecraft:apple"), Result: "ruby_mod:ruby_apple", Count: 1, Seconds: 10, XP: 0.5})
	recipe("cut", Recipe{Type: "stonecutting", Grid: grid("ruby_mod:ruby_block"), Result: "minecraft:redstone", Count: 4, Seconds: 1})
	return s, m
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
	_ = os.WriteFile(filepath.Join(dir, "src/generated/java/Stale.java"), nil, 0o644)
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
	if exists(filepath.Join(dir, "src/generated/java/Stale.java")) {
		t.Error("a file nobody makes any more stayed in src/generated")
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
	if len(got) != 8 {
		t.Errorf("%d problems: %v", len(got), got)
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
	for name, fn := range map[string]func(*Element){
		"sound":     func(e *Element) { e.Sound = "wood); evil(" },
		"tab":       func(e *Element) { e.Tab = "x" },
		"drop":      func(e *Element) { e.Drop.Item = "a b" },
		"hardness":  func(e *Element) { e.Hardness = -2 },
		"language":  func(e *Element) { e.Names["../x"] = "x" },
		"kind":      func(e *Element) { e.Kind = "item" },
		"light":     func(e *Element) { e.Light = 16 },
		"other one": func(e *Element) { e.ID = "nope" },
	} {
		e := good
		e.Names = map[string]string{"en_us": "x"}
		fn(&e)
		if s.SaveElement(m.ID, e) == nil {
			t.Errorf("a bad %s was saved", name)
		}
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
	o, _ := Open(filepath.Join(other, "mods"), lib)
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
	again, err := Open(filepath.Join(other, "mods"), lib)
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
