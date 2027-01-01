package texpack

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"image"
	_ "image/png" // DecodeConfig
	"io"
	"os"
	"path"
	"regexp"
	"slices"
	"strings"
	"sync"
)

// Jar is a version's client jar: the game's own textures and models, which
// every pack starts from. Nothing of it is ever written into a pack except
// what the player changes.
type Jar struct {
	files map[string]*zip.File
	// Format is the resource pack format the version wants, World its data version (0 = unknown, before 1.14).
	Format, World int
	// Data is the datapack format, 0 where version.json does not say (before 1.19).
	Data int

	textures func() []Texture
	models   func() map[string]model
	mu       sync.Mutex // archive/zip allows parallel opens, but one jar is read by hundreds of thumbnails at once
}

// Texture is one picture of the pack: a game texture, or one only the pack has.
type Texture struct {
	Path     string `json:"path"` // inside the pack: assets/minecraft/textures/block/stone.png, or pack.png
	W        int    `json:"w"`
	H        int    `json:"h"`
	Edited   bool   `json:"edited"`             // the pack has its own
	Changed  int64  `json:"changed,omitempty"`  // when that was saved, in milliseconds
	Animated bool   `json:"animated,omitempty"` // a strip of frames (it has an .mcmeta with an animation)
}

func openJar(file, version string) (*Jar, error) {
	r, err := zip.OpenReader(file)
	if err != nil {
		return nil, err
	}
	j := &Jar{files: make(map[string]*zip.File, len(r.File))}
	for _, f := range r.File {
		j.files[f.Name] = f
	}
	j.Format, j.World = j.versions(version)
	j.Data = j.dataFormat()
	j.textures = sync.OnceValue(j.listTextures)
	j.models = sync.OnceValue(j.listModels)
	return j, nil
}

// Has reports whether the jar holds the file.
func (j *Jar) Has(name string) bool { return j.files[name] != nil }

// Read returns a file of the jar (os.ErrNotExist when it is not there).
func (j *Jar) Read(name string) ([]byte, error) {
	f := j.files[name]
	if f == nil {
		return nil, os.ErrNotExist
	}
	j.mu.Lock()
	defer j.mu.Unlock()
	r, err := f.Open()
	if err != nil {
		return nil, err
	}
	defer r.Close()
	return io.ReadAll(r)
}

func (j *Jar) dataFormat() int {
	var v struct {
		Pack struct {
			Data  int `json:"data"`
			Major int `json:"data_major"`
		} `json:"pack_version"`
	}
	raw, _ := j.Read("version.json")
	_ = json.Unmarshal(raw, &v) // an older shape has no data format to give
	return max(v.Pack.Data, v.Pack.Major)
}

// versions reads the pack format and data version from version.json, whose
// shape changed twice; jars before 1.14 have none.
func (j *Jar) versions(version string) (format, world int) {
	var v struct {
		World int             `json:"world_version"`
		Pack  json.RawMessage `json:"pack_version"`
	}
	raw, err := j.Read("version.json")
	if err == nil && json.Unmarshal(raw, &v) == nil {
		var n int
		var o struct {
			Resource int `json:"resource"`
			Major    int `json:"resource_major"`
		}
		if json.Unmarshal(v.Pack, &n) == nil && n > 0 {
			return n, v.World
		}
		if json.Unmarshal(v.Pack, &o) == nil && o.Resource+o.Major > 0 {
			return max(o.Resource, o.Major), v.World
		}
	}
	switch p := strings.Split(version+".", "."); p[1] {
	case "8":
		return 1, 0
	case "9", "10":
		return 2, 0
	case "11", "12":
		return 3, 0
	}
	return 4, 0
}

var textureRe = regexp.MustCompile(`^assets/[^/]+/textures/.+\.png$`)

// ValidTexture reports whether p names a picture inside a pack.
func ValidTexture(p string) bool {
	return p == "pack.png" || (textureRe.MatchString(p) && path.Clean(p) == p && !strings.ContainsAny(p, `\:`))
}

func (j *Jar) listTextures() []Texture {
	out := []Texture{}
	for name := range j.files {
		if !ValidTexture(name) {
			continue
		}
		raw, err := j.Read(name)
		if err != nil {
			continue
		}
		meta, _ := j.Read(name + ".mcmeta")
		if t, ok := describe(name, raw, meta); ok {
			out = append(out, t)
		}
	}
	slices.SortFunc(out, func(a, b Texture) int { return strings.Compare(a.Path, b.Path) })
	return out
}

func describe(name string, raw, meta []byte) (Texture, bool) {
	c, _, err := image.DecodeConfig(bytes.NewReader(raw))
	return Texture{Path: name, W: c.Width, H: c.Height, Animated: bytes.Contains(meta, []byte(`"animation"`))}, err == nil
}

// names lists the files of a folder by base name without .json, sorted.
func (j *Jar) names(dir string) []string {
	var out []string
	for f := range j.files {
		if rest, ok := strings.CutPrefix(f, dir); ok && strings.HasSuffix(rest, ".json") && !strings.Contains(rest, "/") {
			out = append(out, strings.TrimSuffix(rest, ".json"))
		}
	}
	slices.Sort(out)
	return out
}

var errNoJar = errors.New("the game files of this Minecraft version are not downloaded yet")
