// Package paths decides where the launcher keeps its data on each operating system.
package paths

import (
	"os"
	"path/filepath"
)

// Dirs holds every directory the launcher writes to. Game files (versions,
// libraries, assets, Java runtimes) are shared between instances so a version
// is only downloaded once; each instance only owns its own game directory.
type Dirs struct {
	Root      string // e.g. ~/.config/UdeosLauncher, %AppData%\UdeosLauncher, ~/Library/Application Support/UdeosLauncher
	Versions  string // <root>/versions/<id>/{<id>.json,<id>.jar,natives/}
	Libraries string // <root>/libraries/<maven path>
	Assets    string // <root>/assets/{indexes,objects,log_configs,virtual}
	Runtimes  string // <root>/runtimes/<component>/<platform>
	Instances string // <root>/instances/<instance id>/.minecraft
}

// Default resolves the data directory. UDEOS_HOME overrides it (handy for tests
// and portable installs).
func Default() (Dirs, error) {
	root := os.Getenv("UDEOS_HOME")
	if root == "" {
		base, err := os.UserConfigDir()
		if err != nil {
			return Dirs{}, err
		}
		root = filepath.Join(base, "UdeosLauncher")
	}
	return FromRoot(root), nil
}

// FromRoot builds the layout under an explicit root.
func FromRoot(root string) Dirs {
	return Dirs{
		Root:      root,
		Versions:  filepath.Join(root, "versions"),
		Libraries: filepath.Join(root, "libraries"),
		Assets:    filepath.Join(root, "assets"),
		Runtimes:  filepath.Join(root, "runtimes"),
		Instances: filepath.Join(root, "instances"),
	}
}

// EnsureAll creates every directory that does not exist yet.
func (d Dirs) EnsureAll() error {
	for _, p := range []string{d.Root, d.Versions, d.Libraries, d.Assets, d.Runtimes, d.Instances} {
		if err := os.MkdirAll(p, 0o755); err != nil {
			return err
		}
	}
	return nil
}

// VersionDir is where a version's json, client jar and extracted natives live.
func (d Dirs) VersionDir(id string) string { return filepath.Join(d.Versions, id) }

// VersionJSON is the cached version metadata file.
func (d Dirs) VersionJSON(id string) string { return filepath.Join(d.Versions, id, id+".json") }

// ClientJar is the game jar for a version.
func (d Dirs) ClientJar(id string) string { return filepath.Join(d.Versions, id, id+".jar") }

// NativesDir is where native libraries (.so/.dll/.dylib) are extracted.
func (d Dirs) NativesDir(id string) string { return filepath.Join(d.Versions, id, "natives") }

// InstanceDir holds an instance's metadata and its .minecraft game directory.
func (d Dirs) InstanceDir(id string) string { return filepath.Join(d.Instances, id) }

// GameDir is the working directory the game runs in (saves/, screenshots/, ...).
func (d Dirs) GameDir(id string) string { return filepath.Join(d.Instances, id, ".minecraft") }

// ProfileFile stores the local player profile.
func (d Dirs) ProfileFile() string { return filepath.Join(d.Root, "profile.json") }

// SkinsDir holds the skin library: library.json and one <id>.png per skin.
func (d Dirs) SkinsDir() string { return filepath.Join(d.Root, "skins") }

// PacksDir holds the texture packs being made: one <id>/ per project.
func (d Dirs) PacksDir() string { return filepath.Join(d.Root, "texturepacks") }

// ModelsDir holds the 3D models being made: one <id>/ per model.
func (d Dirs) ModelsDir() string { return filepath.Join(d.Root, "models") }

// GuisDir holds the GUIs being made: one <id>/ per GUI.
func (d Dirs) GuisDir() string { return filepath.Join(d.Root, "guis") }

// ModsDir holds the mods being made: one <id>/ per project, and projects.json.
func (d Dirs) ModsDir() string { return filepath.Join(d.Root, "modprojects") }

// EditorFile has the code editor mods are opened in.
func (d Dirs) EditorFile() string { return filepath.Join(d.Root, "editor.json") }

// GradleDir is Gradle and everything it downloads to build mods.
func (d Dirs) GradleDir() string { return filepath.Join(d.Root, "cache", "gradle") }

// TestWorldFile is the texture pack test world built for a version, kept so the next pack gets a copy.
func (d Dirs) TestWorldFile(version string) string {
	return filepath.Join(d.Root, "cache", "testworlds", version+".zip")
}

// InstancesFile stores the list of instances.
func (d Dirs) InstancesFile() string { return filepath.Join(d.Root, "instances.json") }

// SearchCacheDir holds cached content-search results so the search page
// works offline, the same way cache/loaders/ does for loader lists.
func (d Dirs) SearchCacheDir() string { return filepath.Join(d.Root, "cache", "search") }

// SearchCacheFile is the cached page of results for one search query.
func (d Dirs) SearchCacheFile(key string) string {
	return filepath.Join(d.SearchCacheDir(), key+".json")
}

// SearchVersionsCacheFile is the cached list of Minecraft versions the search
// provider knows about, used to populate the version filter.
func (d Dirs) SearchVersionsCacheFile() string {
	return filepath.Join(d.SearchCacheDir(), "game_versions.json")
}

// SearchCategoriesCacheFile is the cached list of the provider's category tags.
func (d Dirs) SearchCategoriesCacheFile() string {
	return filepath.Join(d.SearchCacheDir(), "categories.json")
}

// AIFile holds the AI search settings: provider, the player's API key, model.
func (d Dirs) AIFile() string { return filepath.Join(d.Root, "ai.json") }

// ContentFile lists what was installed into an instance from the content
// provider (project, version, file name), next to its .minecraft.
func (d Dirs) ContentFile(id string) string { return filepath.Join(d.Instances, id, "content.json") }

// ContentCacheFile is where a downloaded mod/pack file is kept before being
// copied into an instance; keyed by SHA-1 so two instances share one download.
func (d Dirs) ContentCacheFile(sha1, name string) string {
	return filepath.Join(d.Root, "cache", "content", sha1, name)
}
