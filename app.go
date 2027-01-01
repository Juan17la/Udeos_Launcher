package main

import (
	"context"
	"log"
	"runtime"
	"sync"
	"sync/atomic"
	"time"
	"udeos/launcher/internal/sysinfo"

	wailsrt "github.com/wailsapp/wails/v2/pkg/runtime"

	"udeos/launcher/internal/ai"
	"udeos/launcher/internal/core"
	"udeos/launcher/internal/download"
	"udeos/launcher/internal/paths"
)

// Version is the launcher version shown in the UI, sent to the game as
// launcher_version and compared with the latest release by CheckUpdate. The
// Release workflow sets it from the tag (-ldflags "-X main.Version=...").
var Version = "dev"

// Events pushed to the frontend (see frontend/src/api/bridge.ts).
const (
	EventInstallProgress = "install:progress"
	EventContentProgress = "content:progress"
	EventGame            = "game:state"
	EventModProgress     = "mod:progress" // {id, step, percent}
	EventCloseRequest    = "app:close"    // {running}: servers run, the UI asks before QuitLauncher
	EventSave            = "app:save"     // the launcher closes: the UI saves what it still holds, then calls PageSaved
)

// saveWait is how long a closing launcher waits for PageSaved: a page that hangs must not keep it open.
const saveWait = 2 * time.Second

// App is the single struct bound to the frontend. Every exported method becomes
// a JS function under window.go.main.App. The methods live in app_*.go, one
// file per feature.
type App struct {
	ctx      context.Context
	launcher *core.Launcher
	ai       *ai.Manager
	jobs     sync.Map // download key → context.CancelFunc, for CancelDownload

	closing    atomic.Bool   // QuitLauncher has begun
	saved      chan struct{} // PageSaved was called
	quitting   atomic.Bool   // everything is saved and stopped: the window may close
	restart    atomic.Bool   // start the launcher again when this one is gone (main)
	installing atomic.Bool   // the system installs an update, and would lose its way if the launcher closed
}

func NewApp() *App {
	return &App{saved: make(chan struct{}, 1)}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	dirs, err := paths.Default()
	if err != nil {
		log.Fatalf("data directory: %v", err)
	}
	a.launcher, err = core.New(dirs, Version,
		func(p download.Progress) { wailsrt.EventsEmit(a.ctx, EventInstallProgress, p) },
		func(p download.Progress) { wailsrt.EventsEmit(a.ctx, EventContentProgress, p) },
		func(ev core.GameEvent) { wailsrt.EventsEmit(a.ctx, EventGame, ev) },
	)
	if err != nil {
		log.Fatalf("open launcher data: %v", err)
	}
	a.ai = ai.New(dirs)
	a.launcher.Skins.Default = defaultSkin
	a.launcher.OnServer = func(id, line string) {
		if line == "" {
			wailsrt.EventsEmit(a.ctx, EventServerState, map[string]string{"id": id})
		} else {
			wailsrt.EventsEmit(a.ctx, EventServerLog, map[string]string{"id": id, "line": line})
		}
	}
	a.launcher.OnServerProgress = func(id string, p core.StartProgress) {
		wailsrt.EventsEmit(a.ctx, EventServerProgress, map[string]any{"id": id, "percent": p.Percent, "etaSec": p.EtaSec, "step": p.Step})
	}
}

// startedAgain answers a second start of the launcher: it shows this one's window, or
// starts again after this one when it is already closing.
func (a *App) startedAgain() {
	if a.closing.Load() {
		a.restart.Store(true)
		return
	}
	if a.ctx == nil {
		return // still starting: its window is on its way
	}
	if wailsrt.WindowIsMinimised(a.ctx) {
		wailsrt.WindowUnminimise(a.ctx)
	} else if runtime.GOOS == "linux" {
		// KWin and others let no window push itself before the one in use, only one that has just appeared.
		wailsrt.WindowHide(a.ctx)
	}
	wailsrt.WindowShow(a.ctx)
}

// beforeClose keeps the window open until the page has saved its work, and while servers
// run asks the UI to confirm; QuitLauncher then closes for real. It never waits itself: on
// Windows it runs on the thread the page needs to answer.
func (a *App) beforeClose(ctx context.Context) (prevent bool) {
	if a.quitting.Load() || a.launcher == nil {
		return false
	}
	if a.closing.Load() || a.installing.Load() {
		return true
	}
	if n := a.launcher.RunningServers(); n > 0 {
		wailsrt.EventsEmit(ctx, EventCloseRequest, map[string]int{"running": n})
		return true
	}
	go a.QuitLauncher()
	return true
}

// QuitLauncher has the page save its work, saves and stops every server, then closes the launcher.
func (a *App) QuitLauncher() {
	if a.closing.Swap(true) {
		return
	}
	a.askToSave(func() { wailsrt.EventsEmit(a.ctx, EventSave) }, saveWait)
	a.launcher.StopServers()
	// Hidden and not closed yet: ending Gradle takes seconds, and until then a second start must find somebody to ask.
	wailsrt.WindowHide(a.ctx)
	a.launcher.Gradle.Stop()
	a.quitting.Store(true)
	wailsrt.Quit(a.ctx)
}

// askToSave asks the page and waits for PageSaved, never longer than limit.
func (a *App) askToSave(ask func(), limit time.Duration) {
	ask()
	select {
	case <-a.saved:
	case <-time.After(limit):
	}
}

// PageSaved is the page's answer to EventSave.
func (a *App) PageSaved() {
	select {
	case a.saved <- struct{}{}:
	default:
	}
}

// shutdown lets running servers save their worlds before the launcher exits
// (already done when QuitLauncher closed it), and ends the Gradle that waits for another build.
func (a *App) shutdown(context.Context) {
	a.launcher.StopServers()
	a.launcher.Gradle.Stop()
}

// AppInfo is static information about this build.
type AppInfo struct {
	Version string `json:"version"`
	OS      string `json:"os"`
	Arch    string `json:"arch"`
	DataDir string `json:"dataDir"`
	// TotalMemoryMB is the machine's RAM (0 = unknown): the memory slider's ceiling.
	TotalMemoryMB int `json:"totalMemoryMB"`
}

// GetAppInfo returns the launcher version, the platform it is running on and the machine's memory.
func (a *App) GetAppInfo() AppInfo {
	return AppInfo{Version: Version, OS: runtime.GOOS, Arch: runtime.GOARCH, DataDir: a.launcher.Dirs.Root, TotalMemoryMB: sysinfo.TotalMemoryMB()}
}
