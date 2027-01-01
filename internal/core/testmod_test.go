package core

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"udeos/launcher/internal/modmaker"
	"udeos/launcher/internal/modsearch"
	"udeos/launcher/internal/paths"
)

// fakeModrinth has one project, Fabric API, at url; none when it is "", like without a connection.
type fakeModrinth struct {
	modsearch.Provider
	url string
}

func (f fakeModrinth) Name() string { return "Modrinth" }
func (f fakeModrinth) Projects(context.Context, []string) ([]modsearch.ProjectInfo, error) {
	if f.url == "" {
		return nil, errors.New("no such host")
	}
	return []modsearch.ProjectInfo{{ID: fabricAPI, Title: "Fabric API", ProjectType: modsearch.TypeMod}}, nil
}
func (f fakeModrinth) Versions(context.Context, string, string, string) ([]modsearch.Version, error) {
	return []modsearch.Version{{ID: "v", ProjectID: fabricAPI, GameVersions: []string{modmaker.Minecraft}, Loaders: []string{"fabric"}, Type: "release", Files: []modsearch.File{{Filename: "fabric-api.jar", URL: f.url, Primary: true}}}}, nil
}

// A mod made here does not start without Fabric API, nor with two of them.
func TestAddFabricAPI(t *testing.T) {
	var jar bytes.Buffer
	z := zip.NewWriter(&jar)
	w, _ := z.Create("fabric.mod.json")
	_, _ = w.Write([]byte(`{"id":"fabric-api"}`))
	z.Close()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write(jar.Bytes()) }))
	defer srv.Close()
	l, err := New(paths.FromRoot(t.TempDir()), "test", nil, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	mods := func(name string) (id, dir string) {
		inst, err := l.Instances.Create(name, modmaker.Minecraft, "Fabric", "0.20.1", "grass")
		if err != nil {
			t.Fatal(err)
		}
		return inst.ID, filepath.Join(l.Dirs.GameDir(inst.ID), "mods")
	}
	add := func(id string) error {
		inst, err := l.Instances.Get(id)
		if err != nil {
			t.Fatal(err)
		}
		return l.AddFabricAPI(context.Background(), inst)
	}
	count := func(dir string) int { all, _ := os.ReadDir(dir); return len(all) }

	l.Content.Provider = fakeModrinth{}
	id, dir := mods("Mine")
	if err := add(id); err == nil || count(dir) != 0 {
		t.Errorf("no connection: %v, %d files", err, count(dir))
	}
	l.Content.Provider = fakeModrinth{url: srv.URL + "/fabric-api.jar"}
	for range 2 { // the second time it is there
		if err := add(id); err != nil || count(dir) != 1 {
			t.Errorf("%v, %d files", err, count(dir))
		}
	}
	// Put there by the player: known by what is inside, whatever its name.
	id, dir = mods("By hand")
	if err := errors.Join(os.MkdirAll(dir, 0o755), os.WriteFile(filepath.Join(dir, "api (1).jar"), jar.Bytes(), 0o644)); err != nil {
		t.Fatal(err)
	}
	if err := add(id); err != nil || count(dir) != 1 {
		t.Errorf("by hand: %v, %d files", err, count(dir))
	}
}

func TestGiveItems(t *testing.T) {
	give := func(all ...modmaker.Element) string {
		dir := t.TempDir()
		if err := giveItems(dir, "ruby", all, 1); err != nil {
			t.Fatal(err)
		}
		raw, err := os.ReadFile(filepath.Join(dir, "data", "udeos", "function", "give.mcfunction"))
		if err != nil {
			t.Fatal(err)
		}
		return string(raw)
	}
	crate, recipe, golem := modmaker.Element{ID: "crate", Kind: "block"}, modmaker.Element{ID: "r", Kind: "recipe"}, modmaker.Element{ID: "golem", Kind: "mob"}
	// Hostile mobs vanish in a peaceful world, so one with mobs is not.
	if got := give(crate, recipe, golem); !strings.Contains(got, "hotbar.0 with ruby:crate\n") || !strings.Contains(got, "hotbar.1 with ruby:golem_spawn_egg\n") || !strings.HasPrefix(got, "difficulty easy\ntag @s add ") {
		t.Error(got)
	}
	if got := give(crate); strings.Contains(got, "difficulty") {
		t.Error(got)
	}
}
