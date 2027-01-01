package main

import (
	"crypto/sha1"
	"embed"
	"encoding/hex"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/linux"
	"github.com/wailsapp/wails/v2/pkg/options/mac"

	"udeos/launcher/internal/paths"
)

//go:embed all:frontend/dist
var assets embed.FS

// lockID names the launcher that has a data folder. There is one at a time: the lists
// (instances, profiles, skins, mods) are read at the start and written whole, so a second one would
// undo what the first added. Tests and development copies have a folder of their own.
func lockID(root string) string {
	if abs, err := filepath.Abs(root); err == nil {
		root = abs
	}
	sum := sha1.Sum([]byte(root))
	return "udeos-launcher-" + hex.EncodeToString(sum[:8])
}

func main() {
	app := NewApp()
	dirs, _ := paths.Default() // without a folder, startup says why and ends

	err := wails.Run(&options.App{
		Title:     "Udeos Launcher",
		Width:     1180,
		Height:    760,
		MinWidth:  960,
		MinHeight: 640,
		// The launcher draws its own title bar in the theme's colours
		// (frontend TitleBar); the system's is white on some desktops. macOS
		// keeps its traffic lights, laid over our bar.
		Frameless: runtime.GOOS != "darwin",
		Mac:       &mac.Options{TitleBar: mac.TitleBarHiddenInset()},
		// The dark theme's canvas, so the window does not open white.
		BackgroundColour: options.NewRGB(14, 20, 35),
		AssetServer: &assetserver.Options{
			Assets: assets,
			// /media/ is answered before the frontend is consulted: as a
			// not-found fallback (Handler) it never ran under `wails dev`,
			// where Vite answers unknown paths with index.html.
			Middleware: func(next http.Handler) http.Handler {
				return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					if strings.HasPrefix(r.URL.Path, "/media/") {
						app.mediaHandler(w, r)
						return
					}
					next.ServeHTTP(w, r)
				})
			},
		},
		SingleInstanceLock: &options.SingleInstanceLock{
			UniqueId:               lockID(dirs.Root),
			OnSecondInstanceLaunch: func(options.SecondInstanceData) { app.startedAgain() },
		},
		OnStartup:     app.startup,
		OnShutdown:    app.shutdown,
		OnBeforeClose: app.beforeClose,
		Bind: []interface{}{
			app,
		},
		DragAndDrop: &options.DragAndDrop{
			EnableFileDrop: true,
		},
		// With options.Linux left nil, Wails forces WebviewGpuPolicyNever and
		// WebKitGTK rasterizes every frame on the CPU. Always keeps it in GPU
		// compositing mode for good: OnDemand entered and left that mode each
		// time an animation started or stopped (a dialog opening, a page or
		// list loading), and every switch flashed the whole window.
		// Switch to WebviewGpuPolicyNever if a driver shows artefacts.
		Linux: &linux.Options{
			WebviewGpuPolicy: linux.WebviewGpuPolicyAlways,
		},
	})
	if err != nil {
		println("Error:", err.Error())
	}
	// Last of all: the lock goes with this process, long before the new one gets to ask for it.
	if exe, err := os.Executable(); err == nil && app.restart.Load() {
		if err := exec.Command(exe).Start(); err != nil {
			println("Error:", err.Error())
		}
	}
}
