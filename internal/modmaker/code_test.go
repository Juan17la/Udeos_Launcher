package modmaker

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func write(t *testing.T, file, raw string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(file, []byte(raw), 0o644); err != nil {
		t.Fatal(err)
	}
}

func code(t *testing.T, s *Store, m Mod) Code {
	t.Helper()
	c, err := s.Code(m.ID)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func TestHandledEvents(t *testing.T) {
	src := `package a;
// class SofaBlock { public void stepOn(Level level, BlockPos pos, BlockState state, Entity entity) { } }
/* " */
public class SofaBlock extends SofaBlockBase {
	String s = "} \" {", text = """
		{ "quoted" \""" { """;
	char c = '{', d = '\'';
	Runnable r = () -> { attack(null, null, null, null); };

	@Override
	protected InteractionResult useWithoutItem(final net.minecraft.world.level.block.state.BlockState s, @Nullable Level l,
			BlockPos p, Player who, BlockHitResult h) throws RuntimeException {
		// super.useWithoutItem(s, l, p, who, h)
		return InteractionResult.SUCCESS;
	}

	public void stepOn(Level level) {}

	protected void neighborChanged(BlockState state, Level level, BlockPos pos, Block block, Orientation o, boolean moved) { super . neighborChanged(state, level, pos, block, o, moved); }

	class Inner { protected void attack(BlockState state, Level level, BlockPos pos, Player player) {} }
}
class Other { public void everyTick(Event event) {} }
`
	want := []Spot{{On: "use", Line: 11}, {On: "redstoneOff", Line: 19, Super: true}, {On: "redstoneOn", Line: 19, Super: true}}
	if got := handled(src, "SofaBlock", methods["block"]); !slices.Equal(got, want) {
		t.Errorf("got  %+v\nwant %+v", got, want)
	}
	for _, broken := range []string{"", "class SofaBlock {", `class SofaBlock { "`, "class SofaBlock { /*", "}{"} {
		if got := handled(broken, "SofaBlock", methods["block"]); got != nil {
			t.Errorf("%q: %+v", broken, got)
		}
	}
}

// Every event of every kind can be written, and is then found; the types it needs are known.
func TestWriteEvent(t *testing.T) {
	s, m := sample(t, t.TempDir())
	all, _ := s.Elements(m.ID)
	for el, kind := range map[string]string{"sofa": "block", "ruby": "item", "press": "gui", "wire": "block", "shape_plate": "block"} {
		table := s.methodsOf(m.ID, all[slices.IndexFunc(all, func(e Element) bool { return e.ID == el })])
		if walked := el == "wire" || el == "shape_plate"; walked != (table["step"] == inside) {
			t.Errorf("who steps on %s is told to %s", el, table["step"])
		}
		for on := range happenings[kind] {
			at, err := s.WriteEvent(m.ID, el, on)
			if err != nil || !at.Super || at.On != on {
				t.Fatalf("%s %s: %+v, %v", el, on, at, err)
			}
			raw, _ := os.ReadFile(filepath.Join(s.Dir(m.ID), at.File))
			name, _, _ := signature(table[on])
			if line := strings.Split(string(raw), "\n")[at.Line-1]; !strings.Contains(line, " "+name+"(") {
				t.Errorf("%s:%d is %q", at.File, at.Line, line)
			}
			again, err := s.WriteEvent(m.ID, el, on)
			if after, _ := os.ReadFile(filepath.Join(s.Dir(m.ID), at.File)); err != nil || again != at || string(after) != string(raw) {
				t.Errorf("%s %s was written twice", el, on)
			}
		}
	}
	for kind, all := range happenings {
		for on := range all {
			for _, typ := range typeRe.FindAllString(methods[kind][on], -1) {
				if packages[typ] == "" && typ != "Event" && typ != "String" {
					t.Errorf("%s %s: where is %s?", kind, on, typ)
				}
			}
		}
	}
	for _, typ := range typeRe.FindAllString(inside, -1) {
		if packages[typ] == "" {
			t.Errorf("where is %s?", typ)
		}
	}
	// What somebody wrote for a block to walk through before the game's other method was used: it stays, and never was the event.
	write(t, filepath.Join(s.Dir(m.ID), "src/main/java/com/_new/ruby_mod/block/RugBlock.java"), "class RugBlock { public void stepOn(Level level, BlockPos pos, BlockState state, Entity entity) { super.stepOn(level, pos, state, entity); } }")
	if c := code(t, s, m); slices.ContainsFunc(c.Events, func(at Spot) bool { return at.Element == "rug" }) || !slices.ContainsFunc(c.Files, func(at Spot) bool { return at.Element == "rug" }) {
		t.Errorf("code of the rug: %+v", c)
	}
	if _, err := s.WriteEvent(m.ID, "ruby", "step"); err == nil {
		t.Error("an item was stepped on")
	}

	// What is there stays, whatever its line ends, and a name that is taken is written in full.
	src := "package a;\r\n\r\nimport my.Level;\r\n\r\npublic class XBlock extends XBlockBase {\r\n\tint a;\r\n\t// Your code goes here.\r\n}"
	got, err := withMethod(src, "XBlock", "a", methods["block"], "attack", false)
	if err != nil || strings.Contains(strings.ReplaceAll(got, "\r\n", ""), "\n") || !strings.Contains(got, "BlockState state, net.minecraft.world.level.Level level,") || strings.Contains(got, "import net.minecraft.world.level.Level;") {
		t.Errorf("%v\n%s", err, got)
	}
	rest := got
	for _, line := range strings.SplitAfter(src, "\n") {
		i := strings.Index(rest, line)
		if i < 0 {
			t.Fatalf("%q is gone from\n%s", line, got)
		}
		rest = rest[i+len(line):]
	}
	if _, err := withMethod("package a;", "XBlock", "a", methods["block"], "attack", false); err == nil {
		t.Error("a file without the class")
	}
}

func TestCustomCode(t *testing.T) {
	s, m := sample(t, t.TempDir())
	generate(t, s, m)
	if c := code(t, s, m); len(c.Events)+len(c.Files)+len(c.Changed)+len(c.Locked) != 0 {
		t.Fatalf("nobody wrote anything: %+v", c)
	}
	dir := s.Dir(m.ID)
	base := filepath.Join(dir, "src/generated/java/com/_new/ruby_mod/block/ChairBlockBase.java")
	was, _ := os.ReadFile(base)
	at, err := s.WriteEvent(m.ID, "chair", "timer") // the chair has no events, so nothing else gives it a memory
	if err != nil {
		t.Fatal(err)
	}
	write(t, filepath.Join(dir, "src/main/java/com/_new/ruby_mod/Extra.java"), "class Extra {}")
	generate(t, s, m)
	c := code(t, s, m)
	if !slices.Equal(c.Events, []Spot{at}) || len(c.Files) != 2 || c.Files[0].File != "src/main/java/com/_new/ruby_mod/Extra.java" || c.Files[0].Element != "" || c.Files[1].Element != "chair" {
		t.Errorf("%+v", c)
	}
	if raw, _ := os.ReadFile(base); !strings.Contains(string(raw), "implements EntityBlock, EventBlock") {
		t.Error("its everyTick would never run")
	}
	// Without the code everything is as it was.
	_, stub := creatorClass(m.Project, Element{ID: "chair", Kind: "block"})
	write(t, filepath.Join(dir, at.File), string(stub))
	generate(t, s, m)
	if raw, _ := os.ReadFile(base); string(raw) != string(was) {
		t.Error("the base class did not go back")
	}
}

func TestChangedFiles(t *testing.T) {
	s, m := sample(t, t.TempDir())
	generate(t, s, m)
	dir := s.Dir(m.ID)
	const chair, mine = "src/generated/java/com/_new/ruby_mod/block/ChairBlockBase.java", "src/generated/java/Mine.java"
	good, _ := os.ReadFile(filepath.Join(dir, chair))
	write(t, filepath.Join(dir, chair), strings.ReplaceAll(string(good), "\n", "\r\n"))
	write(t, filepath.Join(dir, "src/generated/.DS_Store"), "x")
	if c := code(t, s, m); len(c.Changed) != 0 {
		t.Fatalf("only line ends changed: %+v", c.Changed)
	}
	changed := string(good) + "// by hand\n"
	write(t, filepath.Join(dir, chair), changed)
	write(t, filepath.Join(dir, mine), "class Mine {}")
	p, err := s.Generate(m.ID)
	if err != nil || len(p) != 2 || !slices.Contains(p, Problem{"chair", "changed", strings.TrimPrefix(chair, generated)}) {
		t.Fatalf("it was not asked: %v, %v", p, err)
	}
	if raw, _ := os.ReadFile(filepath.Join(dir, chair)); string(raw) != changed {
		t.Fatal("changed without asking")
	}
	if s.KeepFile(m.ID, "src/generated/../../udeos.json") == nil || s.RestoreFile(m.ID, "udeos.json") == nil || s.RestoreFile(m.ID, "src/generated/java/com/_new/ruby_mod/ModItems.java") == nil {
		t.Error("a file that did not change")
	}
	for _, f := range []string{chair, mine} {
		if err := s.KeepFile(m.ID, f); err != nil {
			t.Fatal(err)
		}
	}
	generate(t, s, m)
	generate(t, s, m)
	if c := code(t, s, m); len(c.Changed) != 0 || len(c.Locked) != 2 || c.Locked[1] != (Spot{Element: "chair", File: chair, Line: 1}) {
		t.Errorf("%+v", c)
	}
	if raw, _ := os.ReadFile(filepath.Join(dir, chair)); string(raw) != changed || !exists(filepath.Join(dir, mine)) {
		t.Error("a kept file changed")
	}
	if err := s.DeleteElement(m.ID, "chair"); err == nil || !strings.Contains(err.Error(), "ChairBlockBase.java") {
		t.Errorf("deleting a locked block: %v", err)
	}
	for _, f := range []string{chair, mine} {
		if err := s.RestoreFile(m.ID, f); err != nil {
			t.Fatal(err)
		}
	}
	if raw, _ := os.ReadFile(filepath.Join(dir, chair)); string(raw) != string(good) || exists(filepath.Join(dir, mine)) || len(code(t, s, m).Locked) != 0 {
		t.Error("not restored")
	}
}
