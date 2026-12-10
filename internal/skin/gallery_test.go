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
	g.APIURL, g.TexturesURL = srv.URL, srv.URL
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
	if p.Next != 48 {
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
