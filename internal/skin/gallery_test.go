package skin

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func testGallery(t *testing.T, h http.HandlerFunc) *Gallery {
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	g := NewGallery()
	g.APIURL, g.TexturesURL, g.NamesURL = srv.URL, srv.URL, srv.URL+"/names"
	return g
}

func TestGallerySearch(t *testing.T) {
	asked := ""
	g := testGallery(t, func(w http.ResponseWriter, r *http.Request) {
		asked = r.URL.RawQuery
		rows := []string{
			`{"image_hash":"` + strings.Repeat("a", 32) + `","use_count":7,"tags":"Knight","top_tags":["Knight","Armor"],"slim":true}`,
			`{"image_hash":"` + strings.Repeat("b", 32) + `","use_count":6,"tags":"Meme","top_tags":["Villager","Bikini"]}`, // adult tag
			`{"image_hash":"../../etc","use_count":5,"tags":"Odd","top_tags":[]}`,                                           // not a hash
		}
		for len(rows) < galleryPage {
			rows = append(rows, `{"image_hash":"`+strings.Repeat("c", 32)+`","use_count":1,"tags":"Essex Classic","top_tags":null}`)
		}
		fmt.Fprintf(w, `{"results":[%s]}`, strings.Join(rows, ","))
	})
	p, err := g.Search(context.Background(), " red knight ", true, 24)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(asked, "order=trending") || !strings.Contains(asked, "input=red+knight") || !strings.Contains(asked, "offset=24") {
		t.Errorf("asked %s", asked)
	}
	if len(p.Skins) != galleryPage-2 {
		t.Errorf("%d skins, want the adult and the malformed one left out", len(p.Skins))
	}
	if s := p.Skins[0]; s.Name != "Knight" || s.Model != Slim || s.Uses != 7 {
		t.Errorf("first skin %+v", s)
	}
	if p.Next != 24+galleryPage {
		t.Errorf("next = %d: a full page with hidden skins still has a next one", p.Next)
	}
	// Past what visitors may page, and adult searches: empty, without asking.
	asked = ""
	if p, err = g.Search(context.Background(), "", false, galleryEnd); err != nil || p.Next != 0 || asked != "" {
		t.Errorf("past the end: %+v %v asked %q", p, err, asked)
	}
	if p, err = g.Search(context.Background(), "Sexy girl", false, 0); err != nil || len(p.Skins) != 0 || asked != "" {
		t.Errorf("adult search: %+v %v asked %q", p, err, asked)
	}
}

func TestGalleryFindsPlayers(t *testing.T) {
	g := testGallery(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/names/dream":
			fmt.Fprint(w, `{"id":"ec70bcaf702f4bb8b48d276fa52a780c","name":"Dream"}`)
		case "/user/ec70bcaf-702f-4bb8-b48d-276fa52a780c/textures":
			fmt.Fprintf(w, `{"SKIN":[{"image_hash":"%s","use_count":9,"slim_skin":true,"active":true},{"image_hash":"../x"}]}`, strings.Repeat("d", 32))
		case "/search/textures/skin":
			fmt.Fprint(w, `{"results":[]}`)
		default:
			http.NotFound(w, r)
		}
	})
	p, err := g.Search(context.Background(), "dream", false, 0)
	if err != nil || p.Player != "Dream" || len(p.PlayerSkins) != 1 || p.PlayerSkins[0].Name != "Dream" || p.PlayerSkins[0].Model != Slim {
		t.Errorf("player search: %+v %v", p, err)
	}
	// Nobody has that name, or it cannot be one: no player, no error.
	for _, text := range []string{"nobody", "red knight"} {
		if p, err = g.Search(context.Background(), text, false, 0); err != nil || p.Player != "" {
			t.Errorf("%q: %+v %v", text, p, err)
		}
	}
}

// laby.net only matches whole tags: a phrase nobody used is searched by word, best fit first.
func TestGalleryFallsBackToWords(t *testing.T) {
	row := func(c, tags string, uses int) string {
		return fmt.Sprintf(`{"image_hash":"%s","use_count":%d,"tags":"%s","top_tags":[]}`, strings.Repeat(c, 32), uses, tags)
	}
	g := testGallery(t, func(w http.ResponseWriter, r *http.Request) {
		rows := map[string]string{
			"samurai": row("a", "Samurai", 90) + "," + row("b", "Samurai", 5) + "," + row("c", "Samurai Girls", 1),
			"girl":    row("b", "Girl", 5) + "," + row("d", "Girl", 50),
		}[r.URL.Query().Get("input")]
		fmt.Fprintf(w, `{"results":[%s]}`, rows)
	})
	p, err := g.Search(context.Background(), "Samurai girl", false, 0)
	got := ""
	for _, s := range p.Skins {
		got += s.Hash[:1]
	}
	if err != nil || got != "bcad" || p.Next != 0 {
		t.Errorf("got %q (next %d, %v), want the skins with both words first", got, p.Next, err)
	}
}

func TestTagName(t *testing.T) {
	for _, c := range []struct {
		tags []string
		want string
	}{{[]string{"Boy", "Slim Model", "Santa Hat"}, "Santa Hat"}, {[]string{"Girl", "Cute"}, "Girl"}, {[]string{"Cute Duck"}, "Cute Duck"}, {nil, ""}} {
		if got := tagName(c.tags); got != c.want {
			t.Errorf("%v: %q, want %q", c.tags, got, c.want)
		}
	}
}

func TestGalleryErrors(t *testing.T) {
	hits := 0
	g := testGallery(t, func(w http.ResponseWriter, r *http.Request) {
		hits++
		http.Error(w, "slow down", http.StatusTooManyRequests)
	})
	if _, err := g.Search(context.Background(), "", false, 0); err == nil || !strings.Contains(err.Error(), "rate limit") {
		t.Errorf("429 should read as a rate limit, got %v", err)
	}
	hits = 0
	if _, err := g.PNG(context.Background(), "../secret"); err == nil || hits != 0 {
		t.Errorf("a malformed hash must never reach the network (err %v, hits %d)", err, hits)
	}
}
