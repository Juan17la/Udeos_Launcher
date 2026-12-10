package main

import (
	"embed"
	"net/http"
	"runtime"
	"strings"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/linux"
	"github.com/wailsapp/wails/v2/pkg/options/mac"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	app := NewApp()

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
}
