package main

import (
	"strings"

	"udeos/launcher/internal/modsearch"
)

// searchSorts are the sort orders the frontend may ask for; relevance (the
// provider's default) is the empty string, anything unknown falls back to it.
var searchSorts = map[string]bool{"downloads": true, "follows": true, "newest": true, "updated": true}

// SearchContent browses one content type (mod, resourcepack, shader,
// modpack) from Modrinth, optionally filtered by Minecraft version, mod
// loader, Modrinth categories (all must match; unknown ones are dropped) and
// side ("client" = only the player needs it, "server" = only the server),
// sorted by sortBy ("" = relevance, downloads, follows, newest, updated).
// Results are cached so the search page keeps working offline.
func (a *App) SearchContent(projectType, text, gameVersion, ldr, sortBy string, categories []string, side string, offset, limit int) (modsearch.Page, error) {
	if !searchSorts[sortBy] {
		sortBy = ""
	}
	q := modsearch.Query{
		Type:        modsearch.ProjectType(projectType),
		Text:        text,
		GameVersion: gameVersion,
		Loader:      strings.ToLower(ldr),
		Index:       sortBy,
		Categories:  a.knownCategories(projectType, categories),
		Side:        side,
		Offset:      offset,
		Limit:       limit,
	}
	return a.launcher.Search.Search(a.ctx, q)
}

// ListSearchGameVersions returns the Minecraft release versions Modrinth has
// content for, to populate the search page's version filter. Modrinth lists
// every snapshot too (~900 entries); the filter has no snapshot toggle, so
// only releases (~100) cross the bridge and become <option>s.
func (a *App) ListSearchGameVersions() ([]modsearch.GameVersion, error) {
	all, err := a.launcher.Search.GameVersions(a.ctx)
	if err != nil {
		return nil, err
	}
	out := make([]modsearch.GameVersion, 0, len(all)/8)
	for _, v := range all {
		if v.Type == "release" {
			out = append(out, v)
		}
	}
	return out, nil
}

// ListCategories returns the Modrinth categories (optimization, magic,
// adventure, …) that apply to one content type, with the group each belongs
// to, for the search page's filters.
func (a *App) ListCategories(projectType string) ([]modsearch.Category, error) {
	cats, err := a.launcher.Search.Categories(a.ctx)
	if err != nil {
		return nil, err
	}
	out := []modsearch.Category{}
	for _, c := range cats {
		if string(c.ProjectType) == categoryType(projectType) {
			out = append(out, c)
		}
	}
	return out, nil
}
