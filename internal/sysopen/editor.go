package sysopen

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
)

// Editor is a code editor on this computer.
type Editor struct {
	Name string `json:"name"`
	Path string `json:"path"`
}

// editors are looked for in this order: by command on Linux, and in the places their installers use. ~ is the home folder.
var editors = []struct {
	name                   string
	commands               []string
	linux, darwin, windows []string
}{
	{"VS Code", []string{"code"},
		[]string{"~/.local/share/flatpak/exports/bin/com.visualstudio.code", "/var/lib/flatpak/exports/bin/com.visualstudio.code"},
		[]string{"/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code", "~/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code"},
		[]string{`%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe`, `%ProgramFiles%\Microsoft VS Code\Code.exe`}},
	{"VSCodium", []string{"codium", "vscodium"},
		[]string{"~/.local/share/flatpak/exports/bin/com.vscodium.codium", "/var/lib/flatpak/exports/bin/com.vscodium.codium"},
		[]string{"/Applications/VSCodium.app/Contents/Resources/app/bin/codium"},
		[]string{`%LOCALAPPDATA%\Programs\VSCodium\VSCodium.exe`, `%ProgramFiles%\VSCodium\VSCodium.exe`}},
	{"Cursor", []string{"cursor"}, nil,
		[]string{"/Applications/Cursor.app/Contents/Resources/app/bin/cursor"},
		[]string{`%LOCALAPPDATA%\Programs\cursor\Cursor.exe`}},
	{"IntelliJ IDEA", []string{"idea", "intellij-idea-ultimate", "intellij-idea-community"},
		[]string{"~/.local/share/JetBrains/Toolbox/scripts/idea", "~/.local/share/JetBrains/Toolbox/apps/intellij-idea*/bin/idea", "/opt/idea*/bin/idea", "/opt/intellij-idea*/bin/idea",
			"~/.local/share/flatpak/exports/bin/com.jetbrains.IntelliJ-IDEA-*", "/var/lib/flatpak/exports/bin/com.jetbrains.IntelliJ-IDEA-*"},
		[]string{"/Applications/IntelliJ IDEA*.app/Contents/MacOS/idea", "~/Applications/IntelliJ IDEA*.app/Contents/MacOS/idea"},
		[]string{`%LOCALAPPDATA%\Programs\IntelliJ IDEA*\bin\idea64.exe`, `%ProgramFiles%\JetBrains\IntelliJ IDEA*\bin\idea64.exe`}},
}

// Editors finds the code editors installed here, one of each.
func Editors() []Editor {
	home, _ := os.UserHomeDir()
	out := []Editor{}
	for _, e := range editors {
		var found []string
		places := map[string][]string{"darwin": e.darwin, "windows": e.windows}[runtime.GOOS]
		if runtime.GOOS == "linux" { // elsewhere an app started from its icon does not get the terminal's commands
			places = e.linux
			for _, c := range e.commands {
				if p, err := exec.LookPath(c); err == nil {
					found = append(found, p)
				}
			}
		}
		for _, p := range places {
			if strings.HasPrefix(p, "~/") {
				p = filepath.Join(home, p[2:])
			}
			if v, rest, ok := strings.Cut(strings.TrimPrefix(p, "%"), "%"); ok {
				if p = ""; os.Getenv(v) != "" {
					p = os.Getenv(v) + rest
				}
			}
			all, _ := filepath.Glob(p)
			slices.Reverse(all) // the newest version, by name
			found = append(found, all...)
		}
		if len(found) > 0 {
			out = append(out, Editor{e.name, found[0]})
		}
	}
	return out
}

// OpenEditor opens a folder in an editor, and in it a file at a line when file is not "".
func OpenEditor(editor, dir, file string, line int) error {
	if _, err := os.Stat(editor); err != nil {
		return errors.New("the editor is not there any more: " + editor)
	}
	name, args := editor, editorArgs(editor, dir, file, line)
	if runtime.GOOS == "darwin" && strings.HasSuffix(editor, ".app") { // chosen by hand: a folder, which only open can start
		name, args = "open", append([]string{"-a", editor}, args...)
	}
	cmd := exec.Command(name, args...)
	cmd.Dir = dir
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}

// editorArgs is how each family of editors is told what to open. One that is not known gets the file alone, or the folder.
func editorArgs(editor, dir, file string, line int) []string {
	name := strings.ToLower(editor[strings.LastIndexAny(editor, `/\`)+1:])
	name = strings.TrimSuffix(strings.TrimSuffix(strings.TrimSuffix(name, ".exe"), ".cmd"), ".sh")
	switch {
	case slices.Contains([]string{"code", "code-insiders", "codium", "vscodium", "cursor", "com.visualstudio.code", "com.vscodium.codium"}, name):
		if file == "" {
			return []string{dir}
		}
		return []string{dir, "--goto", file + ":" + strconv.Itoa(line)}
	case strings.HasPrefix(name, "idea"), strings.HasPrefix(name, "intellij-idea"), strings.HasPrefix(name, "com.jetbrains.intellij"):
		if strings.HasSuffix(name, ".app") || file == "" {
			return []string{dir}
		}
		return []string{dir, "--line", strconv.Itoa(line), file}
	case file != "":
		return []string{file}
	}
	return []string{dir}
}
