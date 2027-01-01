// Package guis stores the GUIs being made in Develop: a screen of the game made
// of pieces (slots, buttons, bars) on a background.
package guis

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image/png"
	"regexp"
	"slices"
	"strings"

	"udeos/launcher/internal/library"
	"udeos/launcher/internal/texpack"
)

// GUI is one being made, in <id>/gui.json.
type GUI struct {
	library.Meta
	Work
}

// Work is what the editor saves.
type Work struct {
	W int `json:"w"` // in the game's own pixels
	H int `json:"h"`
	// Slots: it holds items. Without, it is a book, a menu or settings.
	Slots  bool            `json:"slots"`
	Pieces []Piece         `json:"pieces"`
	Look   json.RawMessage `json:"look"`   // the panel's and slots' look, the editor's own
	PNG    string          `json:"png"`    // what was painted on the panel, base64
	Layers string          `json:"layers"` // its layers, "" when flat
	// Background is everything that does not move, and Filled the bars when they are full: what the game draws.
	Background string `json:"background"`
	Filled     string `json:"filled"`
}

// Piece is one thing on a GUI. Only the fields of its kind mean something.
type Piece struct {
	Name string `json:"name"` // what a mod finds it by
	// ID stays when the name changes, so mods can follow it. Save gives it, and the editor hands it back.
	ID   string `json:"id,omitempty"`
	Kind string `json:"kind"` // see kinds
	X    int    `json:"x"`
	Y    int    `json:"y"`
	W    int    `json:"w"`
	H    int    `json:"h"`

	Cols    int      `json:"cols,omitempty"` // slots
	Rows    int      `json:"rows,omitempty"`
	Role    string   `json:"role,omitempty"`    // storage | input | output | fuel
	Accepts []string `json:"accepts,omitempty"` // items; none is any

	Text  string `json:"text,omitempty"`  // label, button, tooltip; {name} is a stored number
	Color string `json:"color,omitempty"` // label, bar: #rrggbb
	Align string `json:"align,omitempty"` // left | center | right

	Dir   string `json:"dir,omitempty"`   // bar: right | left | up | down
	Shape string `json:"shape,omitempty"` // bar: bar | arrow
	Max   int    `json:"max,omitempty"`   // bar: the number at which it is full

	Image string `json:"image,omitempty"` // image: base64 PNG, already in Background
}

var (
	kinds  = strings.Fields("slots inventory label button image bar textbox switch tooltip")
	nameRe = regexp.MustCompile(`^[a-z][a-z0-9_]{0,30}$`)
	refRe  = regexp.MustCompile(`^[a-z0-9_.-]+:[a-z0-9_./-]+$`)
	colRe  = regexp.MustCompile(`^#[0-9a-f]{6}$`)
)

// Limits: the game draws a screen from a 256 pixel picture, and more than this many slots do not fit one.
const (
	MaxSide  = 256
	maxSlots = 200
	maxFile  = 64 << 20
)

func in(v string, list ...string) bool { return slices.Contains(list, v) }

// Check refuses what the game or the launcher could not use.
func (w Work) Check() error {
	if w.W < 16 || w.H < 16 || w.W > MaxSide || w.H > MaxSide {
		return fmt.Errorf("a GUI must be between 16 and %d pixels on each side", MaxSide)
	}
	if len(w.Look)+len(w.Layers) > maxFile {
		return errors.New("this background has too many large layers: merge some")
	}
	for _, p := range []string{w.PNG, w.Background, w.Filled} {
		raw, err := base64.StdEncoding.DecodeString(p)
		if err != nil {
			return errors.New("a background must be a PNG image")
		}
		if c, err := png.DecodeConfig(bytes.NewReader(raw)); err != nil || c.Width > 1024 || c.Height > 1024 {
			return errors.New("a background must be a PNG up to 1024 pixels wide")
		}
	}
	names, total, inventories := map[string]bool{}, 0, 0
	for _, p := range w.Pieces {
		if !in(p.Kind, kinds...) {
			return errors.New("unknown kind of piece")
		}
		if !nameRe.MatchString(p.Name) {
			return fmt.Errorf("%q cannot be a piece's name: use small letters, digits and _", p.Name)
		}
		if names[p.Name] {
			return fmt.Errorf("two pieces are called %s", p.Name)
		}
		names[p.Name] = true
		if p.X < -MaxSide || p.Y < -MaxSide || p.X > MaxSide*2 || p.Y > MaxSide*2 || p.W < 1 || p.H < 1 || p.W > MaxSide || p.H > MaxSide {
			return fmt.Errorf("%s is not on the GUI", p.Name)
		}
		if len([]rune(p.Text)) > 256 || (p.Color != "" && !colRe.MatchString(p.Color)) {
			return fmt.Errorf("%s has a text or color that cannot be used", p.Name)
		}
		switch p.Kind {
		case "slots":
			if p.Cols < 1 || p.Rows < 1 || p.Cols > 14 || p.Rows > 14 || !in(p.Role, "storage", "input", "output", "fuel") {
				return fmt.Errorf("%s is not a grid of slots", p.Name)
			}
			total += p.Cols * p.Rows
			for _, a := range p.Accepts {
				if !refRe.MatchString(a) {
					return fmt.Errorf("%q is not an item", a)
				}
			}
		case "inventory":
			inventories++
		case "bar":
			if p.Max < 1 || p.Max > 30000 || !in(p.Dir, "right", "left", "up", "down") || !in(p.Shape, "bar", "arrow") {
				return fmt.Errorf("%s is not a bar", p.Name)
			}
		case "label":
			if !in(p.Align, "left", "center", "right") {
				return fmt.Errorf("%s is not a label", p.Name)
			}
		}
	}
	if total > maxSlots || inventories > 1 {
		return fmt.Errorf("a GUI has at most %d slots and one player inventory", maxSlots)
	}
	if !w.Slots && total+inventories > 0 {
		return errors.New("this GUI is made without slots")
	}
	return nil
}

var numberRe = regexp.MustCompile(`\{([a-z][a-z0-9_]{0,30})\}`)

// Numbers are the stored numbers a text shows, in order.
func Numbers(text string) []string {
	var out []string
	for _, m := range numberRe.FindAllStringSubmatch(text, -1) {
		out = append(out, m[1])
	}
	return out
}

// Store owns the guis folder.
type Store struct {
	library.Store[GUI, *GUI]
}

// Open returns the store of a folder, which need not exist yet.
func Open(dir string) *Store {
	return &Store{library.Store[GUI, *GUI]{Dir: dir, File: "gui.json", Check: func(g *GUI) error { return g.Work.Check() }, Light: func(g *GUI) { g.Layers = "" }}}
}

// Create adds a GUI.
func (s *Store) Create(owner, name string, w Work) (GUI, error) {
	w.Pieces = known(w.Pieces)
	return s.Store.Create(owner, name, GUI{Work: w})
}

// Get returns a GUI with everything in it.
func (s *Store) Get(id string) (GUI, error) {
	g, err := s.Store.Get(id)
	g.Pieces = known(g.Pieces)
	return g, err
}

// Save replaces what the editor saved.
func (s *Store) Save(id string, w Work) error {
	return s.Update(id, func(g *GUI) {
		w.Pieces = identify(w.Pieces, known(g.Pieces))
		g.Work = w
	})
}

// known gives pieces saved before they had an ID their name as one.
func known(pieces []Piece) []Piece {
	out := slices.Clone(pieces)
	for i, p := range out {
		if p.ID == "" {
			out[i].ID = p.Name
		}
	}
	return out
}

// identify gives an ID to new pieces, and to the copy of a piece, which comes with the ID of the one it was made from.
// was are the pieces as they were saved last.
func identify(pieces, was []Piece) []Piece {
	out, had, sent, used := slices.Clone(pieces), map[string]string{}, map[string]int{}, map[string]bool{}
	for _, p := range was {
		had[p.Name] = p.ID
	}
	for _, p := range out {
		sent[p.ID]++
	}
	done := make([]bool, len(out))
	for i, p := range out { // the same name is the same piece, unless another one says it was
		if id := had[p.Name]; id != "" && (id == p.ID || sent[id] == 0) {
			out[i].ID, used[id], done[i] = id, true, true
		}
	}
	for i, p := range out {
		if !done[i] && (p.ID == "" || used[p.ID]) {
			out[i].ID = texpack.NewID(p.Name)
		}
		used[out[i].ID] = true
	}
	return out
}

// Renamed tells which pieces are called something else now: the old name of each, and the piece as it is.
func Renamed(was, now []Piece) map[string]Piece {
	byID, out := map[string]Piece{}, map[string]Piece{}
	for _, p := range known(now) {
		byID[p.ID] = p
	}
	for _, p := range known(was) {
		if n, ok := byID[p.ID]; ok && n.Name != p.Name {
			out[p.Name] = n
		}
	}
	return out
}
