package core

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"udeos/launcher/internal/modmaker"
)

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
