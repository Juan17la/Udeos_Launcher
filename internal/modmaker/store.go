// Package modmaker makes Minecraft mods without code: it keeps the projects,
// writes each one's Java and data files, and builds them with Gradle. A project
// is a normal Fabric project that also builds without the launcher.
package modmaker

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image/png"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"udeos/launcher/internal/guis"
	"udeos/launcher/internal/library"
	"udeos/launcher/internal/models"
	"udeos/launcher/internal/texpack"
)

// The one pair of loader and Minecraft version mods are made for, and what they are built with.
const (
	Minecraft     = models.Version
	Loader        = "fabric"
	LoaderVersion = "0.20.1"
	loomVersion   = "1.20.2"
	fabricAPI     = "0.170.0+26.3"
)

// Project is a mod being made. It travels with its folder, so everything in it
// may come from somebody else and is checked before it is used.
//
//	<id>/udeos.json      this
//	<id>/elements/       one file per block, item and recipe
//	<id>/pictures/       flat pictures of items, and the editor's layers
//	<id>/models/, guis/  the last copy of each model and GUI it uses
//	<id>/src/generated/  written on every build
//	<id>/generated.json  what was written there, to notice changes made by hand
//	<id>/src/main/       the creator's: a file is made once and never touched again
type Project struct {
	Name        string    `json:"name"`
	ModID       string    `json:"modId"`
	Package     string    `json:"package"`
	Loader      string    `json:"loader"`
	Minecraft   string    `json:"minecraft"`
	Version     string    `json:"version"`
	Description string    `json:"description"`
	Author      string    `json:"author"`
	License     string    `json:"license"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

// Local is what this launcher knows about a project. It is kept outside the
// project's folder, so a project from elsewhere cannot say it is trusted.
type Local struct {
	Owner string `json:"owner"`
	// Trusted: it was made here, or the player allowed it. Building runs the project's own scripts.
	Trusted bool `json:"trusted"`
	// InstanceID is the instance it is tested in ("" = not tested yet).
	InstanceID string `json:"instanceId,omitempty"`
}

// Mod is a project of the list.
type Mod struct {
	ID string `json:"id"`
	Project
	Local
}

// Element is a block, an item, a mob, a recipe or a GUI. Only the fields of its kind are used.
type Element struct {
	ID    string            `json:"id"`   // its name in the game's files, such as ruby_crate
	Kind  string            `json:"kind"` // block | item | mob | recipe | gui
	Names map[string]string `json:"names"`
	Tab   string            `json:"tab"` // creative tab: one of the game's, "own" or "" for none

	Model string `json:"model"` // id in the model library

	// Blocks.
	Hardness  float64 `json:"hardness"` // -1 cannot be broken
	Blast     float64 `json:"blast"`
	Sound     string  `json:"sound"`
	Light     int     `json:"light"`
	Tool      string  `json:"tool"`      // "" any | pickaxe | axe | shovel | hoe
	Level     string  `json:"level"`     // "" any | stone | iron | diamond
	NeedsTool bool    `json:"needsTool"` // drops nothing without it
	Facing    Facing  `json:"facing"`    // where it points when it is placed
	// Shape is one of the game's forms (shapes), with the picture of the block Of. It has no Model then, nor what depends on it.
	Shape    string `json:"shape"`
	Of       string `json:"of"`
	Falls    bool   `json:"falls"`    // like sand
	Slippery bool   `json:"slippery"` // like ice
	Water    bool   `json:"water"`    // can have water in its space, like a fence
	Drop     Drop   `json:"drop"`
	Ore      Ore    `json:"ore"`

	// Items. Picture is "own" (pictures/<id>.png) or one of the game's textures; it is used when there is no Model.
	Picture    string  `json:"picture"`
	Stack      int     `json:"stack"`
	Rarity     string  `json:"rarity"`
	Durability int     `json:"durability"` // 0 = does not wear out
	Food       int     `json:"food"`       // half drumsticks, 0 = not food
	Saturation float64 `json:"saturation"`
	AlwaysEat  bool    `json:"alwaysEat"`
	Fuel       int     `json:"fuel"` // seconds it burns, 0 = does not
	Gear       Gear    `json:"gear"`

	Mob Mob `json:"mob"`

	Recipe Recipe `json:"recipe"`

	// GUIs. Gui is the id in the GUI library; Links says which stored number a bar or switch shows, when it is not its own name.
	Gui   string            `json:"gui"`
	Links map[string]string `json:"links"`

	// Events run while the element is Interactable (a GUI always is).
	Interactable bool    `json:"interactable"`
	Events       []Event `json:"events"`
}

// wears tells whether it is an ordinary item that wears out. Tools, weapons and armor do so by the game's own rules.
func (e Element) wears() bool { return e.Kind == "item" && e.Durability > 0 && e.Gear.What == "" }

// Facing is how a block turns when it is placed: "" for always the same way, or one of facings.
type Facing string

// UnmarshalJSON also takes what the first projects have: true for looking at who places it.
func (f *Facing) UnmarshalJSON(raw []byte) error {
	switch string(raw) {
	case "true":
		*f = "player"
		return nil
	case "false":
		*f = ""
		return nil
	}
	return json.Unmarshal(raw, (*string)(f))
}

// Drop is what a block leaves behind.
type Drop struct {
	What string `json:"what"` // self | none | item
	Item string `json:"item"`
	Min  int    `json:"min"`
	Max  int    `json:"max"`
	// Another item can drop like an ore's: more with Fortune, and the block itself with Silk Touch.
	Fortune bool `json:"fortune"`
	Silk    bool `json:"silk"`
	// Experience, unless it drops itself: placing and breaking it again would give it for free.
	XPMin int `json:"xpMin"`
	XPMax int `json:"xpMax"`
}

// Recipe makes Count of Result. Grid has nine places for crafting, else only the first is used; a place can have any of a
// kind, such as #minecraft:planks. Seconds and XP are the furnace's, and Also where else it can be cooked.
type Recipe struct {
	Type    string   `json:"type"` // shaped | shapeless | smelting | stonecutting
	Grid    []string `json:"grid"`
	Result  string   `json:"result"`
	Count   int      `json:"count"`
	Seconds int      `json:"seconds"`
	XP      float64  `json:"xp"`
	Also    []string `json:"also"` // blasting | smoking | campfire_cooking
}

// Store owns the modprojects folder.
type Store struct {
	dir string
	// Models is the player's model library.
	Models *models.Store
	// Guis is the player's GUI library.
	Guis  *guis.Store
	mu    sync.Mutex
	local map[string]Local
}

// ErrNotFound is returned for unknown ids.
var ErrNotFound = errors.New("mod not found")

// Open reads what is known about every project.
func Open(dir string, lib *models.Store, screens *guis.Store) (*Store, error) {
	s := &Store{dir: dir, Models: lib, Guis: screens, local: map[string]Local{}}
	raw, err := os.ReadFile(s.localFile())
	if errors.Is(err, fs.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(raw, &s.local); err != nil {
		return nil, fmt.Errorf("%s is damaged: %w", s.localFile(), err)
	}
	return s, nil
}

func (s *Store) localFile() string { return filepath.Join(s.dir, "projects.json") }

// Dir is a project's folder.
func (s *Store) Dir(id string) string { return filepath.Join(s.dir, id) }

func writeJSON(file string, v any) error {
	raw, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	return texpack.WriteFile(file, raw)
}

func (s *Store) get(id string) (Mod, error) {
	l, ok := s.local[id]
	if !ok {
		return Mod{}, ErrNotFound
	}
	p, err := readProject(s.Dir(id))
	return Mod{ID: id, Project: p, Local: l}, err
}

func readProject(dir string) (Project, error) {
	var p Project
	raw, err := os.ReadFile(filepath.Join(dir, "udeos.json"))
	if err != nil {
		return p, errors.New("this folder is not a mod made in Udeos: it has no udeos.json")
	}
	if err := json.Unmarshal(raw, &p); err != nil {
		return p, errors.New("this mod's udeos.json is damaged")
	}
	return p, p.check()
}

// List returns owner's mods, the last changed first.
func (s *Store) List(owner string) []Mod {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []Mod{}
	for id, l := range s.local {
		if l.Owner != owner {
			continue
		}
		if m, err := s.get(id); err == nil {
			out = append(out, m)
		}
	}
	slices.SortFunc(out, func(a, b Mod) int { return b.UpdatedAt.Compare(a.UpdatedAt) })
	return out
}

// Get returns one mod.
func (s *Store) Get(id string) (Mod, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.get(id)
}

func (s *Store) setLocal(id string, fn func(*Local)) error {
	l, ok := s.local[id]
	if !ok {
		return ErrNotFound
	}
	fn(&l)
	s.local[id] = l
	return writeJSON(s.localFile(), s.local)
}

// SetLocal changes what the launcher knows about a mod.
func (s *Store) SetLocal(id string, fn func(*Local)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.setLocal(id, fn)
}

// Adopt gives owner the mods of removed profiles.
func (s *Store) Adopt(owner string, from ...string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	changed := false
	for id, l := range s.local {
		if l.Owner != owner && slices.Contains(from, l.Owner) {
			l.Owner, changed = owner, true
			s.local[id] = l
		}
	}
	if !changed {
		return nil
	}
	return writeJSON(s.localFile(), s.local)
}

// Create starts an empty mod.
func (s *Store) Create(owner, name, modID string) (Mod, error) {
	now := time.Now()
	p := Project{Name: strings.TrimSpace(name), ModID: modID, Package: packageFor(owner, modID), Loader: Loader, Minecraft: Minecraft,
		Version: "1.0.0", Author: owner, License: "All rights reserved", CreatedAt: now, UpdatedAt: now}
	if err := p.check(); err != nil {
		return Mod{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.freeModID(owner, modID); err != nil {
		return Mod{}, err
	}
	id := texpack.NewID(name)
	if err := errors.Join(writeJSON(filepath.Join(s.Dir(id), "udeos.json"), p), scaffold(s.Dir(id), p)); err != nil {
		_ = os.RemoveAll(s.Dir(id))
		return Mod{}, err
	}
	s.local[id] = Local{Owner: owner, Trusted: true}
	return Mod{ID: id, Project: p, Local: s.local[id]}, writeJSON(s.localFile(), s.local)
}

func (s *Store) freeModID(owner, modID string) error {
	for id, l := range s.local {
		if m, err := s.get(id); err == nil && l.Owner == owner && m.ModID == modID {
			return fmt.Errorf("you already have a mod with the ID %s: %s", modID, m.Name)
		}
	}
	return nil
}

// maxProject is far more than a project's own files take; build and .gradle are not copied.
const maxProject = 512 << 20

// Import copies a project folder made in Udeos, perhaps by somebody else, who is not trusted yet.
func (s *Store) Import(owner, src string) (Mod, error) {
	p, err := readProject(src)
	if err != nil {
		return Mod{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.freeModID(owner, p.ModID); err != nil {
		return Mod{}, err
	}
	id, size := texpack.NewID(p.Name), int64(0)
	err = filepath.WalkDir(src, func(file string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(src, file)
		if d.IsDir() {
			if rel == "build" || rel == ".gradle" || d.Name() == ".git" {
				return fs.SkipDir
			}
			return nil
		}
		if !d.Type().IsRegular() { // a link could point anywhere on this computer
			return nil
		}
		st, err := d.Info()
		if err != nil {
			return err
		}
		if size += st.Size(); size > maxProject {
			return errors.New("this project is larger than 512 MB")
		}
		raw, err := os.ReadFile(file)
		if err != nil {
			return err
		}
		return texpack.WriteFile(filepath.Join(s.Dir(id), rel), raw)
	})
	if err != nil {
		_ = os.RemoveAll(s.Dir(id))
		return Mod{}, err
	}
	s.local[id] = Local{Owner: owner}
	return Mod{ID: id, Project: p, Local: s.local[id]}, writeJSON(s.localFile(), s.local)
}

// Info is what the player can change about a mod. The mod ID stays: worlds know its blocks by it.
type Info struct {
	Name        string `json:"name"`
	Version     string `json:"version"`
	Description string `json:"description"`
	Author      string `json:"author"`
	License     string `json:"license"`
}

// SetInfo changes it.
func (s *Store) SetInfo(id string, i Info) error {
	return s.change(id, func(p *Project) error {
		p.Name, p.Version, p.Description, p.Author, p.License = strings.TrimSpace(i.Name), strings.TrimSpace(i.Version), strings.TrimSpace(i.Description), strings.TrimSpace(i.Author), strings.TrimSpace(i.License)
		return p.check()
	})
}

// change applies fn to a project and saves it.
func (s *Store) change(id string, fn func(*Project) error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	m, err := s.get(id)
	if err != nil {
		return err
	}
	if err := fn(&m.Project); err != nil {
		return err
	}
	m.UpdatedAt = time.Now()
	return writeJSON(filepath.Join(s.Dir(id), "udeos.json"), m.Project)
}

// Delete removes a mod and everything in its folder.
func (s *Store) Delete(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.local[id]; !ok {
		return ErrNotFound
	}
	if err := os.RemoveAll(s.Dir(id)); err != nil {
		return err
	}
	delete(s.local, id)
	return writeJSON(s.localFile(), s.local)
}

// ── Names ──

var (
	modIDRe   = regexp.MustCompile(`^[a-z][a-z0-9_]{1,40}$`)
	idRe      = regexp.MustCompile(`^[a-z][a-z0-9_]{0,40}$`)
	packageRe = regexp.MustCompile(`^[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*){1,4}$`)
	versionRe = regexp.MustCompile(`^[0-9]+\.[0-9]+(\.[0-9]+)?([-+][0-9A-Za-z.]+)?$`)
	numberRe  = regexp.MustCompile(`^[a-z][a-z0-9_]{0,30}$`)
	slotRe    = regexp.MustCompile(`^[a-z][a-z0-9_]{0,40}/[a-z][a-z0-9_]{0,30}$`)
	refRe     = regexp.MustCompile(`^[a-z0-9_.-]+:[a-z0-9_./-]+$`)
	localeRe  = regexp.MustCompile(`^[a-z]{2,3}_[a-z]{2,4}$`)
)

// taken are mod IDs that mean something else to the game or the loader.
var taken = []string{"minecraft", "java", "fabric", "fabricloader", "fabric_api", "realms", "udeos"}

// keywords cannot be a part of a Java package.
var keywords = strings.Fields("abstract assert boolean break byte case catch char class const continue default do double else enum extends false final finally float for goto if implements import instanceof int interface long native new null package private protected public return short static strictfp super switch synchronized this throw throws transient true try void volatile while _")

func packageFor(owner, modID string) string {
	part := func(s string) string {
		if s[0] >= '0' && s[0] <= '9' || slices.Contains(keywords, s) {
			return "_" + s
		}
		return s
	}
	return "com." + part(strings.ToLower(owner)) + "." + part(modID)
}

func (p Project) check() error {
	switch n := len([]rune(p.Name)); {
	case n < 1 || n > 48:
		return errors.New("the mod name must be 1-48 characters")
	case !modIDRe.MatchString(p.ModID):
		return errors.New("the mod ID must start with a letter and have 2-41 small letters, digits or _")
	case slices.Contains(taken, p.ModID):
		return fmt.Errorf("the mod ID %s is already used by the game", p.ModID)
	case !packageRe.MatchString(p.Package) || slices.ContainsFunc(strings.Split(p.Package, "."), func(s string) bool { return slices.Contains(keywords, s) }):
		return errors.New("this mod's Java package is not valid")
	case p.Loader != Loader || p.Minecraft != Minecraft:
		return fmt.Errorf("this mod is for %s on Minecraft %s; this launcher makes mods for %s on %s", p.Loader, p.Minecraft, Loader, Minecraft)
	case !versionRe.MatchString(p.Version):
		return errors.New("the version must look like 1.0.0")
	}
	return nil
}

// ── Elements ──

func (s *Store) elementFile(id, el string) string {
	return filepath.Join(s.Dir(id), "elements", el+".json")
}

func (s *Store) elements(id string) ([]Element, error) {
	files, _ := filepath.Glob(filepath.Join(s.Dir(id), "elements", "*.json"))
	out := []Element{}
	for _, f := range files {
		raw, err := os.ReadFile(f)
		if err != nil {
			return nil, err
		}
		var e Element
		name := strings.TrimSuffix(filepath.Base(f), ".json")
		if err := json.Unmarshal(raw, &e); err != nil || e.ID != name {
			return nil, fmt.Errorf("elements/%s.json is damaged", name)
		}
		if err := e.check(); err != nil {
			return nil, fmt.Errorf("%s: %w", name, err)
		}
		out = append(out, e)
	}
	return out, s.followNames(id, out)
}

// Elements returns everything in a mod, by name.
func (s *Store) Elements(id string) ([]Element, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := s.get(id); err != nil {
		return nil, err
	}
	return s.elements(id)
}

// reserved are IDs whose class or constant the launcher writes too, in some mods: LargeBlock, ModBlocks.MEMORY and
// ModGuis.ALL. Only new elements are refused: a mod that already has one builds while it does not need the launcher's, and one
// with a block called memory always does (generator.memory).
var reserved = map[string][]string{"block": {"large", "memory"}, "gui": {"all"}}

// AddElement puts a new block, item or recipe in the mod, with sensible values.
func (s *Store) AddElement(id, kind, el, name string) (Element, error) {
	e := Element{ID: el, Kind: kind, Names: map[string]string{"en_us": strings.TrimSpace(name)}, Tab: "own", Hardness: 1.5, Blast: 6, Sound: "stone", Stack: 64, Rarity: "common",
		Drop: Drop{What: "self", Min: 1, Max: 1}, Recipe: Recipe{Type: "shaped", Grid: make([]string, 9), Count: 1, Seconds: 10}, Mob: newMob()}
	if err := e.check(); err != nil {
		return e, err
	}
	if slices.Contains(reserved[kind], strings.ReplaceAll(el, "_", "")) {
		return e, fmt.Errorf("the ID %s is taken: the mod uses it for something of its own. Choose another one, such as my_%s", el, el)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := s.get(id); err != nil {
		return e, err
	}
	all, err := s.elements(id)
	if err != nil {
		return e, err
	}
	for _, o := range all {
		// Without _ too: ruby_ore and rubyore would be files that differ only in capitals, which Windows and macOS mix up.
		if strings.ReplaceAll(o.ID, "_", "") == strings.ReplaceAll(el, "_", "") {
			return e, fmt.Errorf("this mod already has %s", o.ID)
		}
		if kind == "mob" && o.ID == eggID(e) || o.Kind == "mob" && el == eggID(o) {
			return e, fmt.Errorf("%s would be the name of a mob's egg too", eggID(e))
		}
	}
	return e, s.touch(id, writeJSON(s.elementFile(id, el), e))
}

func (s *Store) touch(id string, err error) error {
	if err != nil {
		return err
	}
	m, err := s.get(id)
	if err != nil {
		return err
	}
	m.UpdatedAt = time.Now()
	return writeJSON(filepath.Join(s.Dir(id), "udeos.json"), m.Project)
}

// SaveElement replaces an element's settings. Its ID and kind stay.
func (s *Store) SaveElement(id string, e Element) error {
	if err := e.check(); err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := s.get(id); err != nil {
		return err
	}
	var old Element
	raw, err := os.ReadFile(s.elementFile(id, e.ID))
	if err != nil || json.Unmarshal(raw, &old) != nil || old.Kind != e.Kind {
		return fmt.Errorf("this mod has no %s called %s", e.Kind, e.ID)
	}
	return s.touch(id, writeJSON(s.elementFile(id, e.ID), e))
}

// DeleteElement takes an element out of the mod. Its class in src/main goes too, unless the creator wrote in it.
func (s *Store) DeleteElement(id, el string) error {
	if !idRe.MatchString(el) {
		return ErrNotFound
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	m, err := s.get(id)
	if err != nil {
		return err
	}
	all, err := s.elements(id)
	if err != nil {
		return err
	}
	i := slices.IndexFunc(all, func(e Element) bool { return e.ID == el })
	if i < 0 {
		return ErrNotFound
	}
	code, err := s.code(m, all)
	if err != nil {
		return err
	}
	for _, at := range append(code.Changed, code.Locked...) {
		if at.Element == el {
			return fmt.Errorf("you changed %s by hand. Restore it first", at.File)
		}
	}
	if file, stub := creatorClass(m.Project, all[i]); file != "" {
		have, err := os.ReadFile(filepath.Join(s.Dir(id), filepath.FromSlash(file)))
		if err == nil && !bytes.Equal(have, stub) {
			return fmt.Errorf("you wrote code in %s. Move or delete that file first", file)
		}
		_ = os.Remove(filepath.Join(s.Dir(id), filepath.FromSlash(file)))
	}
	for _, name := range []string{el, wornName(el)} {
		_ = os.Remove(s.picture(id, name))
		_ = os.Remove(s.layers(id, name))
	}
	return s.touch(id, os.Remove(s.elementFile(id, el)))
}

// ── Pictures ──

func (s *Store) picture(id, el string) string {
	return filepath.Join(s.Dir(id), "pictures", el+".png")
}
func (s *Store) layers(id, el string) string {
	return filepath.Join(s.Dir(id), "pictures", el+".json")
}

// IconName is the picture of the mod itself. No element can have it: names have no dash.
const IconName = "mod-icon"

func pictureName(el string) bool {
	return el == IconName || idRe.MatchString(strings.TrimSuffix(el, wornName("")))
}

// Picture returns an item's own picture (or, as <id>-worn, how armor looks when worn) and the editor's layers; os.ErrNotExist when it has none.
func (s *Store) Picture(id, el string) (raw []byte, layers string, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.pictureOf(id, el)
}

func (s *Store) pictureOf(id, el string) (raw []byte, layers string, err error) {
	if _, ok := s.local[id]; !ok || !pictureName(el) {
		return nil, "", ErrNotFound
	}
	if raw, err = os.ReadFile(s.picture(id, el)); err != nil {
		return nil, "", err
	}
	l, _ := os.ReadFile(s.layers(id, el))
	return raw, string(l), nil
}

// SavePicture stores an item's own picture, base64.
func (s *Store) SavePicture(id, el, data, layers string) error {
	raw, err := base64.StdEncoding.DecodeString(data)
	if err != nil {
		return errors.New("a picture must be a PNG image")
	}
	if c, err := png.DecodeConfig(bytes.NewReader(raw)); err != nil || c.Width > 1024 || c.Height > 1024 {
		return errors.New("a picture must be a PNG up to 1024 pixels wide")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.local[id]; !ok || !pictureName(el) {
		return ErrNotFound
	}
	if layers == "" {
		_ = os.Remove(s.layers(id, el))
	} else if err := texpack.WriteFile(s.layers(id, el), []byte(layers)); err != nil {
		return err
	}
	return s.touch(id, texpack.WriteFile(s.picture(id, el), raw))
}

// model returns a model as the library has it now, keeping a copy in the
// project; the copy serves when the library does not have it (any more).
func (s *Store) model(id, model string) (models.Model, error) {
	copyFile := filepath.Join(s.Dir(id), "models", model+".json")
	if model == "" || model != filepath.Base(model) {
		return models.Model{}, models.ErrNotFound
	}
	if m, err := s.Models.Get(model); err == nil {
		m.Layers = ""
		return m, writeJSON(copyFile, m)
	}
	var m models.Model
	raw, err := os.ReadFile(copyFile)
	if err != nil {
		return m, models.ErrNotFound
	}
	if err := json.Unmarshal(raw, &m); err != nil {
		return m, err
	}
	return m, m.Work.Check()
}

// gui is the same for a GUI.
func (s *Store) gui(id, gui string) (guis.GUI, error) {
	if g, err := s.Guis.Get(gui); err == nil {
		g.Layers = ""
		return g, writeJSON(s.guiFile(id, gui), g)
	}
	return s.guiCopy(id, gui)
}

func (s *Store) guiFile(id, gui string) string {
	return filepath.Join(s.Dir(id), "guis", gui+".json")
}

// guiCopy is the copy a project keeps, as the GUI was when the launcher last looked at the mod.
func (s *Store) guiCopy(id, gui string) (guis.GUI, error) {
	if gui == "" || gui != filepath.Base(gui) {
		return guis.GUI{}, library.ErrNotFound
	}
	var g guis.GUI
	raw, err := os.ReadFile(s.guiFile(id, gui))
	if err != nil {
		return g, library.ErrNotFound
	}
	if err := json.Unmarshal(raw, &g); err != nil {
		return g, err
	}
	return g, g.Work.Check()
}

// Gui returns a GUI as this mod will use it.
func (s *Store) Gui(id, gui string) (guis.GUI, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.local[id]; !ok {
		return guis.GUI{}, ErrNotFound
	}
	return s.gui(id, gui)
}

// Model returns a model as this mod will use it.
func (s *Store) Model(id, model string) (models.Model, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.local[id]; !ok {
		return models.Model{}, ErrNotFound
	}
	return s.model(id, model)
}
