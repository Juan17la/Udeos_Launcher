package texpack

import (
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Why a version was saved.
const (
	KindUpdate  = "update"  // Play or Update in game
	KindExport  = "export"  // downloaded
	KindManual  = "manual"  // the player saved it, usually with a name
	KindRestore = "restore" // what was there before going back to an older one
)

// PackVersion is a saved state of the pack. Files maps "pack/…" and "layers/…" to objects/<sha1>.
type PackVersion struct {
	ID        int               `json:"id"`
	Label     string            `json:"label"`
	Kind      string            `json:"kind"`
	CreatedAt time.Time         `json:"createdAt"`
	Files     map[string]string `json:"files,omitempty"`
}

// VersionInfo is a version for the list: how many textures it has and which ones changed since the one before.
type VersionInfo struct {
	PackVersion
	Textures int      `json:"textures"`
	Changed  []string `json:"changed"`
	Current  bool     `json:"current"` // the pack is exactly this now
}

func (s *Store) loadVersions(id string) []PackVersion {
	out := []PackVersion{}
	for rel, file := range walk(s.path(id, "versions")) {
		var v PackVersion
		raw, err := os.ReadFile(file)
		if err == nil && json.Unmarshal(raw, &v) == nil && rel == strconv.Itoa(v.ID)+".json" {
			out = append(out, v)
		}
	}
	slices.SortFunc(out, func(a, b PackVersion) int { return a.ID - b.ID })
	return out
}

// state is every file of the pack now, by sha1, and where each is.
func (s *Store) state(id string) (sums, files map[string]string, err error) {
	sums, files = map[string]string{}, map[string]string{}
	for _, sub := range []string{"pack", "layers"} {
		for rel, file := range walk(s.path(id, sub)) {
			raw, err := os.ReadFile(file)
			if err != nil {
				return nil, nil, err
			}
			sum := sha1.Sum(raw)
			sums[sub+"/"+rel], files[sub+"/"+rel] = hex.EncodeToString(sum[:]), file
		}
	}
	return sums, files, nil
}

// SaveVersion keeps the pack as it is now. When nothing changed since the
// last version none is added; a label the player gave then names that one.
func (s *Store) SaveVersion(id, label, kind string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := s.find(id); err != nil {
		return err
	}
	return s.saveVersionLocked(id, label, kind)
}

func (s *Store) saveVersionLocked(id, label, kind string) error {
	sums, files, err := s.state(id)
	if err != nil {
		return err
	}
	v := PackVersion{ID: 1, CreatedAt: time.Now(), Files: sums}
	if all := s.loadVersions(id); len(all) > 0 {
		last := all[len(all)-1]
		if maps.Equal(last.Files, sums) {
			if label == "" {
				return nil
			}
			v = last
		} else {
			v.ID = last.ID + 1
		}
	} else if len(sums) == 0 {
		return nil // an empty pack is nothing to go back to
	}
	v.Label, v.Kind = strings.TrimSpace(label), kind
	for rel, sum := range sums {
		dst := s.path(id, "objects", sum)
		if _, err := os.Stat(dst); err == nil {
			continue
		}
		raw, err := os.ReadFile(files[rel])
		if err != nil {
			return err
		}
		if err := WriteFile(dst, raw); err != nil {
			return err
		}
	}
	raw, err := json.Marshal(v)
	if err != nil {
		return err
	}
	return WriteFile(s.path(id, "versions", strconv.Itoa(v.ID)+".json"), raw)
}

// Versions lists the saved versions, newest first.
func (s *Store) Versions(id string) ([]VersionInfo, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := s.find(id); err != nil {
		return nil, err
	}
	now, _, err := s.state(id)
	if err != nil {
		return nil, err
	}
	out := []VersionInfo{}
	prev := map[string]string{}
	for _, v := range s.loadVersions(id) {
		info := VersionInfo{PackVersion: v, Changed: []string{}, Current: maps.Equal(v.Files, now)}
		for rel, sum := range v.Files {
			if p, ok := strings.CutPrefix(rel, "pack/"); ok && ValidTexture(p) {
				info.Textures++
				if prev[rel] != sum {
					info.Changed = append(info.Changed, p)
				}
			}
		}
		slices.Sort(info.Changed)
		prev, info.Files = v.Files, nil
		out = append(out, info)
	}
	slices.Reverse(out)
	return out, nil
}

// VersionTexture is a picture as a saved version had it.
func (s *Store) VersionTexture(id string, version int, path string) ([]byte, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := s.find(id); err != nil {
		return nil, err
	}
	for _, v := range s.loadVersions(id) {
		if sum := v.Files["pack/"+path]; v.ID == version && sum != "" {
			return os.ReadFile(s.path(id, "objects", filepath.Base(sum)))
		}
	}
	return nil, fs.ErrNotExist
}

// RestoreVersion puts the pack back as a version had it. What is there now is saved as a version first.
func (s *Store) RestoreVersion(id string, version int) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, err := s.find(id)
	if err != nil {
		return err
	}
	all := s.loadVersions(id)
	i := slices.IndexFunc(all, func(v PackVersion) bool { return v.ID == version })
	if i < 0 {
		return errors.New("version not found")
	}
	want := map[string]map[string]string{"pack": {}, "layers": {}}
	for rel, sum := range all[i].Files {
		sub, name, _ := strings.Cut(rel, "/")
		if want[sub] == nil || !filepath.IsLocal(filepath.FromSlash(name)) {
			continue
		}
		src := s.path(id, "objects", filepath.Base(sum))
		if _, err := os.Stat(src); err != nil {
			return errors.New("this version is damaged: some of its files are gone")
		}
		want[sub][name] = src
	}
	if err := s.saveVersionLocked(id, "", KindRestore); err != nil {
		return err
	}
	for sub, files := range want {
		if err := mirror(s.path(id, sub), files); err != nil {
			return err
		}
	}
	p.UpdatedAt = time.Now()
	return s.saveLocked(p)
}
