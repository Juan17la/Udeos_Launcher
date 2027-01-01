package modmaker

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"udeos/launcher/internal/launch"
	"udeos/launcher/internal/texpack"
)

// Builder runs Gradle, one build at a time, with the launcher's own Java and a
// home of its own, so a developer's own Gradle is never touched.
type Builder struct {
	// Home is GRADLE_USER_HOME: Gradle itself and everything it downloads.
	Home string
	mu   sync.Mutex
	// last is a project built in this session, to stop Gradle from; it stays in memory between builds.
	last atomic.Pointer[[2]string]
}

// Steps of a build, in order, for the progress the player sees.
const (
	StepTools   = "tools"   // downloading Gradle
	StepGame    = "game"    // downloading and preparing the game's code
	StepCompile = "compile" // building the mod
)

// Progress is where a build is. Percent is -1 when it cannot be known.
type Progress struct {
	Step    string `json:"step"`
	Percent int    `json:"percent"`
}

// Fault is one error the compiler found. Element is set when it is in an
// element's own files, File (from the project's folder) and Line always.
type Fault struct {
	Element string `json:"element"`
	File    string `json:"file"`
	Line    int    `json:"line"`
	Message string `json:"message"`
}

// Result is a finished build: the jar, or why there is none.
type Result struct {
	Jar      string    `json:"jar"`
	Problems []Problem `json:"problems"` // to choose or repair first; nothing was built
	Faults   []Fault   `json:"faults"`
	Message  string    `json:"message"` // what went wrong when it was not the code
	Log      string    `json:"log"`     // the end of what Gradle said
}

// ErrUntrusted is returned for a project from elsewhere the player has not allowed.
var ErrUntrusted = errors.New("this mod came from somewhere else: allow it before building it or opening it in an editor")

func (b *Builder) ready() string { return filepath.Join(b.Home, ".udeos-ready") }

// Ready reports whether a build needs no more downloads.
func (b *Builder) Ready() bool { return exists(b.ready()) }

// Build writes the project's files and builds its jar. java is the java
// executable of a runtime that has a compiler.
func (b *Builder) Build(ctx context.Context, s *Store, id, java string, report func(Progress)) (Result, error) {
	m, err := s.Get(id)
	if err != nil {
		return Result{}, err
	}
	if !m.Trusted {
		return Result{}, ErrUntrusted
	}
	if !b.mu.TryLock() {
		return Result{}, errors.New("another mod is being built")
	}
	defer b.mu.Unlock()
	problems, err := s.Generate(id)
	if err != nil || len(problems) > 0 {
		return Result{Problems: problems}, err
	}
	dir := s.Dir(id)
	// An older version's jar would be taken for this one's.
	jar := filepath.Join(dir, "build", "libs", m.ModID+"-"+m.Version+".jar")
	_ = os.Remove(jar)
	log, err := b.gradle(ctx, dir, java, report, "build")
	_ = texpack.WriteFile(filepath.Join(dir, "build", "udeos-build.log"), []byte(log))
	if ctx.Err() != nil {
		return Result{}, ctx.Err()
	}
	if err != nil {
		all, _ := s.Elements(id)
		r := Result{Log: tail(log, 64<<10), Faults: faults(log, dir, m.Project, all)}
		if len(r.Faults) == 0 {
			r.Message = reason(log, err)
		}
		return r, nil
	}
	if !exists(jar) {
		return Result{Log: tail(log, 64<<10), Message: "the build finished without " + filepath.Base(jar) + ". Check archives_name and version in gradle.properties"}, nil
	}
	return Result{Jar: jar}, os.WriteFile(b.ready(), nil, 0o644)
}

func tail(s string, n int) string { return s[max(0, len(s)-n):] }

var (
	percentRe  = regexp.MustCompile(`(\d+)%`)
	compilerRe = regexp.MustCompile(`(?m)^(.+\.java):(\d+): error: (.+)$`)
	wrongRe    = regexp.MustCompile(`(?s)\* What went wrong:\n(.+?)\n\n`)
)

// command is Gradle's own wrapper, started without its shell script: that would look for another Java.
func (b *Builder) command(ctx context.Context, dir, java string, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, java, append([]string{"-Xmx64m", "-jar", filepath.Join("gradle", "wrapper", "gradle-wrapper.jar"),
		"--console=plain", "-Dorg.gradle.daemon.idletimeout=600000"}, args...)...)
	cmd.Dir = dir
	// What a developer set for their own Gradle and Java must not reach this one.
	for _, v := range os.Environ() {
		k := strings.ToUpper(v[:max(0, strings.Index(v, "="))])
		if !strings.HasPrefix(k, "GRADLE_") && !strings.HasPrefix(k, "JAVA_") && k != "_JAVA_OPTIONS" && k != "JDK_JAVA_OPTIONS" && k != "CLASSPATH" {
			cmd.Env = append(cmd.Env, v)
		}
	}
	cmd.Env = append(cmd.Env, "JAVA_HOME="+filepath.Dir(filepath.Dir(java)), "GRADLE_USER_HOME="+b.Home)
	launch.HideConsole(cmd)
	return cmd
}

func (b *Builder) gradle(ctx context.Context, dir, java string, report func(Progress), args ...string) (string, error) {
	if err := os.MkdirAll(b.Home, 0o755); err != nil {
		return "", err
	}
	cmd := b.command(ctx, dir, java, args...)
	out, err := cmd.StdoutPipe()
	if err != nil {
		return "", err
	}
	cmd.Stderr = cmd.Stdout
	cmd.WaitDelay = 5 * time.Second // the background process may hold the pipe open after a cancel
	step := StepCompile
	if !b.Ready() {
		step = StepGame
	}
	report(Progress{step, -1})
	if err := cmd.Start(); err != nil {
		return "", fmt.Errorf("start Gradle: %w", err)
	}
	b.last.Store(&[2]string{dir, java})
	var log strings.Builder
	// The wrapper writes its percentages on one line, so this reads up to a space or a line's end.
	r, line := bufio.NewReader(out), ""
	for {
		c, err := r.ReadByte()
		if err != nil {
			break
		}
		log.WriteByte(c)
		if c != '\n' {
			line += string(c)
			if p := percentRe.FindAllStringSubmatch(line, -1); c == '%' && step == StepTools && len(p) > 0 {
				n, _ := strconv.Atoi(p[len(p)-1][1])
				report(Progress{step, n})
			}
			continue
		}
		next := step
		switch {
		case strings.HasPrefix(line, "Downloading https://services.gradle.org"):
			next = StepTools
		case strings.HasPrefix(line, "Welcome to Gradle"), strings.HasPrefix(line, "Starting a Gradle Daemon") && !b.Ready():
			next = StepGame
		case strings.HasPrefix(line, "> Task :"):
			next = StepCompile
		}
		if next != step {
			step = next
			report(Progress{step, -1})
		}
		line = ""
	}
	return strings.ReplaceAll(log.String(), "\r\n", "\n"), cmd.Wait()
}

// Stop ends the Gradle left waiting for another build, which keeps about 500 MB of memory.
func (b *Builder) Stop() {
	last := b.last.Swap(nil)
	if last == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = b.command(ctx, last[0], last[1], "--stop").Run()
}

// faults reads the compiler's errors out of the log.
func faults(log, dir string, p Project, all []Element) []Fault {
	var out []Fault
	real, _ := filepath.EvalSymlinks(dir)
	for _, m := range compilerRe.FindAllStringSubmatch(log, -1) {
		file := strings.TrimSpace(m[1])
		for _, root := range []string{dir, real} {
			if rel, err := filepath.Rel(root, file); err == nil && !strings.HasPrefix(rel, "..") {
				file = filepath.ToSlash(rel)
				break
			}
		}
		n, _ := strconv.Atoi(m[2])
		f := Fault{File: file, Line: n, Message: m[3]}
		for _, e := range all {
			if e.Kind == "recipe" {
				continue
			}
			own, _ := creatorClass(p, e)
			if file == own || file == "src/generated/"+javaPath(p.Package+"."+e.Kind, className(e)+"Base") {
				f.Element = e.ID
			}
		}
		// Gradle repeats the compiler's output in its own report.
		if !slices.Contains(out, f) {
			out = append(out, f)
		}
	}
	return out
}

// reason is why a build failed that never got to the code.
func reason(log string, err error) string {
	low := strings.ToLower(log)
	for _, s := range []string{"unknownhostexception", "could not get '", "could not head '", "connection refused", "connection reset", "connect timed out", "read timed out", "no route to host", "network is unreachable"} {
		if strings.Contains(low, s) {
			return "no internet: the first build downloads its tools"
		}
	}
	if strings.Contains(low, "no space left") || strings.Contains(low, "not enough space") {
		return "the disk is full"
	}
	if m := wrongRe.FindStringSubmatch(log); m != nil {
		return strings.TrimSpace(m[1])
	}
	return err.Error()
}
