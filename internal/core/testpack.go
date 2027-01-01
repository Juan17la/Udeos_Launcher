package core

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"udeos/launcher/internal/content"
	"udeos/launcher/internal/download"
	"udeos/launcher/internal/install"
	"udeos/launcher/internal/instance"
	"udeos/launcher/internal/launch"
	"udeos/launcher/internal/loader"
	"udeos/launcher/internal/mojang"
	"udeos/launcher/internal/server"
	"udeos/launcher/internal/texpack"
)

// reloadTrigger is the file in the game folder whose change makes the test game reload its textures.
const reloadTrigger = ".udeos-reload"

// TestPack gets a texture pack's test instance ready (made the first time)
// with the pack as it is now, and returns its id: Launch then starts it.
func (l *Launcher) TestPack(id string) (string, error) {
	p, err := l.Packs.Get(id)
	if err != nil {
		return "", err
	}
	inst, err := l.Instances.Get(p.InstanceID)
	if err != nil {
		if inst, err = l.Instances.Create(p.Name, p.Version, loader.Vanilla, "", "spyglass"); err != nil {
			return "", err
		}
		if err := errors.Join(
			l.Instances.Update(inst.ID, func(i *instance.Instance) { i.TestPack, i.Owner = id, p.Owner }),
			l.Packs.Update(id, func(p *texpack.Project) { p.InstanceID = inst.ID }),
		); err != nil {
			return "", err
		}
	}
	return inst.ID, l.syncPack(id, inst.ID)
}

// PackUpdate is what Update in game did.
type PackUpdate struct {
	Running bool `json:"running"` // the test game is open
	Auto    bool `json:"auto"`    // and reloads by itself; otherwise the player presses F3+T
}

// UpdatePack puts the pack as it is now into its test instance; a running game shows it.
func (l *Launcher) UpdatePack(id string) (PackUpdate, error) {
	p, err := l.Packs.Get(id)
	if err != nil {
		return PackUpdate{}, err
	}
	if _, err := l.Instances.Get(p.InstanceID); err != nil {
		return PackUpdate{}, errors.New("play the pack once first: that makes its test instance")
	}
	if err := l.syncPack(id, p.InstanceID); err != nil {
		return PackUpdate{}, err
	}
	l.mu.Lock()
	u := PackUpdate{Running: l.running[p.InstanceID] != nil, Auto: l.reloads[p.InstanceID]}
	l.mu.Unlock()
	if u.Running && u.Auto {
		err = os.WriteFile(filepath.Join(l.Dirs.GameDir(p.InstanceID), reloadTrigger), []byte(time.Now().Format(time.RFC3339Nano)), 0o644)
	}
	return u, err
}

func (l *Launcher) syncPack(id, instID string) error {
	dir := l.Dirs.GameDir(instID)
	if err := l.Packs.Sync(id, filepath.Join(dir, "resourcepacks", id)); err != nil {
		return err
	}
	return l.Packs.SaveVersion(id, "", texpack.KindUpdate)
}

// prepareTest finishes a texture pack's test instance before it starts: the
// pack switched on, the test world built, and the flags that open the world
// and reload the textures on demand. What fails only costs that comfort, so it
// is returned as a note for the log and the game still starts.
func (l *Launcher) prepareTest(ctx context.Context, inst instance.Instance, v *mojang.Version, java string) (jvm, game, notes []string) {
	note := func(what string, err error) { notes = append(notes, fmt.Sprintf("%s: %v", what, err)) }
	dir := l.Dirs.GameDir(inst.ID)
	jar, err := l.Packs.Jar(inst.Version)
	if err != nil {
		note("test world and texture reload are off", err)
		return
	}
	if err := testOptions(dir, inst.TestPack, jar); err != nil {
		note("the pack may be off (Options → Resource Packs)", err)
	}
	if err := l.testWorld(ctx, dir, packWorld(inst.Version, jar), jar, v, java); err != nil {
		note("no test world", err)
	} else if quickPlays(v) {
		game = append(game, "--quickPlaySingleplayer", texpack.WorldName)
	}
	names, err := l.reloadNames(ctx, jar, v)
	if err == nil {
		var flag string
		if flag, err = texpack.ReloadAgent(l.Dirs.Libraries, names, filepath.Join(dir, reloadTrigger)); err == nil {
			jvm = append(jvm, flag)
		}
	}
	if err != nil {
		note("textures reload with F3+T only", err)
	}
	return
}

// quickPlays reports whether the version can open a world by itself (1.20 on).
func quickPlays(v *mojang.Version) bool {
	if v.Arguments == nil {
		return false
	}
	for _, a := range v.Arguments.Game {
		for _, s := range a.Values {
			if s == "--quickPlaySingleplayer" {
				return true
			}
		}
	}
	return false
}

// reloadNames finds what this version calls its texture reload: plain names, or Mojang's
// mappings (downloaded once, only the names are kept). Before 1.14.4 there is neither.
func (l *Launcher) reloadNames(ctx context.Context, jar *texpack.Jar, v *mojang.Version) (texpack.ReloadNames, error) {
	if names, ok := texpack.PlainNames(jar); ok {
		return names, nil
	}
	kept := filepath.Join(l.Dirs.VersionDir(v.BaseID()), "texture-reload.txt")
	if raw, err := os.ReadFile(kept); err == nil && len(raw) > 0 {
		return texpack.ReloadNames(raw), nil
	}
	m, ok := v.Downloads["client_mappings"]
	if !ok {
		return "", errors.New("Mojang publishes no names for this version")
	}
	file := filepath.Join(l.Dirs.VersionDir(v.BaseID()), "client_mappings.txt")
	if err := l.Installer.Pool.Run(ctx, install.PhaseWorld, []download.Task{{URL: m.URL, Path: file, SHA1: m.SHA1, Size: m.Size}}); err != nil {
		return "", err
	}
	defer os.Remove(file)
	f, err := os.Open(file)
	if err != nil {
		return "", err
	}
	defer f.Close()
	names, err := texpack.ParseMappings(f)
	if err == nil {
		err = os.WriteFile(kept, []byte(names), 0o644)
	}
	return names, err
}

// firstOptions are a test instance's options.txt before its first start.
func firstOptions(jar *texpack.Jar) []string {
	opts := []string{"pauseOnLostFocus:false", "onboardAccessibility:false", "skipMultiplayerWarning:true", "tutorialStep:none", "renderDistance:8", "guiScale:3"}
	if jar.World > 0 {
		opts = append([]string{"version:" + strconv.Itoa(jar.World)}, opts...)
	}
	return opts
}

var packsLine = regexp.MustCompile(`(?m)^resourcePacks:.*$`)

// testOptions switches the pack on in options.txt. The first time it also
// skips the welcome screens and keeps the game running while the player paints in the launcher.
func testOptions(dir, pack string, jar *texpack.Jar) error {
	file := filepath.Join(dir, "options.txt")
	name := pack
	if jar.Format >= 4 { // 1.13
		name = "file/" + pack
	}
	line := "resourcePacks:[" + strconv.Quote(name) + "]"
	raw, err := os.ReadFile(file)
	switch {
	case errors.Is(err, os.ErrNotExist):
		raw = []byte(strings.Join(append(firstOptions(jar), line), "\n") + "\n")
	case err != nil:
		return err
	case strings.Contains(packsLine.FindString(string(raw)), strconv.Quote(name)):
		return nil
	case packsLine.Match(raw):
		raw = packsLine.ReplaceAllLiteral(raw, []byte(line))
	default:
		raw = append(raw, []byte("\n"+line+"\n")...)
	}
	return os.WriteFile(file, raw, 0o644)
}

// world is a test world: its folder's name, what is typed into the server that
// builds it, and the version's first one, kept for the next instance.
type world struct {
	name     string
	kept     string // name of the kept copy
	commands []string
}

func packWorld(version string, jar *texpack.Jar) world {
	return world{texpack.WorldName, version, texpack.WorldCommands(jar)}
}

// testWorld puts the test world into the instance unless it is there. The
// version's first one is built by its own dedicated server, which knows the
// version's world format and block names; later packs get a copy.
func (l *Launcher) testWorld(ctx context.Context, dir string, w world, jar *texpack.Jar, v *mojang.Version, java string) error {
	saved := filepath.Join(dir, "saves", w.name)
	if _, err := os.Stat(filepath.Join(saved, "level.dat")); err == nil {
		return nil
	}
	l.Installer.Report(download.Progress{Phase: install.PhaseWorld})
	kept := l.Dirs.TestWorldFile(w.kept)
	if _, err := os.Stat(kept); err != nil {
		if err := l.buildTestWorld(ctx, kept, w, jar, v, java); err != nil {
			return err
		}
	}
	if err := content.UnzipWorld(kept, saved); err != nil {
		_ = os.RemoveAll(saved)
		_ = os.Remove(kept) // damaged: the next Play builds it again
		return err
	}
	return nil
}

// buildWorldTimeout is generous: a slow disk and an old laptop take a minute or two.
const buildWorldTimeout = 5 * time.Minute

func (l *Launcher) buildTestWorld(ctx context.Context, dst string, w world, jar *texpack.Jar, v *mojang.Version, java string) error {
	srv, ok := v.Downloads["server"]
	if !ok || srv.URL == "" {
		return fmt.Errorf("Mojang publishes no server for Minecraft %s", v.BaseID())
	}
	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
		return err
	}
	dir, err := os.MkdirTemp(filepath.Dir(dst), "build-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	if err := l.Installer.Pool.Run(ctx, install.PhaseWorld, []download.Task{{URL: srv.URL, Path: filepath.Join(dir, "server.jar"), SHA1: srv.SHA1, Size: srv.Size}}); err != nil {
		return fmt.Errorf("server jar: %w", err)
	}
	l.Installer.Report(download.Progress{Phase: install.PhaseWorld})
	props := texpack.WorldProperties(jar)
	props["level-name"] = w.name
	if err := errors.Join(
		os.WriteFile(filepath.Join(dir, "eula.txt"), []byte("# Accepted in Udeos Launcher: https://aka.ms/MinecraftEULA\neula=true\n"), 0o644),
		server.WriteProperties(dir, props),
	); err != nil {
		return err
	}

	ctx, cancel := context.WithTimeout(ctx, buildWorldTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, loader.ConsoleJava(java), "-Xmx1536M", "-jar", "server.jar", "nogui")
	cmd.Dir = dir
	launch.HideConsole(cmd)
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	cmd.Stderr = cmd.Stdout
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("start java: %w", err)
	}
	last, typed := "", false
	sc := bufio.NewScanner(out)
	sc.Buffer(nil, 1<<20)
	for sc.Scan() {
		last = sc.Text()
		if !typed && strings.Contains(last, "Done (") {
			typed = true
			// Typed from the side: the server answers every line, and both pipes would fill up otherwise.
			go func() {
				_, _ = io.WriteString(stdin, strings.Join(append(slices.Clone(w.commands), "stop"), "\n")+"\n")
				_ = stdin.Close()
			}()
		}
	}
	err = cmd.Wait()
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if err != nil || !typed {
		return fmt.Errorf("the world builder stopped early (%v): %s", err, last)
	}
	made := filepath.Join(dir, w.name)
	_ = os.Remove(filepath.Join(made, "session.lock"))
	tmp := filepath.Join(dir, "world.zip")
	if err := content.ZipWorld(made, tmp); err != nil {
		return err
	}
	return os.Rename(tmp, dst)
}
