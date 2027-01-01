package guis

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/png"
	"maps"
	"path/filepath"
	"slices"
	"testing"
)

func work(pieces ...Piece) Work {
	var b bytes.Buffer
	_ = png.Encode(&b, image.NewRGBA(image.Rect(0, 0, 176, 166)))
	pic := base64.StdEncoding.EncodeToString(b.Bytes())
	return Work{W: 176, H: 166, Slots: true, Look: json.RawMessage(`{}`), PNG: pic, Layers: "L", Background: pic, Filled: pic, Pieces: pieces}
}

func TestStore(t *testing.T) {
	s := Open(filepath.Join(t.TempDir(), "guis"))
	button := Piece{Name: "go", Kind: "button", X: 5, Y: 5, W: 60, H: 20, Text: "Go"}
	slots := Piece{Name: "in", Kind: "slots", W: 36, H: 18, Cols: 2, Rows: 1, Role: "input", Accepts: []string{"minecraft:coal"}}
	bag := Piece{Name: "bag", Kind: "inventory", W: 162, H: 76}
	g, err := s.Create("Ana", "Press", work(button, slots, bag))
	if err != nil {
		t.Fatal(err)
	}
	if got, err := s.Get(g.ID); err != nil || len(got.Pieces) != 3 || got.Layers != "L" {
		t.Fatalf("get: %+v, %v", got, err)
	}
	if l := s.List("Ana"); len(l) != 1 || l[0].Layers != "" {
		t.Fatalf("list: %+v", l)
	}
	with := func(p Piece, fn func(*Piece)) Work { fn(&p); return work(p) }
	small, noPicture, noSlots := work(), work(), work(slots)
	small.W, noPicture.Background, noSlots.Slots = 4, "bm8=", false
	for name, w := range map[string]Work{
		"tiny": small, "without a picture": noPicture, "slots in one without them": noSlots,
		"twice the same name": work(button, button), "two inventories": work(bag, func() Piece { b := bag; b.Name = "bag2"; return b }()),
		"name that is code":    with(button, func(p *Piece) { p.Name = `x"); evil("` }),
		"color that is code":   with(button, func(p *Piece) { p.Color = "0); evil(" }),
		"unknown kind":         with(button, func(p *Piece) { p.Kind = "web" }),
		"item that is code":    with(slots, func(p *Piece) { p.Accepts = []string{`a"b`} }),
		"unknown role":         with(slots, func(p *Piece) { p.Role = "x" }),
		"huge grid":            with(slots, func(p *Piece) { p.Cols = 1000 }),
		"bar that never fills": {W: 176, H: 166, PNG: g.PNG, Background: g.PNG, Filled: g.PNG, Pieces: []Piece{{Name: "b", Kind: "bar", W: 5, H: 5, Dir: "up", Shape: "bar"}}},
	} {
		if s.Save(g.ID, w) == nil {
			t.Errorf("a GUI that is %s was saved", name)
		}
	}
	if got := Numbers("Made {made} of {total}, {Not this} {}"); !slices.Equal(got, []string{"made", "total"}) {
		t.Errorf("numbers: %v", got)
	}
}

// A piece keeps its ID whatever it is called, however the editor saves it.
func TestRenamed(t *testing.T) {
	s := Open(filepath.Join(t.TempDir(), "guis"))
	piece := func(name string) Piece { return Piece{Name: name, Kind: "button", X: 5, Y: 5, W: 60, H: 20} }
	g, err := s.Create("Ana", "Press", work(piece("a"), piece("b")))
	if err != nil {
		t.Fatal(err)
	}
	first, _ := s.Get(g.ID)
	// edit is the editor: it has the pieces as it read them, and what the user did to them since.
	edit := first.Pieces
	save := func(fn func()) {
		t.Helper()
		edit = slices.Clone(edit)
		fn()
		if err := s.Save(g.ID, work(edit...)); err != nil {
			t.Fatal(err)
		}
	}
	check := func(what string, want map[string]string) {
		t.Helper()
		now, _ := s.Get(g.ID)
		got := map[string]string{}
		for old, p := range Renamed(first.Pieces, now.Pieces) {
			got[old] = p.Name
		}
		if !maps.Equal(got, want) {
			t.Errorf("%s: %v, not %v", what, got, want)
		}
	}
	save(func() { edit[0].Name, edit[0].X = "ore", 50; edit = append(edit, piece("a")) })
	check("renamed and moved, and a new one with its old name", map[string]string{"a": "ore"})
	save(func() { edit[0].Name, edit[2].Name = "b2", "x" })
	save(func() { edit[0].Name, edit[1].Name = "b", "a" })
	check("two that took each other's names", map[string]string{"a": "b", "b": "a"})
	before := edit
	save(func() { edit = first.Pieces })
	check("undone", map[string]string{})
	edit = before
	save(func() {})
	check("and done again", map[string]string{"a": "b", "b": "a"})

	edit = first.Pieces
	save(func() { c := edit[0]; c.Name = "a_2"; edit = append(edit, c) }) // a copy comes with everything of the piece
	check("copied", map[string]string{})
	save(func() { edit = edit[1:] })
	check("and the first one deleted", map[string]string{})

	// GUIs saved before pieces had an ID.
	old := []Piece{piece("a"), piece("b")}
	if r := Renamed(old, []Piece{old[1], old[0]}); len(r) != 0 {
		t.Errorf("only brought forward: %v", r)
	}
	if got := identify([]Piece{{Name: "ore", ID: "a"}, old[1]}, known(old)); got[0].ID != "a" || got[1].ID != "b" {
		t.Errorf("an old one: %v", got)
	}
}
