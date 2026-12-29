package texpack

import (
	"bufio"
	_ "embed"
	"errors"
	"io"
	"path/filepath"
	"strings"
)

// reloadJar is reload/Reload.java, built with reload/build.sh.
//
//go:embed reload/reload.jar
var reloadJar []byte

const minecraftClass = "net.minecraft.client.Minecraft"

// ReloadNames is what a version calls the class and the two methods the agent
// needs: "class|getInstance|reloadResourcePacks".
type ReloadNames string

// PlainNames are the names of a jar that is not obfuscated (26.1 on); ok is false for the others.
func PlainNames(j *Jar) (names ReloadNames, ok bool) {
	return minecraftClass + "|getInstance|reloadResourcePacks", j.Has(strings.ReplaceAll(minecraftClass, ".", "/") + ".class")
}

// ParseMappings finds the names in the mappings Mojang publishes for 1.14.4 to 1.21.11.
func ParseMappings(r io.Reader) (ReloadNames, error) {
	sc := bufio.NewScanner(r)
	sc.Buffer(nil, 1<<20)
	class, get, reload := "", "", ""
	for sc.Scan() {
		line := sc.Text()
		if strings.HasPrefix(line, "#") || strings.HasPrefix(line, "    #") {
			continue
		}
		left, name, ok := strings.Cut(line, " -> ")
		if !ok {
			continue
		}
		if !strings.HasPrefix(line, " ") {
			if class != "" {
				break // the class is over
			}
			if left == minecraftClass {
				class = strings.TrimSuffix(name, ":")
			}
			continue
		}
		if class == "" {
			continue
		}
		if strings.HasSuffix(left, minecraftClass+" getInstance()") {
			get = name
		} else if strings.HasSuffix(left, " reloadResourcePacks()") {
			reload = name
		}
	}
	if err := sc.Err(); err != nil {
		return "", err
	}
	if class == "" || get == "" || reload == "" {
		return "", errors.New("the mappings do not name the texture reload")
	}
	return ReloadNames(class + "|" + get + "|" + reload), nil
}

// ReloadAgent installs the agent into libraries and returns the JVM flag that
// makes the game reload its textures whenever trigger changes.
func ReloadAgent(libraries string, names ReloadNames, trigger string) (string, error) {
	jar := filepath.Join(libraries, "udeos", "texture-reload", "reload.jar")
	if err := WriteFile(jar, reloadJar); err != nil {
		return "", err
	}
	return "-javaagent:" + jar + "=" + string(names) + "|" + trigger, nil
}
