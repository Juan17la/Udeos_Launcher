package content

import (
	"archive/zip"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func TestAddOwnMod(t *testing.T) {
	dir, out := t.TempDir(), t.TempDir()
	jar := func(folder, name, id string) string {
		t.Helper()
		file := filepath.Join(folder, name)
		_ = os.MkdirAll(folder, 0o755)
		f, err := os.Create(file)
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		z := zip.NewWriter(f)
		w, _ := z.Create("fabric.mod.json")
		_, _ = w.Write([]byte(`{"schemaVersion": 1, "id": "` + id + `"}`))
		if err := z.Close(); err != nil {
			t.Fatal(err)
		}
		return file
	}
	mods := filepath.Join(dir, "mods")
	jar(mods, "ruby-1.0.0.jar", "ruby")
	jar(mods, "ruby by hand.jar", "ruby")
	jar(mods, "other.jar", "ruby_extras")
	if _, err := AddOwnMod(dir, jar(out, "ruby-1.0.1.jar", "ruby"), "Fabric"); err != nil {
		t.Fatal(err)
	}
	names := func() (n []string) {
		files, _ := ListFiles(dir, "mods", ".jar")
		for _, f := range files {
			n = append(n, f.Name)
		}
		slices.Sort(n)
		return n
	}
	if got := names(); !slices.Equal(got, []string{"other.jar", "ruby-1.0.1.jar"}) {
		t.Errorf("after the new version: %v", got)
	}
	// The same file again stays.
	if _, err := AddOwnMod(dir, filepath.Join(out, "ruby-1.0.1.jar"), "Fabric"); err != nil {
		t.Fatal(err)
	}
	if got := names(); !slices.Equal(got, []string{"other.jar", "ruby-1.0.1.jar"}) {
		t.Errorf("after the same version: %v", got)
	}
	// One that cannot be added takes nothing away.
	_ = os.WriteFile(filepath.Join(out, "bad.jar"), []byte("x"), 0o644)
	if _, err := AddOwnMod(dir, filepath.Join(out, "bad.jar"), "Fabric"); err == nil || len(names()) != 2 {
		t.Errorf("a broken file: %v, %v", err, names())
	}
}
