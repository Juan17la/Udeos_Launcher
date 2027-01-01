package guis

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/png"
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
