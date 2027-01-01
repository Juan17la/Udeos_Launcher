package main

import (
	"path/filepath"
	"regexp"
	"testing"
	"time"
)

// One launcher for each data folder, however its path is written. The ID is part of a
// D-Bus name, a file name and a Windows mutex.
func TestLockID(t *testing.T) {
	dir := t.TempDir()
	id := lockID(dir)
	if !regexp.MustCompile(`^[a-z0-9-]{1,60}$`).MatchString(id) {
		t.Errorf("lockID = %q", id)
	}
	if got := lockID(dir + string(filepath.Separator)); got != id {
		t.Errorf("the same folder gives %q and %q", id, got)
	}
	if lockID(filepath.Join(dir, "other")) == id {
		t.Error("two folders give the same ID")
	}
}

func TestAskToSave(t *testing.T) {
	a := NewApp()
	from := time.Now()
	a.askToSave(func() { go a.PageSaved() }, time.Minute)
	if d := time.Since(from); d > 10*time.Second {
		t.Errorf("waited %v for a page that had answered", d)
	}
	from = time.Now()
	a.askToSave(func() {}, 50*time.Millisecond)
	if d := time.Since(from); d < 50*time.Millisecond || d > 10*time.Second {
		t.Errorf("waited %v for a page that does not answer", d)
	}
}

// A second start while the launcher closes gets a launcher when this one is gone, not the window that goes away.
func TestStartedAgainWhileClosing(t *testing.T) {
	a := NewApp()
	a.startedAgain() // still starting: nothing to show yet
	if a.restart.Load() {
		t.Error("restarts although it was not closing")
	}
	a.closing.Store(true)
	a.startedAgain()
	if !a.restart.Load() {
		t.Error("the second start is lost")
	}
}
