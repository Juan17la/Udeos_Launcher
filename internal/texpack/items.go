package texpack

import (
	"encoding/json"
	"maps"
	"slices"
	"strings"
)

// Item is one of the game's items, for choosing one by its picture.
type Item struct {
	ID      string `json:"id"` // minecraft:stick
	Name    string `json:"name"`
	Also    string `json:"also,omitempty"` // its names in other languages, a line each, to find it by
	Texture string `json:"texture"`        // a picture that stands for it, "" when there is none
	Block   bool   `json:"block"`
}

const itemDir = "assets/minecraft/items/"

// named gives something its name in the first language that has one, and the others to find it by.
func named(langs []map[string]string, key string) (name, also string) {
	var rest []string
	for _, l := range langs {
		if n := l[key]; n != "" && name == "" {
			name = n
		} else if n != "" && n != name && !slices.Contains(rest, n) {
			rest = append(rest, n)
		}
	}
	return name, strings.Join(rest, "\n")
}

// english are the texts in the jar.
func (j *Jar) english() (words map[string]string) {
	raw, _ := j.Read("assets/minecraft/lang/en_us.json")
	_ = json.Unmarshal(raw, &words)
	return words
}

// Items lists the game's items by name (1.21.4 and newer, which describe each in a file). In are the game's texts in
// other languages: the names are in the first, and the others and English are only to find things by.
func (j *Jar) Items(in ...map[string]string) []Item {
	langs := append(slices.Clone(in), j.english())
	all, out := j.models(), []Item{}
	for _, id := range j.names(itemDir) {
		i := Item{ID: "minecraft:" + id}
		i.Name, i.Also = named(langs, "item.minecraft."+id)
		if i.Name == "" {
			if i.Name, i.Also = named(langs, "block.minecraft."+id); i.Name == "" || id == "air" {
				continue
			}
			i.Block = true
		}
		raw, _ := j.Read(itemDir + id + ".json")
		for _, name := range append(modelNames(raw), "item/"+id, "block/"+id) {
			if m, ok := resolve(all, name); ok {
				i.Texture = m.face()
				break
			}
		}
		if i.Texture == "" { // a shape the game builds in code still names what flies off it
			if m, ok := all["item/"+id]; ok {
				if p := texturePath(refName(m.Textures["particle"])); j.Has(p) {
					i.Texture = p
				}
			}
		}
		out = append(out, i)
	}
	slices.SortFunc(out, func(a, b Item) int { return strings.Compare(a.Name, b.Name) })
	return out
}

// modelNames finds the models an item definition mentions, the first one first.
func modelNames(raw []byte) []string {
	var out []string
	var walk func(v any)
	walk = func(v any) {
		switch v := v.(type) {
		case map[string]any:
			if s, ok := v["model"].(string); ok {
				out = append(out, strings.TrimPrefix(s, "minecraft:"))
			}
			for _, k := range []string{"model", "fallback", "on_false", "on_true", "entries", "cases", "models"} {
				walk(v[k])
			}
		case []any:
			for _, e := range v {
				walk(e)
			}
		}
	}
	var v any
	_ = json.Unmarshal(raw, &v)
	walk(v)
	return out
}

// face is the picture that says most about a model: a flat item's, or a block's front.
func (m Model) face() string {
	if len(m.Layers) > 0 {
		return m.Layers[0]
	}
	for _, side := range []string{"north", "south", "east", "west", "up", "down"} {
		for _, e := range m.Elements {
			if f, ok := e.Faces[side]; ok {
				return f.Texture
			}
		}
	}
	return ""
}

// Named is something of the game by its ID.
type Named struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// Names are the game's mobs (those with a spawn egg) and effects, by name.
type Names struct {
	Mobs    []Named `json:"mobs"`
	Effects []Named `json:"effects"`
}

// Names reads them from the jar, in the first of these languages that has them (see Items).
func (j *Jar) Names(in ...map[string]string) Names {
	lang := j.english()
	for _, l := range slices.Backward(in) {
		maps.Copy(lang, l)
	}
	out := Names{Mobs: []Named{}, Effects: []Named{}}
	for _, item := range j.names(itemDir) {
		if id, ok := strings.CutSuffix(item, "_spawn_egg"); ok && lang["entity.minecraft."+id] != "" {
			out.Mobs = append(out.Mobs, Named{"minecraft:" + id, lang["entity.minecraft."+id]})
		}
	}
	for key, name := range lang {
		if id, ok := strings.CutPrefix(key, "effect.minecraft."); ok && !strings.Contains(id, ".") {
			out.Effects = append(out.Effects, Named{"minecraft:" + id, name})
		}
	}
	for _, l := range [][]Named{out.Mobs, out.Effects} {
		slices.SortFunc(l, func(a, b Named) int { return strings.Compare(a.Name, b.Name) })
	}
	return out
}
