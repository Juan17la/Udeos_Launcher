package modmaker

import (
	"bytes"
	"fmt"
	"image"
	"image/png"
	"math"
	"strings"

	"udeos/launcher/internal/models"
)

// shape is a block that has the game's own form, such as stairs, with the picture of another block of the mod.
type shape struct {
	class string // the game's
	takes string // what its constructor wants before the properties
	props string
	tag   string // the game's list of them: walls and fences join what is in theirs
	item  string // which of its models is the item; "door" has one of its own
	opens bool   // a right-click already does something
}

// The models are the game's own, by name: a mod only says which pictures go on them (NFR-57).
var shapes = map[string]shape{
	"stairs":   {class: "StairBlock", takes: "Blocks.STONE.defaultBlockState(), ", tag: "stairs"},
	"slab":     {class: "SlabBlock", tag: "slabs"},
	"wall":     {class: "WallBlock", props: ".forceSolidOn()", tag: "walls", item: "_inventory"},
	"fence":    {class: "FenceBlock", props: ".forceSolidOn()", tag: "fences", item: "_inventory"},
	"gate":     {class: "FenceGateBlock", takes: "WoodType.OAK, ", props: ".forceSolidOn()", tag: "fence_gates", opens: true},
	"door":     {class: "DoorBlock", takes: "BlockSetType.SET, ", props: ".noOcclusion()\n\t\t\t.pushReaction(PushReaction.POPPED)", tag: "doors", item: "door", opens: true},
	"trapdoor": {class: "TrapDoorBlock", takes: "BlockSetType.SET, ", props: ".noOcclusion()", tag: "trapdoors", item: "_bottom", opens: true},
	"button":   {class: "ButtonBlock", takes: "BlockSetType.SET, TICKS, ", props: ".noCollision()\n\t\t\t.pushReaction(PushReaction.POPPED)", tag: "buttons", item: "_inventory", opens: true},
	"plate":    {class: "PressurePlateBlock", takes: "BlockSetType.SET, ", props: ".forceSolidOn()\n\t\t\t.noCollision()\n\t\t\t.pushReaction(PushReaction.POPPED)", tag: "pressure_plates"},
}

// shaped writes a block that has one of the game's shapes.
func (g *generator) shaped(e Element) error {
	k, of := shapes[e.Shape], Element{}
	for _, o := range g.all {
		if o.ID == e.Of {
			of = o
		}
	}
	m, err := g.s.model(g.m.ID, of.Model)
	if err != nil {
		return err
	}
	sides, open, err := g.sides(m, e.Of)
	if err != nil {
		return err
	}
	base := "assets/" + g.m.ModID + "/"
	// No block's ID has a /, so none takes the place of these: "x_fence" has a post, and there can be a block "x_fence_post".
	model := func(suffix string) string {
		if suffix == "" {
			return g.key("block/" + e.ID)
		}
		return g.key("block/" + e.ID + "/" + suffix[1:])
	}
	write := func(suffix, parent string, textures obj) {
		_, name, _ := strings.Cut(model(suffix), ":")
		g.json(base+"models/"+name+".json", obj{"parent": "minecraft:block/" + parent, "textures": textures})
	}
	for suffix, parent := range shapeModels(e.Shape) {
		textures := obj{"texture": sides["side"]}
		switch e.Shape {
		case "stairs", "slab":
			textures = obj{"bottom": sides["bottom"], "side": sides["side"], "top": sides["top"]}
		case "wall":
			textures = obj{"wall": sides["side"]}
		case "door":
			textures = obj{"bottom": sides["side"], "top": sides["side"]}
		}
		write(suffix, parent, textures)
	}
	full := g.key("block/" + e.Of)
	if e.Shape == "slab" && g.cubeClass(m) == "" { // two of them fill the space, which the block itself does not
		full = model("_double")
		write("_double", "cube_bottom_top", obj{"bottom": sides["bottom"], "side": sides["side"], "top": sides["top"]})
	}
	g.json(base+"blockstates/"+e.ID+".json", shapeStates(e.Shape, model, full))
	item := model(k.item)
	if k.item == "door" { // the game paints a picture for each of its doors; ours is a door in the hand too
		item = g.key("item/" + e.ID)
		face := func(u1, v1, u2, v2 int) obj { return obj{"texture": "#side", "uv": []int{u1, v1, u2, v2}} }
		front, edge, end := face(3, 0, 13, 16), face(7, 0, 9, 16), face(3, 7, 13, 9)
		g.json(base+"models/item/"+e.ID+".json", obj{"parent": "minecraft:block/block", "textures": obj{"side": sides["side"], "particle": sides["side"]}, "elements": []any{
			obj{"from": []int{3, 0, 7}, "to": []int{13, 16, 9}, "faces": obj{"north": front, "south": front, "east": edge, "west": edge, "up": end, "down": end}}}})
	}
	g.json(base+"items/"+e.ID+".json", obj{"model": obj{"type": "minecraft:model", "model": item}})
	g.name("block", e)
	g.loot(e)
	set, ticks, wood := "STONE", "20", ""
	if e.Tool == "axe" {
		set, ticks, wood = "OAK", "30", "wooden_"
	}
	if k.tag == "fence_gates" || k.tag == "walls" { // the game has no list of wooden ones
		wood = ""
	}
	for _, kind := range []string{"block/", "item/"} {
		if kind == "item/" && wood+k.tag == "pressure_plates" {
			continue // nor one of these as items
		}
		g.tags[kind+wood+k.tag] = append(g.tags[kind+wood+k.tag], g.key(e.ID))
	}
	// Every gate of the game is for axes and every wall for pickaxes, so those lists have these whole. Fabric takes one out again.
	if tool := map[string]string{"gate": "axe", "wall": "pickaxe"}[e.Shape]; tool != "" && tool != e.Tool {
		file := "block/mineable/" + tool
		if g.tags[file] == nil {
			g.tags[file] = []string{}
		}
		g.not[file] = append(g.not[file], g.key(e.ID))
	}

	props := g.props(e) + g.mapColor(m)
	if k.props != "" {
		props += "\n\t\t\t" + k.props
	}
	if open && !strings.Contains(props, "noOcclusion") {
		props += "\n\t\t\t.noOcclusion()"
	}
	mc := "net.minecraft.world.level."
	imports := append(blockImports(), mc+"block."+k.class)
	takes := strings.NewReplacer("SET", set, "TICKS", ticks).Replace(k.takes)
	for word, class := range map[string]string{"Blocks.": "block.Blocks", "WoodType.": "block.state.properties.WoodType", "BlockSetType.": "block.state.properties.BlockSetType", "PushReaction.": "material.PushReaction"} {
		if strings.Contains(takes+props, word) {
			imports = append(imports, mc+class)
		}
	}
	more, body := g.blockEvents(e, false)
	if e.Shape == "stairs" {
		body += "\n\t/** The game's asks the block they are made of, which is stone here. */\n\t@Override\n\tpublic float getExplosionResistance() {\n\t\treturn explosionResistance;\n\t}\n"
	}
	extends := k.class
	if g.remembers(e) {
		extends += " implements EntityBlock, EventBlock"
	}
	g.class(e, append(imports, more...), extends, fmt.Sprintf("\n\tprotected %sBase() {\n\t\tsuper(%sBlockBehaviour.Properties.of()%s);\n\t}\n", className(e), takes, props)+body)
	return nil
}

// sideOf is the face of a model's largest cube to take for the top, the bottom or the sides of a block. The launcher does the same (utils/shapes.ts).
func sideOf(m models.Model, name string) (models.Face, bool) {
	if len(m.Baked.Parts) == 0 {
		return models.Face{}, false
	}
	var cube models.Element
	most := -1.0
	for _, el := range m.Baked.Parts[0].Elements {
		if size := (el.To[0] - el.From[0]) * (el.To[1] - el.From[1]) * (el.To[2] - el.From[2]); size > most {
			cube, most = el, size
		}
	}
	for _, side := range map[string][]string{"top": {"up", "north", "down"}, "bottom": {"down", "north", "up"}, "side": {"north", "east", "south", "west", "up", "down"}}[name] {
		if f, ok := cube.Faces[side]; ok {
			return f, true
		}
	}
	return models.Face{}, false
}

// sides are the pictures of a block's top, bottom and side for the game's models, which want each as a picture of its own. open tells
// that one has gaps, or may have them.
func (g *generator) sides(m models.Model, of string) (out map[string]string, open bool, err error) {
	out = map[string]string{}
	for _, name := range []string{"top", "bottom", "side"} {
		f, ok := sideOf(m, name)
		if !ok {
			return nil, false, fmt.Errorf("the model of %s has no sides", of)
		}
		img := g.picture(m, f)
		open = open || img == nil || !img.Opaque()
		if path := gamePicture(m, f); path != "" {
			ns, ref, _ := strings.Cut(strings.TrimPrefix(path, "assets/"), "/textures/")
			out[name] = ns + ":" + strings.TrimSuffix(ref, ".png")
			continue
		}
		if img == nil {
			return nil, false, fmt.Errorf("the picture of %s cannot be read", of)
		}
		var b bytes.Buffer
		if err := png.Encode(&b, img); err != nil {
			return nil, false, err
		}
		g.files[res+"assets/"+g.m.ModID+"/textures/block/"+of+"/"+name+".png"] = b.Bytes() // no block can be called that
		out[name] = g.key("block/" + of + "/" + name)
	}
	return out, open, nil
}

// cutOut is the part of a model's sheet that a side shows, as it shows it. Always square: the game takes others for animations.
func cutOut(sheet image.Image, f models.Face) *image.NRGBA {
	w, h := float64(sheet.Bounds().Dx()), float64(sheet.Bounds().Dy())
	size := int(max(1, min(max(w, h), math.Round(max(math.Abs(f.UV[2]-f.UV[0])/16*w, math.Abs(f.UV[3]-f.UV[1])/16*h))))) // a stranger's model can say anything
	out := image.NewNRGBA(image.Rect(0, 0, size, size))
	for y := range size {
		for x := range size {
			u, v := (float64(x)+0.5)/float64(size), (float64(y)+0.5)/float64(size)
			for range f.Rotation / 90 {
				u, v = v, 1-u
			}
			out.Set(x, y, sheet.At(sheet.Bounds().Min.X+int((f.UV[0]+u*(f.UV[2]-f.UV[0]))/16*w), sheet.Bounds().Min.Y+int((f.UV[1]+v*(f.UV[3]-f.UV[1]))/16*h)))
		}
	}
	return out
}

// shapeModels are the models of a shape, by what comes after the block's name, and the game's own that each is made from.
func shapeModels(shape string) map[string]string {
	switch shape {
	case "stairs":
		return map[string]string{"": "stairs", "_inner": "inner_stairs", "_outer": "outer_stairs"}
	case "slab":
		return map[string]string{"": "slab", "_top": "slab_top"}
	case "wall":
		return map[string]string{"_post": "template_wall_post", "_side": "template_wall_side", "_side_tall": "template_wall_side_tall", "_inventory": "wall_inventory"}
	case "fence":
		return map[string]string{"_post": "fence_post", "_side": "fence_side", "_inventory": "fence_inventory"}
	case "gate":
		return map[string]string{"": "template_fence_gate", "_open": "template_fence_gate_open", "_wall": "template_fence_gate_wall", "_wall_open": "template_fence_gate_wall_open"}
	case "door":
		out := map[string]string{}
		for _, half := range []string{"bottom", "top"} {
			for _, hinge := range []string{"left", "right"} {
				for _, open := range []string{"", "_open"} {
					out["_"+half+"_"+hinge+open] = "door_" + half + "_" + hinge + open
				}
			}
		}
		return out
	case "trapdoor":
		return map[string]string{"_bottom": "template_trapdoor_bottom", "_top": "template_trapdoor_top", "_open": "template_trapdoor_open"}
	case "button":
		return map[string]string{"": "button", "_pressed": "button_pressed", "_inventory": "button_inventory"}
	}
	return map[string]string{"": "pressure_plate_up", "_down": "pressure_plate_down"}
}

var compass = []string{"north", "east", "south", "west"}

// shown is a model turned by x and y.
func shown(model string, x, y int, lock bool) obj {
	v := obj{"model": model}
	if x > 0 {
		v["x"] = x
	}
	if y = (y + 360) % 360; y > 0 {
		v["y"] = y
	}
	if lock {
		v["uvlock"] = true
	}
	return v
}

// shapeStates says which model shows when, as the game's own blocks have it (TestShapesAreLikeTheGames). model names one by what comes after the
// block's name, and full is the whole block, for two slabs.
func shapeStates(shape string, model func(suffix string) string, full string) obj {
	v, parts := obj{}, []any{}
	for i, way := range compass {
		y := i * 90
		facing := "facing=" + way
		switch shape {
		case "stairs": // theirs look east
			for form, turn := range map[string]int{"straight": 0, "inner_left": -90, "inner_right": 0, "outer_left": -90, "outer_right": 0} {
				kind, _, _ := strings.Cut(form, "_")
				name := map[string]string{"straight": "", "inner": "_inner", "outer": "_outer"}[kind]
				low, high := y-90+turn, y-90
				if strings.HasSuffix(form, "_right") {
					high += 90
				}
				v[facing+",half=bottom,shape="+form] = shown(model(name), 0, low, (low+360)%360 > 0)
				v[facing+",half=top,shape="+form] = shown(model(name), 180, high, true)
			}
		case "gate": // theirs look south
			for state, name := range map[string]string{"in_wall=false,open=false": "", "in_wall=false,open=true": "_open", "in_wall=true,open=false": "_wall", "in_wall=true,open=true": "_wall_open"} {
				v[facing+","+state] = shown(model(name), 0, y-180, true)
			}
		case "door": // theirs look east
			for half, name := range map[string]string{"lower": "_bottom", "upper": "_top"} {
				for hinge, turn := range map[string]int{"left": 90, "right": -90} {
					v[facing+",half="+half+",hinge="+hinge+",open=false"] = shown(model(name+"_"+hinge), 0, y-90, false)
					v[facing+",half="+half+",hinge="+hinge+",open=true"] = shown(model(name+"_"+hinge+"_open"), 0, y-90+turn, false)
				}
			}
		case "trapdoor":
			for _, half := range []string{"bottom", "top"} {
				v[facing+",half="+half+",open=false"] = shown(model("_"+half), 0, 0, false)
				v[facing+",half="+half+",open=true"] = shown(model("_open"), 0, y, false)
			}
		case "button":
			for powered, name := range map[string]string{"false": "", "true": "_pressed"} {
				v["face=floor,"+facing+",powered="+powered] = shown(model(name), 0, y, false)
				v["face=wall,"+facing+",powered="+powered] = shown(model(name), 90, y, true)
				v["face=ceiling,"+facing+",powered="+powered] = shown(model(name), 180, y+180, false)
			}
		case "wall":
			parts = append(parts, obj{"when": obj{way: "low"}, "apply": shown(model("_side"), 0, y, true)}, obj{"when": obj{way: "tall"}, "apply": shown(model("_side_tall"), 0, y, true)})
		case "fence":
			parts = append(parts, obj{"when": obj{way: "true"}, "apply": shown(model("_side"), 0, y, true)})
		}
	}
	switch shape {
	case "wall":
		return obj{"multipart": append(parts, obj{"when": obj{"up": "true"}, "apply": shown(model("_post"), 0, 0, false)})}
	case "fence":
		return obj{"multipart": append(parts, obj{"apply": shown(model("_post"), 0, 0, false)})}
	case "slab":
		return obj{"variants": obj{"type=bottom": shown(model(""), 0, 0, false), "type=top": shown(model("_top"), 0, 0, false), "type=double": shown(full, 0, 0, false)}}
	case "plate":
		return obj{"variants": obj{"powered=false": shown(model(""), 0, 0, false), "powered=true": shown(model("_down"), 0, 0, false)}}
	}
	return obj{"variants": v}
}
