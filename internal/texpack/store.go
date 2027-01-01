// Package texpack is the texture pack maker's storage: the packs being made
// (only what the player changed, over the game's own textures), their saved
// versions, and the finished pack as a folder for the game or a .zip.
package texpack

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"udeos/launcher/internal/content"
)

// Project is a texture pack being made.
//
//	<id>/project.json  this
//	<id>/pack/         the pack's files as the game reads them, except pack.mcmeta's format (see meta)
//	<id>/layers/       the editor's layers per texture, <texture path>.json
//	<id>/versions/     saved versions, <n>.json: file → sha1
//	<id>/objects/      the files of those versions, by sha1
type Project struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Version     string `json:"version"` // the Minecraft version whose textures it changes
	// Scale is how many pixels a texture opened for the first time gets per pixel of the game's own (1 = 16x, 2 = 32x…).
	Scale     int       `json:"scale"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
	// Owner is the launcher profile it belongs to, like instances.
	Owner string `json:"owner"`
	// InstanceID is the instance Play tests it in ("" = not tested yet).
	InstanceID string `json:"instanceId,omitempty"`
}

// Store owns the texturepacks folder.
type Store struct {
	dir string
	// JarPath is where a version's client jar is.
	JarPath func(version string) string

	mu    sync.Mutex
	items []Project
	jars  map[string]*Jar
}

// Limits: Minecraft's own atlas gives up long before 4096, and a name is a file name too.
const (
	MaxName    = 48
	MaxTexture = 4096
	maxLayers  = 256 << 20
)

// ErrNotFound is returned for unknown ids.
var ErrNotFound = errors.New("texture pack not found")

// Open reads every project.
func Open(dir string, jarPath func(string) string) (*Store, error) {
	s := &Store{dir: dir, JarPath: jarPath, jars: map[string]*Jar{}}
	entries, err := os.ReadDir(dir)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return nil, err
	}
	for _, e := range entries {
		var p Project
		raw, err := os.ReadFile(filepath.Join(dir, e.Name(), "project.json"))
		if err == nil && json.Unmarshal(raw, &p) == nil && p.ID == e.Name() {
			s.items = append(s.items, p)
		}
	}
	return s, nil
}

// List returns owner's packs, the last changed first.
func (s *Store) List(owner string) []Project {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []Project{}
	for _, p := range s.items {
		if p.Owner == owner {
			out = append(out, p)
		}
	}
	slices.SortFunc(out, func(a, b Project) int { return b.UpdatedAt.Compare(a.UpdatedAt) })
	return out
}

// Adopt gives owner the packs of removed profiles.
func (s *Store) Adopt(owner string, from ...string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.items {
		if p := &s.items[i]; p.Owner != owner && slices.Contains(from, p.Owner) {
			p.Owner = owner
			if err := s.saveLocked(p); err != nil {
				return err
			}
		}
	}
	return nil
}

// Get finds a pack.
func (s *Store) Get(id string) (Project, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, err := s.find(id)
	if err != nil {
		return Project{}, err
	}
	return *p, nil
}

func (s *Store) find(id string) (*Project, error) {
	for i := range s.items {
		if s.items[i].ID == id {
			return &s.items[i], nil
		}
	}
	return nil, ErrNotFound
}

func (s *Store) saveLocked(p *Project) error {
	raw, err := json.MarshalIndent(p, "", "  ")
	if err != nil {
		return err
	}
	return WriteFile(filepath.Join(s.dir, p.ID, "project.json"), raw)
}

// Update applies fn to the pack and saves it.
func (s *Store) Update(id string, fn func(*Project)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, err := s.find(id)
	if err != nil {
		return err
	}
	fn(p)
	return s.saveLocked(p)
}

func (s *Store) path(id string, parts ...string) string {
	return filepath.Join(append([]string{s.dir, id}, parts...)...)
}

func checkInfo(name string, scale int) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" || len([]rune(name)) > MaxName {
		return "", fmt.Errorf("the pack name must be 1-%d characters", MaxName)
	}
	if scale < 1 || scale > 64 {
		return "", errors.New("unknown texture size")
	}
	return name, nil
}

var slugRe = regexp.MustCompile(`[^a-z0-9]+`)

// unaccent keeps the letter under an accent, also when the accent is a character of its own, as macOS writes file names.
var unaccent = func() *strings.Replacer {
	pairs := []string{"\u0300", "", "\u0301", "", "\u0302", "", "\u0303", "", "\u0308", "", "\u0327", ""}
	for to, from := range map[string]string{"a": "áàâäãå", "c": "ç", "e": "éèêë", "i": "íìîï", "n": "ñ", "o": "óòôöõø", "u": "úùûü", "y": "ýÿ"} {
		for _, l := range from {
			pairs = append(pairs, string(l), to)
		}
	}
	return strings.NewReplacer(pairs...)
}()

// Slug is a name as file names and the game's own names take it; "" when nothing of it is left.
func Slug(name string) string {
	return strings.Trim(slugRe.ReplaceAllString(unaccent.Replace(strings.ToLower(name)), "-"), "-")
}

// NewID makes a folder name no other project has.
func NewID(name string) string {
	slug, b := Slug(name), make([]byte, 3)
	_, _ = rand.Read(b)
	return strings.TrimPrefix(slug[:min(len(slug), 24)]+"-"+hex.EncodeToString(b), "-")
}

// Create starts a pack. src is an existing pack (.zip or folder) to go on editing, or "" for an empty one.
func (s *Store) Create(owner, name, description, version string, scale int, src string) (Project, error) {
	name, err := checkInfo(name, scale)
	if err != nil {
		return Project{}, err
	}
	if version == "" {
		return Project{}, errors.New("pick a Minecraft version")
	}
	now := time.Now()
	p := Project{ID: NewID(name), Name: name, Description: strings.TrimSpace(description), Version: version, Scale: scale, CreatedAt: now, UpdatedAt: now, Owner: owner}
	if err := os.MkdirAll(s.path(p.ID, "pack"), 0o755); err != nil {
		return Project{}, err
	}
	if src != "" {
		err = content.UnpackResourcePack(src, s.path(p.ID, "pack"))
	}
	if err == nil {
		s.mu.Lock()
		defer s.mu.Unlock()
		if err = s.saveLocked(&p); err == nil {
			s.items = append(s.items, p)
			return p, nil
		}
	}
	_ = os.RemoveAll(s.path(p.ID))
	return Project{}, err
}

// SetInfo changes what the pack is called and the size new textures start at.
func (s *Store) SetInfo(id, name, description string, scale int) error {
	name, err := checkInfo(name, scale)
	if err != nil {
		return err
	}
	return s.Update(id, func(p *Project) {
		p.Name, p.Description, p.Scale, p.UpdatedAt = name, strings.TrimSpace(description), scale, time.Now()
	})
}

// Delete removes the pack, its versions included.
func (s *Store) Delete(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := s.find(id); err != nil {
		return err
	}
	if err := os.RemoveAll(s.path(id)); err != nil {
		return err
	}
	s.items = slices.DeleteFunc(s.items, func(p Project) bool { return p.ID == id })
	return nil
}

// Jar opens (once) the client jar of a version, which must be downloaded.
func (s *Store) Jar(version string) (*Jar, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if j := s.jars[version]; j != nil {
		return j, nil
	}
	j, err := openJar(s.JarPath(version), version)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, errNoJar
	}
	if err == nil {
		s.jars[version] = j
	}
	return j, err
}

func (s *Store) jarOf(id string) (*Jar, error) {
	p, err := s.Get(id)
	if err != nil {
		return nil, err
	}
	return s.Jar(p.Version)
}

// Edited lists the pictures the pack has, by path.
func (s *Store) Edited(id string) []string {
	out := []string{}
	for rel := range walk(s.path(id, "pack")) {
		if ValidTexture(rel) {
			out = append(out, rel)
		}
	}
	slices.Sort(out)
	return out
}

// Textures lists every picture the pack can change: the game's and its own.
func (s *Store) Textures(id string) ([]Texture, error) {
	j, err := s.jarOf(id)
	if err != nil {
		return nil, err
	}
	all := map[string]Texture{}
	for _, t := range j.textures() {
		all[t.Path] = t
	}
	for _, rel := range s.Edited(id) {
		file := s.path(id, "pack", filepath.FromSlash(rel))
		raw, err := os.ReadFile(file)
		if err != nil {
			continue
		}
		meta, _ := os.ReadFile(file + ".mcmeta")
		if t, ok := describe(rel, raw, meta); ok {
			t.Edited = true
			if info, err := os.Stat(file); err == nil {
				t.Changed = info.ModTime().UnixMilli()
			}
			all[rel] = t
		}
	}
	return slices.SortedFunc(maps.Values(all), func(a, b Texture) int { return strings.Compare(a.Path, b.Path) }), nil
}

// Texture returns a picture as the pack shows it: its own, else the game's.
// vanilla asks for the game's even when the pack changed it.
func (s *Store) Texture(id, path string, vanilla bool) (raw []byte, edited bool, err error) {
	if !ValidTexture(path) {
		return nil, false, errors.New("not a texture: " + path)
	}
	if !vanilla {
		if raw, err := os.ReadFile(s.path(id, "pack", filepath.FromSlash(path))); err == nil {
			return raw, true, nil
		}
	}
	j, err := s.jarOf(id)
	if err != nil {
		return nil, false, err
	}
	raw, err = j.Read(path)
	return raw, false, err
}

func (s *Store) layersFile(id, path string) string {
	return s.path(id, "layers", filepath.FromSlash(path)+".json")
}

// Layers is what the editor stored with the picture, "" when it is flat.
func (s *Store) Layers(id, path string) string {
	raw, _ := os.ReadFile(s.layersFile(id, path))
	return string(raw)
}

// SaveTexture stores a picture and the editor's layers ("" = just the picture).
func (s *Store) SaveTexture(id, path string, raw []byte, layers string) error {
	if !ValidTexture(path) {
		return errors.New("not a texture: " + path)
	}
	t, ok := describe(path, raw, nil)
	if !ok || t.W < 1 || t.H < 1 || t.W > MaxTexture || t.H > MaxTexture*4 {
		return fmt.Errorf("a texture must be a PNG up to %d pixels wide", MaxTexture)
	}
	if len(layers) > maxLayers {
		return errors.New("this texture has too many large layers: merge some")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	p, err := s.find(id)
	if err != nil {
		return err
	}
	dst := s.path(id, "pack", filepath.FromSlash(path))
	// The game reads a texture's animation or border settings (.mcmeta) from the same pack as the picture.
	if _, err := os.Stat(dst + ".mcmeta"); err != nil && s.jars[p.Version] != nil {
		if meta, err := s.jars[p.Version].Read(path + ".mcmeta"); err == nil {
			if err := WriteFile(dst+".mcmeta", meta); err != nil {
				return err
			}
		}
	}
	// Layers first: if the disk fills up in between, the older flat picture is still there.
	if layers == "" {
		_ = os.Remove(s.layersFile(id, path))
	} else if err := WriteFile(s.layersFile(id, path), []byte(layers)); err != nil {
		return err
	}
	if err := WriteFile(dst, raw); err != nil {
		return err
	}
	p.UpdatedAt = time.Now()
	return s.saveLocked(p)
}

// ResetTexture takes a picture out of the pack: the game's own shows again. The pack is saved as a version first.
func (s *Store) ResetTexture(id, path string) error {
	if !ValidTexture(path) {
		return errors.New("not a texture: " + path)
	}
	if err := s.SaveVersion(id, "", KindRestore); err != nil {
		return err
	}
	dst := s.path(id, "pack", filepath.FromSlash(path))
	for _, f := range []string{dst, dst + ".mcmeta", s.layersFile(id, path)} {
		if err := os.Remove(f); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return err
		}
	}
	return s.Update(id, func(p *Project) { p.UpdatedAt = time.Now() })
}

// Models returns the blocks and items a texture appears on, with the pack's own models over the game's.
func (s *Store) Models(id, texture string) ([]Model, error) {
	j, err := s.jarOf(id)
	if err != nil {
		return nil, err
	}
	all := j.models()
	cloned := false
	for rel, file := range walk(s.path(id, "pack")) {
		key, ok := modelKey(rel)
		if !ok {
			continue
		}
		var m model
		if raw, err := os.ReadFile(file); err != nil || json.Unmarshal(raw, &m) != nil {
			continue
		}
		if !cloned {
			all, cloned = maps.Clone(all), true
		}
		all[key] = m
	}
	return modelsWith(all, texture), nil
}

// ── The finished pack ──

// meta is the pack's pack.mcmeta for its Minecraft version. An imported pack keeps whatever else its own had.
func (s *Store) meta(p Project) ([]byte, error) {
	j, err := s.Jar(p.Version)
	if err != nil {
		return nil, err
	}
	doc := readMeta(s.path(p.ID, "pack", "pack.mcmeta"))
	pack, _ := doc["pack"].(map[string]any)
	if pack == nil {
		pack = map[string]any{}
	}
	// A styled description stays until the player changes it. The game refuses a pack without the key, even an empty one.
	if d, ok := pack["description"]; !ok || plain(d) != p.Description {
		pack["description"] = p.Description
	}
	pack["pack_format"] = j.Format
	delete(pack, "supported_formats")
	delete(pack, "min_format")
	delete(pack, "max_format")
	if j.Format > 64 { // 1.21.9 replaced the single number with a range
		pack["min_format"], pack["max_format"] = j.Format, j.Format
	}
	doc["pack"] = pack
	return json.MarshalIndent(doc, "", "  ")
}

func readMeta(file string) map[string]any {
	doc := map[string]any{}
	raw, _ := os.ReadFile(file)
	_ = json.Unmarshal(bytes.TrimPrefix(raw, []byte("\xef\xbb\xbf")), &doc)
	if doc == nil {
		doc = map[string]any{}
	}
	return doc
}

var formatCode = regexp.MustCompile(`§.`)

// plain flattens a text component to the words a player reads.
func plain(v any) string {
	switch t := v.(type) {
	case string:
		return formatCode.ReplaceAllString(t, "")
	case []any:
		out := ""
		for _, e := range t {
			out += plain(e)
		}
		return out
	case map[string]any:
		return plain(t["text"]) + plain(t["extra"])
	}
	return ""
}

// Import is what the "open a pack" form shows before the pack is copied in.
type Import struct {
	Path        string `json:"path"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Format      int    `json:"format"`
	Textures    int    `json:"textures"`
}

// ReadPack looks at an existing pack without keeping anything.
func ReadPack(src string) (Import, error) {
	tmp, err := os.MkdirTemp("", "udeos-pack-")
	if err != nil {
		return Import{}, err
	}
	defer os.RemoveAll(tmp)
	if err := content.UnpackResourcePack(src, tmp); err != nil {
		return Import{}, err
	}
	name := []rune(strings.TrimSpace(formatCode.ReplaceAllString(strings.TrimSuffix(filepath.Base(src), filepath.Ext(src)), "")))
	out := Import{Path: src, Name: string(name[:min(len(name), MaxName)])}
	pack, _ := readMeta(filepath.Join(tmp, "pack.mcmeta"))["pack"].(map[string]any)
	out.Description = plain(pack["description"])
	for _, k := range []string{"pack_format", "min_format"} {
		v := pack[k]
		if l, ok := v.([]any); ok && len(l) > 0 { // [major, minor]
			v = l[0]
		}
		if n, ok := v.(float64); ok && out.Format == 0 {
			out.Format = int(n)
		}
	}
	for rel := range walk(tmp) {
		if ValidTexture(rel) {
			out.Textures++
		}
	}
	return out, nil
}

// Sync makes dir the finished pack, touching only the files that changed.
func (s *Store) Sync(id, dir string) error {
	p, err := s.Get(id)
	if err != nil {
		return err
	}
	meta, err := s.meta(p)
	if err != nil {
		return err
	}
	files := maps.Collect(walk(s.path(id, "pack")))
	delete(files, "pack.mcmeta")
	if err := mirror(dir, files, "pack.mcmeta"); err != nil {
		return err
	}
	return WriteFile(filepath.Join(dir, "pack.mcmeta"), meta)
}

var unsafeName = regexp.MustCompile(`[<>:"/\\|?*\x00-\x1f]+`)

// FreeFile is where a file called name can go in dir without replacing another. fallback names it when nothing of name can be used.
func FreeFile(dir, name, fallback string) string {
	ext := filepath.Ext(name)
	base := strings.Trim(unsafeName.ReplaceAllString(strings.TrimSuffix(name, ext), " "), " .")
	if base == "" {
		base = fallback
	}
	dst := filepath.Join(dir, base+ext)
	for n := 2; ; n++ {
		if _, err := os.Stat(dst); errors.Is(err, fs.ErrNotExist) {
			return dst
		}
		dst = filepath.Join(dir, fmt.Sprintf("%s (%d)%s", base, n, ext))
	}
}

// Export writes the finished pack as a .zip into dir, never over an existing file, and returns its path.
func (s *Store) Export(id, dir string) (string, error) {
	p, err := s.Get(id)
	if err != nil {
		return "", err
	}
	tmp, err := os.MkdirTemp("", "udeos-pack-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(tmp)
	if err := s.Sync(id, filepath.Join(tmp, "pack")); err != nil {
		return "", err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	dst := FreeFile(dir, p.Name+".zip", p.ID)
	if err := content.ZipDir(filepath.Join(tmp, "pack"), dst); err != nil {
		_ = os.Remove(dst)
		return "", err
	}
	return dst, nil
}

// ── Files ──

// walk yields every file under dir: its slash path inside dir and its path on disk.
func walk(dir string) func(yield func(string, string) bool) {
	return func(yield func(string, string) bool) {
		_ = filepath.WalkDir(dir, func(file string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() || strings.HasSuffix(file, tmpSuffix) {
				return nil
			}
			rel, _ := filepath.Rel(dir, file)
			if !yield(filepath.ToSlash(rel), file) {
				return fs.SkipAll
			}
			return nil
		})
	}
}

// mirror makes dir hold exactly files (slash path → source file), plus keep.
func mirror(dir string, files map[string]string, keep ...string) error {
	for rel, src := range files {
		raw, err := os.ReadFile(src)
		if err != nil {
			return err
		}
		dst := filepath.Join(dir, filepath.FromSlash(rel))
		if have, err := os.ReadFile(dst); err == nil && bytes.Equal(have, raw) {
			continue
		}
		if err := WriteFile(dst, raw); err != nil {
			return err
		}
	}
	for rel, file := range maps.Collect(walk(dir)) {
		if _, ok := files[rel]; !ok && !slices.Contains(keep, rel) {
			if err := os.Remove(file); err != nil {
				return err
			}
		}
	}
	return nil
}

const tmpSuffix = ".udeos-tmp"

// WriteFile replaces a file in one step, so a crash or a full disk never leaves half a picture.
func WriteFile(dst string, raw []byte) error {
	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(dst+tmpSuffix, raw, 0o644); err != nil {
		_ = os.Remove(dst + tmpSuffix)
		return err
	}
	return os.Rename(dst+tmpSuffix, dst)
}
