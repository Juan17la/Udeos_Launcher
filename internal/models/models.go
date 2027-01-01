// Package models stores the 3D models being made in Develop, each in one file,
// and writes them as the game's own files.
package models

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image/png"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"udeos/launcher/internal/content"
	"udeos/launcher/internal/library"
	"udeos/launcher/internal/texpack"
)

// Version is the Minecraft version models are made for: its limits, and the game models and textures they can use.
const Version = "26.3"

const (
	maxTexture = 4096
	maxFile    = 256 << 20
)

// Model is a model being made, in <id>/model.json. Shape and texture belong
// together (a side's place on the texture is in the shape), so they are one
// file: a crash never leaves one without the other.
type Model struct {
	library.Meta
	Work
}

// Work is what the editor saves.
type Work struct {
	Shape  json.RawMessage `json:"shape"`  // the editor's own (frontend/src/utils/model.ts)
	PNG    string          `json:"png"`    // its texture, base64
	Layers string          `json:"layers"` // the texture's layers, "" when flat
	Baked  Baked           `json:"baked"`
}

// Baked is the shape as the game takes it, worked out by the editor on every
// save: one part per space of a large block.
type Baked struct {
	Kind  string `json:"kind"` // block | item | mob
	Parts []Part `json:"parts"`
	// Textures are the model's texture variables: "" is its own picture, the rest are the game's, by path.
	Textures map[string]string `json:"textures"`
	// Mob is a mob's shape, which has no parts.
	Mob *Mob `json:"mob,omitempty"`
}

// Part is one space of a model: its place, its boxes and what of it is solid (from and to).
type Part struct {
	At       [3]int       `json:"at"`
	Elements []Element    `json:"elements"`
	Solid    [][6]float64 `json:"solid"`
}

// Element is one box in the game's format, relative to its space.
type Element struct {
	From     [3]float64      `json:"from"`
	To       [3]float64      `json:"to"`
	Rotation json.RawMessage `json:"rotation,omitempty"`
	Faces    map[string]Face `json:"faces"`
}

// Face is one side of an Element.
type Face struct {
	UV       [4]float64 `json:"uv"`
	Texture  string     `json:"texture"`
	Rotation int        `json:"rotation,omitempty"`
	Tint     *int       `json:"tintindex,omitempty"`
	Cull     string     `json:"cullface,omitempty"`
}

// Store owns the models folder.
type Store struct {
	library.Store[Model, *Model]
}

// ErrNotFound is returned for unknown ids.
var ErrNotFound = library.ErrNotFound

// Open returns the store of a folder, which need not exist yet.
func Open(dir string) (*Store, error) {
	return &Store{library.Store[Model, *Model]{Dir: dir, File: "model.json", Check: func(m *Model) error { return m.Work.Check() }, Light: func(m *Model) { m.Layers = "" }}}, nil
}

// Create adds a model.
func (s *Store) Create(owner, name string, w Work) (Model, error) {
	return s.Store.Create(owner, name, Model{Work: w})
}

// Save replaces what the editor saved.
func (s *Store) Save(id string, w Work) error {
	return s.Update(id, func(m *Model) { m.Work = w })
}

// Check refuses what the game or the launcher could not use.
func (w Work) Check() error {
	switch w.Baked.Kind {
	case "block", "item":
	case "mob":
		if err := w.Baked.Mob.check(); err != nil {
			return err
		}
	default:
		return errors.New("a model is a block, an item or a mob")
	}
	if len(w.Shape)+len(w.Layers) > maxFile {
		return errors.New("this texture has too many large layers: merge some")
	}
	raw, err := base64.StdEncoding.DecodeString(w.PNG)
	if err != nil {
		return errors.New("a texture must be a PNG image")
	}
	c, err := png.DecodeConfig(bytes.NewReader(raw))
	if err != nil || c.Width > maxTexture || c.Height > maxTexture {
		return fmt.Errorf("a texture must be a PNG up to %d pixels wide", maxTexture)
	}
	for _, p := range w.Baked.Textures {
		if p != "" && !texpack.ValidTexture(p) {
			return errors.New("not a texture: " + p)
		}
	}
	return nil
}

// Files are the model as the game's own: a .json per space that has something
// in it, and the picture. ns is the namespace they go in, name what they are
// called there. Paths start at the pack's or mod's root.
func (m Model) Files(ns, name string) (map[string][]byte, error) {
	kind := m.Baked.Kind
	// A model takes all its pictures from one of the game's two sheets, by folder: blocks only
	// from block/, items from either. An item with a block texture has its own picture there too.
	folder := kind
	for _, path := range m.Baked.Textures {
		if strings.Contains(path, "/textures/block/") {
			folder = "block"
		}
	}
	files, textures := map[string][]byte{}, map[string]string{}
	for key, path := range m.Baked.Textures {
		if path != "" {
			from, ref, _ := strings.Cut(strings.TrimPrefix(path, "assets/"), "/textures/")
			textures[key] = from + ":" + strings.TrimSuffix(ref, ".png")
			continue
		}
		raw, err := base64.StdEncoding.DecodeString(m.PNG)
		if err != nil {
			return nil, err
		}
		textures[key] = ns + ":" + folder + "/" + name
		files["assets/"+ns+"/textures/"+folder+"/"+name+".png"] = raw
	}
	// What flies off when the block breaks: its own picture, else the first of the game's.
	for _, key := range slices.Sorted(maps.Keys(textures)) {
		if textures["particle"] == "" || m.Baked.Textures[key] == "" {
			textures["particle"] = textures[key]
		}
	}
	for _, p := range m.Baked.Parts {
		file := name
		if p.At != [3]int{} {
			file = fmt.Sprintf("%s_%d_%d_%d", name, p.At[0], p.At[1], p.At[2])
		}
		elements := p.Elements
		if elements == nil {
			elements = []Element{}
		}
		raw, err := json.MarshalIndent(map[string]any{"parent": "minecraft:block/block", "textures": textures, "elements": elements}, "", "  ")
		if err != nil {
			return nil, err
		}
		files["assets/"+ns+"/models/"+kind+"/"+file+".json"] = raw
	}
	return files, nil
}

// Export writes the model's files into a .zip in dir, never over an existing file, and returns its path.
func (s *Store) Export(id, dir string) (string, error) {
	m, err := s.Get(id)
	if err != nil {
		return "", err
	}
	name := strings.ReplaceAll(texpack.Slug(m.Name), "-", "_")
	if name == "" {
		name = "model"
	}
	files, err := map[string][]byte(nil), error(nil)
	if m.Baked.Kind == "mob" {
		files, err = m.mobFiles(name)
	} else {
		files, err = m.Files("custom", name)
	}
	if err != nil {
		return "", err
	}
	tmp, err := os.MkdirTemp("", "udeos-model-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(tmp)
	for rel, raw := range files {
		if err := texpack.WriteFile(filepath.Join(tmp, filepath.FromSlash(rel)), raw); err != nil {
			return "", err
		}
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	dst := texpack.FreeFile(dir, m.Name+".zip", m.ID)
	if err := content.ZipDir(tmp, dst); err != nil {
		_ = os.Remove(dst)
		return "", err
	}
	return dst, nil
}

// File is a model file from the player's device, and the pictures found with it, base64 by path.
type File struct {
	Name     string            `json:"name"`
	Model    texpack.Model     `json:"model"`
	Pictures map[string]string `json:"pictures"`
}

// maxPicture is more than any texture the editor can hold takes.
const maxPicture = 32 << 20

// ReadFile reads a Minecraft .json model. Its pictures are looked for where a
// pack has them, then beside the file; the ones the game has stay references.
func ReadFile(path string, jar *texpack.Jar) (File, error) {
	st, err := os.Stat(path)
	if err != nil {
		return File{}, err
	}
	if !strings.EqualFold(filepath.Ext(path), ".json") || st.Size() > 8<<20 {
		return File{}, errors.New("choose a Minecraft model (.json)")
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return File{}, err
	}
	m, err := jar.ReadShape(raw)
	if err != nil {
		return File{}, err
	}
	out := File{Name: strings.TrimSuffix(filepath.Base(path), filepath.Ext(path)), Model: m, Pictures: map[string]string{}}
	root := ""
	if i := strings.LastIndex(filepath.ToSlash(path), "/assets/"); i >= 0 {
		root = path[:i]
	}
	for _, e := range m.Elements {
		for _, f := range e.Faces {
			if _, done := out.Pictures[f.Texture]; done || !texpack.ValidTexture(f.Texture) {
				continue
			}
			beside := filepath.Join(filepath.Dir(path), filepath.Base(filepath.FromSlash(f.Texture)))
			places := []string{beside}
			if root != "" {
				places = []string{filepath.Join(root, filepath.FromSlash(f.Texture)), beside}
			}
			for _, p := range places {
				st, err := os.Stat(p)
				if err != nil || st.Size() > maxPicture {
					continue
				}
				if raw, err := os.ReadFile(p); err == nil {
					if _, err := png.DecodeConfig(bytes.NewReader(raw)); err == nil {
						out.Pictures[f.Texture] = base64.StdEncoding.EncodeToString(raw)
						break
					}
				}
			}
		}
	}
	return out, nil
}
