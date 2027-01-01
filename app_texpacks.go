package main

import (
	"encoding/base64"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"udeos/launcher/internal/core"
	"udeos/launcher/internal/sysopen"
	"udeos/launcher/internal/texpack"
)

// TexturePack is a pack being made, for its card.
type TexturePack struct {
	texpack.Project
	Edited []string `json:"edited"` // the textures it changes
}

func (a *App) packView(p texpack.Project) TexturePack {
	return TexturePack{p, a.launcher.Packs.Edited(p.ID)}
}

// ListTexturePacks returns the active profile's texture packs, the last changed first.
func (a *App) ListTexturePacks() ([]TexturePack, error) {
	p, err := a.launcher.Profile()
	if err != nil {
		return nil, err
	}
	out := []TexturePack{}
	for _, k := range a.launcher.Packs.List(p.Nickname) {
		out = append(out, a.packView(k))
	}
	return out, nil
}

// CreateTexturePack starts a pack for a Minecraft version; path is an existing
// pack (.zip or folder) to go on editing, "" for an empty one.
func (a *App) CreateTexturePack(name, description, version string, scale int, path string) (TexturePack, error) {
	p, err := a.launcher.Profile()
	if err != nil {
		return TexturePack{}, err
	}
	k, err := a.launcher.Packs.Create(p.Nickname, name, description, version, scale, path)
	if err != nil {
		return TexturePack{}, err
	}
	return a.packView(k), nil
}

// PickTexturePack asks for a .zip; "" when cancelled.
func (a *App) PickTexturePack() (string, error) {
	return a.pick("Choose a texture pack", "*.zip", "Texture packs")
}

// ReadTexturePack looks at an existing pack for the form; nothing is saved yet.
func (a *App) ReadTexturePack(path string) (texpack.Import, error) { return texpack.ReadPack(path) }

// SetTexturePack renames the pack and changes its description and the size new textures start at.
func (a *App) SetTexturePack(id, name, description string, scale int) (TexturePack, error) {
	if err := a.launcher.Packs.SetInfo(id, name, description, scale); err != nil {
		return TexturePack{}, err
	}
	p, err := a.launcher.Packs.Get(id)
	return a.packView(p), err
}

// DeleteTexturePack removes the pack and its versions. The instance it was tested in stays.
func (a *App) DeleteTexturePack(id string) error { return a.launcher.Packs.Delete(id) }

// OpenTexturePack returns every texture the pack can change. The first pack
// of a Minecraft version downloads the game's jar, with progress on
// "install:progress"; CancelDownload("texpack:<id>") stops it.
func (a *App) OpenTexturePack(id string) ([]texpack.Texture, error) {
	p, err := a.launcher.Packs.Get(id)
	if err != nil {
		return nil, err
	}
	ctx, done := a.job("texpack:" + id)
	defer done()
	if err := a.launcher.Installer.ClientJar(ctx, p.Version); err != nil {
		return nil, err
	}
	return a.launcher.Packs.Textures(id)
}

// TextureFile is one texture for the editor.
type TextureFile struct {
	PNG    string `json:"png"`    // base64
	Layers string `json:"layers"` // the editor's own JSON, "" when the picture is flat
	Edited bool   `json:"edited"`
}

// GetTexture reads a texture as the pack has it, or the game's own (vanilla).
func (a *App) GetTexture(id, path string, vanilla bool) (TextureFile, error) {
	raw, edited, err := a.launcher.Packs.Texture(id, path, vanilla)
	if err != nil {
		return TextureFile{}, err
	}
	f := TextureFile{PNG: base64.StdEncoding.EncodeToString(raw), Edited: edited}
	if edited {
		f.Layers = a.launcher.Packs.Layers(id, path)
	}
	return f, nil
}

// SaveTexture stores a texture (base64 PNG) and the editor's layers.
func (a *App) SaveTexture(id, path, pngBase64, layers string) error {
	raw, err := base64.StdEncoding.DecodeString(pngBase64)
	if err != nil {
		return errors.New("a texture must be a PNG image")
	}
	return a.launcher.Packs.SaveTexture(id, path, raw, layers)
}

// ResetTexture takes a texture out of the pack: the game's own shows again.
func (a *App) ResetTexture(id, path string) error { return a.launcher.Packs.ResetTexture(id, path) }

// TextureModels returns the blocks and items a texture appears on, for the 3D view.
func (a *App) TextureModels(id, path string) ([]texpack.Model, error) {
	return a.launcher.Packs.Models(id, path)
}

// ListPackVersions returns the pack's saved versions, newest first.
func (a *App) ListPackVersions(id string) ([]texpack.VersionInfo, error) {
	return a.launcher.Packs.Versions(id)
}

// SavePackVersion keeps the pack as it is now under a name.
func (a *App) SavePackVersion(id, label string) error {
	return a.launcher.Packs.SaveVersion(id, label, texpack.KindManual)
}

// RestorePackVersion goes back to a saved version; the current state is saved first.
func (a *App) RestorePackVersion(id string, version int) error {
	return a.launcher.Packs.RestoreVersion(id, version)
}

// ExportTexturePack writes the finished .zip into the Downloads folder and returns its path.
func (a *App) ExportTexturePack(id string) (string, error) {
	dir, err := sysopen.Downloads()
	if err != nil {
		return "", err
	}
	path, err := a.launcher.Packs.Export(id, dir)
	if err != nil {
		return "", err
	}
	return path, a.launcher.Packs.SaveVersion(id, "", texpack.KindExport)
}

// OpenDownloads shows the Downloads folder in the file manager.
func (a *App) OpenDownloads() error {
	dir, err := sysopen.Downloads()
	if err != nil {
		return err
	}
	return sysopen.Dir(dir)
}

// ImageFile is a picture from the player's device, to lay on a texture.
type ImageFile struct {
	Name string `json:"name"`
	URL  string `json:"url"` // data:…;base64
}

// imageTypes are the formats every webview the launcher runs in can draw.
var imageTypes = map[string]string{".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".bmp": "image/bmp", ".svg": "image/svg+xml"}

// PickImage asks for a picture; an empty one when cancelled.
func (a *App) PickImage() (ImageFile, error) {
	path, err := a.pick("Choose an image", "*.png;*.jpg;*.jpeg;*.webp;*.gif;*.bmp;*.svg", "Images")
	if err != nil || path == "" {
		return ImageFile{}, err
	}
	return a.ReadImage(path)
}

// ReadImage reads a dropped picture.
func (a *App) ReadImage(path string) (ImageFile, error) {
	mime, ok := imageTypes[strings.ToLower(filepath.Ext(path))]
	if !ok {
		return ImageFile{}, errors.New("choose a PNG, JPG, WebP, GIF, BMP or SVG image")
	}
	st, err := os.Stat(path)
	if err != nil {
		return ImageFile{}, err
	}
	if st.Size() > 32<<20 {
		return ImageFile{}, errors.New("this image is larger than 32 MB")
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return ImageFile{}, err
	}
	return ImageFile{strings.TrimSuffix(filepath.Base(path), filepath.Ext(path)), "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(raw)}, nil
}

// TestTexturePack puts the pack into its test instance (made the first time)
// and returns the instance's id, for LaunchInstance.
func (a *App) TestTexturePack(id string) (string, error) { return a.launcher.TestPack(id) }

// UpdateTexturePack sends the pack as it is now to the test instance; a running game reloads its textures.
func (a *App) UpdateTexturePack(id string) (core.PackUpdate, error) {
	return a.launcher.UpdatePack(id)
}

// packMedia serves /media/texpack/<pack>/<version>/<texture path>: the texture
// as the pack has it now (version 0) or as a saved version had it.
func (a *App) packMedia(w http.ResponseWriter, r *http.Request, rest string) {
	parts := strings.SplitN(rest, "/", 3)
	if len(parts) < 3 {
		http.NotFound(w, r)
		return
	}
	var raw []byte
	n, err := strconv.Atoi(parts[1])
	id := filepath.Base(parts[0])
	if err == nil && n > 0 {
		raw, err = a.launcher.Packs.VersionTexture(id, n, parts[2])
	} else if err == nil {
		raw, _, err = a.launcher.Packs.Texture(id, parts[2], false)
	}
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	// The UI adds ?v=<last change>, so what it asks for twice never changed.
	if r.URL.Query().Get("v") != "" {
		w.Header().Set("Cache-Control", "max-age=86400")
	} else {
		w.Header().Set("Cache-Control", "no-cache")
	}
	_, _ = w.Write(raw)
}
