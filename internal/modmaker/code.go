package modmaker

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"udeos/launcher/internal/models"
	"udeos/launcher/internal/texpack"
)

// Spot is a place in a project's code. File is from the project's folder, with /.
type Spot struct {
	Element string `json:"element"` // "" when it is no element's
	On      string `json:"on"`      // the event it handles, see happenings
	File    string `json:"file"`
	Line    int    `json:"line"`
	Super   bool   `json:"super"` // it also runs what was chosen in the launcher
}

// Code is everything in a mod that was written by hand.
type Code struct {
	Events  []Spot `json:"events"`  // the events the creator's classes handle
	Files   []Spot `json:"files"`   // Java files with something of the creator's in them
	Changed []Spot `json:"changed"` // the launcher's own files, changed by hand: the creator has not said yet what to do
	Locked  []Spot `json:"locked"`  // the same, and they stay as they are

	// memory has the blocks whose code needs one: it runs with time, or uses an Event.
	memory map[string]bool
}

func (c Code) any() bool { return len(c.Files)+len(c.Locked) > 0 }

// ── The game's own method for each event ──

// methods is where an event ends up in Java. The generator writes these in the
// base class, and one of the same name and types in the creator's class replaces it.
var methods = map[string]map[string]string{
	"block": {
		"use":         "protected InteractionResult useWithoutItem(BlockState state, Level level, BlockPos pos, Player player, BlockHitResult hit)",
		"useItem":     "protected InteractionResult useItemOn(ItemStack stack, BlockState state, Level level, BlockPos pos, Player player, InteractionHand hand, BlockHitResult hit)",
		"attack":      "protected void attack(BlockState state, Level level, BlockPos pos, Player player)",
		"step":        "public void stepOn(Level level, BlockPos pos, BlockState state, Entity entity)",
		"placed":      "public void setPlacedBy(Level level, BlockPos pos, BlockState state, LivingEntity placer, ItemStack stack)",
		"broken":      "public BlockState playerWillDestroy(Level level, BlockPos pos, BlockState state, Player player)",
		"redstoneOn":  "protected void neighborChanged(BlockState state, Level level, BlockPos pos, Block block, Orientation orientation, boolean movedByPiston)",
		"redstoneOff": "protected void neighborChanged(BlockState state, Level level, BlockPos pos, Block block, Orientation orientation, boolean movedByPiston)",
		"timer":       "public void everyTick(Event event)",
		"full":        "public void barFull(Event event, String bar)",
	},
	"item": {
		"use":      "public InteractionResult use(Level level, Player player, InteractionHand hand)",
		"useBlock": "public InteractionResult useOn(UseOnContext context)",
		"useMob":   "public InteractionResult interactLivingEntity(ItemStack stack, Player player, LivingEntity target, InteractionHand hand)",
		"hit":      "public void hurtEnemy(ItemStack stack, LivingEntity target, LivingEntity attacker)",
		"eaten":    "public ItemStack finishUsingItem(ItemStack stack, Level level, LivingEntity eater)",
		"held":     "public void inventoryTick(ItemStack stack, ServerLevel level, Entity owner, EquipmentSlot slot)",
	},
	"mob": {
		"use":     "protected InteractionResult mobInteract(Player player, InteractionHand hand)",
		"hurt":    "public boolean hurtServer(ServerLevel server, DamageSource source, float amount)",
		"dies":    "public void die(DamageSource source)",
		"appears": "protected void appeared()",
		"attacks": "public boolean doHurtTarget(ServerLevel server, Entity target)",
	},
	"gui": {
		"pressed": "protected void pressed(Event event, String button)",
		"put":     "protected void itemPut(Event event, String slots, ItemStack item)",
		"taken":   "protected void itemTaken(Event event, String slots, ItemStack item)",
		"opened":  "protected void opened(Event event)",
		"closed":  "protected void closed(Event event)",
		"full":    "public void barFull(Event event, String bar)",
	},
}

// inside is what the game calls instead of stepOn for a block with nothing solid: nobody stands on one, only in it.
const inside = "protected void entityInside(BlockState state, Level level, BlockPos pos, Entity entity, InsideBlockEffectApplier effects, boolean precise)"

// methodsOf is the row of methods that an element has.
func (s *Store) methodsOf(id string, e Element) map[string]string {
	if e.Kind != "block" {
		return methods[e.Kind]
	}
	solid := e.Shape != "plate" && e.Shape != "button"
	if e.Shape == "" {
		m, err := s.model(id, e.Model)
		solid = err != nil || slices.ContainsFunc(m.Baked.Parts, func(p models.Part) bool { return len(p.Solid) > 0 })
	}
	if solid {
		return methods["block"]
	}
	own := maps.Clone(methods["block"])
	own["step"] = inside
	return own
}

// packages is where the types in those methods are. Event is the mod's own.
var packages = map[string]string{
	"InteractionResult": "net.minecraft.world", "InteractionHand": "net.minecraft.world", "BlockState": "net.minecraft.world.level.block.state", "Level": "net.minecraft.world.level",
	"BlockPos": "net.minecraft.core", "Player": "net.minecraft.world.entity.player", "BlockHitResult": "net.minecraft.world.phys", "ItemStack": "net.minecraft.world.item",
	"Entity": "net.minecraft.world.entity", "LivingEntity": "net.minecraft.world.entity", "EquipmentSlot": "net.minecraft.world.entity", "Block": "net.minecraft.world.level.block",
	"Orientation": "net.minecraft.world.level.redstone", "UseOnContext": "net.minecraft.world.item.context", "ServerLevel": "net.minecraft.server.level",
	"DamageSource": "net.minecraft.world.damagesource", "InsideBlockEffectApplier": "net.minecraft.world.entity",
}

// ── Reading Java ──

var (
	methodRe  = regexp.MustCompile(`\b(\w+)\s*\(((?:[^()]|\([^()]*\))*)\)\s*(?:throws[\w\s.,]+)?\{`)
	noteRe    = regexp.MustCompile(`@[\w.]+(?:\s*\([^()]*\))?`)
	importRe  = regexp.MustCompile(`(?m)^[ \t]*import\s+(?:static\s+)?([\w.]+(?:\.\*)?)\s*;`)
	packRe    = regexp.MustCompile(`(?m)^[ \t]*package\s+[\w.]+\s*;`)
	genericRe = regexp.MustCompile(`<[^<>]*>`)
	typeRe    = regexp.MustCompile(`\b[A-Z]\w*\b`)
	eventRe   = regexp.MustCompile(`\bEvent\b`)
)

// blank returns src with its comments and texts turned into spaces, so what is
// left is code, at the same places and on the same lines.
func blank(src string) string {
	out := []byte(src)
	for i := 0; i < len(src); {
		rest, end := src[i:], 0
		// upTo finds the end of a text, past any escaped quote.
		upTo := func(quote string) int {
			for j := len(quote); j < len(rest); j++ {
				switch {
				case rest[j] == '\\':
					j++
				case strings.HasPrefix(rest[j:], quote):
					return j + len(quote)
				case rest[j] == '\n' && len(quote) == 1: // never closed
					return j
				}
			}
			return len(rest)
		}
		switch {
		case strings.HasPrefix(rest, "//"):
			if end = strings.IndexByte(rest, '\n'); end < 0 {
				end = len(rest)
			}
		case strings.HasPrefix(rest, "/*"):
			end = len(rest)
			if j := strings.Index(rest[2:], "*/"); j >= 0 {
				end = j + 4
			}
		case strings.HasPrefix(rest, `"""`):
			end = upTo(`"""`)
		case rest[0] == '"' || rest[0] == '\'':
			end = upTo(rest[:1])
		default:
			i++
			continue
		}
		for end += i; i < end; i++ {
			if out[i] != '\n' && out[i] != '\r' {
				out[i] = ' '
			}
		}
	}
	return string(out)
}

// braces finds the { at or after from and the } that closes it; -1 when there is none.
func braces(code string, from int) (open, end int) {
	open = strings.IndexByte(code[from:], '{')
	if open < 0 {
		return -1, -1
	}
	open += from
	depth := 0
	for i := open; i < len(code); i++ {
		switch code[i] {
		case '{':
			depth++
		case '}':
			if depth--; depth == 0 {
				return open, i
			}
		}
	}
	return -1, -1
}

// classBody is where a class's { and } are, in code that has gone through blank.
func classBody(code, class string) (open, end int) {
	at := regexp.MustCompile(`\bclass\s+` + class + `\b`).FindStringIndex(code)
	if at == nil {
		return -1, -1
	}
	return braces(code, at[1])
}

// params splits a method's parameters into their types, without package or generics, and names.
func params(list string) (types, names []string) {
	list = noteRe.ReplaceAllString(list, "")
	for genericRe.MatchString(list) {
		list = genericRe.ReplaceAllString(list, "")
	}
	for _, p := range strings.Split(list, ",") {
		words := strings.Fields(p)
		if len(words) > 0 && words[0] == "final" {
			words = words[1:]
		}
		if len(words) < 2 {
			continue
		}
		t := strings.Join(words[:len(words)-1], "")
		types, names = append(types, t[strings.LastIndexByte(t, '.')+1:]), append(names, words[len(words)-1])
	}
	return
}

// signature takes a row of methods apart.
func signature(sign string) (name string, types, names []string) {
	open := strings.IndexByte(sign, '(')
	name = sign[strings.LastIndexByte(sign[:open], ' ')+1 : open]
	types, names = params(strings.TrimSuffix(sign[open+1:], ")"))
	return
}

// handled finds the events a class handles in its own code: a method right in it, with the name and types of the game's.
func handled(src, class string, methods map[string]string) []Spot {
	code := blank(src)
	open, end := classBody(code, class)
	if open < 0 {
		return nil
	}
	// What is inside its methods and inner classes goes, so only their first lines are seen.
	top := []byte(code[:end])
	for i := open + 1; i < end; {
		o, e := braces(code[:end], i)
		if o < 0 {
			break
		}
		for j := o + 1; j < e; j++ {
			if top[j] != '\n' {
				top[j] = ' '
			}
		}
		i = e + 1
	}
	var out []Spot
	for _, m := range methodRe.FindAllSubmatchIndex(top[open+1:], -1) {
		name, at := string(top[open+1+m[2]:open+1+m[3]]), open+1+m[2]
		types, _ := params(string(top[open+1+m[4] : open+1+m[5]]))
		for _, on := range slices.Sorted(maps.Keys(methods)) {
			if n, t, _ := signature(methods[on]); n != name || !slices.Equal(t, types) {
				continue
			}
			from, to := braces(code, open+m[1]) // its own {, the last thing methodRe matched
			super := from >= 0 && regexp.MustCompile(`\bsuper\s*\.\s*`+name+`\s*\(`).MatchString(code[from:to])
			out = append(out, Spot{On: on, Line: 1 + strings.Count(src[:at], "\n"), Super: super})
		}
	}
	return out
}

// ── Writing Java ──

const yourCode = "\t// Your code goes here.\n"

// withMethod puts the method of an event into a creator's class, and the imports it needs. It only adds: nothing that is there changes.
func withMethod(src, class, pkg string, methods map[string]string, on string, large bool) (string, error) {
	code := blank(src)
	_, end := classBody(code, class)
	if end < 0 {
		return "", fmt.Errorf("the class %s is not in its file any more, or a { or } is missing in it", class)
	}
	ends := func(text string) string { return text }
	if strings.Contains(src, "\r\n") {
		ends = func(text string) string { return strings.ReplaceAll(text, "\n", "\r\n") }
	}
	sign := methods[on]
	name, _, args := signature(sign)

	// The types it names. One whose name is taken by another is written in full.
	have := []string{}
	for _, m := range importRe.FindAllStringSubmatch(code, -1) {
		have = append(have, m[1])
	}
	var needs []string
	for _, t := range slices.Compact(slices.Sorted(slices.Values(typeRe.FindAllString(sign, -1)))) {
		in := packages[t]
		if t == "Event" {
			in = pkg + ".event"
		}
		switch {
		case in == "" || slices.Contains(have, in+"."+t): // Java's own, or there already
		case slices.ContainsFunc(have, func(h string) bool { return strings.HasSuffix(h, "."+t) }):
			sign = regexp.MustCompile(`\b`+t+`\b`).ReplaceAllString(sign, in+"."+t)
		default:
			needs = append(needs, "\nimport "+in+"."+t+";")
		}
	}
	slices.Sort(needs)
	imports := strings.Join(needs, "")

	here, call := "Your code goes here.", "super."+name+"("+strings.Join(args, ", ")+");"
	about := "This runs what was chosen in the launcher. Delete it to leave that out."
	if !strings.Contains(sign, " void ") {
		call = "return " + call
		about = "This runs what was chosen in the launcher. Return something else to leave that out."
	}
	switch {
	case large && on == "placed":
		about = "This also places the other parts of the block, so keep it."
	case methods[on] == inside:
		about = "This runs what was chosen in the launcher. It also makes a pressure plate go down, so keep it in one."
	case on == "eaten":
		about = "This also feeds the player and uses up the item, so keep it."
	case on == "hurt", on == "dies", on == "attacks":
		about = "This is what really does it, and runs what was chosen in the launcher, so keep it."
	case on == "timer", on == "held":
		here = "Your code goes here. It runs twenty times a second."
	}
	method := fmt.Sprintf("\t@Override\n\t%s {\n\t\t// %s\n\n\t\t// %s\n\t\t%s\n\t}\n", sign, here, about, call)

	at := end // before the last }, on a line of its own
	if line := strings.LastIndexByte(src[:end], '\n') + 1; strings.TrimSpace(src[line:end]) == "" {
		at = line
	} else {
		method = "\n" + method
	}
	head := src[:at]
	if made := ends("{\n" + yourCode); strings.HasSuffix(head, made) { // still as it was made: the method takes the comment's place
		head = strings.TrimSuffix(head, ends(yourCode))
	} else if !strings.HasSuffix(strings.TrimSpace(head), "{") {
		method = "\n" + method
	}
	src = head + ends(method) + src[at:]

	if imports != "" {
		at := 0
		if all := importRe.FindAllStringIndex(code, -1); all != nil {
			at = all[len(all)-1][1]
		} else if p := packRe.FindStringIndex(code); p != nil {
			at, imports = p[1], "\n"+imports
		} else {
			imports = strings.TrimPrefix(imports, "\n") + "\n\n"
		}
		src = src[:at] + ends(imports) + src[at:]
	}
	return src, nil
}

// WriteEvent puts the method for an event into the creator's class, unless it is there already, and says where it is.
func (s *Store) WriteEvent(id, el, on string) (Spot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	m, err := s.get(id)
	if err != nil {
		return Spot{}, err
	}
	all, err := s.elements(id)
	if err != nil {
		return Spot{}, err
	}
	i := slices.IndexFunc(all, func(e Element) bool { return e.ID == el })
	if i < 0 || methods[all[i].Kind][on] == "" {
		return Spot{}, ErrNotFound
	}
	e := all[i]
	rel, stub := creatorClass(m.Project, e)
	file := filepath.Join(s.Dir(id), filepath.FromSlash(rel))
	raw, err := os.ReadFile(file)
	if errors.Is(err, fs.ErrNotExist) {
		raw, err = stub, nil
	}
	if err != nil {
		return Spot{}, err
	}
	table := s.methodsOf(id, e)
	find := func(src string) (Spot, bool) {
		for _, h := range handled(src, className(e), table) {
			if h.On == on {
				h.Element, h.File = el, rel
				return h, true
			}
		}
		return Spot{}, false
	}
	if at, ok := find(string(raw)); ok {
		return at, nil
	}
	large := false
	if e.Kind == "block" {
		model, err := s.model(id, e.Model)
		large = err == nil && len(model.Baked.Parts) > 1
	}
	src, err := withMethod(string(raw), className(e), m.Package, table, on, large)
	if err != nil {
		return Spot{}, err
	}
	at, ok := find(src)
	if !ok {
		return Spot{}, fmt.Errorf("the method could not be put in %s", rel)
	}
	return at, s.touch(id, texpack.WriteFile(file, []byte(src)))
}

// ── What the launcher wrote ──

// written is <id>/generated.json: what the launcher put in src/generated, to notice what was changed by hand.
type written struct {
	Files map[string]wrote `json:"files"`
	// Kept were changed by hand and stay so.
	Kept []string `json:"kept"`
}

type wrote struct {
	Sum     string `json:"sum"`
	Element string `json:"element,omitempty"`
}

func (s *Store) writtenFile(id string) string { return filepath.Join(s.Dir(id), "generated.json") }

func (s *Store) written(id string) (written, error) {
	var w written
	raw, err := os.ReadFile(s.writtenFile(id))
	if errors.Is(err, fs.ErrNotExist) {
		return w, nil // never built
	}
	if err != nil {
		return w, err
	}
	if json.Unmarshal(raw, &w) != nil {
		return w, errors.New("this mod's generated.json is damaged. Delete it to have src/generated written anew")
	}
	return w, nil
}

// sum tells whether a file changed. Git may turn its line ends into Windows' own, which is no change.
func sum(raw []byte) string {
	h := sha256.Sum256([]byte(strings.ReplaceAll(string(raw), "\r\n", "\n")))
	return hex.EncodeToString(h[:])
}

const generated = "src/generated/"

// eachFile calls fn for every file under a folder of the project, with its path from there. A missing folder has none.
func (s *Store) eachFile(id, folder string, fn func(rel string, raw []byte)) error {
	root := filepath.Join(s.Dir(id), filepath.FromSlash(folder))
	if !exists(root) {
		return nil
	}
	return filepath.WalkDir(root, func(file string, d fs.DirEntry, err error) error {
		if err != nil || !d.Type().IsRegular() || strings.HasPrefix(d.Name(), ".") {
			return err
		}
		raw, err := os.ReadFile(file)
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(root, file)
		fn(filepath.ToSlash(rel), raw)
		return nil
	})
}

// code looks for everything written by hand.
func (s *Store) code(m Mod, all []Element) (Code, error) {
	c := Code{Events: []Spot{}, Files: []Spot{}, Changed: []Spot{}, Locked: []Spot{}, memory: map[string]bool{}}
	own := map[string]Element{}
	for _, e := range all {
		if file, _ := creatorClass(m.Project, e); file != "" {
			own[file] = e
		}
	}
	err := s.eachFile(m.ID, "src/main", func(rel string, raw []byte) {
		if !strings.HasSuffix(rel, ".java") {
			return
		}
		rel = "src/main/" + rel
		e, mine := own[rel]
		if mine {
			if _, stub := creatorClass(m.Project, e); sum(raw) == sum(stub) {
				return
			}
			src := string(raw)
			for _, h := range handled(src, className(e), s.methodsOf(m.ID, e)) {
				h.Element, h.File = e.ID, rel
				c.Events = append(c.Events, h)
				c.memory[e.ID] = c.memory[e.ID] || h.On == "timer" || h.On == "full"
			}
			c.memory[e.ID] = c.memory[e.ID] || eventRe.MatchString(blank(src))
		}
		c.Files = append(c.Files, Spot{Element: e.ID, File: rel, Line: 1})
	})
	if err != nil {
		return c, err
	}
	w, err := s.written(m.ID)
	if err != nil || w.Files == nil {
		return c, err
	}
	return c, s.eachFile(m.ID, generated, func(rel string, raw []byte) {
		f, known := w.Files[rel]
		at := Spot{File: generated + rel, Line: 1}
		if slices.ContainsFunc(all, func(e Element) bool { return e.ID == f.Element }) {
			at.Element = f.Element
		}
		switch {
		case slices.Contains(w.Kept, rel):
			c.Locked = append(c.Locked, at)
		case !known || f.Sum != sum(raw):
			c.Changed = append(c.Changed, at)
		}
	})
}

// Code returns everything in a mod that was written by hand.
func (s *Store) Code(id string) (Code, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	m, err := s.get(id)
	if err != nil {
		return Code{}, err
	}
	all, err := s.elements(id)
	if err != nil {
		return Code{}, err
	}
	return s.code(m, all)
}

// KeepFile leaves a file of the launcher's as the creator changed it, from now on.
func (s *Store) KeepFile(id, file string) error { return s.settle(id, file, true) }

// RestoreFile throws away what was changed by hand in a file of the launcher's, and writes it anew.
func (s *Store) RestoreFile(id, file string) error { return s.settle(id, file, false) }

func (s *Store) settle(id, file string, keep bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	m, err := s.get(id)
	if err != nil {
		return err
	}
	all, err := s.elements(id)
	if err != nil {
		return err
	}
	c, err := s.code(m, all)
	if err != nil {
		return err
	}
	// Only a file that was found just now, so no other path can get in here.
	if !slices.ContainsFunc(append(c.Changed, c.Locked...), func(at Spot) bool { return at.File == file }) {
		return ErrNotFound
	}
	w, err := s.written(id)
	if err != nil {
		return err
	}
	rel := strings.TrimPrefix(file, generated)
	w.Kept = slices.DeleteFunc(w.Kept, func(k string) bool { return k == rel })
	if keep {
		w.Kept = append(w.Kept, rel)
		return writeJSON(s.writtenFile(id), w)
	}
	if err := errors.Join(os.Remove(filepath.Join(s.Dir(id), filepath.FromSlash(file))), writeJSON(s.writtenFile(id), w)); err != nil {
		return err
	}
	_, err = s.generate(id) // when something is still to be chosen, the next build writes it
	return err
}
