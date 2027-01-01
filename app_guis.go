package main

import (
	"udeos/launcher/internal/guis"
	"udeos/launcher/internal/texpack"
)

// ListGuis returns the active profile's GUIs, the last changed first, without the layers of their backgrounds.
func (a *App) ListGuis() ([]guis.GUI, error) {
	p, err := a.launcher.Profile()
	if err != nil {
		return nil, err
	}
	return a.launcher.Guis.List(p.Nickname), nil
}

// GetGui returns a GUI with everything the editor saved.
func (a *App) GetGui(id string) (guis.GUI, error) { return a.launcher.Guis.Get(id) }

// CreateGui adds a GUI made by the editor.
func (a *App) CreateGui(name string, w guis.Work) (guis.GUI, error) {
	p, err := a.launcher.Profile()
	if err != nil {
		return guis.GUI{}, err
	}
	return a.launcher.Guis.Create(p.Nickname, name, w)
}

// SaveGui replaces a GUI's pieces and background.
func (a *App) SaveGui(id string, w guis.Work) error { return a.launcher.Guis.Save(id, w) }

// RenameGui changes what a GUI is called.
func (a *App) RenameGui(id, name string) error { return a.launcher.Guis.Rename(id, name) }

// DeleteGui removes a GUI. Mods that use it keep their copy.
func (a *App) DeleteGui(id string) error { return a.launcher.Guis.Delete(id) }

// ModGui returns a GUI as a mod will use it: the library's, or the copy the project keeps.
func (a *App) ModGui(mod, id string) (guis.GUI, error) { return a.launcher.Mods.Gui(mod, id) }

// GameNames are the game's mobs and effects, for events.
func (a *App) GameNames(locales []string) (texpack.Names, error) {
	j, err := a.modelJar()
	if err != nil {
		return texpack.Names{}, err
	}
	return j.Names(a.gameWords(locales)...), nil
}
