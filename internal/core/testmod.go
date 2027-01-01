package core

import (
	"archive/zip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"udeos/launcher/internal/content"
	"udeos/launcher/internal/instance"
	"udeos/launcher/internal/loader"
	"udeos/launcher/internal/modmaker"
	"udeos/launcher/internal/modsearch"
	"udeos/launcher/internal/mojang"
	"udeos/launcher/internal/texpack"
)

// fabricAPI is Fabric API's project on Modrinth: every mod made here needs it.
const fabricAPI = "P7dR8mSH"

// modWorld is the flat world mods are tried in.
var modWorld = world{"Mod test", modmaker.Minecraft + "-flat", []string{"time set noon"}}

// ModJava is a java with a compiler: the one Mojang ships for the mods' Minecraft version.
// The player's own choice of Java is not asked: it may have none.
func (l *Launcher) ModJava(ctx context.Context) (string, error) {
	v, err := l.Installer.LoadVersion(ctx, modmaker.Minecraft)
	if err != nil {
		return "", err
	}
	if v.JavaVersion == nil {
		return "", errors.New("Mojang names no Java for Minecraft " + modmaker.Minecraft)
	}
	java, err := l.JRE.Ensure(ctx, v.JavaVersion.Component)
	return loader.ConsoleJava(java), err
}

// TestMod puts a built mod into its test instance (made the first time, with
// Fabric API) and returns the instance's id: Launch then starts it. A test
// still open is closed first, since the game reads mods only when it starts.
func (l *Launcher) TestMod(ctx context.Context, id, jar string) (string, error) {
	m, err := l.Mods.Get(id)
	if err != nil {
		return "", err
	}
	inst, err := l.Instances.Get(m.InstanceID)
	if err != nil {
		opts, err := l.Loaders.Options(ctx, loader.Fabric)
		if err != nil {
			return "", err
		}
		i := slices.IndexFunc(opts, func(o loader.Option) bool { return o.Minecraft == modmaker.Minecraft })
		if i < 0 {
			return "", fmt.Errorf("Fabric has no build for Minecraft %s", modmaker.Minecraft)
		}
		if inst, err = l.Instances.Create(m.Name, modmaker.Minecraft, loader.Fabric, opts[i].Version, "diamond_pickaxe"); err != nil {
			return "", err
		}
		if err := errors.Join(
			l.Instances.Update(inst.ID, func(i *instance.Instance) { i.TestMod, i.Owner = id, m.Owner }),
			l.Mods.SetLocal(id, func(l *modmaker.Local) { l.InstanceID = inst.ID }),
		); err != nil {
			return "", err
		}
	}
	if l.IsRunning(inst.ID) {
		if err := l.StopGame(inst.ID); err != nil {
			return "", err
		}
		for range 100 {
			if !l.IsRunning(inst.ID) {
				break
			}
			time.Sleep(100 * time.Millisecond)
		}
	}
	if err := l.AddFabricAPI(ctx, inst); err != nil {
		return "", err
	}
	raw, err := os.ReadFile(jar)
	if err != nil {
		return "", err
	}
	// One name whatever the version, so the next test takes the place of this one.
	return inst.ID, texpack.WriteFile(filepath.Join(l.Dirs.GameDir(inst.ID), "mods", m.ModID+".jar"), raw)
}

// AddFabricAPI installs Fabric API in an instance that lacks it.
func (l *Launcher) AddFabricAPI(ctx context.Context, inst instance.Instance) error {
	if hasFabricMod(l.Dirs.GameDir(inst.ID), "fabric-api") {
		return nil
	}
	if _, err := l.Content.Add(ctx, inst, fabricAPI, modsearch.TypeMod); err != nil {
		return fmt.Errorf("Fabric API: %w", err)
	}
	return nil
}

// hasFabricMod looks inside the jars: the player may have put the mod there by
// hand, and the game does not start with two of the same.
func hasFabricMod(gameDir, id string) bool {
	files, _ := content.ListFiles(gameDir, "mods", ".jar")
	return slices.ContainsFunc(files, func(f content.FileEntry) bool {
		r, err := zip.OpenReader(filepath.Join(gameDir, "mods", f.Name))
		if err != nil {
			return false
		}
		defer r.Close()
		raw, err := fs.ReadFile(r, "fabric.mod.json")
		var mod struct {
			ID string `json:"id"`
		}
		return err == nil && json.Unmarshal(raw, &mod) == nil && mod.ID == id
	})
}

// prepareModTest gives a mod's test instance its world and puts the mod's
// things in the player's hands. What fails only costs that comfort.
func (l *Launcher) prepareModTest(ctx context.Context, inst instance.Instance, v *mojang.Version, java string) (game, notes []string) {
	note := func(what string, err error) { notes = append(notes, fmt.Sprintf("%s: %v", what, err)) }
	dir := l.Dirs.GameDir(inst.ID)
	jar, err := l.Packs.Jar(inst.Version)
	if err != nil {
		note("no test world", err)
		return
	}
	if options := filepath.Join(dir, "options.txt"); !fileExists(options) {
		if err := os.WriteFile(options, []byte(strings.Join(firstOptions(jar), "\n")+"\n"), 0o644); err != nil {
			note("the game starts with its welcome screens", err)
		}
	}
	if err := l.testWorld(ctx, dir, modWorld, jar, v, java); err != nil {
		note("no test world", err)
		return
	}
	if quickPlays(v) {
		game = []string{"--quickPlaySingleplayer", modWorld.name}
	}
	m, err := l.Mods.Get(inst.TestMod)
	if err == nil {
		var all []modmaker.Element
		if all, err = l.Mods.Elements(inst.TestMod); err == nil {
			err = giveItems(filepath.Join(dir, "saves", modWorld.name, "datapacks", "udeos-test"), m.ModID, all, jar.Data)
		}
	}
	if err != nil {
		note("the mod's items are only in the creative inventory", err)
	}
	return
}

func fileExists(path string) bool { _, err := os.Stat(path); return err == nil }

// giveItems writes a datapack into the test world that lays the mod's blocks
// and items in the player's inventory once per test. It is never part of the mod.
func giveItems(dir, modID string, all []modmaker.Element, format int) error {
	tag := fmt.Sprintf("udeos_%d", time.Now().Unix())
	lines := []string{"tag @s add " + tag}
	slot := 0
	for _, e := range all {
		id := e.ID
		switch e.Kind {
		case "block", "item":
		case "mob":
			id += "_spawn_egg"
			lines[0] = "difficulty easy\ntag @s add " + tag // the world is made peaceful, where hostile mobs vanish
		default:
			continue
		}
		if slot >= 36 {
			continue
		}
		place := fmt.Sprintf("hotbar.%d", slot)
		if slot >= 9 {
			place = fmt.Sprintf("inventory.%d", slot-9)
		}
		lines = append(lines, fmt.Sprintf("item replace entity @s %s with %s:%s", place, modID, id))
		slot++
	}
	meta, _ := json.Marshal(map[string]any{"pack": map[string]any{"description": "Udeos test", "min_format": format, "max_format": format}})
	return errors.Join(
		texpack.WriteFile(filepath.Join(dir, "pack.mcmeta"), meta),
		texpack.WriteFile(filepath.Join(dir, "data", "udeos", "function", "tick.mcfunction"), []byte("execute as @a[tag=!"+tag+"] run function udeos:give\n")),
		texpack.WriteFile(filepath.Join(dir, "data", "udeos", "function", "give.mcfunction"), []byte(strings.Join(lines, "\n")+"\n")),
		texpack.WriteFile(filepath.Join(dir, "data", "minecraft", "tags", "function", "tick.json"), []byte(`{"values":["udeos:tick"]}`)),
	)
}
