package skin

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"sync"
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
	NamesURL    string // Mojang's nickname → account id lookup
}

// NewGallery wires the laby.net gallery.
func NewGallery() *Gallery {
	c := mojang.NewClient()
	c.HTTP.Timeout = 15 * time.Second
	return &Gallery{Client: c, APIURL: "https://laby.net/api/v3", TexturesURL: "https://texture.laby.net",
		NamesURL: "https://api.mojang.com/users/profiles/minecraft"}
}

const (
	// galleryPage is how many skins one request asks for.
	galleryPage = 48
	// wordPage is how many are looked through per word when the whole phrase finds little.
	wordPage = 100
	// playerSkins is how many of a player's latest skins are shown.
	playerSkins = 12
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
	// Player is the player with the searched nickname ("" = nobody, or not the
	// first page) and PlayerSkins what they wear and wore, latest first.
	Player      string        `json:"player"`
	PlayerSkins []GallerySkin `json:"playerSkins"`
}

// adult matches tags that have no place in a launcher children use. Players
// tag the skins, so it catches what is labelled, not everything.
var adult = regexp.MustCompile(`(?i)\b(nud(e|es|ity)|naked|nsfw|sex\w*|porn\w*|hentai|bikinis?|lingerie|underwear|panties|thong|topless|strippers?|boobs?|desnud\w*|ropa interior)\b`)

var imageHash = regexp.MustCompile(`^[0-9a-f]{32}$`)

var nickname = regexp.MustCompile(`^[A-Za-z0-9_]{2,16}$`)

// Search lists skins by tag ("" = all), most worn first or, with trending,
// the ones spreading right now. The first page also has the skins of the player
// with that nickname, and when a phrase finds little, skins for its words.
func (g *Gallery) Search(ctx context.Context, text string, trending bool, offset int) (GalleryPage, error) {
	text = strings.TrimSpace(text)
	out := GalleryPage{Skins: []GallerySkin{}, PlayerSkins: []GallerySkin{}}
	if adult.MatchString(text) || offset < 0 || offset >= galleryEnd {
		return out, nil
	}
	var wg sync.WaitGroup
	if offset == 0 && nickname.MatchString(text) {
		wg.Add(1)
		go func() {
			defer wg.Done()
			// An extra: when it fails, the tag results still stand.
			if name, skins, err := g.player(ctx, text); err == nil && len(skins) > 0 {
				out.Player, out.PlayerSkins = name, skins
			}
		}()
	}
	found, raw, err := g.tagged(ctx, text, trending, offset, galleryPage)
	wg.Wait()
	if err != nil {
		if out.Player != "" {
			return out, nil
		}
		return out, err
	}
	for _, f := range found {
		out.Skins = append(out.Skins, f.GallerySkin)
	}
	// Counted before filtering: a page with hidden skins is still a full page.
	if next := offset + galleryPage; raw == galleryPage && next < galleryEnd {
		out.Next = next
	}
	if offset == 0 && raw < galleryPage {
		out.Skins = append(out.Skins, g.byWords(ctx, text, trending, out.Skins)...)
	}
	return out, nil
}

// taggedSkin is a skin with every tag it came with, in lower case.
type taggedSkin struct {
	GallerySkin
	tags string
}

// tagged asks for the skins with exactly this tag; raw is how many came back
// before the unfit ones were left out.
func (g *Gallery) tagged(ctx context.Context, tag string, trending bool, offset, size int) (skins []taggedSkin, raw int, err error) {
	order := "most_used"
	if trending {
		order = "trending"
	}
	var page struct {
		Results []struct {
			Hash    string   `json:"image_hash"`
			Uses    int      `json:"use_count"`
			Tags    string   `json:"tags"`
			TopTags []string `json:"top_tags"`
			Slim    bool     `json:"slim"`
		} `json:"results"`
	}
	u := fmt.Sprintf("%s/search/textures/skin?size=%d&offset=%d&order=%s&input=%s", g.APIURL, size, offset, order, url.QueryEscape(tag))
	if err := g.Client.GetJSON(ctx, u, &page); err != nil {
		return nil, 0, galleryError(err)
	}
	for _, r := range page.Results {
		tags := r.Tags + " " + strings.Join(r.TopTags, " ")
		if !imageHash.MatchString(r.Hash) || adult.MatchString(tags) {
			continue
		}
		skins = append(skins, taggedSkin{g.card(r.Hash, tagName(r.TopTags), r.Slim, r.Uses), strings.ToLower(tags)})
	}
	return skins, len(page.Results), nil
}

func (g *Gallery) card(hash, name string, slim bool, uses int) GallerySkin {
	s := GallerySkin{Hash: hash, Name: name, Model: Classic, Uses: uses, Image: g.APIURL + "/render/skin/" + hash + ".webp?width=256&height=256"}
	if slim {
		s.Model = Slim
	}
	return s
}

// byWords is for phrases nobody used as a tag ("samurai girl"): laby.net only
// matches whole tags, so each word is searched and the skins that fit the most
// words come first. have is left out. A word that fails just adds nothing.
func (g *Gallery) byWords(ctx context.Context, text string, trending bool, have []GallerySkin) []GallerySkin {
	if len(strings.Fields(text)) < 2 {
		return nil
	}
	var words []string
	for _, w := range strings.Fields(strings.ToLower(text)) {
		if len([]rune(w)) > 2 && !slices.Contains(words, w) && len(words) < 4 {
			words = append(words, w)
		}
	}
	pages := make([][]taggedSkin, len(words))
	var wg sync.WaitGroup
	for i, w := range words {
		wg.Add(1)
		go func() { defer wg.Done(); pages[i], _, _ = g.tagged(ctx, w, trending, 0, wordPage) }()
	}
	wg.Wait()
	// A word fits when its own search found the skin (that also covers other
	// languages: laby.net finds Knight for "caballero") or a tag contains it.
	fits := map[string]map[string]bool{}
	var all []GallerySkin
	for i, page := range pages {
		for _, k := range page {
			if fits[k.Hash] == nil {
				fits[k.Hash] = map[string]bool{}
				if !slices.ContainsFunc(have, func(h GallerySkin) bool { return h.Hash == k.Hash }) {
					all = append(all, k.GallerySkin)
				}
			}
			fits[k.Hash][words[i]] = true
			for _, w := range words {
				if strings.Contains(k.tags, w) {
					fits[k.Hash][w] = true
				}
			}
		}
	}
	slices.SortStableFunc(all, func(a, b GallerySkin) int {
		return cmp.Or(cmp.Compare(len(fits[b.Hash]), len(fits[a.Hash])), cmp.Compare(b.Uses, a.Uses))
	})
	return all[:min(len(all), galleryPage)]
}

// player finds the skins of the Minecraft account with exactly this nickname:
// Mojang knows the account, laby.net what it has worn. "" when there is none.
func (g *Gallery) player(ctx context.Context, nick string) (string, []GallerySkin, error) {
	var who struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	}
	if err := g.Client.GetJSON(ctx, g.NamesURL+"/"+nick, &who); err != nil {
		if strings.HasSuffix(err.Error(), "404 Not Found") {
			return "", nil, nil
		}
		return "", nil, err
	}
	if len(who.ID) != 32 {
		return "", nil, errors.New("unexpected account id")
	}
	id := who.ID[:8] + "-" + who.ID[8:12] + "-" + who.ID[12:16] + "-" + who.ID[16:20] + "-" + who.ID[20:]
	var worn struct {
		Skins []struct {
			Hash string `json:"image_hash"`
			Uses int    `json:"use_count"`
			Slim bool   `json:"slim_skin"`
		} `json:"SKIN"`
	}
	if err := g.Client.GetJSON(ctx, g.APIURL+"/user/"+id+"/textures", &worn); err != nil {
		return "", nil, galleryError(err)
	}
	skins := []GallerySkin{}
	for _, k := range worn.Skins {
		if imageHash.MatchString(k.Hash) && len(skins) < playerSkins {
			skins = append(skins, g.card(k.Hash, who.Name, k.Slim, k.Uses))
		}
	}
	return who.Name, skins, nil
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
