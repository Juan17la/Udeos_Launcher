package sysopen

import (
	"slices"
	"testing"
)

func TestEditorArgs(t *testing.T) {
	for editor, want := range map[string][]string{
		"/usr/bin/code": {"/p", "--goto", "/p/A.java:7"},
		`C:\Users\x\AppData\Local\Programs\Microsoft VS Code\Code.exe`:   {"/p", "--goto", "/p/A.java:7"},
		"/var/lib/flatpak/exports/bin/com.visualstudio.code":             {"/p", "--goto", "/p/A.java:7"},
		`C:\Program Files\JetBrains\IntelliJ IDEA 2026.3\bin\idea64.exe`: {"/p", "--line", "7", "/p/A.java"},
		"/usr/bin/gedit":      {"/p/A.java"},
		"/usr/bin/codeblocks": {"/p/A.java"},
	} {
		if got := editorArgs(editor, "/p", "/p/A.java", 7); !slices.Equal(got, want) {
			t.Errorf("%s: %q", editor, got)
		}
		if got := editorArgs(editor, "/p", "", 0); !slices.Equal(got, []string{"/p"}) {
			t.Errorf("%s, only the folder: %q", editor, got)
		}
	}
	Editors() // whatever is installed here, it must not fail
}
