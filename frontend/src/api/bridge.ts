// Thin bridge to the Go backend. Wails injects `window.go.main.App.<Method>`
// (one promise-returning function per exported Go method) and
// `window.runtime` (events, dialogs). When the page runs outside Wails
// (`vite dev` in a browser), an in-memory mock stands in so the UI can be
// worked on without building the desktop app.
import type { JoinExport, JoinInfo, AIAnswer, AITurn, AIProvider, AIStatus, Alternatives, AppInfo, Update, ContentEntry, ContentPlan, FileEntry, GalleryPage, GameEvent, Instance, LaunchSettings, Loader, LoaderOption, PlayerList, ProfileState, Profile, ProjectDetail, ProjectType, Progress, SearchCategory, SearchGameVersion, SearchPage, Server, ServerPlayers, Side, StartProgress, Skin, SkinFile, SkinLibrary, SkinModel, SortBy, GameItem, GameNames, GuiWork, MadeGui, MadeModel, Mod, ModBuild, ModCard, ModElement, ModElementKind, ModInfo, ModProgress, ModProject, ModSpot, EditorList, ModelFile, ModelWork, PackImport, PackModel, PackTexture, PackUpdate, PackVersion, TextureFile, TexturePack, VersionChoice, VersionList, World } from './types'
import { ICONS } from '../assets'

type Backend = {
  GetAppInfo(): Promise<AppInfo>
  /** The newest GitHub release when it is newer than this build, else null (always null in dev builds). */
  CheckUpdate(): Promise<Update | null>
  /** Downloads and installs the newest release for this system, then the launcher closes (Linux restarts it). */
  InstallUpdate(): Promise<void>
  GetProfile(): Promise<ProfileState>
  SaveProfile(p: Profile): Promise<Profile>
  /** The active profile's instances only (each launcher profile has its own). */
  ListInstances(): Promise<Instance[]>
  /** How many instances each profile (nickname) has. */
  InstanceCounts(): Promise<Record<string, number>>
  GetInstance(id: string): Promise<Instance>
  /** loaderVersion comes from ListLoaderVersions (empty for Vanilla). Nothing is downloaded until Play. */
  CreateInstance(name: string, version: string, loader: Loader, loaderVersion: string, icon: string): Promise<Instance>
  DeleteInstance(id: string): Promise<void>
  /** Renames the instance and sets its icon ('' keeps it, 'modpack' = the pack's own). */
  SetInstanceInfo(id: string, name: string, icon: string): Promise<Instance>
  /** Stores the instance's JVM settings and returns the updated instance. */
  SetInstanceLaunch(id: string, launch: LaunchSettings): Promise<Instance>
  /** File dialog for a Java executable; '' when cancelled. */
  PickJava(): Promise<string>
  ListVersions(): Promise<VersionList>
  ListLoaderVersions(loader: Loader): Promise<LoaderOption[]>
  InstallInstance(id: string): Promise<void>
  LaunchInstance(id: string): Promise<void>
  IsRunning(id: string): Promise<boolean>
  /** Force-closes the running game; 'game:state' then reports it stopped (not as a crash). */
  StopGame(id: string): Promise<void>
  ListWorlds(id: string): Promise<World[]>
  ExportWorld(id: string, folder: string): Promise<string>
  AddWorld(id: string, path: string): Promise<World>
  PickWorld(id: string): Promise<World>
  RemoveWorld(id: string, folder: string): Promise<void>
  ListScreenshots(id: string): Promise<FileEntry[]>
  ExportScreenshot(id: string, name: string): Promise<string>
  ListResourcePacks(id: string): Promise<FileEntry[]>
  ListDatapacks(id: string, world: string): Promise<FileEntry[]>
  AddDatapack(id: string, world: string, path: string): Promise<FileEntry>
  PickDatapack(id: string, world: string): Promise<FileEntry>
  RemoveDatapack(id: string, world: string, name: string): Promise<void>
  ListMods(id: string): Promise<FileEntry[]>
  AddMod(id: string, path: string): Promise<FileEntry>
  /** An exported mod of the player's, in the place of the version of it that is there. */
  AddOwnMod(id: string, path: string): Promise<FileEntry>
  /** Downloads Fabric API into an instance that lacks it: what is made in Develop does not start without it. */
  AddFabricAPI(id: string): Promise<void>
  PickMod(id: string): Promise<FileEntry>
  RemoveMod(id: string, name: string): Promise<void>
  ListShaders(id: string): Promise<FileEntry[]>
  AddShader(id: string, path: string): Promise<FileEntry>
  PickShader(id: string): Promise<FileEntry>
  RemoveShader(id: string, name: string): Promise<void>
  AddResourcePack(id: string, path: string): Promise<FileEntry>
  PickResourcePack(id: string): Promise<FileEntry>
  RemoveResourcePack(id: string, name: string): Promise<void>
  /** sub: '' for .minecraft itself, or saves | screenshots | resourcepacks | mods | shaderpacks | logs */
  OpenInstanceFolder(id: string, sub: string): Promise<void>
  /** loader is '' for any, or fabric|forge|quilt|neoforge; sortBy 'relevance' is the default order;
   *  categories are Modrinth category names, all must match. Cached, so it keeps working offline. */
  SearchContent(projectType: ProjectType, text: string, gameVersion: string, loader: string, sortBy: SortBy, categories: string[], side: Side, offset: number, limit: number): Promise<SearchPage>
  AIStatus(): Promise<AIStatus>
  /** key '' keeps the saved key for the same provider (Groq without one = the built-in key);
   *  model is one of status.models[provider] ('' = the default). */
  SetAI(provider: AIProvider, key: string, model: string): Promise<AIStatus>
  /** Back to Groq with the built-in key. */
  ResetAI(): Promise<AIStatus>
  /** The advisor: works out what the player needs, searches Modrinth for each need (for the instance's version
   *  and loader, without what it already has) and explains its picks. types = what the page offers;
   *  history = the conversation so far; instanceId = the instance being added to ('' = none). */
  AskAI(message: string, types: ProjectType[], history: AITurn[], instanceId: string): Promise<AIAnswer>
  ListSearchGameVersions(): Promise<SearchGameVersion[]>
  /** What adding the project would install (version that fits, required dependencies), or a rejection
   *  (no build for the instance's version/loader, incompatible with an installed mod) as the error message. */
  PlanContent(instanceId: string, projectId: string, projectType: ProjectType): Promise<ContentPlan>
  /** Plans again and downloads; progress arrives on 'content:progress'. A modpack pours its
   *  build for the instance's version/loader into it (files already there are kept). */
  /** world: the saves/ folder a datapack goes into (a server has one world, pass ''). */
  AddContent(instanceId: string, projectId: string, projectType: ProjectType, versionId: string, world: string): Promise<ContentEntry[]>
  /** Releases of the project that run on the instance (its Minecraft version and loader), newest first. */
  ListProjectVersions(instanceId: string, projectId: string, projectType: ProjectType): Promise<VersionChoice[]>
  /** After a conflict: other releases that fit, and when there are none, similar projects that can be added now. */
  GetAlternatives(instanceId: string, projectId: string, projectType: ProjectType): Promise<Alternatives>
  /** Asks where to save, then writes the server's join file: a few KB that give a friend the same version,
   *  loader, mods and server entry. path '' = cancelled. A Vanilla server has nothing to share (rejects). */
  ExportServerJoinFile(id: string): Promise<JoinExport>
  /** File chooser for a .udeos file; '' when cancelled. */
  PickJoinFile(): Promise<string>
  /** Which server a join file is for, without installing anything (rejects when it is not a join file). */
  ReadJoinFile(path: string): Promise<JoinInfo>
  /** New instance from a join file; name '' = the server's name. Progress on 'content:progress'. */
  CreateInstanceFromFile(path: string, name: string, icon: string): Promise<Instance>
  /** Modrinth category names for one content type, for the search filter chips. */
  ListCategories(projectType: ProjectType): Promise<SearchCategory[]>
  /** New instance from a modpack: its build for gameVersion/loader ('' = newest), the loader it
   *  declares, every file and its overrides. name '' = the pack's name. Progress on 'content:progress'. */
  CreateInstanceFromModpack(projectId: string, name: string, icon: string, gameVersion: string, loader: string): Promise<Instance>
  /** Modrinth project ids already installed in the instance. */
  ListInstalledProjects(instanceId: string): Promise<string[]>
  /** What was installed from Modrinth (title, version, icon, description per file); hand-added files are not listed. */
  ListContent(instanceId: string): Promise<ContentEntry[]>
  /** The whole project (full description, aggregated versions/loaders) for the Details page. */
  GetProjectDetail(projectId: string): Promise<ProjectDetail>
  /** The active profile's servers (servers are instances with `server` set, never in ListInstances). */
  ListServers(): Promise<Server[]>
  /** EULA accepted by the caller; iconPNG = 64×64 PNG, base64 (utils/serverIcon). Nothing downloads until Start. */
  CreateServerFromModpack(projectId: string, name: string, icon: string, iconPNG: string, gameVersion: string, loader: string): Promise<Server>
  CreateServer(name: string, version: string, loader: Loader, loaderVersion: string, icon: string, iconPNG: string): Promise<Server>
  SetServerIcon(id: string, iconPNG: string): Promise<void>
  /** Resolves once the process runs (after any download); state on 'server:state', console on 'server:log'. */
  StartServer(id: string): Promise<void>
  StopServer(id: string): Promise<void>
  ServerCommand(id: string, line: string): Promise<void>
  ServerLog(id: string): Promise<string[]>
  /** server.properties plus 'login' (ServerLogin), which is not a file key: it maps to online-mode and udeosLogin. */
  ServerProperties(id: string): Promise<Record<string, string>>
  SetServerProperties(id: string, props: Record<string, string>): Promise<void>
  GetServerPlayers(id: string): Promise<ServerPlayers>
  SetServerPlayer(id: string, list: PlayerList, name: string, add: boolean): Promise<ServerPlayers>
  SetServerPublic(id: string, on: boolean): Promise<void>
  /** mode relay|router; name '' = default; relay '' = bore.pub. An open server reconnects with them. */
  SetServerInternet(id: string, mode: 'relay' | 'router', name: string, relay: string, secret: string): Promise<void>
  ListBackups(id: string): Promise<FileEntry[]>
  BackupServer(id: string): Promise<FileEntry>
  /** The current world is backed up first. */
  RestoreBackup(id: string, name: string): Promise<void>
  RemoveBackup(id: string, name: string): Promise<void>
  /** Saves and stops every server, then closes the launcher (the answer to 'app:close'). */
  QuitLauncher(): Promise<void>
  /** The answer to 'app:save'. */
  PageSaved(): Promise<void>
  /** The skin library (shared by every profile) and what each profile wears. */
  ListSkins(): Promise<SkinLibrary>
  /** id '' adds a skin; png is a 64×64 PNG as base64. */
  SaveSkin(id: string, name: string, model: SkinModel, png: string): Promise<Skin>
  /** Profiles wearing it go back to Minecraft's default. */
  DeleteSkin(id: string): Promise<void>
  /** The active profile wears it in all its instances from the next Play; '' = Minecraft's default. */
  EquipSkin(id: string): Promise<void>
  /** A dropped .png, checked and converted to 64×64 (old 64×32 skins are upgraded); not saved yet. */
  ReadSkinFile(path: string): Promise<SkinFile>
  /** File chooser, then ReadSkinFile; png '' when cancelled. */
  PickSkinFile(): Promise<SkinFile>
  /** Public skins from laby.net by tag ('' = all), trending or most worn; offset 0, then the page's `next`. */
  SearchSkins(text: string, trending: boolean, offset: number): Promise<GalleryPage>
  /** Downloads one of them, checked like ReadSkinFile; nothing is saved yet. */
  DownloadSkin(hash: string, name: string, model: SkinModel): Promise<SkinFile>
  /** The active profile's texture packs being made, the last changed first. */
  ListTexturePacks(): Promise<TexturePack[]>
  /** path: an existing pack to go on editing, '' for an empty one. */
  CreateTexturePack(name: string, description: string, version: string, scale: number, path: string): Promise<TexturePack>
  /** File chooser for a .zip; '' when cancelled. */
  PickTexturePack(): Promise<string>
  /** What a pack holds, for the form; nothing is saved. */
  ReadTexturePack(path: string): Promise<PackImport>
  SetTexturePack(id: string, name: string, description: string, scale: number): Promise<TexturePack>
  /** Its versions go too; the instance it was tested in stays. */
  DeleteTexturePack(id: string): Promise<void>
  /** Every texture the pack can change. The first pack of a Minecraft version downloads the game's jar
   *  ('install:progress'; CancelDownload('texpack:<id>') stops it). */
  OpenTexturePack(id: string): Promise<PackTexture[]>
  /** As the pack has it, or (vanilla) the game's own. */
  GetTexture(id: string, path: string, vanilla: boolean): Promise<TextureFile>
  SaveTexture(id: string, path: string, png: string, layers: string): Promise<void>
  /** Takes the texture out of the pack: the game's own shows again. */
  ResetTexture(id: string, path: string): Promise<void>
  /** The blocks and items the texture appears on, the closest first. */
  TextureModels(id: string, path: string): Promise<PackModel[]>
  ListPackVersions(id: string): Promise<PackVersion[]>
  SavePackVersion(id: string, label: string): Promise<void>
  /** The current state is saved as a version first. */
  RestorePackVersion(id: string, version: number): Promise<void>
  /** Writes the .zip into Downloads and returns its path. */
  ExportTexturePack(id: string): Promise<string>
  OpenDownloads(): Promise<void>
  /** A picture to lay on a texture; url '' when cancelled. */
  PickImage(): Promise<{ name: string; url: string }>
  ReadImage(path: string): Promise<{ name: string; url: string }>
  /** Puts the pack into its test instance (made the first time); returns the instance's id for LaunchInstance. */
  TestTexturePack(id: string): Promise<string>
  /** Sends the pack as it is now to the test instance; a running game reloads. */
  UpdateTexturePack(id: string): Promise<PackUpdate>
  /** The active profile's 3D models, the last changed first, without their layers. */
  ListModels(): Promise<MadeModel[]>
  GetModel(id: string): Promise<MadeModel>
  CreateModel(name: string, work: ModelWork): Promise<MadeModel>
  SaveModel(id: string, work: ModelWork): Promise<void>
  RenameModel(id: string, name: string): Promise<void>
  DeleteModel(id: string): Promise<void>
  /** Writes Minecraft's own files as a .zip into Downloads and returns its path. */
  ExportModel(id: string): Promise<string>
  /** File chooser for a .json; '' when cancelled. */
  PickModelFile(): Promise<string>
  ReadModelFile(path: string): Promise<ModelFile>
  /** What the game has to start from. The first call downloads its jar (CancelDownload('models') stops it). */
  GameModels(): Promise<string[]>
  GameModel(name: string): Promise<PackModel>
  GameTextures(): Promise<PackTexture[]>
  /** The active profile's mods being made, the last changed first. */
  ListModProjects(): Promise<ModCard[]>
  CreateMod(name: string, modId: string): Promise<Mod>
  /** Folder chooser; '' when cancelled. */
  PickModFolder(): Promise<string>
  /** Copies a project made in Udeos; it is not trusted yet. */
  ImportMod(path: string): Promise<Mod>
  TrustMod(id: string): Promise<void>
  SetModInfo(id: string, info: ModInfo): Promise<void>
  DeleteMod(id: string): Promise<void>
  OpenModFolder(id: string): Promise<void>
  OpenMod(id: string): Promise<ModProject>
  AddModElement(mod: string, kind: ModElementKind, id: string, name: string): Promise<ModElement>
  SaveModElement(mod: string, e: ModElement): Promise<void>
  /** Rejects when the creator wrote code in its class. */
  DeleteModElement(mod: string, id: string): Promise<void>
  ListEditors(): Promise<EditorList>
  /** Chooses one of the editors that were found. */
  SetEditor(path: string): Promise<void>
  /** Chooses any program; '' when cancelled. */
  PickEditor(): Promise<string>
  /** Opens the project in the chosen editor; file '' for no file of it. */
  OpenModCode(id: string, file: string, line: number): Promise<void>
  /** Puts the method for an event into the creator's class, unless it is there. */
  WriteModEvent(mod: string, element: string, on: string): Promise<ModSpot>
  /** A file of the launcher's that was changed by hand stays so, or is written anew. */
  KeepModFile(mod: string, file: string): Promise<void>
  RestoreModFile(mod: string, file: string): Promise<void>
  /** An item's own picture, or the mod's with 'mod-icon'; png '' when there is none. */
  GetModPicture(mod: string, id: string): Promise<TextureFile>
  SaveModPicture(mod: string, id: string, png: string, layers: string): Promise<void>
  /** A model as the mod will use it: the library's, or the copy the project keeps. */
  ModModel(mod: string, id: string): Promise<MadeModel>
  /** locales: the game's own (es_mx…); names come in the first, and the rest and English are to find things by. */
  GameItems(locales: string[]): Promise<GameItem[]>
  /** The game's mobs and effects. */
  GameNames(locales: string[]): Promise<GameNames>
  /** The active profile's GUIs, the last changed first, without their layers. */
  ListGuis(): Promise<MadeGui[]>
  GetGui(id: string): Promise<MadeGui>
  CreateGui(name: string, work: GuiWork): Promise<MadeGui>
  SaveGui(id: string, work: GuiWork): Promise<void>
  RenameGui(id: string, name: string): Promise<void>
  DeleteGui(id: string): Promise<void>
  /** A GUI as the mod will use it: the library's, or the copy the project keeps. */
  ModGui(mod: string, id: string): Promise<MadeGui>
  /** Builds and puts it in its test instance, for LaunchInstance; 'mod:progress', CancelDownload('mod:<id>'). */
  TestMod(id: string): Promise<ModBuild>
  /** Builds and puts the jar into Downloads. */
  ExportMod(id: string): Promise<ModBuild>
  /** Stops a download: 'launch:<instance id>' (Play installing the game), 'content' (the running Addons install).
   *  The call it belongs to rejects with "context canceled" (see isCanceled). */
  CancelDownload(key: string): Promise<void>
}

type Events = {
  'install:progress': Progress
  'content:progress': Progress
  'game:state': GameEvent
  'mod:progress': ModProgress
  'server:log': { id: string; line: string }
  'server:state': { id: string }
  'server:progress': StartProgress
  /** The window was closed while servers run: confirm, then QuitLauncher. */
  'app:close': { running: number }
  /** The launcher closes: save what is still waiting, then PageSaved. It waits two seconds at most. */
  'app:save': null
}

declare global {
  interface Window {
    go?: { main: { App: Backend } }
    runtime?: {
      EventsOn(name: string, cb: (...data: unknown[]) => void): () => void
      EventsOff(name: string): void
      BrowserOpenURL(url: string): void
      ClipboardSetText(text: string): Promise<boolean>
      OnFileDrop(cb: () => void, useDropTarget?: boolean): void
      WindowMinimise(): void
      WindowToggleMaximise(): void
      WindowIsMaximised(): Promise<boolean>
      Quit(): void
    }
  }
}

export const inWails = typeof window !== 'undefined' && !!window.go

// The promise is cached, not the result: calls made while the import is
// still loading must share one mock, or its state splits in two.
let mock: Promise<{ backend: Backend; on: <K extends keyof Events>(n: K, cb: (d: Events[K]) => void) => () => void }> | null = null
function getMock() {
  if (!mock) mock = import('./mock').then((m) => m.createMock())
  return mock
}

export const api: Backend = new Proxy({} as Backend, {
  get(_t, method: string) {
    return async (...args: unknown[]) => {
      if (inWails) {
        const fn = (window.go!.main.App as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[method]
        return fn(...args)
      }
      const m = await getMock()
      return (m.backend as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[method](...args)
    }
  },
})

/** The window's own buttons (components/organisms/TitleBar). close goes through the backend's
 *  OnBeforeClose like the system's ×, so running servers still ask first. No-ops in a browser. */
export const appWindow = {
  minimise: () => window.runtime?.WindowMinimise(),
  toggleMaximise: () => window.runtime?.WindowToggleMaximise(),
  isMaximised: async () => (inWails && window.runtime ? window.runtime.WindowIsMaximised() : false),
  close: () => window.runtime?.Quit(),
}

/** A texture's picture for an <img>: as the pack has it now, or as a saved version had it. `stamp` changes when the picture does, and only then: every new address is another picture in memory. */
export const textureURL = (pack: string, path: string, stamp: string | number = 0, version = 0) =>
  inWails ? `/media/texpack/${pack}/${version}/${path.split('/').map(encodeURIComponent).join('/')}?v=${encodeURIComponent(stamp)}` : mockTextureURL(path)
/** One of the game's own textures (Models). */
export const gameTextureURL = (path: string) => (inWails ? `/media/gametex/${path.split('/').map(encodeURIComponent).join('/')}` : mockTextureURL(path))
/** The browser mock has the launcher's own icons only. */
const mockTextureURL = (path: string) => ICONS[path.split('/').pop()!.replace('.png', '')] ?? ''

/** Open a link in the system browser (a plain <a> would navigate the webview itself away). */
export function openExternal(url: string) {
  if (inWails && window.runtime) window.runtime.BrowserOpenURL(url)
  else window.open(url, '_blank', 'noopener')
}

/** Copy to the system clipboard (the webview's navigator.clipboard is not always allowed). */
export function copyText(text: string) {
  if (inWails && window.runtime) window.runtime.ClipboardSetText(text)
  else navigator.clipboard?.writeText(text)
}

/** Subscribe to a backend event; returns the unsubscribe function. */
/** Files dropped on an element marked `--wails-drop-target: drop` (the
 *  property inherits, so its children count too). Wails reports every native
 *  drop with its real paths and where it landed; a drop anywhere else is
 *  ignored. Browsers (the mock) give no paths, so nothing arrives there. */
export function onFileDrop(cb: (paths: string[]) => void): () => void {
  if (!inWails || !window.runtime) return () => {}
  // Windows (WebView2) has no native drop hook: the runtime only forwards the
  // dropped files' paths to Go once OnFileDrop has installed its window
  // listeners. Linux/macOS emit the event natively. Idempotent, so call it every time.
  window.runtime.OnFileDrop(() => {}, false)
  return window.runtime.EventsOn('wails:file-drop', (...args: unknown[]) => {
    const [x, y, paths] = args as [number, number, string[]]
    const el = document.elementFromPoint(x, y)
    if (paths?.length && el && getComputedStyle(el).getPropertyValue('--wails-drop-target').trim() === 'drop') cb(paths)
  })
}

export function on<K extends keyof Events>(name: K, cb: (data: Events[K]) => void): () => void {
  if (inWails && window.runtime) {
    const off = window.runtime.EventsOn(name, (d) => cb(d as Events[K]))
    return typeof off === 'function' ? off : () => window.runtime?.EventsOff(name)
  }
  let off = () => {}
  let cancelled = false
  getMock().then((m) => { if (!cancelled) off = m.on(name, cb) })
  return () => { cancelled = true; off() }
}
