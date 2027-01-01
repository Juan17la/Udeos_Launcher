package models

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/png"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"udeos/launcher/internal/texpack"
)

func pic(size int) string {
	var b bytes.Buffer
	_ = png.Encode(&b, image.NewRGBA(image.Rect(0, 0, size, size)))
	return base64.StdEncoding.EncodeToString(b.Bytes())
}

func work() Work {
	e := Element{To: [3]float64{16, 16, 16}, Faces: map[string]Face{"up": {UV: [4]float64{0, 0, 16, 16}, Texture: "#own", Cull: "up"}, "down": {Texture: "#game1"}}}
	return Work{Shape: json.RawMessage(`{"cubes":[]}`), PNG: pic(16), Layers: "L", Baked: Baked{Kind: "block",
		Parts:    []Part{{Elements: []Element{e}, Solid: [][6]float64{{0, 0, 0, 16, 16, 16}}}, {At: [3]int{1, 0, 0}}},
		Textures: map[string]string{"own": "", "game1": "assets/minecraft/textures/block/stone.png"}}}
}

func TestStore(t *testing.T) {
	s, _ := Open(filepath.Join(t.TempDir(), "models"))
	if got := s.List("Ana"); len(got) != 0 {
		t.Fatalf("empty store: %v", got)
	}
	m, err := s.Create("Ana", " Ruby Crate ", work())
	if err != nil || m.Name != "Ruby Crate" {
		t.Fatalf("create: %+v, %v", m, err)
	}
	w := work()
	w.Shape = json.RawMessage(`{"cubes":[1]}`)
	if err := s.Save(m.ID, w); err != nil {
		t.Fatal(err)
	}
	if got, err := s.Get(m.ID); err != nil || string(got.Shape) != `{"cubes":[1]}` || got.Layers != "L" || got.Name != "Ruby Crate" {
		t.Fatalf("get: %+v, %v", got, err)
	}
	if err := s.Adopt("Bo", "Ana"); err != nil {
		t.Fatal(err)
	}
	if l := s.List("Bo"); len(s.List("Ana")) != 0 || len(l) != 1 || l[0].Layers != "" {
		t.Fatalf("adopt: %+v", l)
	}

	bad := work()
	bad.PNG = pic(16)[:20]
	path := work()
	path.Baked.Textures["x"] = "assets/../../secret.png"
	for name, w := range map[string]Work{"broken picture": bad, "path outside": path, "no kind": {PNG: pic(16)}, "too large": {PNG: pic(4097), Baked: Baked{Kind: "block"}}} {
		if s.Save(m.ID, w) == nil {
			t.Errorf("%s was saved", name)
		}
	}
	for _, id := range []string{"", ".", "..", "../models", "nope"} {
		if _, err := s.Get(id); err == nil {
			t.Errorf("found %q", id)
		}
		if s.Delete(id) == nil {
			t.Errorf("deleted %q", id)
		}
	}
	if err := s.Delete(m.ID); err != nil || len(s.List("Bo")) != 0 {
		t.Fatal("delete", err)
	}
}

func TestExportAndReadBack(t *testing.T) {
	dir := t.TempDir()
	s, _ := Open(filepath.Join(dir, "models"))
	m, err := s.Create("Ana", "Ruby Crate!", work())
	if err != nil {
		t.Fatal(err)
	}
	first, err := s.Export(m.ID, dir)
	if err != nil {
		t.Fatal(err)
	}
	if second, err := s.Export(m.ID, dir); err != nil || second == first {
		t.Fatalf("a second export went over the first: %s, %v", second, err)
	}
	r, err := zip.OpenReader(first)
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	out := filepath.Join(dir, "out")
	for _, f := range r.File {
		if f.FileInfo().IsDir() {
			continue
		}
		in, _ := f.Open()
		raw, _ := io.ReadAll(in)
		if err := texpack.WriteFile(filepath.Join(out, f.Name), raw); err != nil {
			t.Fatal(err)
		}
	}
	file := filepath.Join(out, "assets/custom/models/block/ruby_crate.json")
	raw, err := os.ReadFile(file)
	if err != nil || !strings.Contains(string(raw), `"minecraft:block/stone"`) || !strings.Contains(string(raw), `"particle": "custom:block/ruby_crate"`) {
		t.Fatalf("%s, %v", raw, err)
	}
	if _, err := os.Stat(filepath.Join(out, "assets/custom/models/block/ruby_crate_1_0_0.json")); err != nil {
		t.Fatal(err)
	}

	// The game's jar here has no models: what the file says is all there is.
	jar := filepath.Join(dir, "x.jar")
	f, _ := os.Create(jar)
	zw := zip.NewWriter(f)
	_ = zw.Close()
	_ = f.Close()
	packs, _ := texpack.Open(filepath.Join(dir, "packs"), func(string) string { return jar })
	j, err := packs.Jar(Version)
	if err != nil {
		t.Fatal(err)
	}
	got, err := ReadFile(file, j)
	if err != nil || len(got.Model.Elements) != 1 || len(got.Pictures) != 1 || got.Pictures["assets/custom/textures/block/ruby_crate.png"] == "" {
		t.Fatalf("read back: %+v, %v", got, err)
	}
	if _, err := ReadFile(first, j); err == nil {
		t.Error("a zip was read as a model")
	}
}

func TestExportMob(t *testing.T) {
	s, _ := Open(filepath.Join(t.TempDir(), "models"))
	w := Work{Shape: json.RawMessage(`{}`), PNG: pic(16), Baked: Baked{Kind: "mob", Mob: &Mob{Sheet: 16, Bones: []Bone{{Name: "head", Boxes: []Box{{Size: [3]float64{8, 8, 8}, Sides: []string{"up", "north"}}}}},
		Animations: []Animation{{Name: "walk", Seconds: 1, Loop: true, Bones: map[string]map[string][]Key{"head": {"turn": {{T: 0.5, V: [3]float64{10, 0, 0}}}}}}}}}}
	m, err := s.Create("Ana", "1 Ruby Golem", w)
	if err != nil {
		t.Fatal(err)
	}
	path, err := s.Export(m.ID, t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	z, err := zip.OpenReader(path)
	if err != nil {
		t.Fatal(err)
	}
	defer z.Close()
	got := map[string]string{}
	for _, f := range z.File {
		r, _ := f.Open()
		raw, _ := io.ReadAll(r)
		got[f.Name] = string(raw)
	}
	java := got["Mob1RubyGolemModel.java"]
	if len(got) != 2 || got["1_ruby_golem.png"] == "" || !strings.Contains(java, "public final class Mob1RubyGolemModel {") || !strings.Contains(java, "EnumSet.of(Direction.UP, Direction.NORTH)") || !strings.Contains(java, "KeyframeAnimations.degreeVec(10F, 0F, 0F)") {
		t.Errorf("%v", got)
	}
}
