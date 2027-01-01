package texpack

import (
	"cmp"
	"encoding/json"
	"errors"
	"maps"
	"os"
	"path"
	"slices"
	"strings"
)

// model is a Minecraft model file: what it adds to its parent.
type model struct {
	Parent   string                     `json:"parent"`
	Textures map[string]json.RawMessage `json:"textures"` // "block/stone", "#side" or, since 26.x, {"sprite": "block/glass"}
	Elements []Element                  `json:"elements"`
}

// Element is one box of a model, in sixteenths of a block.
type Element struct {
	From     [3]float64      `json:"from"`
	To       [3]float64      `json:"to"`
	Rotation json.RawMessage `json:"rotation,omitempty"` // passed through: {origin, axis, angle, rescale} or {origin, x, y, z}
	Faces    map[string]Face `json:"faces"`
}

// Face is one side of an Element. Texture is resolved to a path inside the pack.
type Face struct {
	UV       []float64 `json:"uv,omitempty"`
	Texture  string    `json:"texture"`
	Rotation int       `json:"rotation,omitempty"`
	Tint     *int      `json:"tintindex,omitempty"` // coloured by the game (grass, leaves, water)
}

// Model is a block or item the texture appears on, ready to draw. An item
// drawn flat (a sword) has Layers, one picture over the other, instead of Elements.
type Model struct {
	Name     string    `json:"name"` // "block/oak_stairs"
	Elements []Element `json:"elements"`
	Layers   []string  `json:"layers"`
}

const modelDir = "assets/minecraft/models/"

func (j *Jar) listModels() map[string]model {
	out := map[string]model{}
	for name := range j.files {
		if key, ok := modelKey(name); ok {
			raw, _ := j.Read(name)
			var m model
			if json.Unmarshal(raw, &m) == nil {
				out[key] = m
			}
		}
	}
	return out
}

// modelKey turns a file name into the name models use ("block/stone").
func modelKey(file string) (string, bool) {
	rest, ok := strings.CutPrefix(file, modelDir)
	if !ok || !strings.HasSuffix(rest, ".json") || !(strings.HasPrefix(rest, "block/") || strings.HasPrefix(rest, "item/")) {
		return "", false
	}
	return strings.TrimSuffix(rest, ".json"), true
}

// refName reads a texture reference in either shape, without its namespace.
func refName(raw json.RawMessage) string {
	var s string
	if json.Unmarshal(raw, &s) != nil {
		var o struct {
			Sprite string `json:"sprite"`
		}
		_ = json.Unmarshal(raw, &o)
		s = o.Sprite
	}
	return strings.TrimPrefix(s, "minecraft:")
}

func texturePath(ref string) string {
	ns, name, ok := strings.Cut(ref, ":")
	if !ok {
		ns, name = "minecraft", ref
	}
	return "assets/" + ns + "/textures/" + name + ".png"
}

// resolve merges a model with its parents; ok is false for templates (a
// texture left open) and for shapes the game builds in code.
func resolve(all map[string]model, name string) (Model, bool) {
	out := Model{Name: name, Elements: []Element{}, Layers: []string{}}
	textures := map[string]string{}
	var elements []Element
	generated := false
	for depth, at := 0, name; at != "" && depth < 16; depth++ {
		if at == "builtin/generated" || at == "item/generated" {
			generated = true
		}
		m, ok := all[at]
		if !ok {
			break
		}
		for k, v := range m.Textures {
			if _, set := textures[k]; !set {
				textures[k] = refName(v)
			}
		}
		if elements == nil && m.Elements != nil {
			elements = m.Elements
		}
		at = strings.TrimPrefix(m.Parent, "minecraft:")
	}
	follow := func(ref string) string {
		for i := 0; i < 8 && strings.HasPrefix(ref, "#"); i++ {
			ref = textures[ref[1:]]
		}
		if ref == "" || strings.HasPrefix(ref, "#") {
			return ""
		}
		return texturePath(ref)
	}
	for _, e := range elements {
		faces := map[string]Face{}
		for side, f := range e.Faces {
			// 1.8 models may leave the # out.
			if !strings.HasPrefix(f.Texture, "#") {
				f.Texture = "#" + f.Texture
			}
			if f.Texture = follow(f.Texture); f.Texture == "" {
				return out, false
			}
			faces[side] = f
		}
		e.Faces = faces
		out.Elements = append(out.Elements, e)
	}
	if elements == nil && generated {
		for _, k := range []string{"layer0", "layer1", "layer2", "layer3", "layer4"} {
			if p := follow("#" + k); p != "" {
				out.Layers = append(out.Layers, p)
			}
		}
	}
	return out, len(out.Elements)+len(out.Layers) > 0
}

// Shapes lists the blocks and items made of boxes, by the names models use. The
// ones the game builds in code (chests, beds) and flat items have no boxes to start from.
func (j *Jar) Shapes() []string {
	all, out := j.models(), []string{}
	for name := range all {
		if m, ok := resolve(all, name); ok && len(m.Elements) > 0 {
			out = append(out, name)
		}
	}
	slices.Sort(out)
	return out
}

// Shape is one of them, ready to draw.
func (j *Jar) Shape(name string) (Model, error) {
	m, ok := resolve(j.models(), name)
	if !ok || len(m.Elements) == 0 {
		return Model{}, os.ErrNotExist
	}
	return m, nil
}

// ReadShape reads a model file that is not the game's, whose parents may be.
func (j *Jar) ReadShape(raw []byte) (Model, error) {
	var file model
	if json.Unmarshal(raw, &file) != nil {
		return Model{}, errors.New("this file is not a Minecraft model")
	}
	const self = "\x00file"
	all := maps.Clone(j.models())
	all[self] = file
	m, ok := resolve(all, self)
	if !ok || len(m.Elements) == 0 {
		return Model{}, errors.New("this model has no cubes of its own, or a texture it needs is not set in the file")
	}
	m.Name = ""
	return m, nil
}

// Textures lists the game's own pictures.
func (j *Jar) Textures() []Texture { return j.textures() }

func (m Model) uses(texture string) bool {
	if slices.Contains(m.Layers, texture) {
		return true
	}
	for _, e := range m.Elements {
		for _, f := range e.Faces {
			if f.Texture == texture {
				return true
			}
		}
	}
	return false
}

// maxModels is how many blocks and items the 3D view offers for one texture.
const maxModels = 24

// modelsWith returns the blocks and items that show the texture, the one the
// texture is named after first.
func modelsWith(all map[string]model, texture string) []Model {
	out := []Model{}
	for name := range all {
		if m, ok := resolve(all, name); ok && m.uses(texture) {
			out = append(out, m)
		}
	}
	base := strings.TrimSuffix(path.Base(texture), ".png")
	rank := func(m Model) int {
		n := path.Base(m.Name)
		switch {
		case n == base:
			return 0
		case strings.HasPrefix(base, n): // crafting_table for crafting_table_top
			return 1
		case strings.HasPrefix(m.Name, "block/"):
			return 2
		}
		return 3
	}
	slices.SortFunc(out, func(a, b Model) int {
		// Among the names the texture starts with, the longest is the closest.
		if ra, rb := rank(a), rank(b); ra != rb {
			return ra - rb
		} else if ra == 1 && len(a.Name) != len(b.Name) {
			return len(b.Name) - len(a.Name)
		}
		return cmp.Or(len(a.Name)-len(b.Name), strings.Compare(a.Name, b.Name))
	})
	return out[:min(len(out), maxModels)]
}
