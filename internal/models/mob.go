package models

import (
	"encoding/base64"
	"errors"
	"fmt"
	"maps"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// Mob is a mob's shape and animations in the game's own terms, worked out by
// the editor (frontend/src/utils/mob.ts). The game has no file for it: it is Java.
type Mob struct {
	Sheet      int         `json:"sheet"`  // the texture's side, as the shape counts it
	Width      float64     `json:"width"`  // in blocks
	Height     float64     `json:"height"` // in blocks
	Bones      []Bone      `json:"bones"`  // a bone comes after its parent
	Animations []Animation `json:"animations"`
}

// Bone is a part that moves as a whole.
type Bone struct {
	Name   string     `json:"name"`
	Parent string     `json:"parent,omitempty"`
	Look   bool       `json:"look,omitempty"` // turns to what the mob looks at
	Pivot  [3]float64 `json:"pivot"`
	Turn   [3]float64 `json:"turn"` // degrees
	Boxes  []Box      `json:"boxes"`
}

// Box is a cube of a bone, from the bone's pivot.
type Box struct {
	At    [3]float64 `json:"at"`
	Size  [3]float64 `json:"size"`
	UV    [2]int     `json:"uv"`
	Sides []string   `json:"sides,omitempty"` // the visible ones, when not all
}

// Animation moves bones over time.
type Animation struct {
	Name    string                      `json:"name"`
	Seconds float64                     `json:"seconds"`
	Loop    bool                        `json:"loop"`
	Smooth  bool                        `json:"smooth"`
	Bones   map[string]map[string][]Key `json:"bones"` // bone → move | turn | size
}

// Key is a bone's place, turn or size at a moment, in seconds.
type Key struct {
	T float64    `json:"t"`
	V [3]float64 `json:"v"`
}

// MaxAnimations is how many the game can be told to play: each has a number in one byte.
const MaxAnimations = 20

var (
	boneRe = regexp.MustCompile(`^[a-z][a-z0-9_]{0,79}$`)
	// AnimationRe is what an animation can be called.
	AnimationRe = regexp.MustCompile(`^[a-z][a-z0-9_]{0,30}$`)
	mobSides    = strings.Fields("up down north south west east")
	channels    = map[string]string{"move": "POSITION, KeyframeAnimations.posVec", "turn": "ROTATION, KeyframeAnimations.degreeVec", "size": "SCALE, KeyframeAnimations.scaleVec"}
)

// check refuses what would not be a mob. It all goes into code, and may come from somebody else's project.
func (m *Mob) check() error {
	if m == nil || m.Sheet < 1 || m.Sheet > maxTexture || !(m.Width >= 0 && m.Width <= 64) || !(m.Height >= 0 && m.Height <= 64) {
		return errors.New("this mob's shape is damaged")
	}
	seen, boxes := map[string]bool{}, 0
	for _, b := range m.Bones {
		if !boneRe.MatchString(b.Name) || seen[b.Name] || b.Parent != "" && !seen[b.Parent] {
			return errors.New("this mob has a part with a name that cannot be used")
		}
		seen[b.Name] = true
		for _, x := range b.Boxes {
			boxes++
			if x.UV[0] < 0 || x.UV[1] < 0 || x.UV[0] > m.Sheet || x.UV[1] > m.Sheet || slices.ContainsFunc(x.Sides, func(s string) bool { return !slices.Contains(mobSides, s) }) {
				return errors.New("this mob's shape is damaged")
			}
		}
	}
	if boxes > 600 { // Java takes no more in one method
		return errors.New("a mob can have 600 cubes at most")
	}
	if len(m.Animations) > MaxAnimations {
		return fmt.Errorf("a mob can have %d animations at most", MaxAnimations)
	}
	names := map[string]bool{}
	for _, a := range m.Animations {
		if !AnimationRe.MatchString(a.Name) || names[a.Name] {
			return errors.New("every animation needs a name of its own, with small letters, digits and _")
		}
		names[a.Name] = true
		if !(a.Seconds >= 0.05 && a.Seconds <= 60) {
			return errors.New("an animation lasts from 0.05 to 60 seconds")
		}
		keys := 0
		for bone, all := range a.Bones {
			for channel, list := range all {
				if !seen[bone] || channels[channel] == "" || len(list) == 0 {
					return errors.New("this mob's animations are damaged")
				}
				keys += len(list)
			}
		}
		if keys > 1000 {
			return errors.New("an animation can have 1000 moments at most")
		}
	}
	return nil
}

func (m Mob) animation(name string) bool {
	return slices.ContainsFunc(m.Animations, func(a Animation) bool { return a.Name == name })
}

// Has reports whether the mob has an animation called name.
func (m *Mob) Has(name string) bool { return m != nil && m.animation(name) }

func f(n float64) string { return strconv.FormatFloat(n, 'f', -1, 64) + "F" }
func fs(v [3]float64) string {
	return f(v[0]) + ", " + f(v[1]) + ", " + f(v[2])
}

// Java writes a mob's shape and animations as a class for Fabric on Minecraft 26.3.
func (m Mob) Java(pkg, class string) []byte {
	var b strings.Builder
	line := func(format string, a ...any) { fmt.Fprintf(&b, format+"\n", a...) }
	some := false
	for _, x := range m.Bones {
		some = some || slices.ContainsFunc(x.Boxes, func(x Box) bool { return len(x.Sides) > 0 })
	}
	imports := []string{"java.util.LinkedHashMap", "java.util.Map", "net.minecraft.client.animation.AnimationDefinition"}
	if some {
		imports = append(imports, "java.util.EnumSet", "net.minecraft.core.Direction")
	}
	if slices.ContainsFunc(m.Animations, func(a Animation) bool { return len(a.Bones) > 0 }) {
		for _, c := range strings.Fields("AnimationChannel Keyframe KeyframeAnimations") {
			imports = append(imports, "net.minecraft.client.animation."+c)
		}
	}
	for _, c := range strings.Fields("CubeListBuilder LayerDefinition MeshDefinition PartDefinition") {
		imports = append(imports, "net.minecraft.client.model.geom.builders."+c)
	}
	if len(m.Bones) > 0 {
		imports = append(imports, "net.minecraft.client.model.geom.PartPose")
	}
	slices.Sort(imports)
	line("package %s;\n", pkg)
	for _, i := range imports {
		line("import %s;", i)
	}
	line("\n/** The shape of a mob and how it moves. */\npublic final class %s {", class)
	line("\t/** Its animations by name. */\n\tpublic static final Map<String, AnimationDefinition> ANIMATIONS = new LinkedHashMap<>();\n")
	line("\tstatic {")
	for i, a := range m.Animations {
		line("\t\tANIMATIONS.put(%q, animation%d());", a.Name, i+1)
	}
	line("\t}\n\n\tprivate %s() {}\n", class)

	line("\tpublic static LayerDefinition createBodyLayer() {\n\t\tMeshDefinition mesh = new MeshDefinition();\n\t\tPartDefinition root = mesh.getRoot();")
	for _, x := range m.Bones {
		cubes, uv := "CubeListBuilder.create()", [2]int{0, 0}
		for i, c := range x.Boxes {
			cubes += "\n\t\t\t"
			if i == 0 || c.UV != uv {
				cubes += fmt.Sprintf(".texOffs(%d, %d)", c.UV[0], c.UV[1])
			}
			uv = c.UV
			sides := ""
			if len(c.Sides) > 0 {
				sides = ", EnumSet.of(" + strings.Join(c.Sides, ", ") + ")"
				for _, side := range mobSides {
					sides = strings.Replace(sides, side, "Direction."+strings.ToUpper(side), 1)
				}
			}
			cubes += fmt.Sprintf(".addBox(%s, %s%s)", fs(c.At), fs(c.Size), sides)
		}
		pose := "PartPose.offset(" + fs(x.Pivot) + ")"
		if x.Turn != [3]float64{} {
			pose = "PartPose.offsetAndRotation(" + fs(x.Pivot)
			for _, n := range x.Turn {
				pose += ", (float) Math.toRadians(" + strconv.FormatFloat(n, 'f', -1, 64) + ")"
			}
			pose += ")"
		}
		parent, keep := "root", ""
		if x.Parent != "" {
			parent = x.Parent + "Part"
		}
		if slices.ContainsFunc(m.Bones, func(o Bone) bool { return o.Parent == x.Name }) {
			keep = "PartDefinition " + x.Name + "Part = "
		}
		line("\t\t%s%s.addOrReplaceChild(%q, %s,\n\t\t\t%s);", keep, parent, x.Name, cubes, pose)
	}
	line("\t\treturn LayerDefinition.create(mesh, %d, %d);\n\t}", m.Sheet, m.Sheet)

	for i, a := range m.Animations {
		loop, how := "", "LINEAR"
		if a.Loop {
			loop = ".looping()"
		}
		if a.Smooth {
			how = "CATMULLROM"
		}
		line("\n\t/** %s */\n\tprivate static AnimationDefinition animation%d() {\n\t\treturn AnimationDefinition.Builder.withLength(%s)%s", a.Name, i+1, f(a.Seconds), loop)
		for _, bone := range slices.Sorted(maps.Keys(a.Bones)) {
			for _, channel := range slices.Sorted(maps.Keys(a.Bones[bone])) {
				target, vec, _ := strings.Cut(channels[channel], ", ")
				line("\t\t\t.addAnimation(%q, new AnimationChannel(AnimationChannel.Targets.%s,", bone, target)
				list := a.Bones[bone][channel]
				for i, k := range list {
					end := ","
					if i == len(list)-1 {
						end = "))"
					}
					line("\t\t\t\tnew Keyframe(%s, %s(%s), AnimationChannel.Interpolations.%s)%s", f(k.T), vec, fs(k.V), how, end)
				}
			}
		}
		line("\t\t\t.build();\n\t}")
	}
	line("}")
	return []byte(b.String())
}

// mobFiles are what the player gets when they download a mob: its Java and its picture.
func (m Model) mobFiles(name string) (map[string][]byte, error) {
	raw, err := base64.StdEncoding.DecodeString(m.PNG)
	if err != nil {
		return nil, err
	}
	class := ""
	for _, w := range strings.Split(name, "_") {
		if w != "" {
			class += strings.ToUpper(w[:1]) + w[1:]
		}
	}
	if class[0] < 'A' || class[0] > 'Z' {
		class = "Mob" + class
	}
	return map[string][]byte{name + ".png": raw, class + "Model.java": m.Baked.Mob.Java("com.example.mod", class+"Model")}, nil
}
