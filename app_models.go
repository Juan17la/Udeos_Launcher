package main

import (
	"net/http"

	"udeos/launcher/internal/models"
	"udeos/launcher/internal/sysopen"
	"udeos/launcher/internal/texpack"
)

// ListModels returns the active profile's 3D models, the last changed first, without the layers of their textures.
func (a *App) ListModels() ([]models.Model, error) {
	p, err := a.launcher.Profile()
	if err != nil {
		return nil, err
	}
	return a.launcher.Models.List(p.Nickname), nil
}

// GetModel returns a model with everything the editor saved.
func (a *App) GetModel(id string) (models.Model, error) { return a.launcher.Models.Get(id) }

// CreateModel adds a model made by the editor.
func (a *App) CreateModel(name string, w models.Work) (models.Model, error) {
	p, err := a.launcher.Profile()
	if err != nil {
		return models.Model{}, err
	}
	return a.launcher.Models.Create(p.Nickname, name, w)
}

// SaveModel replaces a model's shape and texture.
func (a *App) SaveModel(id string, w models.Work) error { return a.launcher.Models.Save(id, w) }

// RenameModel changes what a model is called.
func (a *App) RenameModel(id, name string) error { return a.launcher.Models.Rename(id, name) }

// DeleteModel removes a model.
func (a *App) DeleteModel(id string) error { return a.launcher.Models.Delete(id) }

// ExportModel writes the model as Minecraft's own files into a .zip in the Downloads folder and returns its path.
func (a *App) ExportModel(id string) (string, error) {
	dir, err := sysopen.Downloads()
	if err != nil {
		return "", err
	}
	return a.launcher.Models.Export(id, dir)
}

// PickModelFile asks for a Minecraft .json model; "" when cancelled.
func (a *App) PickModelFile() (string, error) {
	return a.pick("Choose a model", "*.json", "Minecraft models")
}

// ReadModelFile reads a model file and the pictures it comes with; nothing is saved.
func (a *App) ReadModelFile(path string) (models.File, error) {
	j, err := a.modelJar()
	if err != nil {
		return models.File{}, err
	}
	return models.ReadFile(path, j)
}

// modelJar is the game's jar for models, downloaded the first time;
// CancelDownload("models") stops it.
func (a *App) modelJar() (*texpack.Jar, error) {
	ctx, done := a.job("models")
	defer done()
	if err := a.launcher.Installer.ClientJar(ctx, models.Version); err != nil {
		return nil, err
	}
	return a.launcher.Packs.Jar(models.Version)
}

// GameModels lists the game's blocks and items a model can start from.
func (a *App) GameModels() ([]string, error) {
	j, err := a.modelJar()
	if err != nil {
		return nil, err
	}
	return j.Shapes(), nil
}

// GameModel is one of them.
func (a *App) GameModel(name string) (texpack.Model, error) {
	j, err := a.modelJar()
	if err != nil {
		return texpack.Model{}, err
	}
	return j.Shape(name)
}

// GameTextures lists the game's pictures a side can show.
func (a *App) GameTextures() ([]texpack.Texture, error) {
	j, err := a.modelJar()
	if err != nil {
		return nil, err
	}
	return j.Textures(), nil
}

// gameMedia serves /media/gametex/<texture path>: the game's own picture.
func (a *App) gameMedia(w http.ResponseWriter, r *http.Request, path string) {
	if !texpack.ValidTexture(path) {
		http.NotFound(w, r)
		return
	}
	// The list the paths come from has downloaded the jar.
	j, err := a.launcher.Packs.Jar(models.Version)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	raw, err := j.Read(path)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Cache-Control", "max-age=86400")
	_, _ = w.Write(raw)
}
