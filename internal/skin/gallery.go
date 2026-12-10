package skin

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"time"

	"udeos/launcher/internal/mojang"
)

// Gallery browses the public skins of laby.net. It needs no key: laby.net
// gives each visitor's own connection its budget, which suits a launcher every
// player runs at home. Its fair use rules ask to load live (nothing is cached
// on disk here) and to credit the source (the Skins page links to it).
type Gallery struct {
	Client      *mojang.Client
	APIURL      string // https://laby.net/api/v3
	TexturesURL string // https://texture.laby.net
}

// NewGallery wires the laby.net gallery.
func NewGallery() *Gallery {
	c := mojang.NewClient()
	c.HTTP.Timeout = 15 * time.Second
	return &Gallery{Client: c, APIURL: "https://laby.net/api/v3", TexturesURL: "https://texture.laby.net"}
}

const (
	// galleryPage is how many skins one request asks for.
	galleryPage = 24
	// galleryEnd is how far laby.net lets visitors without an account page.
	galleryEnd = 1000
)

// GallerySkin is one skin of the gallery: enough for a card, not the picture itself.
type GallerySkin struct {
	Hash  string `json:"hash"`
	Name  string `json:"name"`  // its most telling tag ("Knight"); "" when it has none
	Model string `json:"model"` // Classic | Slim
	Uses  int    `json:"uses"`  // players seen wearing it
	Image string `json:"image"` // address of a ready-made render
}

// GalleryPage is one page of skins; Next is the offset of the following one, 0 = no more.
type GalleryPage struct {
	Skins []GallerySkin `json:"skins"`
	Next  int           `json:"next"`
}

// adult matches tags that have no place in a launcher children use. Players
// tag the skins, so it catches what is labelled, not everything.
var adult = regexp.MustCompile(`(?i)\b(nud(e|es|ity)|naked|nsfw|sex\w*|porn\w*|hentai|bikinis?|lingerie|underwear|panties|thong|topless|strippers?|boobs?|desnud\w*|ropa interior)\b`)

var imageHash = regexp.MustCompile(`^[0-9a-f]{32}$`)

// Search lists skins by tag ("" = all), most worn first or, with trending,
// the ones spreading right now.
func (g *Gallery) Search(ctx context.Context, text string, trending bool, offset int) (GalleryPage, error) {
	out := GalleryPage{Skins: []GallerySkin{}}
	if adult.MatchString(text) || offset < 0 || offset >= galleryEnd {
		return out, nil
	}
	order := "most_used"
	if trending {
		order = "trending"
	}
	var raw struct {
		Results []struct {
			Hash    string   `json:"image_hash"`
			Uses    int      `json:"use_count"`
			Tags    string   `json:"tags"`
			TopTags []string `json:"top_tags"`
			Slim    bool     `json:"slim"`
		} `json:"results"`
	}
	u := fmt.Sprintf("%s/search/textures/skin?size=%d&offset=%d&order=%s&input=%s", g.APIURL, galleryPage, offset, order, url.QueryEscape(strings.TrimSpace(text)))
	if err := g.Client.GetJSON(ctx, u, &raw); err != nil {
		return out, galleryError(err)
	}
	for _, r := range raw.Results {
		if !imageHash.MatchString(r.Hash) || adult.MatchString(r.Tags+" "+strings.Join(r.TopTags, " ")) {
			continue
		}
		s := GallerySkin{Hash: r.Hash, Model: Classic, Uses: r.Uses, Image: g.APIURL + "/render/skin/" + r.Hash + ".webp?width=256&height=256"}
		if r.Slim {
			s.Model = Slim
		}
		s.Name = tagName(r.TopTags)
		out.Skins = append(out.Skins, s)
	}
	// Counted before filtering: a page with hidden skins is still a full page.
	if next := offset + galleryPage; len(raw.Results) == galleryPage && next < galleryEnd {
		out.Next = next
	}
	return out, nil
}

// vague tags sit on a large share of the skins, so they name none of them.
var vague = regexp.MustCompile(`(?i)^(boy|girl|man|men|male|female|guy|steve|alex|skin|default|standard|classic|slim|thin|new|minecraft|cool|cute|((classic|slim|thin) )?model)$`)

// tagName picks the name of a skin from its tags, most common first: the
// first that says something about it, else the first.
func tagName(tags []string) string {
	for _, t := range tags {
		if !vague.MatchString(strings.TrimSpace(t)) {
			return t
		}
	}
	if len(tags) > 0 {
		return tags[0]
	}
	return ""
}

// PNG downloads a gallery skin's picture, as it was uploaded (see Normalize).
func (g *Gallery) PNG(ctx context.Context, hash string) ([]byte, error) {
	if !imageHash.MatchString(hash) {
		return nil, errors.New("skin not found")
	}
	raw, err := g.Client.GetBytes(ctx, g.TexturesURL+"/"+hash+".png")
	if err != nil {
		return nil, galleryError(err)
	}
	return raw, nil
}

func galleryError(err error) error {
	if strings.Contains(err.Error(), "429") {
		return fmt.Errorf("laby.net rate limit reached: %w", err)
	}
	return fmt.Errorf("cannot reach laby.net: %w", err)
}
