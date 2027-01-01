import type { GuiLook, Piece } from '../utils/gui'
import type { Baked, Model } from '../utils/model'
import type { MobShape } from '../utils/mob'

// Mirrors of the Go structs returned by the App bindings (see launcher/app_*.go).

/** The five colours a player picks for the custom theme; the rest is derived (utils/theme.ts). */
export type CustomColors = { background: string; panel: string; primary: string; secondary: string; third: string }

export type Profile = {
  /** The active player. */
  nickname: string
  uuid: string
  /** Every saved nickname, the active one first; each has its own instances, skins, language and theme. */
  nicknames: string[]
  language: 'en' | 'es'
  theme: 'light' | 'dark' | 'custom'
  /** The palette of the 'custom' theme (kept for every profile, used only when theme is custom). */
  colors: CustomColors
  agreed: boolean
  maxMemoryMB: number
  javaPath?: string
}
export type ProfileState = { exists: boolean; profile: Profile }

export type Counts = { mods: number; resourcePacks: number; worlds: number; screenshots: number }

export type Loader = 'Vanilla' | 'Fabric' | 'Quilt' | 'Forge' | 'NeoForge'

/** The instance's own JVM settings; 0 / '' mean the profile default (memory), the managed runtime (java), nothing extra (args). */
export type LaunchSettings = { maxMemoryMB?: number; javaPath?: string; jvmArgs?: string }

export type Instance = {
  id: string
  name: string
  version: string
  loader: Loader
  /** Loader build to install, e.g. "0.16.9" (Fabric), "1.20.1-47.4.10" (Forge) or "21.1.172" (NeoForge). Absent for Vanilla. */
  loaderVersion?: string
  /** What the tag shows: "Vanilla", "Fabric 0.16.9", "Forge 47.4.10", "NeoForge 21.1.172". */
  loaderLabel: string
  /** A pixel icon key (ui/pixels.ts), or 'modpack' for the pack's own icon at /media/<id>/icon. */
  icon: string
  createdAt: string
  lastPlayed?: string
  playTimeSec: number
  launch: LaunchSettings
  /** The launcher profile (nickname) it belongs to. */
  owner?: string
  /** The mod being made that this instance was made to test. */
  testMod?: string
  /** A dedicated server (Servers page), not a game instance. */
  server?: boolean
  /** Server only: reachable from the internet whenever it runs, the way `internet` says. */
  public?: boolean
  internet?: InternetSettings
  /** Server only: players join through Udeos Launcher, so skins show (other launchers cannot join). */
  udeosLogin?: boolean
  counts: Counts
  installed: boolean
  running: boolean
  /** The game is running but its window has not appeared yet. */
  starting?: boolean
}

/** How the internet reaches a server: through a bore relay (default; relay '' = bore.pub) or the router (UPnP).
 *  name '' = derived from the server's name; relayPort is the port the relay gave last time. */
export type InternetSettings = { mode?: 'relay' | 'router'; name?: string; relay?: string; secret?: string; relayPort?: number; address?: string }
/** A server's live state. publicAddress is the named address friends type ("udeoslauncher.x.1-2-3-4.nip.io:41234"),
 *  publicRaw the same place without the name ("bore.pub:41234"); publicError says why it is unreachable. */
export type ServerState = { starting: boolean; running: boolean; ready: boolean; stopping: boolean; players: string[]; publicAddress?: string; publicRaw?: string; publicError?: string }
/** A server instance; `running` is true from Start (files being prepared) until it stops.
 *  addressName starts its internet address (the saved name or the default). */
/** A starting server, once a second ('server:progress'): percent 0-99 and about how many seconds are left.
 *  step: prepare → download (measured) | install (Forge/NeoForge installer) → world (Java loading). */
export type StartProgress = { id: string; percent: number; etaSec: number; step: 'prepare' | 'download' | 'install' | 'world' }
export type Server = Instance & { state: ServerState; port: number; maxPlayers: number; lanAddress: string; addressName: string }
export type PlayerList = 'whitelist' | 'ops' | 'banned'
export type ServerPlayers = { online: string[] } & Record<PlayerList, string[]>
/** Who can join a server (the "login" key of ServerProperties): through Udeos Launcher with skins, any launcher, or Microsoft accounts only. */
export type ServerLogin = 'udeos' | 'offline' | 'microsoft'

/** Arm width: 4 pixels (classic, Steve) or 3 (slim, Alex). */
export type SkinModel = 'classic' | 'slim'
/** A library skin; png is the 64×64 picture as base64. */
/** owner: the profile (nickname) whose library it is in. */
export type Skin = { id: string; name: string; model: SkinModel; createdAt: string; png: string; owner?: string }
/** Every saved skin, newest first, and what each profile wears (nickname → skin id; missing = Minecraft's default). */
/** skins: the active profile's library; equipped: nickname → skin id for every profile; faces: nickname → that skin's picture. */
export type SkinLibrary = { skins: Skin[]; equipped: Record<string, string>; faces: Record<string, string> }
/** A skin file read from disk, not saved yet: its file name and the model its pixels suggest. */
export type SkinFile = { name: string; model: SkinModel; png: string }
/** A public skin on laby.net: `image` is a ready-made render, `uses` how many players wear it. */
export type GallerySkin = { hash: string; name: string; model: SkinModel; uses: number; image: string }
/** One page of them; `next` is the following page's offset, 0 = no more. `player` has the searched
 *  nickname ('' = nobody, or not the first page); `playerSkins` is what they wear and wore, latest first. */
export type GalleryPage = { skins: GallerySkin[]; next: number; player: string; playerSkins: GallerySkin[] }

export type VersionOption = { id: string; type: 'release' | 'snapshot' | 'old_beta' | 'old_alpha'; releaseTime: string }
export type VersionList = { latestRelease: string; latestSnapshot: string; versions: VersionOption[] }
/** One Minecraft version a loader supports and the loader build the launcher will install for it. */
export type LoaderOption = { minecraft: string; version: string; label: string }

export type Progress = { phase: string; done: number; total: number; bytes: number; totalBytes: number; current: string }
/** Crash causes the backend can tell apart (internal/core/crash.go). */
export type CrashReason = 'memory' | 'java' | 'mods' | 'graphics' | 'closedEarly' | 'crash'
/** running + ready: the window is up (a second event after running alone). On exit, reason/detail/crashReport describe a crash. */
export type GameEvent = { instanceId: string; running: boolean; ready: boolean; exitCode: number; logPath: string; error?: string; reason?: CrashReason; detail?: string; crashReport?: string }

/** totalMemoryMB is 0 when the machine's RAM could not be read. */
export type Update = { version: string; url: string }
export type AppInfo = { version: string; os: string; arch: string; dataDir: string; totalMemoryMB: number }

export type World = { folder: string; name: string; lastPlayed: string; sizeBytes: number }
export type FileEntry = { name: string; sizeBytes: number; modTime: string; isDir: boolean }

export type ProjectType = 'mod' | 'resourcepack' | 'shader' | 'modpack' | 'datapack'
/** Search sort order; 'relevance' is Modrinth's default. There is no ascending order. */
export type SortBy = 'relevance' | 'downloads' | 'follows' | 'newest' | 'updated'
export type AIProvider = 'groq' | 'claude' | 'openai' | 'gemini' | 'grok'
/** free: the provider's free plan covers it (rate-limited); otherwise it needs paid API credit. */
export type AIModel = { id: string; name: string; free: boolean }
/** The AI search settings; the key itself never comes back. model '' = models[provider][0], the default.
 *  builtIn: this build carries a Groq key (used on Groq when hasKey is false). */
export type AIStatus = { provider: AIProvider; model: string; hasKey: boolean; builtIn: boolean; models: Record<AIProvider, AIModel[]> }
/** A search the model read out of a chat message. Every value is one the
 *  backend allowed (the page's types, Modrinth's categories and versions); '' = any. */
export type AIIntent = { type: ProjectType; query: string; categories: string[]; gameVersion: string; loader: string; sort: SortBy }
/** One recommended Modrinth result; reason is the model's sentence for this player ('' when it could not give one). */
export type AIPick = { result: SearchResult; reason: string }
/** One message of the conversation, as sent back to the advisor. */
export type AITurn = { role: 'user' | 'assistant'; text: string }
/** One need the advisor found in the request: what it covers, its picks, and the Modrinth
 *  search behind them (`total` results, openable in Addons through `intent`). */
export type AIGroup = { label: string; intro: string; intent: AIIntent; total: number; picks: AIPick[] }
/** The advisor's reply. `question` (and nothing else) when the request was too vague to search;
 *  `summary` explains the approach; `groups` are the picks by need; `followUps` are things to ask next. */
export type AIAnswer = { understood: string; question: string; summary: string; groups: AIGroup[]; followUps: string[] }
/** Metadata shown while browsing. The full project (description, gallery,
 *  version and file list) is only fetched once the player adds it. */
export type SearchResult = {
  id: string
  slug: string
  title: string
  author: string
  description: string
  iconUrl: string
  downloads: number
  projectType: ProjectType
  loaders: string[]
  /** Minecraft releases it has builds for, oldest first (absent on pages cached by older builds). */
  gameVersions?: string[]
}
export type SearchPage = { results: SearchResult[]; total: number; offset: number }
/** Who needs a mod: 'client' = only the player, 'server' = only the server, '' = any. */
export type Side = '' | 'client' | 'server'
/** A Modrinth tag and the heading it belongs to ("categories", "features", "resolutions", "performance impact"). */
export type SearchCategory = { name: string; group: string }
export type SearchGameVersion = { version: string; type: 'release' | 'snapshot' | 'old_beta' | 'old_alpha' }

/** One downloadable release of a project, fetched only when it is added to an instance. */
export type ProjectVersion = {
  id: string
  projectId: string
  name: string
  versionNumber: string
  gameVersions: string[]
  loaders: string[]
  type: 'release' | 'beta' | 'alpha'
  datePublished: string
  files: { url: string; filename: string; sha1: string; sha512: string; size: number; primary: boolean }[]
  dependencies: { projectId: string; versionId: string; type: 'required' | 'optional' | 'incompatible' | 'embedded' }[]
}
/** What a join file says: the server it is for, where friends find it, and its own resource pack (if it sets one). */
export type JoinInfo = { name: string; address: string; resourcePack?: { url: string; sha1?: string } }
/** ExportServerJoinFile: where it was saved ('' = cancelled) and what is in it. `embedded` files were not on Modrinth and travel inside. */
export type JoinExport = { path: string; info: { references: number; embedded: number; sizeBytes: number; hasAddress: boolean } }
export type ContentType = 'mod' | 'resourcepack' | 'shader' | 'datapack'
/** One release of a project that runs on an instance. `conflictWith` names the installed mod it does not work with. */
export type VersionChoice = {
  id: string; number: string; name: string; type: 'release' | 'beta' | 'alpha'; datePublished: string
  gameVersions: string[]; loaders: string[]; installed: boolean; conflictWith?: string
}
/** What to offer when adding failed on a conflict: other releases that fit, else similar projects that can be added now. */
export type Alternatives = { versions: VersionChoice[]; similar: SearchResult[] }
/** One version the plan will download; `reason` names the item that requires it (empty for the one the player asked for). */
export type ContentPlanItem = { version: ProjectVersion; title: string; type: ContentType; reason: string; requiredBy: string }
export type ContentPlan = {
  instance: string
  projectId: string
  title: string
  type: ContentType
  items: ContentPlanItem[]
  alreadyInstalled: boolean
  warnings: string[]
  /** The file of another release of the project that goes once this one is in. */
  replace?: string
}
/** A file installed from Modrinth, as recorded in the instance's content.json. */
export type ContentEntry = { projectId: string; versionId: string; title: string; versionNumber: string; type: ContentType; file: string; /** Datapacks: the world folder it is in ("saves/My World", or "world" on a server). */ world?: string; sha1: string; incompatible?: string[]; requiredBy?: string; description?: string; iconUrl?: string }
/** Whole-project view for the Details page: full description and the Minecraft
 *  versions/loaders aggregated across every version (one call, no per-version fetch). */
export type ProjectDetail = {
  id: string
  slug: string
  title: string
  /** The one-liner. */
  description: string
  /** The project's full page: Markdown, often with HTML mixed in (see utils/markdown). */
  body: string
  iconUrl: string
  downloads: number
  projectType: ProjectType
  gameVersions: string[]
  loaders: string[]
  categories: string[]
  clientSide: 'required' | 'optional' | 'unsupported' | 'unknown' | ''
  serverSide: 'required' | 'optional' | 'unsupported' | 'unknown' | ''
  license: string
  sourceUrl: string
  issuesUrl: string
  wikiUrl: string
  gallery: { url: string; title: string; description: string }[]
}

/** A texture pack being made (internal/texpack). scale: pixels per game pixel a texture opened for the first time gets. edited: its textures' paths. */
export type TexturePack = { id: string; name: string; description: string; version: string; scale: number; createdAt: string; updatedAt: string; instanceId?: string; edited: string[] }
/** path is inside the pack: assets/minecraft/textures/block/stone.png, or pack.png. animated: a strip of frames, top to bottom. changed: when the pack's own was saved, for its picture's address. */
export type PackTexture = { path: string; w: number; h: number; edited: boolean; animated?: boolean; changed?: number }
/** png is base64; layers the editor's own JSON, '' when the picture is flat. */
export type TextureFile = { png: string; layers: string; edited: boolean }
export type PackImport = { path: string; name: string; description: string; format: number; textures: number }
export type ModelFace = { uv?: number[]; texture: string; rotation?: number; tintindex?: number }
export type ModelElement = { from: number[]; to: number[]; rotation?: { origin: number[]; axis?: 'x' | 'y' | 'z'; angle?: number; rescale?: boolean; x?: number; y?: number; z?: number }; faces: Record<string, ModelFace> }
/** A block or item a texture appears on; a flat item has layers instead of elements. */
export type PackModel = { name: string; elements: ModelElement[]; layers: string[] }
/** What the model editor saves (internal/models): the shape and its texture, and the same as the game takes it. */
export type ModelWork = { shape: Model; png: string; layers: string; baked: { kind: Model['kind']; parts: Baked[]; textures: Record<string, string>; /** Of a mob, which has no parts. */ mob?: MobShape } }
/** A 3D model being made. The list leaves layers empty. */
export type MadeModel = ModelWork & { id: string; name: string; createdAt: string; updatedAt: string }
/** A Minecraft model file, with the pictures found beside it, base64 by path. */
export type ModelFile = { name: string; model: PackModel; pictures: Record<string, string> }
/** A mod being made (internal/modmaker). trusted: it was made here, or the player allowed it. */
export type ModInfo = { name: string; version: string; description: string; author: string; license: string }
export type Mod = ModInfo & { id: string; modId: string; loader: string; minecraft: string; createdAt: string; updatedAt: string; trusted: boolean; instanceId?: string }
/** elements: how many it has; models: ids of the ones it uses. */
export type ModCard = Mod & { elements: number; models: string[]; guis: string[] }
export type ModElementKind = 'block' | 'item' | 'mob' | 'gui' | 'recipe'
/** A condition or action. Which fields count is in utils/events.ts. */
export type ModStep = { is: string; not: boolean; them: boolean; item: string; block: string; /** A mob, effect, sound or particle. */ id: string; text: string; number: string; gui: string; /** <gui element>/<piece> */ slot: string; where: string; mode: string; /** One of the mob's model. */ animation: string; n: number; m: number; x: number; y: number; z: number }
/** When this happens, if all that holds, do these in order. */
export type ModEvent = { on: string; piece: string; number: string; seconds: number; if: ModStep[]; do: ModStep[] }
/** A block, item or recipe; only the fields of its kind mean something. id is its name in the game's files. */
export type ModElement = {
  id: string; kind: ModElementKind; names: Record<string, string>; tab: string; model: string
  hardness: number; blast: number; sound: string; light: number; tool: string; level: string; needsTool: boolean; /** Where it points when it is placed; see t.mods.facings. */ facing: string; /** One of utils/shapes, made of the block `of`; '' for a block with its own model. */ shape: string; of: string; /** Like sand, like ice, and like a fence under water. */ falls: boolean; slippery: boolean; water: boolean; drop: { what: 'self' | 'none' | 'item'; item: string; min: number; max: number; /** Like an ore: more with Fortune, itself with Silk Touch. */ fortune: boolean; silk: boolean; /** Experience. */ xpMin: number; xpMax: number }; ore: ModOre
  picture: string; stack: number; rarity: string; durability: number; food: number; saturation: number; alwaysEat: boolean; fuel: number
  gear: ModGear; mob: ModMob
  recipe: { type: 'shaped' | 'shapeless' | 'smelting' | 'stonecutting'; grid: string[]; result: string; count: number; seconds: number; xp: number; /** Where else it cooks: blasting, smoking, campfire_cooking. */ also?: string[] | null }
  /** A GUI's design in the library; links: which stored number a bar or switch shows when it is not its own name. */
  gui: string; links: Record<string, string> | null
  interactable: boolean; events: ModEvent[] | null
}
/** How a block appears in the ground (internal/modmaker/ore.go); where '' is nowhere. */
export type ModOre = { where: string; veins: number; size: number; low: number; high: number }
/** What makes an item a tool, a weapon or armor; what '' is neither. Its durability is the item's. worn 'own': painted, as the picture <id>-worn. */
export type ModGear = { what: '' | GearKind; level: string; speed: number; damage: number; attack: number; protection: number; toughness: number; enchant: number; repair: string; worn: string; color: string }
export type GearKind = 'sword' | 'pickaxe' | 'axe' | 'shovel' | 'hoe' | 'helmet' | 'chestplate' | 'leggings' | 'boots'
/** What a mob is like (internal/modmaker/mob.go). width and height 0: the model's. plays: which animation goes with a state when it is not the one of that name; '-' is none. */
export type ModMob = { health: number; speed: number; damage: number; armor: number; moves: 'walk' | 'fly' | 'swim'; width: number; height: number; does: string[] | null; follow: string; voice: string; drops: ModLoot[] | null; biomes: string[] | null; often: number; min: number; max: number; light: 'any' | 'day' | 'dark'; plays: Record<string, string> | null }
export type ModLoot = { item: string; min: number; max: number; chance: number }
/** What the GUI editor saves (internal/guis). background and filled are what the game draws, base64. */
export type GuiWork = { w: number; h: number; slots: boolean; pieces: Piece[]; look: GuiLook; png: string; layers: string; background: string; filled: string }
/** A GUI being made. The list leaves layers empty. */
export type MadeGui = GuiWork & { id: string; name: string; createdAt: string; updatedAt: string }
export type GameNames = { mobs: { id: string; name: string }[]; effects: { id: string; name: string }[] }
/** Something to choose or repair before building. */
export type ModProblem = { element: string; code: 'ofGone' | 'doorMemory' | 'largeMore' | 'fallsMemory' | 'largeFacing' | 'largeOre' | 'oreTimer' | 'name' | 'model' | 'modelGone' | 'modelKind' | 'sheets' | 'drop' | 'picture' | 'stack' | 'notFood' | 'ingredients' | 'result' | 'gone' | 'gui' | 'guiGone' | 'event' | 'eventEmpty' | 'eventPiece' | 'changed' | 'animation' | 'eventAnimation' | 'follow' | 'worn'; detail: string }
export type ModProject = Mod & { elements: ModElement[]; problems: ModProblem[]; toolsReady: boolean; code: ModCode }
/** A place in a project's code. on: the event it handles; super: it also runs what was chosen in the launcher. */
export type ModSpot = { element: string; on: string; file: string; line: number; super: boolean }
/** What was written by hand: events in code, Java files, and the launcher's own files that were changed (locked: and stay so). */
export type ModCode = { events: ModSpot[]; files: ModSpot[]; changed: ModSpot[]; locked: ModSpot[] }
/** The code editors on this computer. chosen is '' when the player has to choose. */
export type EditorList = { found: { name: string; path: string }[]; chosen: string }
export type ModFault = { element: string; file: string; line: number; message: string }
/** jar is '' when it failed: problems, faults (mistakes in code) or message say why. */
export type ModBuild = { jar: string; problems: ModProblem[] | null; faults: ModFault[] | null; message: string; log: string; instanceId: string; path: string }
export type ModProgress = { id: string; step: 'tools' | 'game' | 'compile'; percent: number }
export type GameItem = { id: string; name: string; /** Its names in other languages, to find it by. */ also?: string; texture: string; block: boolean }
export type PackVersionKind = 'update' | 'export' | 'manual' | 'restore'
export type PackVersion = { id: number; label: string; kind: PackVersionKind; createdAt: string; textures: number; changed: string[]; current: boolean }
/** running: the test game is open; auto: and reloads its textures by itself (otherwise F3+T). */
export type PackUpdate = { running: boolean; auto: boolean }
