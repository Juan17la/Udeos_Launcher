package main

import (
	"encoding/base64"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"udeos/launcher/internal/content"

	wailsrt "github.com/wailsapp/wails/v2/pkg/runtime"

	"udeos/launcher/internal/models"
	"udeos/launcher/internal/modmaker"
	"udeos/launcher/internal/sysopen"
	"udeos/launcher/internal/texpack"
)

// ModView is a mod for its card: what is in it and which models and GUIs it uses.
type ModView struct {
	modmaker.Mod
	Elements int      `json:"elements"`
	Models   []string `json:"models"`
	Guis     []string `json:"guis"`
}

// ListModProjects returns the active profile's mods, the last changed first.
func (a *App) ListModProjects() ([]ModView, error) {
	p, err := a.launcher.Profile()
	if err != nil {
		return nil, err
	}
	out := []ModView{}
	for _, m := range a.launcher.Mods.List(p.Nickname) {
		v := ModView{Mod: m, Models: []string{}, Guis: []string{}}
		all, _ := a.launcher.Mods.Elements(m.ID) // a damaged one says so when it is opened
		v.Elements = len(all)
		for _, e := range all {
			if e.Model != "" {
				v.Models = append(v.Models, e.Model)
			}
			if e.Gui != "" {
				v.Guis = append(v.Guis, e.Gui)
			}
		}
		out = append(out, v)
	}
	return out, nil
}

// CreateMod starts an empty mod.
func (a *App) CreateMod(name, modID string) (modmaker.Mod, error) {
	p, err := a.launcher.Profile()
	if err != nil {
		return modmaker.Mod{}, err
	}
	return a.launcher.Mods.Create(p.Nickname, name, modID)
}

// PickModFolder asks for a mod project's folder; "" when cancelled.
func (a *App) PickModFolder() (string, error) {
	return wailsrt.OpenDirectoryDialog(a.ctx, wailsrt.OpenDialogOptions{Title: "Choose a mod project"})
}

// ImportMod copies a project made in Udeos into the launcher. It is not built until the player trusts it.
func (a *App) ImportMod(path string) (modmaker.Mod, error) {
	p, err := a.launcher.Profile()
	if err != nil {
		return modmaker.Mod{}, err
	}
	return a.launcher.Mods.Import(p.Nickname, path)
}

// TrustMod allows a mod from elsewhere to be built, which runs its scripts.
func (a *App) TrustMod(id string) error {
	return a.launcher.Mods.SetLocal(id, func(l *modmaker.Local) { l.Trusted = true })
}

// SetModInfo changes a mod's name, version, description, author and licence.
func (a *App) SetModInfo(id string, i modmaker.Info) error { return a.launcher.Mods.SetInfo(id, i) }

// DeleteMod removes a mod's project. Its test instance and exported jars stay.
func (a *App) DeleteMod(id string) error { return a.launcher.Mods.Delete(id) }

// OpenModFolder shows the project in the file manager.
func (a *App) OpenModFolder(id string) error {
	if _, err := a.launcher.Mods.Get(id); err != nil {
		return err
	}
	return sysopen.Dir(a.launcher.Mods.Dir(id))
}

// ModProject is an open mod.
type ModProject struct {
	modmaker.Mod
	Elements []modmaker.Element `json:"elements"`
	Problems []modmaker.Problem `json:"problems"`
	// ToolsReady: the tools builds need are downloaded.
	ToolsReady bool `json:"toolsReady"`
	// Code is what was written by hand.
	Code modmaker.Code `json:"code"`
}

// OpenMod returns a mod with everything in it and what is still missing.
func (a *App) OpenMod(id string) (ModProject, error) {
	m, err := a.launcher.Mods.Get(id)
	if err != nil {
		return ModProject{}, err
	}
	all, err := a.launcher.Mods.Elements(id)
	if err != nil {
		return ModProject{}, err
	}
	problems, err := a.launcher.Mods.Problems(id)
	if err != nil {
		return ModProject{}, err
	}
	code, err := a.launcher.Mods.Code(id)
	return ModProject{m, all, problems, a.launcher.Gradle.Ready(), code}, err
}

// AddModElement puts a new block, item or recipe in a mod. id is its name in the game's files.
func (a *App) AddModElement(mod, kind, id, name string) (modmaker.Element, error) {
	return a.launcher.Mods.AddElement(mod, kind, id, name)
}

// SaveModElement replaces an element's settings.
func (a *App) SaveModElement(mod string, e modmaker.Element) error {
	return a.launcher.Mods.SaveElement(mod, e)
}

// DeleteModElement takes an element out of a mod.
func (a *App) DeleteModElement(mod, id string) error { return a.launcher.Mods.DeleteElement(mod, id) }

// GetModPicture returns an item's own picture (or the mod's icon); PNG is "" when there is none.
func (a *App) GetModPicture(mod, id string) (TextureFile, error) {
	raw, layers, err := a.launcher.Mods.Picture(mod, id)
	if errors.Is(err, os.ErrNotExist) {
		return TextureFile{}, nil
	}
	return TextureFile{PNG: base64.StdEncoding.EncodeToString(raw), Layers: layers, Edited: true}, err
}

// SaveModPicture stores an item's own picture (base64 PNG) and the editor's layers.
func (a *App) SaveModPicture(mod, id, pngBase64, layers string) error {
	return a.launcher.Mods.SavePicture(mod, id, pngBase64, layers)
}

// ModModel returns a model as a mod will use it: the library's, or the copy the project keeps.
func (a *App) ModModel(mod, id string) (models.Model, error) {
	return a.launcher.Mods.Model(mod, id)
}

// GameItems lists the game's items, for recipes and drops. Their names are in the first of these languages (es_mx…),
// and they can be found by their names in the others and in English.
func (a *App) GameItems(locales []string) ([]texpack.Item, error) {
	j, err := a.modelJar()
	if err != nil {
		return nil, err
	}
	return j.Items(a.gameWords(locales)...), nil
}

var localeRe = regexp.MustCompile(`^[a-z]{2,3}_[a-z]{2,4}$`)

// gameWords are the game's texts in these languages. Without a connection the first time there are none, and names stay in English.
func (a *App) gameWords(locales []string) []map[string]string {
	ctx, done := a.job("models")
	defer done()
	var out []map[string]string
	for _, l := range locales {
		if !localeRe.MatchString(l) {
			continue
		}
		if words, err := a.launcher.Installer.Words(ctx, models.Version, l); err == nil {
			out = append(out, words)
		}
	}
	return out
}

// AddOwnMod puts an exported mod into an instance, in the place of the version of it that is there.
func (a *App) AddOwnMod(id, path string) (content.FileEntry, error) {
	inst, err := a.launcher.Instances.Get(id)
	if err != nil {
		return content.FileEntry{}, err
	}
	return content.AddOwnMod(a.launcher.Dirs.GameDir(id), path, inst.Loader)
}

// AddFabricAPI installs Fabric API in an instance that lacks it: a mod made here does not start without it.
func (a *App) AddFabricAPI(id string) error {
	inst, err := a.launcher.Instances.Get(id)
	if err != nil {
		return err
	}
	return a.launcher.AddFabricAPI(a.ctx, inst)
}

// ModBuild is a finished build: InstanceID after a test, Path after an export.
type ModBuild struct {
	modmaker.Result
	InstanceID string `json:"instanceId"`
	Path       string `json:"path"`
}

func (a *App) buildMod(id string, then func(b *ModBuild) error) (ModBuild, error) {
	ctx, done := a.job("mod:" + id)
	defer done()
	java, err := a.launcher.ModJava(ctx)
	if err != nil {
		return ModBuild{}, err
	}
	r, err := a.launcher.Gradle.Build(ctx, a.launcher.Mods, id, java, func(p modmaker.Progress) {
		wailsrt.EventsEmit(a.ctx, EventModProgress, map[string]any{"id": id, "step": p.Step, "percent": p.Percent})
	})
	b := ModBuild{Result: r}
	if err == nil && r.Jar != "" {
		err = then(&b)
	}
	return b, err
}

// TestMod builds a mod and puts it into its test instance, whose id comes back
// for LaunchInstance. Progress is on "mod:progress"; CancelDownload("mod:<id>") stops it.
func (a *App) TestMod(id string) (ModBuild, error) {
	return a.buildMod(id, func(b *ModBuild) (err error) {
		b.InstanceID, err = a.launcher.TestMod(a.ctx, id, b.Jar)
		return err
	})
}

// ExportMod builds a mod and puts its jar into the Downloads folder, never over another file.
func (a *App) ExportMod(id string) (ModBuild, error) {
	return a.buildMod(id, func(b *ModBuild) error {
		dir, err := sysopen.Downloads()
		if err != nil {
			return err
		}
		raw, err := os.ReadFile(b.Jar)
		if err != nil {
			return err
		}
		b.Path = texpack.FreeFile(dir, filepath.Base(b.Jar), id)
		return texpack.WriteFile(b.Path, raw)
	})
}
