// Package sysopen shows a folder in the operating system's file manager or in a code editor, and finds the Downloads folder.
package sysopen

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

// Dir opens path in the file manager (Files/Nautilus, Finder, Explorer). It
// returns as soon as the request is handed to the OS.
func Dir(path string) error {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("explorer", path)
	case "darwin":
		cmd = exec.Command("open", path)
	default:
		if _, err := exec.LookPath("xdg-open"); err != nil {
			return errors.New("xdg-open is not installed; open the folder manually: " + path)
		}
		cmd = exec.Command("xdg-open", path)
	}
	return cmd.Start()
}

// Downloads is the player's Downloads folder.
// shortcut: a Downloads folder moved to another drive on Windows is not followed, read the known folder (x/sys/windows) if players ask.
func Downloads() (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	dir := filepath.Join(home, "Downloads")
	if runtime.GOOS == "linux" { // named in the system's language ("Descargas")
		if out, err := exec.Command("xdg-user-dir", "DOWNLOAD").Output(); err == nil {
			// It answers the home folder when none is set.
			if d := strings.TrimSpace(string(out)); filepath.IsAbs(d) && filepath.Clean(d) != filepath.Clean(home) {
				dir = d
			}
		}
	}
	return dir, nil
}
