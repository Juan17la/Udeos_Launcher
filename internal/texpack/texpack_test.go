package texpack

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

func pic(size int, c color.Color) []byte {
	img := image.NewRGBA(image.Rect(0, 0, size, size))
	for i := range size * size {
		img.Set(i%size, i/size, c)
	}
	var b bytes.Buffer
	_ = png.Encode(&b, img)
	return b.Bytes()
}

func writeZip(t *testing.T, file string, files map[string]string) {
	t.Helper()
	f, err := os.Create(file)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	zw := zip.NewWriter(f)
	for name, body := range files {
		w, _ := zw.Create(name)
		_, _ = w.Write([]byte(body))
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
}

const (
	stone = "assets/minecraft/textures/block/stone.png"
	fire  = "assets/minecraft/textures/block/fire_0.png"
	sword = "assets/minecraft/textures/item/sword.png"
)

// newStore has one fake version, "1.21.11", whose jar has three textures and a few models.
func newStore(t *testing.T) *Store {
	t.Helper()
	dir := t.TempDir()
	m := "assets/minecraft/models/"
	writeZip(t, filepath.Join(dir, "1.21.11.jar"), map[string]string{
		"version.json": `{"world_version":4671,"pack_version":{"resource_major":75,"resource_minor":0}}`,
		stone:          string(pic(16, color.White)), fire: string(pic(16, color.Black)), sword: string(pic(16, color.White)),
		fire + ".mcmeta":           `{"animation":{}}`,
		m + "block/cube.json":      `{"elements":[{"from":[0,0,0],"to":[16,16,16],"faces":{"up":{"texture":"#up"},"down":{"texture":"#down"}}}]}`,
		m + "block/cube_all.json":  `{"parent":"block/cube","textures":{"up":"#all","down":"#all"}}`,
		m + "block/stone.json":     `{"parent":"minecraft:block/cube_all","textures":{"all":{"sprite":"minecraft:block/stone","force_translucent":true}}}`,
		m + "block/a_stairs.json":  `{"parent":"block/cube","textures":{"up":"block/stone","down":"block/fire_0"}}`,
		m + "item/generated.json":  `{"parent":"builtin/generated"}`,
		m + "item/sword.json":      `{"parent":"item/generated","textures":{"layer0":"item/sword"}}`,
		m + "block/recursive.json": `{"parent":"block/recursive","textures":{"up":"#up"}}`,
	})
	s, err := Open(filepath.Join(dir, "packs"), func(v string) string { return filepath.Join(dir, v+".jar") })
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestTexturesAndVersions(t *testing.T) {
	s := newStore(t)
	p, err := s.Create("Ana", "My Pack!", "Hi", "1.21.11", 2, "")
	if err != nil {
		t.Fatal(err)
	}
	all, err := s.Textures(p.ID)
	if err != nil || len(all) != 3 || all[0].Edited || !all[0].Animated {
		t.Fatalf("textures: %+v, %v", all, err)
	}

	red, blue := pic(32, color.RGBA{255, 0, 0, 255}), pic(32, color.RGBA{0, 0, 255, 255})
	if err := s.SaveTexture(p.ID, stone, red, `{"layers":1}`); err != nil {
		t.Fatal(err)
	}
	if err := s.SaveTexture(p.ID, fire, red, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(s.path(p.ID, "pack", fire+".mcmeta")); err != nil {
		t.Error("an animated texture must keep its .mcmeta in the pack")
	}
	for _, bad := range []string{"../x.png", "assets/minecraft/textures/../../../x.png", "assets/minecraft/models/x.png", "assets/a/textures/b.txt"} {
		if s.SaveTexture(p.ID, bad, red, "") == nil {
			t.Errorf("%q must be refused", bad)
		}
	}
	if s.SaveTexture(p.ID, stone, []byte("nope"), "") == nil {
		t.Error("a file that is not a PNG must be refused")
	}

	// Version 1 is red. The same state again adds nothing, a name goes on it.
	for _, label := range []string{"", "", "Red"} {
		if err := s.SaveVersion(p.ID, label, KindManual); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.SaveTexture(p.ID, stone, blue, ""); err != nil {
		t.Fatal(err)
	}
	if err := s.ResetTexture(p.ID, fire); err != nil {
		t.Fatal(err)
	}
	v, _ := s.Versions(p.ID)
	if len(v) != 2 || v[1].Label != "Red" || v[1].Current || v[1].Textures != 2 {
		t.Fatalf("versions: %+v", v)
	}
	if kept, err := s.VersionTexture(p.ID, v[0].ID, fire); err != nil || !bytes.Equal(kept, red) {
		t.Error("what a reset takes out must be kept in a version")
	}
	// Going back brings the picture, its layers and the reset texture, and keeps the blue one as a version.
	if err := s.RestoreVersion(p.ID, 1); err != nil {
		t.Fatal(err)
	}
	raw, edited, _ := s.Texture(p.ID, stone, false)
	if !edited || !bytes.Equal(raw, red) || s.Layers(p.ID, stone) != `{"layers":1}` || !slices.Equal(s.Edited(p.ID), []string{fire, stone}) {
		t.Errorf("restore: edited %v, layers %q, has %v", edited, s.Layers(p.ID, stone), s.Edited(p.ID))
	}
	v, _ = s.Versions(p.ID)
	if len(v) != 3 || v[0].Kind != KindRestore || !v[2].Current {
		t.Fatalf("versions after going back: %+v", v)
	}
	if kept, err := s.VersionTexture(p.ID, v[0].ID, stone); err != nil || !bytes.Equal(kept, blue) {
		t.Error("what was there before going back must be kept")
	}

	// Another process start reads the same pack.
	again, err := Open(s.dir, s.JarPath)
	if err != nil || len(again.List("Ana")) != 1 || len(again.List("Bob")) != 0 {
		t.Errorf("reopen: %v, %v", again.List("Ana"), err)
	}
}

func TestSyncAndExport(t *testing.T) {
	s := newStore(t)
	src := filepath.Join(t.TempDir(), "§bOld Pack.zip")
	writeZip(t, src, map[string]string{
		"Old/pack.mcmeta": "\xef\xbb\xbf" + `{"pack":{"pack_format":3,"supported_formats":[3,4],"description":["Old ",{"text":"pack"}]},"language":{"x":{}}}`,
		"Old/" + stone:    string(pic(16, color.Black)), "Old/assets/minecraft/sounds.json": "{}",
	})
	in, err := ReadPack(src)
	if err != nil || in.Name != "Old Pack" || in.Description != "Old pack" || in.Format != 3 || in.Textures != 1 {
		t.Fatalf("read: %+v, %v", in, err)
	}
	p, err := s.Create("Ana", in.Name, in.Description, "1.21.11", 1, src)
	if err != nil {
		t.Fatal(err)
	}

	out := t.TempDir()
	_ = os.MkdirAll(filepath.Join(out, "game", "assets"), 0o755)
	_ = os.WriteFile(filepath.Join(out, "game", "assets", "stale.png"), []byte("x"), 0o644)
	if err := s.Sync(p.ID, filepath.Join(out, "game")); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(out, "game", "assets", "stale.png")); err == nil {
		t.Error("a file the pack no longer has must leave the game's copy")
	}
	var meta struct {
		Pack     map[string]any
		Language map[string]any
	}
	raw, _ := os.ReadFile(filepath.Join(out, "game", "pack.mcmeta"))
	if err := json.Unmarshal(raw, &meta); err != nil {
		t.Fatal(err)
	}
	if meta.Pack["pack_format"] != 75.0 || meta.Pack["min_format"] != 75.0 || meta.Pack["supported_formats"] != nil || plain(meta.Pack["description"]) != "Old pack" || meta.Language == nil {
		t.Errorf("pack.mcmeta: %s", raw)
	}

	// The game refuses a pack whose description is missing, so an empty one is written too.
	bare, err := s.Create("Ana", "Bare", "", "1.21.11", 1, "")
	if err != nil {
		t.Fatal(err)
	}
	if raw, err := s.meta(bare); err != nil || !strings.Contains(string(raw), `"description": ""`) {
		t.Errorf("without a description: %s, %v", raw, err)
	}

	for _, want := range []string{"Old Pack.zip", "Old Pack (2).zip"} {
		file, err := s.Export(p.ID, out)
		if err != nil || filepath.Base(file) != want {
			t.Fatalf("export: %s, %v", file, err)
		}
		r, err := zip.OpenReader(file)
		if err != nil {
			t.Fatal(err)
		}
		var names []string
		for _, f := range r.File {
			if !strings.HasSuffix(f.Name, "/") {
				names = append(names, f.Name)
			}
		}
		r.Close()
		slices.Sort(names)
		if !slices.Equal(names, []string{"assets/minecraft/sounds.json", stone, "pack.mcmeta"}) {
			t.Errorf("zip holds %v", names)
		}
	}
}

func TestModels(t *testing.T) {
	s := newStore(t)
	p, _ := s.Create("Ana", "P", "", "1.21.11", 1, "")
	names := func(texture string) (out []string) {
		ms, err := s.Models(p.ID, texture)
		if err != nil {
			t.Fatal(err)
		}
		for _, m := range ms {
			out = append(out, m.Name)
		}
		return
	}
	if got := names(stone); !slices.Equal(got, []string{"block/stone", "block/a_stairs"}) {
		t.Errorf("stone is on %v", got)
	}
	ms, _ := s.Models(p.ID, sword)
	if len(ms) != 1 || !slices.Equal(ms[0].Layers, []string{sword}) {
		t.Errorf("sword: %+v", ms)
	}
	// The pack's own model wins over the game's.
	_ = WriteFile(s.path(p.ID, "pack", "assets/minecraft/models/block/stone.json"), []byte(`{"parent":"block/cube_all","textures":{"all":"block/fire_0"}}`))
	if got := names(stone); !slices.Equal(got, []string{"block/a_stairs"}) {
		t.Errorf("with the pack's model, stone is on %v", got)
	}
}

func TestItemNames(t *testing.T) {
	file := filepath.Join(t.TempDir(), "game.jar")
	writeZip(t, file, map[string]string{
		"assets/minecraft/lang/en_us.json":                `{"item.minecraft.coal":"Coal","block.minecraft.cobblestone":"Cobblestone","item.minecraft.new":"New","item.minecraft.cow_spawn_egg":"Egg","entity.minecraft.cow":"Cow","effect.minecraft.speed":"Speed"}`,
		"assets/minecraft/items/coal.json":                `{}`,
		"assets/minecraft/items/cobblestone.json":         `{}`,
		"assets/minecraft/items/new.json":                 `{}`,
		"assets/minecraft/items/cow_spawn_egg.json":       `{}`,
		"assets/minecraft/textures/item/coal.png":         "x",
		"assets/minecraft/textures/block/cobblestone.png": "x",
	})
	j, err := openJar(file, "26.3")
	if err != nil {
		t.Fatal(err)
	}
	mx := map[string]string{"item.minecraft.coal": "Carbón", "block.minecraft.cobblestone": "Piedra labrada", "entity.minecraft.cow": "Vaca"}
	es := map[string]string{"item.minecraft.coal": "Carbón", "block.minecraft.cobblestone": "Roca", "effect.minecraft.speed": "Velocidad"}
	got := map[string][2]string{}
	for _, i := range j.Items(mx, es) {
		got[i.ID] = [2]string{i.Name, i.Also}
	}
	for id, want := range map[string][2]string{"minecraft:coal": {"Carbón", "Coal"}, "minecraft:cobblestone": {"Piedra labrada", "Roca\nCobblestone"}, "minecraft:new": {"New", ""}} {
		if got[id] != want {
			t.Errorf("%s: %q, want %q", id, got[id], want)
		}
	}
	for _, i := range j.Items() {
		if i.ID == "minecraft:coal" && (i.Name != "Coal" || i.Also != "") {
			t.Errorf("in English: %+v", i)
		}
	}
	if n := j.Names(mx, es); n.Mobs[0].Name != "Vaca" || n.Effects[0].Name != "Velocidad" {
		t.Errorf("mobs and effects: %+v", n)
	}
}

func TestWorldProperties(t *testing.T) {
	for format, want := range map[int]string{1: "1", 4: "1", 5: "creative", 75: "creative"} {
		if got := WorldProperties(&Jar{Format: format})["gamemode"]; got != want {
			t.Errorf("format %d: game mode %q, want %q", format, got, want)
		}
	}
}

func TestParseMappings(t *testing.T) {
	got, err := ParseMappings(strings.NewReader(`# comment -> x
net.minecraft.client.KeyMapping -> a:
    1:1:void reloadResourcePacks() -> z
net.minecraft.client.Minecraft -> enn:
# {"fileName":"Minecraft.java","id":"sourceFile"}
    java.lang.String name -> b
    928:928:java.util.concurrent.CompletableFuture reloadResourcePacks() -> j
    934:965:java.util.concurrent.CompletableFuture reloadResourcePacks(boolean) -> e
    2465:2465:net.minecraft.client.Minecraft getInstance() -> N
net.minecraft.client.Options -> c:
    1:1:net.minecraft.client.Minecraft getInstance() -> q
`))
	if err != nil || got != "enn|N|j" {
		t.Errorf("got %q, %v", got, err)
	}
	if _, err := ParseMappings(strings.NewReader("a.B -> c:\n")); err == nil {
		t.Error("mappings without the class must fail")
	}
}

// A picture's address ends in Changed: painting one must not make the page load the others again.
func TestChangedIsOfEachTexture(t *testing.T) {
	s := newStore(t)
	p, err := s.Create("Ana", "Pack", "", "1.21.11", 1, "")
	if err != nil {
		t.Fatal(err)
	}
	changed := func() map[string]int64 {
		all, err := s.Textures(p.ID)
		if err != nil {
			t.Fatal(err)
		}
		out := map[string]int64{}
		for _, x := range all {
			out[x.Path] = x.Changed
		}
		return out
	}
	for _, path := range []string{stone, sword} {
		if err := s.SaveTexture(p.ID, path, pic(16, color.Black), ""); err != nil {
			t.Fatal(err)
		}
	}
	old := time.Now().Add(-time.Hour)
	if err := os.Chtimes(s.path(p.ID, "pack", stone), old, old); err != nil {
		t.Fatal(err)
	}
	before := changed()
	if before[fire] != 0 || before[sword] == 0 {
		t.Errorf("the game's own has %d, the pack's %d", before[fire], before[sword])
	}
	if err := s.SaveTexture(p.ID, stone, pic(16, color.White), ""); err != nil {
		t.Fatal(err)
	}
	after := changed()
	if after[stone] <= before[stone] || after[sword] != before[sword] || after[fire] != 0 {
		t.Errorf("before %v, after %v", before, after)
	}
}

func TestSlug(t *testing.T) {
	for name, want := range map[string]string{
		"Casa de Mármol": "casa-de-marmol", "Ma\u0301rmol": "marmol", "¡Año Ñandú!": "ano-nandu", "Crème brûlée": "creme-brulee", "石": "", "My Pack 2": "my-pack-2",
	} {
		if got := Slug(name); got != want {
			t.Errorf("Slug(%q) = %q, want %q", name, got, want)
		}
	}
}
