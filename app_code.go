package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"

	wailsrt "github.com/wailsapp/wails/v2/pkg/runtime"

	"udeos/launcher/internal/modmaker"
	"udeos/launcher/internal/sysopen"
	"udeos/launcher/internal/texpack"
)

// EditorList is the code editors found on this computer and the one mods open in ("" = not chosen yet).
type EditorList struct {
	Found  []sysopen.Editor `json:"found"`
	Chosen string           `json:"chosen"`
}

// ListEditors finds the code editors. When there is one, nobody has to choose it.
func (a *App) ListEditors() EditorList {
	l := EditorList{Found: sysopen.Editors()}
	raw, _ := os.ReadFile(a.launcher.Dirs.EditorFile())
	_ = json.Unmarshal(raw, &l.Chosen) // missing or damaged: choose again
	if _, err := os.Stat(l.Chosen); err != nil {
		l.Chosen = ""
	}
	if l.Chosen == "" && len(l.Found) == 1 {
		l.Chosen = l.Found[0].Path
	}
	return l
}

func (a *App) saveEditor(path string) error {
	raw, err := json.Marshal(path)
	if err != nil {
		return err
	}
	return texpack.WriteFile(a.launcher.Dirs.EditorFile(), raw)
}

// SetEditor chooses one of the editors that were found.
func (a *App) SetEditor(path string) error {
	if !slices.ContainsFunc(sysopen.Editors(), func(e sysopen.Editor) bool { return e.Path == path }) {
		return errors.New("this editor is not there any more")
	}
	return a.saveEditor(path)
}

// PickEditor asks for the program of another editor and chooses it; "" when cancelled.
func (a *App) PickEditor() (string, error) {
	path, err := wailsrt.OpenFileDialog(a.ctx, wailsrt.OpenDialogOptions{Title: "Choose your code editor"})
	if err != nil || path == "" {
		return "", err
	}
	return path, a.saveEditor(path)
}

// OpenModCode opens a mod's project in the chosen editor, at a line of one of its files when file is not "".
func (a *App) OpenModCode(id, file string, line int) error {
	m, err := a.launcher.Mods.Get(id)
	if err != nil {
		return err
	}
	if !m.Trusted { // editors run a project's scripts too, to understand it
		return modmaker.ErrUntrusted
	}
	editor := a.ListEditors().Chosen
	if editor == "" {
		return errors.New("choose a code editor first")
	}
	dir := a.launcher.Mods.Dir(id)
	if file != "" {
		if !filepath.IsLocal(filepath.FromSlash(file)) {
			return modmaker.ErrNotFound
		}
		file = filepath.Join(dir, filepath.FromSlash(file))
		if _, err := os.Stat(file); err != nil {
			return err
		}
	}
	return sysopen.OpenEditor(editor, dir, file, max(1, line))
}

// WriteModEvent puts the method for an event into the creator's class, unless it is there, and says where it is.
func (a *App) WriteModEvent(mod, element, on string) (modmaker.Spot, error) {
	return a.launcher.Mods.WriteEvent(mod, element, on)
}

// KeepModFile leaves a file the launcher wrote as it was changed by hand.
func (a *App) KeepModFile(mod, file string) error { return a.launcher.Mods.KeepFile(mod, file) }

// RestoreModFile writes it anew, without what was changed by hand.
func (a *App) RestoreModFile(mod, file string) error { return a.launcher.Mods.RestoreFile(mod, file) }
