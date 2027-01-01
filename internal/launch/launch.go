// Package launch builds the java command line for a version, in offline mode:
// the nickname and offline UUID are passed directly, no token is ever needed.
package launch

import (
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"

	"udeos/launcher/internal/mojang"
	"udeos/launcher/internal/paths"
	"udeos/launcher/internal/rules"
)

// LauncherName is what the game reports as its launcher.
const LauncherName = "UdeosLauncher"

// Params is everything needed to build a command.
type Params struct {
	Version         *mojang.Version
	Dirs            paths.Dirs
	GameDir         string
	Nickname        string
	UUID            string
	JavaPath        string
	MaxMemoryMB     int
	JvmArgs         []string // the player's extra flags, after the launcher's defaults so theirs win
	GameArgs        []string // extra arguments for the game itself, after the version's own
	Env             rules.Env
	LauncherVersion string
	LegacyAssets    string // ${game_assets} for pre-1.7.3 versions
}

// Build resolves arguments and returns the command ready to start in GameDir.
func Build(p Params) *exec.Cmd {
	args := Arguments(p)
	cmd := exec.Command(p.JavaPath, args...)
	cmd.Dir = p.GameDir
	HideConsole(cmd)
	return cmd
}

// Classpath lists every library jar allowed on this OS plus the client jar.
// Modern (1.19+) natives jars stay on the classpath on purpose: LWJGL, JNA and
// netty extract their .so/.dll files from the jar themselves. Only old-style
// classifier natives (<= 1.18) are left out, they are extracted instead.
func Classpath(p Params) []string {
	var cp []string
	seen := map[string]bool{}
	for _, lib := range p.Version.Libraries {
		if !rules.Allowed(lib.Rules, p.Env) {
			continue
		}
		var rel string
		switch {
		case lib.Downloads != nil && lib.Downloads.Artifact != nil && lib.Downloads.Artifact.Path != "":
			rel = lib.Downloads.Artifact.Path
		case lib.Downloads == nil:
			rel = mojang.MavenPath(lib.Name)
		default:
			continue // natives-only classifier entry
		}
		path := filepath.Join(p.Dirs.Libraries, filepath.FromSlash(rel))
		if !seen[path] {
			seen[path] = true
			cp = append(cp, path)
		}
	}
	return append(cp, p.Dirs.ClientJar(p.Version.BaseID()))
}

// Arguments returns the full java argument list (JVM flags, main class, game args).
func Arguments(p Params) []string {
	v := p.Version
	sep := ":"
	if runtime.GOOS == "windows" {
		sep = ";"
	}
	classpath := strings.Join(Classpath(p), sep)
	// version_name is the vanilla id even for loader profiles: Forge's
	// -DignoreList names "${version_name}.jar" to keep the client jar out of
	// its module layer, and that jar is versions/<vanilla>/<vanilla>.jar.
	vars := map[string]string{
		"auth_player_name":    p.Nickname,
		"auth_uuid":           p.UUID,
		"auth_access_token":   "0",
		"auth_session":        "0",
		"auth_xuid":           "0",
		"clientid":            "0",
		"user_type":           "legacy",
		"user_properties":     "{}",
		"version_name":        v.BaseID(),
		"version_type":        v.Type,
		"game_directory":      p.GameDir,
		"assets_root":         p.Dirs.Assets,
		"assets_index_name":   v.AssetIndex.ID,
		"game_assets":         p.LegacyAssets,
		"natives_directory":   p.Dirs.NativesDir(v.BaseID()),
		"launcher_name":       LauncherName,
		"launcher_version":    p.LauncherVersion,
		"classpath":           classpath,
		"classpath_separator": sep,
		"library_directory":   p.Dirs.Libraries,
		"resolution_width":    "854",
		"resolution_height":   "480",
		"quickPlayPath":       "",
	}
	expand := func(s string) string {
		for k, val := range vars {
			s = strings.ReplaceAll(s, "${"+k+"}", val)
		}
		return s
	}

	mem := p.MaxMemoryMB
	if mem < 512 {
		mem = 2048
	}
	args := []string{"-Xmx" + strconv.Itoa(mem) + "M", "-XX:+UnlockExperimentalVMOptions", "-XX:+UseG1GC", "-XX:G1NewSizePercent=20", "-XX:G1ReservePercent=20", "-XX:MaxGCPauseMillis=50", "-XX:G1HeapRegionSize=32M"}
	args = append(args, p.JvmArgs...)

	if v.Arguments != nil && len(v.Arguments.JVM) > 0 {
		for _, a := range v.Arguments.JVM {
			if rules.Allowed(a.Rules, p.Env) {
				for _, s := range a.Values {
					args = append(args, expand(s))
				}
			}
		}
	} else {
		// Versions <= 1.12 have no jvm list; this is what the official launcher passed.
		if runtime.GOOS == "darwin" {
			args = append(args, "-XstartOnFirstThread")
		}
		// The bundled Java 8u51 crashes the game at start ("GetAdaptersAddresses
		// function failed", also under wine) when seeding SecureRandom on some
		// Windows network setups; IPv4-only skips the adapter path that fails.
		if p.Env.OS == "windows" {
			args = append(args, "-Djava.net.preferIPv4Stack=true")
		}
		args = append(args,
			"-Djava.library.path="+vars["natives_directory"],
			"-Dminecraft.launcher.brand="+LauncherName,
			"-Dminecraft.launcher.version="+p.LauncherVersion,
			"-cp", classpath,
		)
	}
	args = append(args, v.MainClass)

	if v.Arguments != nil {
		for _, a := range v.Arguments.Game {
			if rules.Allowed(a.Rules, p.Env) {
				for _, s := range a.Values {
					args = append(args, expand(s))
				}
			}
		}
	} else {
		for _, s := range strings.Fields(v.MinecraftArguments) {
			args = append(args, expand(s))
		}
	}
	return append(args, p.GameArgs...)
}
