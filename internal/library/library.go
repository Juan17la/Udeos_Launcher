// Package library stores the things a player makes in Develop and picks by
// name elsewhere (3D models, GUIs): each in one file of its own folder.
package library

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"udeos/launcher/internal/texpack"
)

// Meta is what every one of them has.
type Meta struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
	// Owner is the launcher profile it belongs to, like instances.
	Owner string `json:"owner"`
}

// About gives access to the Meta of whatever embeds it.
func (m *Meta) About() *Meta { return m }

// Thing is a pointer to a type that embeds Meta.
type Thing[T any] interface {
	*T
	About() *Meta
}

// ErrNotFound is returned for unknown ids.
var ErrNotFound = errors.New("not found")

const maxName = 48

// Store owns a folder with one <id>/<File> per thing.
type Store[T any, P Thing[T]] struct {
	Dir  string
	File string
	// Check refuses what could not be used.
	Check func(*T) error
	// Light leaves out what a list does not show.
	Light func(*T)
	mu    sync.Mutex
}

func (s *Store[T, P]) file(id string) string { return filepath.Join(s.Dir, id, s.File) }

func (s *Store[T, P]) read(id string) (T, error) {
	var t T
	if id == "" || id != filepath.Base(id) || id == ".." {
		return t, ErrNotFound
	}
	raw, err := os.ReadFile(s.file(id))
	if errors.Is(err, fs.ErrNotExist) {
		return t, ErrNotFound
	}
	if err != nil {
		return t, err
	}
	if err := json.Unmarshal(raw, &t); err != nil || P(&t).About().ID != id {
		return t, errors.New("this file is damaged: " + s.file(id))
	}
	return t, nil
}

func (s *Store[T, P]) write(t T) error {
	raw, err := json.Marshal(t)
	if err != nil {
		return err
	}
	return texpack.WriteFile(s.file(P(&t).About().ID), raw)
}

// all reads every one. shortcut: a list reads every file each time it opens; keep an index if somebody makes hundreds.
func (s *Store[T, P]) all() []T {
	entries, _ := os.ReadDir(s.Dir)
	var out []T
	for _, e := range entries {
		if t, err := s.read(e.Name()); err == nil {
			out = append(out, t)
		}
	}
	return out
}

// List returns owner's, the last changed first.
func (s *Store[T, P]) List(owner string) []T {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []T{}
	for _, t := range s.all() {
		if P(&t).About().Owner == owner {
			s.Light(&t)
			out = append(out, t)
		}
	}
	slices.SortFunc(out, func(a, b T) int { return P(&b).About().UpdatedAt.Compare(P(&a).About().UpdatedAt) })
	return out
}

// Adopt gives owner those of removed profiles.
func (s *Store[T, P]) Adopt(owner string, from ...string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, t := range s.all() {
		if m := P(&t).About(); m.Owner != owner && slices.Contains(from, m.Owner) {
			m.Owner = owner
			if err := s.write(t); err != nil {
				return err
			}
		}
	}
	return nil
}

// Get returns one with everything in it.
func (s *Store[T, P]) Get(id string) (T, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.read(id)
}

func checkName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" || len([]rune(name)) > maxName {
		return "", fmt.Errorf("the name must be 1-%d characters", maxName)
	}
	return name, nil
}

// Create adds t under a new id.
func (s *Store[T, P]) Create(owner, name string, t T) (T, error) {
	name, err := checkName(name)
	if err == nil {
		err = s.Check(&t)
	}
	if err != nil {
		return t, err
	}
	now := time.Now()
	*P(&t).About() = Meta{ID: texpack.NewID(name), Name: name, CreatedAt: now, UpdatedAt: now, Owner: owner}
	s.mu.Lock()
	defer s.mu.Unlock()
	return t, s.write(t)
}

// Update applies fn to one, checks it and saves it.
func (s *Store[T, P]) Update(id string, fn func(*T)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	t, err := s.read(id)
	if err != nil {
		return err
	}
	meta := *P(&t).About()
	fn(&t)
	meta.Name, meta.UpdatedAt = P(&t).About().Name, time.Now()
	*P(&t).About() = meta // nothing else of it is fn's to change
	if err := s.Check(&t); err != nil {
		return err
	}
	return s.write(t)
}

// Rename changes what one is called.
func (s *Store[T, P]) Rename(id, name string) error {
	name, err := checkName(name)
	if err != nil {
		return err
	}
	return s.Update(id, func(t *T) { P(t).About().Name = name })
}

// Delete removes one.
func (s *Store[T, P]) Delete(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := s.read(id); err != nil {
		return err
	}
	return os.RemoveAll(filepath.Join(s.Dir, id))
}
