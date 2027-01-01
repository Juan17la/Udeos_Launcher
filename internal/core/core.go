// Package core ties the pieces together: it prepares a version (files + Java)
// and starts the game for an instance. Both the Wails bindings and the CLI use it.
package core

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"udeos/launcher/internal/download"
	"udeos/launcher/internal/guis"
	"udeos/launcher/internal/install"
	"udeos/launcher/internal/instance"
	"udeos/launcher/internal/jre"
	"udeos/launcher/internal/launch"
	"udeos/launcher/internal/loader"
	"udeos/launcher/internal/models"
	"udeos/launcher/internal/modinstall"
	"udeos/launcher/internal/modmaker"
	"udeos/launcher/internal/modpack"
	"udeos/launcher/internal/modsearch"
	"udeos/launcher/internal/mojang"
	"udeos/launcher/internal/paths"
	"udeos/launcher/internal/profile"
	"udeos/launcher/internal/rules"
	"udeos/launcher/internal/skin"
	"udeos/launcher/internal/texpack"
)

// GameEvent is emitted when a game process starts or stops.
type GameEvent struct {
	InstanceID string `json:"instanceId"`
	Running    bool   `json:"running"`
	// Ready: the game's window is up (a second running event after the first one); on exit, whether it ever was.
	Ready    bool   `json:"ready"`
	ExitCode int    `json:"exitCode"`
	LogPath  string `json:"logPath"`
	Error    string `json:"error,omitempty"`
	// Crashes only (a bad exit, or closing before the window opened): see Diagnosis.
	Reason      string `json:"reason,omitempty"`
	Detail      string `json:"detail,omitempty"`
	CrashReport string `json:"crashReport,omitempty"`
}

// Launcher is the application service.
type Launcher struct {
	Dirs      paths.Dirs
	Version   string
	Instances *instance.Store
	Installer *install.Installer
	JRE       *jre.Manager
	Loaders   *loader.Manager
	Search    *modsearch.Manager
	Content   *modinstall.Manager
	Modpacks  *modpack.Manager
	Skins     *skin.Library
	Packs     *texpack.Store
	Models    *models.Store
	Guis      *guis.Store
	Mods      *modmaker.Store
	Gradle    *modmaker.Builder
	OnGame    func(GameEvent)
	// OnServer receives a server's console lines, and line == "" when its state changed.
	OnServer func(id, line string)
	// OnServerProgress receives a starting server's progress once a second.
	OnServerProgress func(id string, p StartProgress)

	mu      sync.Mutex
	running map[string]*exec.Cmd
	ready   map[string]bool // running games whose window is up
	stopped map[string]bool // games closed with StopGame: their exit is not a crash
	reloads map[string]bool // texture pack test games that reload textures on request
	servers map[string]*serverProc
	// skinServer starts the local skin server the first time a game or a
	// server needs it.
	skinServer func() (*skin.Server, error)
}

// New opens the data directory and the instance list. report receives the
// progress of game/Java/loader installs, reportContent that of content
// (mods, packs) being added to an instance; they are separate so the UI can
// show each in its own place.
func New(dirs paths.Dirs, version string, report, reportContent func(download.Progress), onGame func(GameEvent)) (*Launcher, error) {
	if err := dirs.EnsureAll(); err != nil {
		return nil, err
	}
	store, err := instance.Open(dirs)
	if err != nil {
		return nil, err
	}
	skins, err := skin.Open(dirs.SkinsDir())
	if err != nil {
		return nil, err
	}
	packs, err := texpack.Open(dirs.PacksDir(), dirs.ClientJar)
	if err != nil {
		return nil, err
	}
	made, err := models.Open(dirs.ModelsDir())
	if err != nil {
		return nil, err
	}
	screens := guis.Open(dirs.GuisDir())
	mods, err := modmaker.Open(dirs.ModsDir(), made, screens)
	if err != nil {
		return nil, err
	}
	search := modsearch.New(dirs)
	var l *Launcher
	// Install progress also feeds servers that are getting ready (see feedServers).
	feed := func(p download.Progress) {
		if report != nil {
			report(p)
		}
		l.feedServers(p)
	}
	l = &Launcher{
		Dirs: dirs, Version: version, Instances: store,
		Installer: install.New(dirs, feed), JRE: jre.New(dirs, feed), Loaders: loader.New(dirs, feed),
		Search:   search,
		Content:  modinstall.New(dirs, search.Provider, reportContent),
		Modpacks: modpack.New(dirs, search.Provider, store, reportContent),
		Skins:    skins,
		Packs:    packs,
		Models:   made,
		Guis:     screens,
		Mods:     mods,
		Gradle:   &modmaker.Builder{Home: dirs.GradleDir()},
		OnGame:   onGame, running: map[string]*exec.Cmd{}, ready: map[string]bool{}, stopped: map[string]bool{}, reloads: map[string]bool{}, servers: map[string]*serverProc{},
	}
	l.skinServer = sync.OnceValues(func() (*skin.Server, error) {
		return skin.Start(skins, func() []string { p, _ := l.Profile(); return p.Nicknames })
	})
	return l, nil
}

// SkinAgent returns the JVM flags that load the launcher's skins: games
// get the skin their profile wears, servers let players join through the
// launcher (see skin.Server).
func (l *Launcher) SkinAgent(ctx context.Context) ([]string, error) {
	s, err := l.skinServer()
	if err != nil {
		return nil, err
	}
	return s.Agent(ctx, l.Dirs.Libraries)
}

// Profile loads the local player, or os.ErrNotExist before first login.
func (l *Launcher) Profile() (profile.Profile, error) {
	return profile.Load(l.Dirs.ProfileFile())
}

// SaveProfile persists the player and recomputes the offline UUID.
func (l *Launcher) SaveProfile(p profile.Profile) (profile.Profile, error) {
	return profile.Save(l.Dirs.ProfileFile(), p)
}

// Prepare installs everything an instance needs to start: the vanilla
// version, the Java runtime it wants and, for modded instances, the loader
// profile and its libraries. It returns the version to launch (merged with
// the loader profile when there is one) and the java executable.
func (l *Launcher) Prepare(ctx context.Context, inst instance.Instance) (*mojang.Version, string, error) {
	v, err := l.Installer.Install(ctx, inst.Version)
	if err != nil {
		return nil, "", err
	}
	java, err := l.javaFor(ctx, v, inst)
	if err != nil {
		return nil, "", err
	}
	if inst.Loader == "" || inst.Loader == loader.Vanilla {
		return v, java, nil
	}
	id, err := l.Loaders.Install(ctx, inst.Loader, inst.Version, inst.LoaderVersion, java)
	if err != nil {
		return nil, "", err
	}
	// Second pass over the merged profile: fetches the loader's own libraries,
	// everything vanilla is already on disk and gets skipped.
	v, err = l.Installer.Install(ctx, id)
	if err != nil {
		return nil, "", err
	}
	return v, java, nil
}

// javaFor returns the instance's own Java, else the player's, else the Mojang
// runtime the version declares.
func (l *Launcher) javaFor(ctx context.Context, v *mojang.Version, inst instance.Instance) (string, error) {
	l.Installer.Report(download.Progress{Phase: install.PhaseJava})
	if inst.Launch.JavaPath != "" {
		return inst.Launch.JavaPath, nil
	}
	p, _ := l.Profile()
	if p.JavaPath != "" {
		return p.JavaPath, nil
	}
	component := jre.DefaultComponent
	if v.JavaVersion != nil && v.JavaVersion.Component != "" {
		component = v.JavaVersion.Component
	}
	java, err := l.JRE.Ensure(ctx, component)
	if err != nil {
		return "", fmt.Errorf("java runtime: %w", err)
	}
	return java, nil
}

// IsInstalled is the dashboard's quick check: vanilla files present and, for
// modded instances, the loader profile written.
func (l *Launcher) IsInstalled(inst instance.Instance) bool {
	if !l.Installer.IsInstalled(inst.Version) {
		return false
	}
	if inst.Loader == "" || inst.Loader == loader.Vanilla {
		return true
	}
	return l.Loaders.IsInstalled(inst.Loader, inst.Version, inst.LoaderVersion)
}

// IsRunning reports whether the instance has a live game process.
func (l *Launcher) IsRunning(id string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	_, ok := l.running[id]
	return ok
}

// IsStarting reports whether the instance's game is running but its window has not appeared yet.
func (l *Launcher) IsStarting(id string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	_, ok := l.running[id]
	return ok && !l.ready[id]
}

// markReady records that the game's window is up and tells the UI, once per run.
func (l *Launcher) markReady(id string, cmd *exec.Cmd, logPath string) {
	l.mu.Lock()
	fresh := l.running[id] == cmd && !l.ready[id]
	if fresh {
		l.ready[id] = true
	}
	l.mu.Unlock()
	if fresh && l.OnGame != nil {
		l.OnGame(GameEvent{InstanceID: id, Running: true, Ready: true, LogPath: logPath})
	}
}

// StopGame force-closes a running game (a frozen one, or the player is done).
// The exit is reported as a normal one, not a crash.
func (l *Launcher) StopGame(id string) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	cmd, ok := l.running[id]
	if !ok || cmd.Process == nil {
		return errors.New("this instance is not running")
	}
	l.stopped[id] = true
	if err := cmd.Process.Kill(); err != nil && !errors.Is(err, os.ErrProcessDone) {
		delete(l.stopped, id)
		return err
	}
	return nil
}

// Launch prepares and starts the instance. It returns once the process has
// started; the exit is reported later through OnGame.
func (l *Launcher) Launch(ctx context.Context, id string) error {
	if l.IsRunning(id) {
		return errors.New("this instance is already running")
	}
	inst, err := l.Instances.Get(id)
	if err != nil {
		return err
	}
	p, err := l.Profile()
	if err != nil {
		return errors.New("set a nickname before playing")
	}
	v, java, err := l.Prepare(ctx, inst)
	if err != nil {
		return err
	}

	mem := inst.Launch.MaxMemoryMB
	if mem == 0 {
		mem = p.MaxMemoryMB
	}
	// Every game gets the skin agent, also without a skin: joining a Udeos
	// server needs it. Without it (no download yet, offline) the game still starts.
	agent, agentErr := l.SkinAgent(ctx)
	params := launch.Params{
		Version: v, Dirs: l.Dirs, GameDir: l.Dirs.GameDir(id),
		Nickname: p.Nickname, UUID: p.UUID, JavaPath: java, MaxMemoryMB: mem, JvmArgs: append(agent, strings.Fields(inst.Launch.JvmArgs)...),
		Env: rules.Current(), LauncherVersion: l.Version,
	}
	if v.AssetIndex.ID == "legacy" || v.AssetIndex.ID == "pre-1.6" {
		params.LegacyAssets = l.Installer.LegacyAssetsDir(v)
	}
	var notes []string
	reloads := false
	if inst.TestPack != "" {
		var jvm []string
		jvm, params.GameArgs, notes = l.prepareTest(ctx, inst, v, java)
		if ctx.Err() != nil {
			return ctx.Err()
		}
		params.JvmArgs = append(params.JvmArgs, jvm...)
		reloads = len(jvm) > 0
	}
	if inst.TestMod != "" {
		params.GameArgs, notes = l.prepareModTest(ctx, inst, v, java)
		if ctx.Err() != nil {
			return ctx.Err()
		}
	}
	cmd := launch.Build(params)

	// Next to the game's own logs/latest.log and crash-reports/, so one folder has everything.
	logPath := filepath.Join(params.GameDir, "logs", "udeos-launcher.log")
	if err := os.MkdirAll(filepath.Dir(logPath), 0o755); err != nil {
		return err
	}
	logFile, err := os.Create(logPath)
	if err != nil {
		return err
	}
	fmt.Fprintf(logFile, "# %s\n# %s %v\n\n", time.Now().Format(time.RFC3339), java, redact(cmd.Args[1:]))
	if agentErr != nil {
		fmt.Fprintf(logFile, "# skins are off for this session: %v\n\n", agentErr)
	}
	for _, n := range notes {
		fmt.Fprintf(logFile, "# %s\n\n", n)
	}
	// The window marker in the output says the game is visible; a game whose logging is
	// unusual still counts as open after readyAfter, so it never stays "starting" forever.
	out := &readyWatch{w: logFile, onReady: func() { go l.markReady(id, cmd, logPath) }}
	cmd.Stdout = out
	cmd.Stderr = out

	if err := cmd.Start(); err != nil {
		logFile.Close()
		return fmt.Errorf("start java: %w", err)
	}
	l.mu.Lock()
	l.running[id] = cmd
	l.reloads[id] = reloads
	l.mu.Unlock()
	l.Installer.Report(download.Progress{Phase: install.PhaseDone})
	if l.OnGame != nil {
		l.OnGame(GameEvent{InstanceID: id, Running: true, LogPath: logPath})
	}

	started := time.Now()
	fallback := time.AfterFunc(readyAfter, func() { l.markReady(id, cmd, logPath) })
	go func() {
		waitErr := cmd.Wait()
		fallback.Stop()
		logFile.Close()
		l.mu.Lock()
		delete(l.running, id)
		delete(l.reloads, id)
		ready := l.ready[id]
		delete(l.ready, id)
		stopped := l.stopped[id]
		delete(l.stopped, id)
		l.mu.Unlock()
		_ = l.Instances.Touch(id, time.Since(started))
		ev := GameEvent{InstanceID: id, Running: false, Ready: ready, LogPath: logPath}
		if cmd.ProcessState != nil && !stopped {
			ev.ExitCode = cmd.ProcessState.ExitCode()
		}
		if waitErr != nil && ev.ExitCode == 0 && !stopped {
			ev.Error = waitErr.Error()
		}
		// A bad exit, or a game gone before anyone saw it: say why, as best the logs tell.
		if !stopped && (ev.ExitCode != 0 || ev.Error != "" || !ready) {
			d := diagnose(params.GameDir, logPath, started, ready)
			ev.Reason, ev.Detail, ev.CrashReport = d.Reason, d.Detail, d.CrashReport
		}
		if l.OnGame != nil {
			l.OnGame(ev)
		}
	}()
	return nil
}

// readyAfter is how long a game can run without its window marker before it counts as open anyway.
const readyAfter = 3 * time.Minute

// redact keeps the command log readable without the huge classpath.
func redact(args []string) []string {
	out := make([]string, 0, len(args))
	skip := false
	for _, a := range args {
		if skip {
			out = append(out, "<classpath>")
			skip = false
			continue
		}
		if a == "-cp" {
			skip = true
		}
		out = append(out, a)
	}
	return out
}
