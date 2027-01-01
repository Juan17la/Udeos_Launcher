package install

import (
	"crypto/sha1"
	"encoding/hex"
	"fmt"
	"os"
	"path/filepath"
	"testing"

	"udeos/launcher/internal/download"
	"udeos/launcher/internal/paths"
)

// With its files there already, nothing is downloaded: the same as the second time, without a connection.
func TestWords(t *testing.T) {
	i := New(paths.FromRoot(t.TempDir()), func(download.Progress) {})
	sum := func(raw string) string { h := sha1.Sum([]byte(raw)); return hex.EncodeToString(h[:]) }
	write := func(file, raw string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, []byte(raw), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	words := `{"item.minecraft.diamond":"Diamante"}`
	index := fmt.Sprintf(`{"objects":{"minecraft/lang/es_mx.json":{"hash":"%s","size":%d}}}`, sum(words), len(words))
	write(i.objectPath(sum(words)), words)
	write(filepath.Join(i.Dirs.Assets, "indexes", "33.json"), index)
	write(i.Dirs.VersionJSON("26.3"), fmt.Sprintf(`{"id":"26.3","assetIndex":{"id":"33","sha1":"%s","size":%d,"url":"http://127.0.0.1:1/index"}}`, sum(index), len(index)))
	got, err := i.Words(t.Context(), "26.3", "es_mx")
	if err != nil || got["item.minecraft.diamond"] != "Diamante" {
		t.Errorf("%v, %v", got, err)
	}
	if _, err := i.Words(t.Context(), "26.3", "xx_xx"); err == nil {
		t.Error("a language the game does not have")
	}
}
