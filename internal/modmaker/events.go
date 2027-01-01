package modmaker

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"unicode/utf16"

	"udeos/launcher/internal/guis"
	"udeos/launcher/internal/models"
)

// Event is one "when …, if …, do …" of an element.
type Event struct {
	On      string `json:"on"`      // see happenings
	Piece   string `json:"piece"`   // the button or slots of a GUI
	Number  string `json:"number"`  // the bar that fills
	Seconds int    `json:"seconds"` // how often
	If      []Step `json:"if"`
	Do      []Step `json:"do"`
}

// Step is a condition or an action. Which fields mean something is in the tables below.
type Step struct {
	Is     string `json:"is"`
	Not    bool   `json:"not"`  // a condition that must not hold
	Them   bool   `json:"them"` // the other one instead of the player
	Item   string `json:"item"`
	Block  string `json:"block"`
	ID     string `json:"id"` // a mob, effect, sound or particle
	Text   string `json:"text"`
	Number string `json:"number"`
	Gui    string `json:"gui"`  // an element of this mod
	Slot   string `json:"slot"` // <gui element>/<piece>
	Where  string `json:"where"`
	Mode   string `json:"mode"`
	// Animation is one of the mob's model.
	Animation string  `json:"animation"`
	N         float64 `json:"n"`
	M         float64 `json:"m"`
	X         float64 `json:"x"`
	Y         float64 `json:"y"`
	Z         float64 `json:"z"`
}

// happening is something that can happen to a kind of element: whether a
// player is there, and somebody else. For a mob that is the mob itself.
type happening struct{ player, other bool }

var happenings = map[string]map[string]happening{
	"block": {"use": {true, false}, "useItem": {true, false}, "attack": {true, false}, "step": {true, true}, "placed": {true, false}, "broken": {true, false}, "redstoneOn": {}, "redstoneOff": {}, "timer": {}, "full": {}},
	"item":  {"use": {true, false}, "useBlock": {true, false}, "useMob": {true, true}, "hit": {true, true}, "eaten": {true, false}, "held": {true, false}},
	"mob":   {"use": {true, true}, "hurt": {true, true}, "dies": {true, true}, "appears": {false, true}, "attacks": {true, true}},
	"gui":   {"pressed": {true, false}, "put": {true, false}, "taken": {true, false}, "opened": {true, false}, "closed": {true, false}, "full": {}},
}

// step is a condition or an action: what it needs, where it works, and its Java. The frontend has the same list (utils/events.ts).
type step struct {
	needs  string // the fields that must be chosen
	modes  string // what Mode can be
	lo, hi float64
	m      float64 // the most M can be; it starts at 1
	player bool    // only where a player is there
	memory bool    // only for blocks and GUIs, which remember
	gui    bool    // only for GUIs
	mob    bool    // only for mobs
	java   func(s Step) string
}

var places = strings.Fields("here above below front north south east west")

func q(s string) string  { return javaString(s) }
func n(f float64) string { return strconv.Itoa(int(f)) }

var conditions = map[string]step{
	"holding":  {needs: "item", player: true, java: func(s Step) string { return "event.holding(" + q(s.Item) + ")" }},
	"sneaking": {player: true, java: func(Step) string { return "event.sneaking()" }},
	"chance":   {lo: 0, hi: 100, java: func(s Step) string { return "event.chance(" + number(s.N) + ")" }},
	"day":      {java: func(Step) string { return "event.day()" }},
	"nextTo":   {needs: "block where", java: func(s Step) string { return "event.isBlock(" + q(s.Where) + ", " + q(s.Block) + ")" }},
	"number": {needs: "number", modes: "less same more", lo: -30000, hi: 30000, memory: true, java: func(s Step) string {
		return "event.number(" + q(s.Number) + ") " + map[string]string{"less": "<", "same": "==", "more": ">"}[s.Mode] + " " + n(s.N)
	}},
	"slotHas": {needs: "slot", lo: 1, hi: 6400, memory: true, java: func(s Step) string { return "event.slotHas(" + slotArgs(s) + ", " + q(s.Item) + ", " + n(s.N) + ")" }},
	"powered": {memory: true, java: func(Step) string { return "event.powered()" }},
}

var actions = map[string]step{
	"openGui":  {needs: "gui", player: true, java: func(s Step) string { return "event.openGui(ModGuis." + strings.ToUpper(s.Gui) + ")" }},
	"closeGui": {player: true, gui: true, java: func(Step) string { return "event.closeGui()" }},
	"message":  {needs: "text", modes: "chat bar", player: true, java: func(s Step) string { return fmt.Sprintf("event.message(%s, %t)", q(s.Text), s.Mode == "bar") }},
	"give":     {needs: "item", lo: 1, hi: 640, player: true, java: func(s Step) string { return "event.give(" + q(s.Item) + ", " + n(s.N) + ")" }},
	"take":     {needs: "item", lo: 1, hi: 640, player: true, java: func(s Step) string { return "event.take(" + q(s.Item) + ", " + n(s.N) + ")" }},
	"heal":     {lo: 1, hi: 1000, player: true, java: func(s Step) string { return fmt.Sprintf("event.heal(%t, %s)", s.Them, float(s.N)) }},
	"hurt":     {lo: 1, hi: 1000, player: true, java: func(s Step) string { return fmt.Sprintf("event.hurt(%t, %s)", s.Them, float(s.N)) }},
	"effect": {needs: "id", lo: 1, hi: 100000, m: 10, player: true, java: func(s Step) string {
		return fmt.Sprintf("event.effect(%t, %s, %s, %s)", s.Them, q(s.ID), n(s.N), n(s.M))
	}},
	"teleport": {modes: "by to", player: true, java: func(s Step) string {
		return fmt.Sprintf("event.teleport(%t, %s, %s, %s)", s.Mode == "by", number(s.X), number(s.Y), number(s.Z))
	}},

	"setBlock":   {needs: "block where", java: func(s Step) string { return "event.setBlock(" + q(s.Where) + ", " + q(s.Block) + ")" }},
	"breakBlock": {needs: "where", java: func(s Step) string { return "event.breakBlock(" + q(s.Where) + ")" }},
	"summon":     {needs: "id where", java: func(s Step) string { return "event.summon(" + q(s.Where) + ", " + q(s.ID) + ")" }},
	"drop":       {needs: "item", lo: 1, hi: 640, java: func(s Step) string { return "event.drop(" + q(s.Item) + ", " + n(s.N) + ")" }},
	"explode":    {modes: "breaks safe", lo: 1, hi: 20, java: func(s Step) string { return fmt.Sprintf("event.explode(%s, %t)", float(s.N), s.Mode == "breaks") }},
	"weather":    {modes: "clear rain thunder", java: func(s Step) string { return "event.command(" + q("weather "+s.Mode) + ")" }},
	"time":       {modes: "day noon night midnight", java: func(s Step) string { return "event.command(" + q("time set "+s.Mode) + ")" }},

	"sound": {needs: "id", java: func(s Step) string { return "event.sound(" + q(s.ID) + ")" }},
	"particles": {needs: "id", lo: 1, hi: 200, java: func(s Step) string {
		if s.Where == "eyes" { // see itemEvents
			return "event.command(" + q("execute at @s anchored eyes positioned ^ ^ ^1.5 run particle "+s.ID+" ~ ~ ~ 0.4 0.4 0.4 0.02 "+n(s.N)) + ")"
		}
		return "event.command(" + q("particle "+s.ID+" ~ ~0.5 ~ 0.4 0.4 0.4 0.02 "+n(s.N)) + ")"
	}},

	"animate":       {needs: "animation", mob: true, java: func(s Step) string { return "play(" + q(s.Animation) + ")" }},
	"stopAnimation": {mob: true, java: func(Step) string { return "stopPlaying()" }},

	"set":      {needs: "number", lo: -30000, hi: 30000, memory: true, java: func(s Step) string { return "event.set(" + q(s.Number) + ", " + n(s.N) + ")" }},
	"add":      {needs: "number", lo: -30000, hi: 30000, memory: true, java: func(s Step) string { return "event.add(" + q(s.Number) + ", " + n(s.N) + ")" }},
	"startBar": {needs: "number", lo: 1, hi: 36000, memory: true, java: func(s Step) string { return "event.startBar(" + q(s.Number) + ", " + n(s.N) + ")" }},
	"stopBar":  {needs: "number", memory: true, java: func(s Step) string { return "event.stopBar(" + q(s.Number) + ")" }},
	"slotPut":  {needs: "slot item", lo: 1, hi: 640, memory: true, java: func(s Step) string { return "event.putInSlot(" + slotArgs(s) + ", " + q(s.Item) + ", " + n(s.N) + ")" }},
	"slotTake": {needs: "slot", lo: 1, hi: 6400, memory: true, java: func(s Step) string {
		return "event.takeFromSlot(" + slotArgs(s) + ", " + q(s.Item) + ", " + n(s.N) + ")"
	}},

	"command": {needs: "text", java: func(s Step) string {
		return "event.command(" + q(strings.TrimPrefix(strings.TrimSpace(s.Text), "/")) + ")"
	}},
	"wait": {lo: 1, hi: 3600}, // see generator.steps
}

func slotArgs(s Step) string {
	gui, piece, _ := strings.Cut(s.Slot, "/")
	return "ModGuis." + strings.ToUpper(gui) + ", " + q(piece)
}

// javaString writes any text as a Java literal. Go's own quoting has escapes Java does not know.
func javaString(s string) string {
	var b strings.Builder
	b.WriteByte('"')
	for _, u := range utf16.Encode([]rune(s)) {
		switch {
		case u == '"' || u == '\\':
			b.WriteByte('\\')
			b.WriteByte(byte(u))
		case u == '\n':
			b.WriteString(`\n`)
		case u < 32 || u > 126:
			fmt.Fprintf(&b, `\u%04x`, u)
		default:
			b.WriteByte(byte(u))
		}
	}
	return b.String() + `"`
}

// ── Checking ──

func (s Step) missing(def step) bool {
	for _, f := range strings.Fields(def.needs) {
		if (map[string]string{"item": s.Item, "block": s.Block, "id": s.ID, "text": strings.TrimSpace(s.Text), "number": s.Number, "gui": s.Gui, "slot": s.Slot, "where": s.Where, "animation": s.Animation})[f] == "" {
			return true
		}
	}
	return false
}

func (s Step) check(kind string, table map[string]step) error {
	def, ok := table[s.Is]
	if !ok {
		return fmt.Errorf("unknown event setting %q", s.Is)
	}
	if def.gui && kind != "gui" || def.mob && kind != "mob" || def.memory && (kind == "item" || kind == "mob") {
		return fmt.Errorf("%s does not work here", s.Is)
	}
	if def.modes != "" && !slices.Contains(strings.Fields(def.modes), s.Mode) {
		return fmt.Errorf("unknown way to %s", s.Is)
	}
	if s.Where != "" && !slices.Contains(places, s.Where) {
		return errors.New("unknown place")
	}
	if s.Number != "" && !numberRe.MatchString(s.Number) {
		return errors.New("a number's name has only small letters, digits and _")
	}
	if s.Gui != "" && !idRe.MatchString(s.Gui) || s.Slot != "" && !slotRe.MatchString(s.Slot) {
		return errors.New("unknown GUI")
	}
	if s.Animation != "" && !models.AnimationRe.MatchString(s.Animation) {
		return errors.New("unknown animation")
	}
	if len([]rune(s.Text)) > 1000 {
		return errors.New("this text is too long")
	}
	errs := []error{ref(s.Item), ref(s.Block), ref(s.ID)}
	if def.hi > 0 {
		errs = append(errs, between("the amount", s.N, def.lo, def.hi))
	}
	if def.m > 0 {
		errs = append(errs, between("the strength", s.M, 1, def.m))
	}
	for _, v := range []float64{s.X, s.Y, s.Z} {
		errs = append(errs, between("a position", v, -3e7, 3e7))
	}
	return errors.Join(errs...)
}

func (e Element) checkEvents() error {
	for _, ev := range e.Events {
		h, ok := happenings[e.Kind][ev.On]
		if !ok {
			return fmt.Errorf("unknown event %q", ev.On)
		}
		if ev.Piece != "" && !numberRe.MatchString(ev.Piece) || ev.Number != "" && !numberRe.MatchString(ev.Number) {
			return errors.New("unknown piece of a GUI")
		}
		if ev.On == "timer" || ev.On == "held" {
			if err := between("the time", float64(ev.Seconds), 1, 3600); err != nil {
				return err
			}
		}
		for _, list := range []struct {
			steps []Step
			table map[string]step
		}{{ev.If, conditions}, {ev.Do, actions}} {
			for _, s := range list.steps {
				if err := s.check(e.Kind, list.table); err != nil {
					return err
				}
				if def := list.table[s.Is]; def.player && !h.player || s.Them && !h.other {
					return fmt.Errorf("%s needs a player, and nobody is there when this happens", s.Is)
				}
			}
		}
	}
	return nil
}

// live are the events that count: none while the element is not interactable.
func (e Element) live() []Event {
	if e.Kind != "gui" && !e.Interactable {
		return nil
	}
	return e.Events
}

func (ev Event) steps() []Step { return append(slices.Clone(ev.If), ev.Do...) }

// eventProblems tells what an element's events still need.
func (s *Store) eventProblems(m Mod, e Element, all []Element, add func(Element, string, string), gone func(Element, string)) {
	for i, ev := range e.live() {
		at := strconv.Itoa(i + 1)
		if len(ev.Do) == 0 {
			add(e, "eventEmpty", at)
		}
		if ev.On == "full" && ev.Number == "" || slices.Contains([]string{"pressed", "put", "taken"}, ev.On) && ev.Piece == "" {
			add(e, "event", at)
		}
		if ev.Piece != "" && !s.hasPiece(m.ID, e, ev.Piece) {
			add(e, "eventPiece", ev.Piece)
		}
		for _, list := range []struct {
			steps []Step
			table map[string]step
		}{{ev.If, conditions}, {ev.Do, actions}} {
			for _, st := range list.steps {
				if st.missing(list.table[st.Is]) {
					add(e, "event", at)
				}
				gone(e, st.Item)
				gone(e, st.Block)
				if mob, ours := strings.CutPrefix(st.ID, m.ModID+":"); ours && st.Is == "summon" && !slices.ContainsFunc(all, func(o Element) bool { return o.Kind == "mob" && o.ID == mob }) {
					add(e, "gone", mob)
				}
				g, piece, _ := strings.Cut(st.Slot, "/")
				for _, id := range []string{st.Gui, g} {
					if id == "" {
						continue
					}
					i := slices.IndexFunc(all, func(o Element) bool { return o.Kind == "gui" && o.ID == id })
					if i < 0 {
						add(e, "gone", id)
					} else if piece != "" && !s.hasPiece(m.ID, all[i], piece) {
						add(e, "eventPiece", piece)
					}
				}
			}
		}
	}
}

func (s *Store) hasPiece(mod string, e Element, piece string) bool {
	g, err := s.gui(mod, e.Gui)
	return err == nil && slices.ContainsFunc(g.Pieces, func(p guis.Piece) bool { return p.Name == piece })
}

// followNames gives the events and links of a mod the new names of pieces that were renamed in the GUI library since
// the project took its copy, and of animations renamed in the model library. It changes all, and the files of those it changed.
func (s *Store) followNames(id string, all []Element) error {
	renamed := map[string]map[string]guis.Piece{} // element → old name → the piece now
	shown := map[string]bool{}                    // element/old name of the bars and switches whose number something else uses too
	animations := map[string]map[string]string{}  // mob → old name → new name
	for _, e := range all {
		if e.Kind == "mob" {
			if r := s.renamedAnimations(id, e.Model); len(r) > 0 {
				animations[e.ID] = r
			}
		}
		if e.Kind != "gui" {
			continue
		}
		now, err := s.Guis.Get(e.Gui)
		if err != nil { // the copy is all there is
			continue
		}
		if was, err := s.guiCopy(id, e.Gui); err == nil {
			r := guis.Renamed(was.Pieces, now.Pieces)
			if len(r) > 0 {
				renamed[e.ID] = r
			}
			for old, p := range r {
				if p.Kind == "bar" || p.Kind == "switch" {
					shown[e.ID+"/"+old] = s.usesNumber(id, all, now, old)
				}
			}
		}
	}
	if len(renamed)+len(animations) == 0 {
		return nil
	}
	for i := range all {
		if all[i].follow(renamed, shown, animations[all[i].ID]) {
			if err := writeJSON(s.elementFile(id, all[i].ID), all[i]); err != nil {
				return err
			}
		}
	}
	for _, e := range all {
		if renamed[e.ID] != nil {
			if _, err := s.gui(id, e.Gui); err != nil { // takes the new copy
				return err
			}
		}
		if animations[e.ID] != nil {
			if _, err := s.model(id, e.Model); err != nil {
				return err
			}
		}
	}
	return nil
}

// follow changes the names in one element, and reports whether it had any.
func (e *Element) follow(renamed map[string]map[string]guis.Piece, shown map[string]bool, animations map[string]string) bool {
	own, changed := renamed[e.ID], false
	for state, a := range e.Mob.Plays {
		if now := animations[a]; now != "" {
			e.Mob.Plays[state], changed = now, true
		}
	}
	var texts []string // {name} of a text box in a message
	if own != nil {
		// A bar or switch goes on showing the number it showed: events fill that one, and worlds have it stored.
		links := map[string]string{}
		for piece, number := range e.Links {
			if _, ok := own[piece]; !ok {
				links[piece] = number
			}
		}
		for old, p := range own {
			delete(links, p.Name) // of a piece that had this name before
			number := e.Links[old]
			if number == "" && shown[e.ID+"/"+old] {
				number = old
			}
			if number != "" && number != p.Name {
				links[p.Name] = number
			}
			if p.Kind == "textbox" {
				texts = append(texts, "{"+old+"}", "{"+p.Name+"}")
			}
		}
		e.Links, changed = links, true
	}
	for i := range e.Events {
		ev := &e.Events[i]
		if p, ok := own[ev.Piece]; ok {
			ev.Piece = p.Name
		}
		for _, steps := range [][]Step{ev.If, ev.Do} {
			for k := range steps {
				st := &steps[k]
				gui, piece, _ := strings.Cut(st.Slot, "/")
				if p, ok := renamed[gui][piece]; ok {
					st.Slot, changed = gui+"/"+p.Name, true
				}
				if now := animations[st.Animation]; now != "" {
					st.Animation, changed = now, true
				}
				if st.Is == "message" {
					st.Text = strings.NewReplacer(texts...).Replace(st.Text)
				}
			}
		}
	}
	return changed
}

// usesNumber tells whether events, links or code of a mod use this stored number, or the words on this GUI.
func (s *Store) usesNumber(id string, all []Element, g guis.GUI, number string) bool {
	for _, p := range g.Pieces {
		if p.Kind == "label" && slices.Contains(guis.Numbers(p.Text), number) {
			return true
		}
	}
	for _, e := range all {
		for _, l := range e.Links {
			if l == number {
				return true
			}
		}
		for _, ev := range e.Events {
			if ev.Number == number || slices.ContainsFunc(ev.steps(), func(st Step) bool {
				return st.Number == number || slices.Contains(guis.Numbers(st.Text), number)
			}) {
				return true
			}
		}
	}
	found := false
	_ = filepath.WalkDir(filepath.Join(s.Dir(id), "src", "main"), func(file string, d fs.DirEntry, err error) error {
		if err == nil && strings.HasSuffix(file, ".java") {
			raw, _ := os.ReadFile(file)
			found = found || strings.Contains(string(raw), `"`+number+`"`)
		}
		return nil
	})
	return found
}

// ── Code ──

// asks writes what must hold for an event, with first before it; "" for nothing.
func asks(ev Event, first string) string {
	var ifs []string
	if first != "" {
		ifs = append(ifs, first)
	}
	for _, s := range ev.If {
		c := conditions[s.Is].java(s)
		if s.Not {
			if strings.Contains(c, " ") && !strings.HasSuffix(c, ")") {
				c = "(" + c + ")"
			}
			c = "!" + c
		}
		ifs = append(ifs, c)
	}
	return strings.Join(ifs, " && ")
}

// run writes actions in order. What comes after a wait goes inside it.
func run(steps []Step, indent string) string {
	out := ""
	for i, s := range steps {
		if s.Is == "wait" {
			if i+1 == len(steps) {
				return out
			}
			return out + indent + "event.later(" + n(s.N*20) + ", () -> {\n" + run(steps[i+1:], indent+"\t") + indent + "});\n"
		}
		out += indent + actions[s.Is].java(s) + ";\n"
	}
	return out
}

// whenAll writes the events of one happening as Java: each one's conditions around its actions. did is run first when they hold.
func whenAll(events []Event, on, indent, did string) string {
	return whenEach(events, on, indent, did, func(Event) string { return "" })
}

// whenEach is the same for a happening that is only some of its events', such as one button's; only says which.
// All are asked before the first one runs: what it does may change what the next one asks.
func whenEach(events []Event, on, indent, did string, only func(Event) string) string {
	events = slices.DeleteFunc(slices.Clone(events), func(ev Event) bool { return ev.On != on })
	if did != "" {
		did += "\n"
	}
	first, out := "", ""
	for i, ev := range events {
		cond, in := asks(ev, only(ev)), indent
		if cond != "" && len(events) > 1 {
			name := "when" + strconv.Itoa(i+1)
			first += indent + "boolean " + name + " = " + cond + ";\n"
			cond = name
		}
		if cond != "" {
			in += "\t"
			out += indent + "if (" + cond + ") {\n"
		}
		if did != "" {
			out += in + did
		}
		out += run(ev.Do, in)
		if cond != "" {
			out += indent + "}\n"
		}
	}
	return first + out
}

func has(events []Event, on ...string) bool {
	return slices.ContainsFunc(events, func(ev Event) bool { return slices.Contains(on, ev.On) })
}

// opens are the GUIs an element's events lead to, also through each other.
func (g *generator) opens(e Element) []Element {
	var out []Element
	var follow func(e Element)
	follow = func(e Element) {
		for _, ev := range e.live() {
			for _, s := range ev.steps() {
				id := s.Gui
				if id == "" {
					id, _, _ = strings.Cut(s.Slot, "/")
				}
				if id == "" || slices.ContainsFunc(out, func(o Element) bool { return o.ID == id }) {
					continue
				}
				if i := slices.IndexFunc(g.all, func(o Element) bool { return o.Kind == "gui" && o.ID == id }); i >= 0 {
					out = append(out, g.all[i])
					follow(g.all[i])
				}
			}
		}
	}
	follow(e)
	return out
}

// remembers reports whether a block needs a memory: for time, numbers or the items of a GUI, or for what its own code does.
func (g *generator) remembers(e Element) bool {
	events := e.live()
	return g.code.memory[e.ID] || has(events, "timer", "full", "redstoneOn", "redstoneOff") || len(g.opens(e)) > 0 || slices.ContainsFunc(events, func(ev Event) bool {
		return slices.ContainsFunc(ev.steps(), func(s Step) bool { return s.Number != "" })
	})
}

// blockEvents writes a block's events as the game's own methods.
func (g *generator) blockEvents(e Element, large bool) (imports []string, body string) {
	events, pos := e.live(), "pos"
	if len(events) == 0 && !g.remembers(e) {
		return nil, ""
	}
	if large {
		pos = "firstOf(pos, state)"
	}
	pkg, mc := g.m.Package, "net.minecraft."
	imports = []string{pkg + ".event.Event", mc + "core.BlockPos", mc + "server.level.ServerLevel", mc + "world.level.Level", mc + "world.level.block.state.BlockState"}
	method := func(sign, before, open, code, after string) {
		body += "\n\t@Override\n\t" + sign + " {\n" + before + open + code + "\t\t}\n" + after + "\t}\n"
	}
	server := func(cond, player, other string) string {
		return "\t\tif (level instanceof ServerLevel server" + cond + ") {\n\t\t\tEvent event = Event.at(server, " + pos + ", " + player + ", " + other + ");\n"
	}
	const in = "\t\t\t"
	if has(events, "use") {
		imports = append(imports, mc+"world.InteractionResult", mc+"world.entity.player.Player", mc+"world.phys.BlockHitResult")
		after := "\t\treturn InteractionResult.SUCCESS;\n"
		if shapes[e.Shape].opens { // it still does
			after = "\t\treturn super.useWithoutItem(state, level, pos, player, hit);\n"
		}
		method(methods["block"]["use"], "", server("", "player", "null"), whenAll(events, "use", in, ""), after)
	}
	if has(events, "useItem") {
		imports = append(imports, mc+"world.InteractionResult", mc+"world.InteractionHand", mc+"world.entity.player.Player", mc+"world.item.ItemStack", mc+"world.phys.BlockHitResult")
		method(methods["block"]["useItem"], "",
			server(" && !stack.isEmpty()", "player", "null")+in+"boolean did = false;\n", whenAll(events, "useItem", in, "did = true;")+in+"if (did) return InteractionResult.SUCCESS;\n", "\t\treturn super.useItemOn(stack, state, level, pos, player, hand, hit);\n")
	}
	if has(events, "attack") {
		imports = append(imports, mc+"world.entity.player.Player")
		method(methods["block"]["attack"], "", server("", "player", "null"), whenAll(events, "attack", in, ""), "")
	}
	if has(events, "step") {
		imports = append(imports, mc+"world.entity.player.Player")
		sign := g.s.methodsOf(g.m.ID, e)["step"]
		name, types, args := signature(sign)
		for _, t := range types {
			if packages[t] != "" {
				imports = append(imports, packages[t]+"."+t)
			}
		}
		method(sign, "\t\tsuper."+name+"("+strings.Join(args, ", ")+");\n",
			server(" && Event.firstStep(entity, "+pos+")", "entity instanceof Player player ? player : null", "entity"), whenAll(events, "step", in, ""), "")
	}
	if has(events, "placed") {
		imports = append(imports, mc+"world.entity.LivingEntity", mc+"world.entity.player.Player", mc+"world.item.ItemStack")
		method(methods["block"]["placed"], "\t\tsuper.setPlacedBy(level, pos, state, placer, stack);\n",
			server("", "placer instanceof Player player ? player : null", "null"), whenAll(events, "placed", in, ""), "")
	}
	if has(events, "broken") {
		imports = append(imports, mc+"world.entity.player.Player")
		method(methods["block"]["broken"], "", server("", "player", "null"), whenAll(events, "broken", in, ""), "\t\treturn super.playerWillDestroy(level, pos, state, player);\n")
	}
	if has(events, "redstoneOn", "redstoneOff") {
		imports = append(imports, mc+"world.level.block.Block", mc+"world.level.redstone.Orientation")
		powered := "level.hasNeighborSignal(pos)"
		if large {
			powered = "powered(level, pos, state)"
		}
		code := in + "boolean powered = " + powered + ";\n" + in + "if (powered != event.memory.powered) {\n" + in + "\tevent.memory.powered = powered;\n" +
			in + "\tif (powered) {\n" + whenAll(events, "redstoneOn", in+"\t\t", "") + in + "\t} else {\n" + whenAll(events, "redstoneOff", in+"\t\t", "") + in + "\t}\n" + in + "}\n"
		method(methods["block"]["redstoneOn"], "\t\tsuper.neighborChanged(state, level, pos, block, orientation, movedByPiston);\n", server("", "null", "null"), code, "")
	}
	if !g.remembers(e) {
		return imports, body
	}

	imports = append(imports, pkg+".event.EventBlock", pkg+".event.ModBlockEntity", mc+"world.level.block.EntityBlock", mc+"world.level.block.entity.BlockEntity", mc+"world.level.block.entity.BlockEntityTicker", mc+"world.level.block.entity.BlockEntityType")
	made := "new ModBlockEntity(pos, state)"
	if large {
		made = "state.getValue(PART) == 0 ? " + made + " : null"
	}
	// One that takes the place of another block with a memory goes on with it: the game keeps the block entity.
	body += "\n\t@Override\n\tprotected boolean shouldChangedStateKeepBlockEntity(BlockState old) {\n\t\treturn ModBlocks." + g.memory() + ".isValid(old);\n\t}\n"
	imports = append(imports, pkg+".ModBlocks")
	if screens := g.opens(e); len(screens) > 0 {
		var names []string
		for _, o := range screens {
			names = append(names, "ModGuis."+strings.ToUpper(o.ID))
		}
		body += "\n\t@Override\n\tpublic Gui[] guis() {\n\t\treturn new Gui[] {" + strings.Join(names, ", ") + "};\n\t}\n"
		imports = append(imports, pkg+".gui.Gui")
	}
	body += "\n\t@Override\n\tpublic BlockEntity newBlockEntity(BlockPos pos, BlockState state) {\n\t\treturn " + made + ";\n\t}\n" + `
	@Override
	public <T extends BlockEntity> BlockEntityTicker<T> getTicker(Level level, BlockState state, BlockEntityType<T> type) {
		return level instanceof ServerLevel server ? (l, pos, s, entity) -> ((ModBlockEntity) entity).tick(server) : null;
	}
`
	if has(events, "timer") {
		code := whenEach(events, "timer", "\t\t", "", func(ev Event) string { return "event.level.getGameTime() % " + strconv.Itoa(ev.Seconds*20) + " == 0" })
		body += "\n\t@Override\n\tpublic void everyTick(Event event) {\n" + code + "\t}\n"
	}
	code := barCode(events)
	for _, o := range g.opens(e) {
		code += "\t\tModGuis." + strings.ToUpper(o.ID) + ".barFull(event, bar);\n"
	}
	if code != "" {
		body += "\n\t@Override\n\tpublic void barFull(Event event, String bar) {\n" + code + "\t}\n"
	}
	return imports, body
}

func barCode(events []Event) string {
	return whenEach(events, "full", "\t\t", "", func(ev Event) string { return "bar.equals(" + q(ev.Number) + ")" })
}

// itemEvents writes an item's events as the game's own methods.
func (g *generator) itemEvents(e Element) (imports []string, body string) {
	events := slices.Clone(e.live())
	if len(events) == 0 {
		return nil, ""
	}
	// Where the player is, particles go in front of the eyes: at the feet, where the event is, nobody sees their own.
	for i, ev := range events {
		if slices.Contains([]string{"use", "eaten", "held"}, ev.On) {
			events[i].Do = slices.Clone(ev.Do)
			for k := range ev.Do {
				if ev.Do[k].Is == "particles" {
					events[i].Do[k].Where = "eyes"
				}
			}
		}
	}
	mc := "net.minecraft."
	imports = []string{g.m.Package + ".event.Event", mc + "server.level.ServerLevel"}
	// An ordinary item that wears out does so once for each click that did something, and with each hit (see item). Tools do as the game's.
	did, before, wear := "", "", func(stack, player, hand string) string { return "" }
	if e.wears() {
		did, before = "did = true;", "\t\t\tboolean did = false;\n"
		wear = func(stack, player, hand string) string {
			return "\t\t\tif (did) " + stack + ".hurtAndBreak(1, " + player + ", " + hand + ");\n"
		}
	}
	const in = "\t\t\t"
	at := func(pos, player, other string) string {
		return "\t\tif (level instanceof ServerLevel server) {\n\t\t\tEvent event = Event.at(server, " + pos + ", " + player + ", " + other + ");\n"
	}
	add := func(sign, open, code, after string, more ...string) {
		imports = append(imports, more...)
		body += "\n\t@Override\n\t" + sign + " {\n" + open + code + "\t\t}\n" + after + "\t}\n"
	}
	level, player, hand, result, living, stack := mc+"world.level.Level", mc+"world.entity.player.Player", mc+"world.InteractionHand", mc+"world.InteractionResult", mc+"world.entity.LivingEntity", mc+"world.item.ItemStack"
	if has(events, "use") {
		after := "\t\treturn InteractionResult.SUCCESS;\n"
		if e.Food > 0 {
			after = "\t\treturn super.use(level, player, hand);\n" // it is still food
		}
		held := "" // what was used, also when an event puts something else in the hand
		if did != "" {
			held = "\t\tItemStack stack = player.getItemInHand(hand);\n"
			imports = append(imports, stack)
		}
		add(methods["item"]["use"], held+at("player.blockPosition()", "player", "null")+before, whenAll(events, "use", in, did)+wear("stack", "player", "hand"), after, level, player, hand, result)
	}
	if has(events, "useBlock") {
		add(methods["item"]["useBlock"], "\t\tLevel level = context.getLevel();\n"+at("context.getClickedPos()", "context.getPlayer()", "null")+before, whenAll(events, "useBlock", in, did)+wear("context.getItemInHand()", "context.getPlayer()", "context.getHand()"), "\t\treturn InteractionResult.SUCCESS;\n", level, result, mc+"world.item.context.UseOnContext")
	}
	if has(events, "useMob") {
		add(methods["item"]["useMob"], "\t\tLevel level = player.level();\n"+at("target.blockPosition()", "player", "target")+before, whenAll(events, "useMob", in, did)+wear("stack", "player", "hand"), "\t\treturn InteractionResult.SUCCESS;\n", level, player, hand, result, living, stack)
	}
	if has(events, "hit") {
		add(methods["item"]["hit"], "\t\tsuper.hurtEnemy(stack, target, attacker);\n\t\tLevel level = target.level();\n"+at("target.blockPosition()", "attacker instanceof Player player ? player : null", "target"), whenAll(events, "hit", in, ""), "", level, player, living, stack)
	}
	if has(events, "eaten") {
		add(methods["item"]["eaten"], at("eater.blockPosition()", "eater instanceof Player player ? player : null", "null"), whenAll(events, "eaten", in, ""), "\t\treturn super.finishUsingItem(stack, level, eater);\n", level, player, living, stack)
	}
	if has(events, "held") {
		code := whenEach(events, "held", in, "", func(ev Event) string { return "level.getGameTime() % " + strconv.Itoa(ev.Seconds*20) + " == 0" })
		add(methods["item"]["held"], "\t\tsuper.inventoryTick(stack, level, owner, slot);\n\t\tif (slot == EquipmentSlot.MAINHAND && owner instanceof Player player) {\n\t\t\tEvent event = Event.at(level, player.blockPosition(), player, null);\n", code, "", player, stack, mc+"world.entity.Entity", mc+"world.entity.EquipmentSlot")
	}
	return imports, body
}

// gui writes a GUI's pieces and events, and its pictures and words.
func (g *generator) gui(e Element) error {
	d, err := g.s.gui(g.m.ID, e.Gui)
	if err != nil {
		return err
	}
	if err := g.pictures(d, e.ID); err != nil {
		return err
	}
	g.nameAs("gui."+g.m.ModID+"."+e.ID, e.Names)
	code := ""
	line := func(format string, a ...any) { code += "\t\t" + fmt.Sprintf(format, a...) + ";\n" }
	for _, p := range d.Pieces {
		key := "gui." + g.m.ModID + "." + e.ID + "." + p.Name
		number := p.Name
		if l := e.Links[p.Name]; l != "" {
			number = l
		}
		switch p.Kind {
		case "slots":
			more := ""
			for _, a := range p.Accepts {
				more += ", " + q(a)
			}
			line("slots(%s, %d, %d, %d, %d, Role.%s%s)", q(p.Name), p.X+1, p.Y+1, p.Cols, p.Rows, strings.ToUpper(p.Role), more)
		case "inventory":
			line("inventory(%d, %d)", p.X+1, p.Y+1)
		case "label":
			numbers := ""
			for _, n := range guis.Numbers(p.Text) {
				numbers += ", " + q(n)
			}
			x := p.X + map[string]int{"left": 0, "center": p.W / 2, "right": p.W}[p.Align]
			line("label(%d, %d, 0xFF%s, Align.%s, %s%s)", x, p.Y, strings.ToUpper(strings.TrimPrefix(p.Color, "#")), strings.ToUpper(p.Align), q(key), numbers)
			g.word(key, p.Text, true)
		case "button":
			line("button(%s, %d, %d, %d, %d, %s)", q(p.Name), p.X, p.Y, p.W, p.H, q(key))
			g.word(key, p.Text, false)
		case "switch":
			line("onOff(%s, %d, %d, %d, %d, %s)", q(p.Name), p.X, p.Y, p.W, p.H, q(number))
		case "bar":
			line("bar(%d, %d, %d, %d, Way.%s, %d, %s)", p.X, p.Y, p.W, p.H, strings.ToUpper(p.Dir), p.Max, q(number))
		case "textbox":
			line("textBox(%s, %d, %d, %d, %d)", q(p.Name), p.X, p.Y, p.W, p.H)
		case "tooltip":
			line("tip(%d, %d, %d, %d, %s)", p.X, p.Y, p.W, p.H, q(key))
			g.word(key, p.Text, false)
		}
	}
	body := fmt.Sprintf("\n\tprotected %sBase() {\n\t\tsuper(%s, %d, %d);\n%s\t}\n", className(e), q(e.ID), d.W, d.H, code)
	imports := []string{}
	events := e.live()
	hook := func(on, piece string) {
		if !has(events, on) {
			return
		}
		out := whenEach(events, on, "\t\t", "", func(ev Event) string {
			if piece == "" {
				return ""
			}
			return piece + ".equals(" + q(ev.Piece) + ")"
		})
		body += "\n\t@Override\n\t" + methods["gui"][on] + " {\n" + out + "\t}\n"
	}
	hook("opened", "")
	hook("closed", "")
	hook("pressed", "button")
	hook("put", "slots")
	hook("taken", "slots")
	if c := barCode(events); c != "" {
		body += "\n\t@Override\n\tpublic void barFull(Event event, String bar) {\n" + c + "\t}\n"
	}
	if len(events) > 0 {
		imports = append(imports, g.m.Package+".event.Event")
	}
	if has(events, "put", "taken") {
		imports = append(imports, "net.minecraft.world.item.ItemStack")
	}
	g.class(e, imports, "Gui", body)
	return nil
}

// word puts a text of a GUI in the English file. {name} becomes the game's own placeholder where numbers show.
func (g *generator) word(key, text string, numbers bool) {
	text = strings.ReplaceAll(text, "%", "%%")
	if numbers {
		for i, n := range guis.Numbers(text) {
			text = strings.Replace(text, "{"+n+"}", "%"+strconv.Itoa(i+1)+"$s", 1)
		}
	}
	g.nameAs(key, map[string]string{"en_us": text})
}

// memory is the constant of ModBlocks that gives blocks a memory. Mods from before that ID was refused can have a block whose
// constant that is: then this one is in small letters, as no block's is.
func (g *generator) memory() string {
	if slices.ContainsFunc(g.all, func(e Element) bool { return e.Kind == "block" && e.ID == "memory" }) {
		return "memory"
	}
	return "MEMORY"
}

// eventClasses adds the classes that run events and GUIs, when the mod has any, or code that may use them.
func (g *generator) eventClasses() bool {
	if !g.code.any() && !slices.ContainsFunc(g.all, func(e Element) bool { return e.Kind == "gui" || len(e.live()) > 0 }) {
		return false
	}
	for _, dir := range []string{"event", "gui"} {
		entries, _ := templates.ReadDir("project/" + dir)
		for _, f := range entries {
			raw := strings.ReplaceAll(string(template(dir+"/"+f.Name())), "PACKAGE", g.m.Package)
			g.files[javaPath(g.m.Package+"."+dir, strings.TrimSuffix(f.Name(), ".java.txt"))] = []byte(strings.NewReplacer("MODID", g.m.ModID, "ModBlocks.MEMORY", "ModBlocks."+g.memory()).Replace(raw))
		}
	}
	return true
}
