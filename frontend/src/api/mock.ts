// Browser-only stand-in for the Go backend (never loaded inside Wails).
import type { AIAnswer, AIIntent, AIProvider, AIStatus, ContentEntry, ContentPlan, ContentPlanItem, ContentType, FileEntry, GameEvent, Instance, LaunchSettings, Loader, PlayerList, Profile, ProjectDetail, ProjectType, ProjectVersion, Progress, SearchGameVersion, SearchResult, Server, Side, StartProgress, Skin, SkinModel, SortBy, World } from './types'
import type { EditorList, ModCode, GameItem, GuiWork, MadeGui, MadeModel, Mod, ModBuild, ModElement, ModElementKind, ModInfo, ModProblem, ModelWork, PackModel, PackVersion, TextureFile, TexturePack, AIGroup, AITurn, Alternatives, JoinExport, JoinInfo, VersionChoice } from './types'
import { SkinTexture, boxes, faces } from '../utils/skin'
import { DEFAULT_SKINS, ICONS } from '../assets'
import { loadImg, readPicture, toPNG } from '../utils/picture'
import { blank } from '../utils/pixels'
import { DEFAULT_COLORS } from '../utils/theme'

export function createMock() {
  const listeners: Record<string, Set<(d: unknown) => void>> = {}
  const emit = (name: string, data: unknown) => listeners[name]?.forEach((cb) => cb(data))
  const gameTimers: Record<string, ReturnType<typeof setTimeout>> = {}
  const on = (name: string, cb: (d: never) => void) => {
    ;(listeners[name] ??= new Set()).add(cb as (d: unknown) => void)
    return () => listeners[name].delete(cb as (d: unknown) => void)
  }

  let profile: Profile | null = null
  const stored = localStorage.getItem('mock:profile')
  if (stored) profile = JSON.parse(stored)
  const instances: Instance[] = [
    { id: 'i1', name: 'Skyline Adventures', version: '1.21.1', loader: 'Vanilla', loaderLabel: 'Vanilla', icon: 'grass_block_side', createdAt: new Date().toISOString(), lastPlayed: new Date(Date.now() - 2 * 864e5).toISOString(), playTimeSec: 61200, launch: {}, counts: { mods: 0, resourcePacks: 1, worlds: 2, screenshots: 3 }, installed: true, running: false },
    { id: 'i2', name: 'New World', version: '1.21.1', loader: 'Vanilla', loaderLabel: 'Vanilla', icon: 'oak_planks', createdAt: new Date().toISOString(), playTimeSec: 0, launch: {}, counts: { mods: 0, resourcePacks: 0, worlds: 0, screenshots: 0 }, installed: false, running: false },
    { id: 'i3', name: 'Modded Fun', version: '1.20.1', loader: 'Forge', loaderVersion: '1.20.1-47.4.10', loaderLabel: 'Forge 47.4.10', icon: 'diamond_pickaxe', createdAt: new Date().toISOString(), playTimeSec: 0, launch: {}, counts: { mods: 2, resourcePacks: 0, worlds: 0, screenshots: 0 }, installed: false, running: false },
    { id: 'i4', name: 'Fabric Fun', version: '1.20.1', loader: 'Fabric', loaderVersion: '0.16.9', loaderLabel: 'Fabric 0.16.9', icon: 'diamond', createdAt: new Date().toISOString(), playTimeSec: 0, launch: {}, counts: { mods: 0, resourcePacks: 0, worlds: 0, screenshots: 0 }, installed: false, running: false },
  ]
  const defaultAddressName = (name: string) => 'udeoslauncher.' + (name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'server')
  // Servers are instances with `server` set, like in the backend; the extra Server fields live on the same object.
  const newServer = (id: string, name: string, version: string, loader: Loader, loaderVersion: string, icon: string, port: number): Server => ({
    id, name, version, loader, loaderVersion: loaderVersion || undefined, loaderLabel: loader === 'Vanilla' ? 'Vanilla' : `${loader} ${loaderVersion.replace(`${version}-`, '')}`, icon,
    createdAt: new Date().toISOString(), playTimeSec: 0, launch: {}, counts: { mods: 0, resourcePacks: 0, worlds: 0, screenshots: 0 }, installed: true, running: false,
    server: true, public: false, internet: {}, addressName: defaultAddressName(name), udeosLogin: false,
    state: { starting: false, running: false, ready: false, stopping: false, players: [] }, port, maxPlayers: 20, lanAddress: `192.168.1.20:${port}`,
  })
  instances.push(newServer('s1', 'Friends SMP', '1.21.1', 'Vanilla', '', 'grass_block_side', 25565), newServer('s2', 'Modded Realm', '1.20.1', 'Fabric', '0.16.9', 'diamond', 25566))
  const serverOf = (id: string) => { const s = instances.find((x) => x.id === id && x.server) as Server | undefined; if (!s) throw new Error('instance not found'); return s }
  // New servers let any launcher in; s1 opted into Udeos-only logins (skins show).
  const serverProps: Record<string, Record<string, string>> = { s1: { motd: 'Friends SMP', 'server-port': '25565', 'online-mode': 'true', login: 'udeos' }, s2: { motd: 'Modded Realm', 'server-port': '25566', 'online-mode': 'false', login: 'offline' } }
  instances[instances.length - 2].udeosLogin = true
  // s1 was open before: its address shows while it is stopped.
  Object.assign(instances[instances.length - 2], { public: true, internet: { relayPort: 41234, address: 'udeoslauncher.friends-smp.159-223-171-199.nip.io:41234' } })
  const serverLogs: Record<string, string[]> = {}
  const playerLists: Record<string, Record<PlayerList, string[]>> = {}
  const listsOf = (id: string) => (playerLists[id] ??= { whitelist: [], ops: [], banned: [] })
  const backups: Record<string, FileEntry[]> = { s1: [{ name: 'world-2026-09-20_18-30-00.zip', sizeBytes: 48_000_000, modTime: new Date(Date.now() - 5 * 864e5).toISOString(), isDir: false }] }
  const logLine = (id: string, line: string) => { (serverLogs[id] ??= []).push(line); emit('server:log', { id, line }) }
  const stamp = () => `[${new Date().toTimeString().slice(0, 8)}] [Server thread/INFO]:`
  const serverState = (id: string) => emit('server:state', { id })
  // Like the backend: through the relay (bore.pub, a remembered port) or the router (UPnP, the server's own port).
  const openPublic = (s: Server) => {
    const router = s.internet?.mode === 'router'
    const port = router ? s.port : (s.internet!.relayPort ??= 41000 + Math.floor(Math.random() * 20000))
    const ip = router ? '203.0.113.7' : '159.223.171.199'
    s.state.publicAddress = `${s.addressName}.${ip.replace(/\./g, '-')}.nip.io${port === 25565 ? '' : `:${port}`}`
    s.state.publicRaw = router ? `${ip}:${port}` : `${s.internet?.relay || 'bore.pub'}:${port}`
    s.state.publicError = undefined
    s.internet!.address = s.state.publicAddress
    logLine(s.id, `[Udeos] Open to the internet at ${s.state.publicAddress} (also ${s.state.publicRaw})`)
  }
  const loaderOptions: Record<string, Array<[string, string]>> = {
    Fabric: [['24w33a', '0.16.9'], ['1.21.1', '0.16.9'], ['1.20.4', '0.16.9'], ['1.19.2', '0.16.9']],
    Forge: [['1.21.1', '1.21.1-52.1.0'], ['1.20.4', '1.20.4-49.2.0'], ['1.19.2', '1.19.2-43.5.0'], ['1.12.2', '1.12.2-14.23.5.2859']],
    NeoForge: [['1.21.1', '21.1.172'], ['1.20.4', '20.4.251']],
    Quilt: [['1.21.1', '0.29.1'], ['1.20.4', '0.29.1'], ['1.20.1', '0.29.1']],
  }
  const mods: Record<string, FileEntry[]> = { i3: [
    { name: 'jei-1.20.1-forge-15.3.0.4.jar', sizeBytes: 1_200_000, modTime: new Date().toISOString(), isDir: false },
    { name: 'journeymap-1.20.1-5.9.18-forge.jar', sizeBytes: 4_800_000, modTime: new Date().toISOString(), isDir: false },
    ...Array.from({ length: 14 }, (_, i) => ({ name: `filler-mod-${i + 1}.jar`, sizeBytes: 300_000 * (i + 1), modTime: new Date().toISOString(), isDir: false })),
  ] }
  const shaders: Record<string, FileEntry[]> = {}
  const fileOf = (path: string): FileEntry => ({ name: path.split('/').pop()!, sizeBytes: 1000, modTime: new Date().toISOString(), isDir: false })
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const worlds: Record<string, World[]> = {
    i1: [
      { folder: 'Skyline City', name: 'Skyline City', lastPlayed: new Date(Date.now() - 2 * 864e5).toISOString(), sizeBytes: 52_000_000 },
      { folder: 'Nether Base', name: 'Nether Base', lastPlayed: new Date(Date.now() - 7 * 864e5).toISOString(), sizeBytes: 8_400_000 },
    ],
  }
  // Datapacks per world (a server has one world: key with '').
  const datapacks: Record<string, FileEntry[]> = {}
  const dpKey = (id: string, world: string) => `${id}|${instances.find((x) => x.id === id)?.server ? '' : world}`
  const syncCounts = (id: string) => { const i = instances.find((x) => x.id === id); if (i) i.counts.worlds = (worlds[id] ?? []).length }

  const gameVersions: SearchGameVersion[] = [
    { version: '24w33a', type: 'snapshot' }, { version: '1.21.1', type: 'release' }, { version: '1.20.4', type: 'release' },
    { version: '1.19.2', type: 'release' }, { version: '1.12.2', type: 'release' },
  ]
  const searchResults: Record<ProjectType, SearchResult[]> = {
    mod: [
      { id: 'sodium', slug: 'sodium', title: 'Sodium', author: 'CaffeineMC', description: 'A modern rendering engine that boosts FPS.', iconUrl: '', downloads: 42_000_000, projectType: 'mod', loaders: ['fabric', 'quilt'] },
      { id: 'iris', slug: 'iris', title: 'Iris Shaders', author: 'IrisShaders', description: 'Shader support for Fabric; needs Sodium and Fabric API.', iconUrl: '', downloads: 20_000_000, projectType: 'mod', loaders: ['fabric', 'quilt'] },
      { id: 'jei', slug: 'jei', title: 'Just Enough Items', author: 'mezz', description: 'View items and recipes.', iconUrl: '', downloads: 30_000_000, projectType: 'mod', loaders: ['forge', 'fabric'] },
      { id: 'create', slug: 'create', title: 'Create', author: 'simibubi', description: 'Building tools and aesthetic technology.', iconUrl: '', downloads: 18_000_000, projectType: 'mod', loaders: ['forge', 'neoforge'] },
      { id: 'optifine', slug: 'optifine', title: 'OptiFine (mock)', author: 'sp614x', description: 'Incompatible with Sodium, for testing the refusal.', iconUrl: '', downloads: 1_000, projectType: 'mod', loaders: ['fabric', 'forge'] },
    ],
    resourcepack: [
      { id: 'faithful', slug: 'faithful-32x', title: 'Faithful 32x', author: 'Vattic', description: 'Higher-resolution vanilla-style textures.', iconUrl: '', downloads: 9_000_000, projectType: 'resourcepack', loaders: [] },
      { id: 'dandelion', slug: 'dandelion', title: 'Dandelion X', author: 'AjTheKing', description: 'Clean modern texture pack.', iconUrl: '', downloads: 2_000_000, projectType: 'resourcepack', loaders: [] },
    ],
    shader: [
      { id: 'bsl', slug: 'bsl-shaders', title: 'BSL Shaders', author: 'capttatsu', description: 'Balanced shaders with realistic lighting.', iconUrl: '', downloads: 6_000_000, projectType: 'shader', loaders: [] },
      { id: 'complementary', slug: 'complementary-reimagined', title: 'Complementary Reimagined', author: 'EminGT', description: 'Vanilla-friendly shader pack.', iconUrl: '', downloads: 5_500_000, projectType: 'shader', loaders: [] },
    ],
    datapack: [
      { id: 'terralith', slug: 'terralith', title: 'Terralith', author: 'Stardust Labs', description: 'Overhauls world generation with new biomes and landscapes.', iconUrl: '', downloads: 9_000_000, projectType: 'datapack', loaders: [], gameVersions: ['1.19.2', '1.20.1', '1.21.1'] },
      { id: 'veinminer', slug: 'veinminer', title: 'VeinMiner', author: 'Nerdy', description: 'Break a whole vein of ore at once.', iconUrl: '', downloads: 1_200_000, projectType: 'datapack', loaders: [], gameVersions: ['1.20.1', '1.21.1'] },
    ],
    modpack: [
      { id: 'allthemods', slug: 'all-the-mods-10', title: 'All the Mods 10', author: 'ATMTeam', description: 'A kitchen-sink modpack for 1.20.1.', iconUrl: '', downloads: 4_000_000, projectType: 'modpack', loaders: ['forge'] },
      { id: 'vaultsurvival', slug: 'vault-survival', title: 'Vault Hunters', author: 'Team Vault Hunters', description: 'Roguelike vault dungeons.', iconUrl: '', downloads: 3_000_000, projectType: 'modpack', loaders: ['forge'] },
    ],
  }
  // Dev-fixture-only: which Minecraft versions each mock result "supports",
  // kept off SearchResult itself since the real API filters by version
  // server-side and the UI never displays this.
  const mockVersionsById: Record<string, string[]> = {
    sodium: ['1.21.1', '1.20.4', '1.20.1'], iris: ['1.21.1', '1.20.4', '1.20.1'], jei: ['1.20.4', '1.20.1', '1.19.2'], create: ['1.20.4', '1.20.1', '1.19.2', '1.12.2'], optifine: ['1.20.1'],
    faithful: ['1.21.1', '1.20.4', '1.19.2'], dandelion: ['1.20.4'],
    bsl: ['1.21.1', '1.20.4'], complementary: ['1.20.4', '1.19.2'],
    allthemods: ['1.20.1'], vaultsurvival: ['1.18.2'],
    terralith: ['1.21.1', '1.20.1', '1.19.2'], veinminer: ['1.21.1', '1.20.1'],
  }

  // Dev fixture for the add-to-instance flow: what each project "publishes" and
  // what it depends on. fabric-api is not searchable, only pulled in as a dependency.
  const titles: Record<string, string> = { allthemods: 'All the Mods 10', vaultsurvival: 'Vault Hunters', sodium: 'Sodium', iris: 'Iris Shaders', jei: 'Just Enough Items', create: 'Create', optifine: 'OptiFine (mock)', 'fabric-api': 'Fabric API', faithful: 'Faithful 32x', dandelion: 'Dandelion X', bsl: 'BSL Shaders', complementary: 'Complementary Reimagined' }
  const descriptions: Record<string, string> = {
    sodium: 'Sodium is a free and open-source rendering engine for Minecraft that dramatically improves frame rates while fixing many graphical issues. It has no downsides and is compatible with most existing mods.',
    iris: 'Iris brings modern shader support to the Fabric mod loader. Built to be compatible with existing OptiFine shader packs, Iris is blazingly fast and packed with features. Requires Sodium and Fabric API.',
    jei: 'Just Enough Items (JEI) is an item and recipe viewer built from the ground up for stability and performance. See what items can be crafted, and what recipes use an item, right from your inventory.',
    create: 'Create is a mod offering a variety of tools and blocks for building Create-ive contraptions, from small builds to entire factories all completely functional.',
    optifine: 'A mock entry used to exercise the incompatible-dependency path in the dev fixtures; not a real download.',
  }
  // Modrinth bodies mix Markdown and HTML; this one exercises both paths of utils/markdown.
  const bodies: Record<string, string> = {
    sodium: `**Latest News** - Sodium 0.9 is out, _with early support for Vulkan!_\n\n---\n\n## Installation\n\n<p><a href="https://fabricmc.net"><img src="https://cdn.modrinth.com/data/AANobbMI/images/d84313e6f57dc9e7896961dbd2dfc2689d482758_350.webp" width="160" /></a></p>\n<p>Runs on <a href="https://fabricmc.net">Fabric</a> and Quilt.<br>Needs Java 21.</p>\n\n- Faster chunk rendering\n- Fixes \`smooth lighting\` bugs\n\n<iframe src="https://youtube.com/embed/x"></iframe><script>alert(1)</script>`,
  }
  const deps: Record<string, ProjectVersion['dependencies']> = {
    iris: [{ projectId: 'sodium', versionId: '', type: 'required' }, { projectId: 'fabric-api', versionId: '', type: 'required' }],
    sodium: [{ projectId: 'optifine', versionId: '', type: 'incompatible' }],
    optifine: [{ projectId: 'sodium', versionId: '', type: 'incompatible' }],
    jei: [{ projectId: 'fabric-api', versionId: '', type: 'optional' }],
  }
  const loadersOf = (id: string) => {
    const all = [...searchResults.mod, ...searchResults.resourcepack, ...searchResults.shader, ...searchResults.modpack, ...searchResults.datapack]
    return all.find((r) => r.id === id)?.loaders ?? (id === 'fabric-api' ? ['fabric', 'quilt'] : [])
  }
  // Two releases per Minecraft version (newest first); Sodium's older one does not clash with OptiFine, so the conflict dialog has an alternative to offer.
  const versionsOf = (id: string): ProjectVersion[] => (mockVersionsById[id] ?? ['1.21.1', '1.20.4', '1.20.1', '1.19.2']).flatMap((mc) => [false, true].map((old) => ({
    id: old ? `${id}@${mc}~old` : `${id}@${mc}`, projectId: id, name: `${titles[id] ?? id} for ${mc}`, versionNumber: `${old ? '1.0' : '1.1'}+${mc}`, gameVersions: [mc], loaders: loadersOf(id), type: 'release' as const,
    datePublished: new Date(Date.now() - (old ? 40 : 3) * 864e5).toISOString(),
    files: [{ url: `https://cdn.mock/${id}-${mc}.jar`, filename: `${id}-${mc}${old ? '-old' : ''}${id === 'faithful' || id === 'dandelion' || id === 'terralith' || id === 'veinminer' || id === 'bsl' || id === 'complementary' ? '.zip' : '.jar'}`, sha1: '', sha512: '', size: 1_000_000, primary: true }],
    dependencies: old && id === 'sodium' ? [] : deps[id] ?? [],
  })))
  const contentTypeOf = (id: string): ContentType => searchResults.resourcepack.some((r) => r.id === id) ? 'resourcepack' : searchResults.shader.some((r) => r.id === id) ? 'shader' : searchResults.datapack.some((r) => r.id === id) ? 'datapack' : 'mod'
  const projectDetail = (id: string): ProjectDetail => {
    const all = [...searchResults.mod, ...searchResults.resourcepack, ...searchResults.shader, ...searchResults.modpack]
    const hit = all.find((r) => r.id === id)
    const type = hit?.projectType ?? contentTypeOf(id)
    const versions = versionsOf(id)
    const gameVersions = [...new Set(versions.flatMap((v) => v.gameVersions))]
    const loaders = [...new Set(versions.flatMap((v) => v.loaders))]
    return {
      id, slug: hit?.slug ?? id, title: titles[id] ?? hit?.title ?? id,
      description: hit?.description ?? '', body: bodies[id] ?? descriptions[id] ?? hit?.description ?? '', iconUrl: hit?.iconUrl ?? '',
      downloads: hit?.downloads ?? 0, projectType: type, gameVersions, loaders,
      categories: ['utility', 'optimization'], clientSide: 'required', serverSide: id === 'sodium' ? 'unsupported' : 'required',
      license: 'LGPL-3.0', sourceUrl: `https://github.com/mock/${id}`, issuesUrl: `https://github.com/mock/${id}/issues`, wikiUrl: '',
      gallery: id === 'sodium' ? [{ url: 'https://cdn.modrinth.com/data/AANobbMI/images/d84313e6f57dc9e7896961dbd2dfc2689d482758_350.webp', title: 'Underwater lighting', description: 'Smooth lighting under water.' }] : [],
    }
  }
  const installed: Record<string, ContentEntry[]> = { i3: [
    { projectId: 'jei', versionId: 'jei@1.20.1', title: 'Just Enough Items', versionNumber: '15.3.0.4', type: 'mod', file: 'jei-1.20.1-forge-15.3.0.4.jar', sha1: '', description: 'View items and recipes.', iconUrl: '' },
  ] }
  const planContent = (instanceId: string, projectId: string, projectType: ContentType, versionId = ''): ContentPlan => {
    const inst = instances.find((x) => x.id === instanceId)
    if (!inst) throw new Error('instance not found')
    const title = titles[projectId] ?? projectId
    let have = installed[instanceId] ?? []
    const current = have.find((e) => e.projectId === projectId)
    const plan: ContentPlan = { instance: instanceId, projectId, title, type: projectType, items: [], alreadyInstalled: !!current && (!versionId || current.versionId === versionId), warnings: [] }
    if (plan.alreadyInstalled) return plan
    if (current) { plan.replace = current.file; have = have.filter((e) => e.projectId !== projectId) }
    if (projectType === 'mod' && inst.loader === 'Vanilla') throw new Error('this instance has no mod loader: create a Fabric, Forge or NeoForge instance to use mods')
    const ldr = projectType === 'mod' ? inst.loader.toLowerCase() : ''
    const suffix = ldr ? ` with ${inst.loader}` : ''
    const pick = (id: string) => versionsOf(id).find((v) => v.gameVersions.includes(inst.version) && (!ldr || v.loaders.includes(ldr)))
    const root = versionId ? versionsOf(projectId).find((v) => v.id === versionId && v.gameVersions.includes(inst.version) && (!ldr || v.loaders.includes(ldr))) : pick(projectId)
    if (!root) throw new Error(`${title} has no build for Minecraft ${inst.version}${suffix}`)
    plan.items.push({ version: root, title, type: projectType, reason: '', requiredBy: '' })
    const queue = [...root.dependencies.map((d) => ({ d, by: projectId }))]
    while (queue.length) {
      const { d, by } = queue.shift()!
      if (d.type === 'incompatible' && have.some((e) => e.projectId === d.projectId)) throw new Error(`${titles[by] ?? by} is incompatible with ${titles[d.projectId] ?? d.projectId}, which is installed in this instance`)
      if (d.type === 'optional' && !have.some((e) => e.projectId === d.projectId)) plan.warnings.push(`${title} works with ${titles[d.projectId] ?? d.projectId} (optional, not installed)`)
      if (d.type !== 'required' || plan.items.some((i) => i.version.projectId === d.projectId) || have.some((e) => e.projectId === d.projectId)) continue
      const v = pick(d.projectId)
      if (!v) throw new Error(`${title} needs ${titles[d.projectId] ?? d.projectId}, which has no build for Minecraft ${inst.version}${suffix}`)
      plan.items.push({ version: v, title: titles[d.projectId] ?? d.projectId, type: contentTypeOf(d.projectId), reason: titles[by] ?? by, requiredBy: by })
      queue.push(...v.dependencies.map((x) => ({ d: x, by: d.projectId })))
    }
    for (const e of have) for (const x of e.incompatible ?? []) if (plan.items.some((i) => i.version.projectId === x)) throw new Error(`${titles[x] ?? x} is incompatible with ${e.title}, which is installed in this instance`)
    return plan
  }
  // Like the backend's CancelDownload: a key here makes the matching fake download stop with "context canceled".
  const canceled = new Set<string>()
  const aiModels: AIStatus['models'] = {
    groq: [{ id: 'openai/gpt-oss-20b', name: 'GPT-OSS 20B', free: true }, { id: 'openai/gpt-oss-120b', name: 'GPT-OSS 120B', free: true }],
    claude: [{ id: 'claude-opus-5', name: 'Claude Opus 5', free: false }, { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5', free: false }],
    openai: [{ id: 'gpt-6-luna', name: 'GPT-6 Luna', free: false }],
    gemini: [{ id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', free: true }, { id: 'gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro (preview)', free: false }],
    grok: [{ id: 'grok-4.20-0309-non-reasoning', name: 'Grok 4.20', free: false }],
  }
  let ai: AIStatus = { provider: 'groq', model: '', hasKey: false, builtIn: true, models: aiModels }
  const stopIf = (key: string) => { if (canceled.delete(key)) throw new Error('context canceled') }
  const applyContent = async (instanceId: string, plan: ContentPlan, world = ''): Promise<ContentEntry[]> => {
    const out: ContentEntry[] = []
    for (let i = 0; i < plan.items.length; i++) {
      const it: ContentPlanItem = plan.items[i]
      const f = it.version.files[0]
      emit('content:progress', { phase: 'content', done: i, total: plan.items.length, bytes: i * f.size, totalBytes: plan.items.length * f.size, current: f.filename } satisfies Progress)
      await sleep(500)
      stopIf('content')
      const entry: FileEntry = { name: f.filename, sizeBytes: f.size, modTime: new Date().toISOString(), isDir: false }
      if (it.type === 'mod') (mods[instanceId] ??= []).unshift(entry)
      else if (it.type === 'shader') (shaders[instanceId] ??= []).unshift(entry)
      else if (it.type === 'datapack') (datapacks[dpKey(instanceId, world)] ??= []).unshift(entry)
      out.push({ projectId: it.version.projectId, versionId: it.version.id, title: it.title, versionNumber: it.version.versionNumber, type: it.type, file: f.filename, sha1: '', incompatible: it.version.dependencies.filter((d) => d.type === 'incompatible').map((d) => d.projectId), requiredBy: it.requiredBy, description: descriptions[it.version.projectId] ?? '', iconUrl: '' })
    }
    emit('content:progress', { phase: 'content', done: plan.items.length, total: plan.items.length, bytes: 0, totalBytes: 0, current: '' } satisfies Progress)
    // A chosen release takes the old one's place (file and record).
    if (plan.replace) {
      mods[instanceId] = (mods[instanceId] ?? []).filter((f) => f.name !== plan.replace)
      shaders[instanceId] = (shaders[instanceId] ?? []).filter((f) => f.name !== plan.replace)
    }
    installed[instanceId] = (installed[instanceId] ?? []).filter((e) => !out.some((o) => o.projectId === e.projectId))
    installed[instanceId].push(...out)
    const inst = instances.find((x) => x.id === instanceId)
    if (inst) inst.counts.mods = (mods[instanceId] ?? []).length
    return out
  }

  const prefs: Record<string, Pick<Profile, 'language' | 'theme' | 'colors'>> = {}
  const adopt = (owner: string, from: string[]) => { for (const i of instances) if (!i.owner || from.includes(i.owner)) i.owner = owner }

  const backend = {
    async GetAppInfo() { return { version: '0.1.0-dev', os: 'browser', arch: 'mock', dataDir: '/mock', totalMemoryMB: 16384 } },
    async GetProfile() {
      return { exists: !!profile, profile: profile ?? { nickname: '', uuid: '', nicknames: [], language: 'en' as const, theme: 'dark' as const, colors: DEFAULT_COLORS, agreed: false, maxMemoryMB: 2048 } }
    },
    async SaveProfile(p: Profile) {
      const removed = (profile?.nicknames ?? []).filter((n) => !p.nicknames.includes(n))
      // Like the backend: each nickname keeps its language and theme; switching puts them back on.
      const mine = prefs[p.nickname]
      if (mine && profile && profile.nickname !== p.nickname) p = { ...p, ...mine }
      prefs[p.nickname] = { language: p.language, theme: p.theme, colors: p.colors }
      profile = { ...p, uuid: 'mock-uuid', nicknames: [p.nickname, ...p.nicknames.filter((n) => n !== p.nickname)] }
      localStorage.setItem('mock:profile', JSON.stringify(profile))
      adopt(p.nickname, removed)
      for (const s of skins) if (!s.owner || removed.includes(s.owner)) s.owner = p.nickname
      return profile
    },
    // Like the backend: each profile sees its own instances; unclaimed ones go to the active profile.
    async ListInstances() { if (!profile) return []; const me = profile.nickname; adopt(me, []); return instances.filter((i) => i.owner === me && !i.server).map((i) => ({ ...i })) },
    async ListServers() { if (!profile) return []; const me = profile.nickname; adopt(me, []); return instances.filter((i) => i.owner === me && i.server).map((i) => structuredClone(i as Server)) },
    async InstanceCounts() { const out: Record<string, number> = {}; for (const i of instances.filter((x) => !x.server)) out[i.owner ?? ''] = (out[i.owner ?? ''] ?? 0) + 1; return out },
    async GetInstance(id: string) { const i = instances.find((x) => x.id === id); if (!i) throw new Error('instance not found'); return { ...i } },
    async CreateInstance(name: string, version: string, loader: Loader, loaderVersion: string, icon: string) {
      const label = loader === 'Vanilla' ? 'Vanilla' : `${loader} ${loaderVersion.replace(`${version}-`, '')}`
      const inst: Instance = { id: 'i' + Date.now(), name, version, loader, loaderVersion: loaderVersion || undefined, loaderLabel: label, icon, createdAt: new Date().toISOString(), playTimeSec: 0, launch: {}, counts: { mods: 0, resourcePacks: 0, worlds: 0, screenshots: 0 }, installed: false, running: false }
      instances.push(inst); return inst
    },
    async DeleteInstance(id: string) {
      // Like the backend: a running server saves and stops first.
      const s = instances.find((x) => x.id === id && x.server && x.running)
      if (s) { await backend.StopServer(id); await sleep(1300) }
      const i = instances.findIndex((x) => x.id === id); if (i >= 0) instances.splice(i, 1)
    },
    async QuitLauncher() {},
    async PageSaved() {},
    async CheckUpdate() { return null },
    async InstallUpdate() {},
    async CancelDownload(key: string) { canceled.add(key) },
    async SetInstanceInfo(id: string, name: string, icon: string) {
      const i = instances.find((x) => x.id === id); if (!i) throw new Error('instance not found'); i.name = name; if (icon) i.icon = icon; return { ...i }
    },
    async SetInstanceLaunch(id: string, launch: LaunchSettings) {
      if (launch.maxMemoryMB && launch.maxMemoryMB < 512) throw new Error('memory must be at least 512 MB')
      const i = instances.find((x) => x.id === id); if (!i) throw new Error('instance not found'); i.launch = { ...launch }; return { ...i }
    },
    async PickJava() { await sleep(300); return '/usr/lib/jvm/java-21/bin/java' },
    async ListVersions() {
      return { latestRelease: '1.21.1', latestSnapshot: '24w33a', versions: [
        { id: '24w33a', type: 'snapshot' as const, releaseTime: '' }, { id: '1.21.1', type: 'release' as const, releaseTime: '' },
        { id: '1.20.4', type: 'release' as const, releaseTime: '' }, { id: '1.19.2', type: 'release' as const, releaseTime: '' }, { id: '1.12.2', type: 'release' as const, releaseTime: '' },
      ] }
    },
    async ListLoaderVersions(loader: Loader) {
      await sleep(400)
      return (loaderOptions[loader] ?? []).map(([minecraft, version]) => ({ minecraft, version, label: version.replace(`${minecraft}-`, '') }))
    },
    async InstallInstance(id: string) { await fakeInstall(instances.find((x) => x.id === id)?.loader) },
    async LaunchInstance(id: string) {
      const inst = instances.find((x) => x.id === id)!
      canceled.delete('launch:' + id)
      if (!inst.installed) { await fakeInstall(inst.loader, 'launch:' + id); inst.installed = true }
      emit('install:progress', { phase: 'done', done: 0, total: 0, bytes: 0, totalBytes: 0, current: '' } satisfies Progress)
      inst.running = true; inst.starting = true
      emit('game:state', { instanceId: id, running: true, ready: false, exitCode: 0, logPath: '/mock/log' } satisfies GameEvent)
      // Forge instances show the crash dialog (a mod problem before the window); the rest open after a few seconds.
      if (inst.loader === 'Forge') {
        gameTimers[id] = setTimeout(() => {
          inst.running = false; inst.starting = false
          emit('game:state', { instanceId: id, running: false, ready: false, exitCode: 1, logPath: '/mock/.minecraft/logs/udeos-launcher.log', reason: 'mods',
            detail: '[main/ERROR]: Missing or unsupported mandatory dependencies:\n\tMod ID: \'geckolib\', Requested by: \'mowziesmobs\', Expected range: \'[4.4.9,)\', Actual version: \'[MISSING]\'' } satisfies GameEvent)
        }, 3000)
        return
      }
      gameTimers[id] = setTimeout(() => {
        inst.starting = false
        emit('game:state', { instanceId: id, running: true, ready: true, exitCode: 0, logPath: '/mock/log' } satisfies GameEvent)
        gameTimers[id] = setTimeout(() => backend.StopGame(id), 60000)
      }, 4000)
    },
    async IsRunning(id: string) { return !!instances.find((x) => x.id === id)?.running },
    async StopGame(id: string) {
      const inst = instances.find((x) => x.id === id)
      if (!inst?.running) throw new Error('this instance is not running')
      clearTimeout(gameTimers[id])
      const ready = !inst.starting
      inst.running = false; inst.starting = false; inst.lastPlayed = new Date().toISOString()
      emit('game:state', { instanceId: id, running: false, ready, exitCode: 0, logPath: '/mock/log' } satisfies GameEvent)
    },
    async ListWorlds(id: string) { return (worlds[id] ?? []).map((w) => ({ ...w })) },
    async ExportWorld(_id: string, folder: string) { await sleep(600); return `/home/player/${folder}.zip` },
    async AddWorld(id: string, path: string) {
      if (!/\.zip$/i.test(path) && path.includes('.')) throw new Error('worlds must be .zip files or folders')
      const name = path.split('/').pop()!.replace(/\.zip$/i, '')
      const w: World = { folder: name, name, lastPlayed: new Date().toISOString(), sizeBytes: 12_000_000 }
      ;(worlds[id] ??= []).unshift(w); syncCounts(id); return w
    },
    async PickWorld(id: string) { await sleep(300); return backend.AddWorld(id, '/home/player/Picked World.zip') },
    async RemoveWorld(id: string, folder: string) { worlds[id] = (worlds[id] ?? []).filter((w) => w.folder !== folder); syncCounts(id) },
    async ListScreenshots(id: string) {
      return id === 'i1' ? [1, 2, 3].map((n) => ({ name: `2026-09-1${n}_12.00.0${n}.png`, sizeBytes: 900_000, modTime: new Date().toISOString(), isDir: false })) : []
    },
    async ExportScreenshot(_id: string, name: string) { await sleep(400); return `/home/player/${name}` },
    async ListResourcePacks(id: string) { return id === 'i1' ? [{ name: 'Faithful 32x.zip', sizeBytes: 45_000_000, modTime: new Date().toISOString(), isDir: false }] : [] },
    async ListDatapacks(id: string, world: string) { return (datapacks[dpKey(id, world)] ??= []).map((d) => ({ ...d })) },
    async AddDatapack(id: string, world: string, path: string) {
      const name = path.split('/').pop() ?? 'pack.zip'
      const d: FileEntry = { name, sizeBytes: 120_000, modTime: new Date().toISOString(), isDir: false }
      ;(datapacks[dpKey(id, world)] ??= []).unshift(d); return d
    },
    async PickDatapack(id: string, world: string) { await sleep(300); return backend.AddDatapack(id, world, '/home/player/terralith.zip') },
    async RemoveDatapack(id: string, world: string, name: string) { datapacks[dpKey(id, world)] = (datapacks[dpKey(id, world)] ?? []).filter((d) => d.name !== name) },
    async ListMods(id: string) { return (mods[id] ?? []).map((m) => ({ ...m })) },
    async AddOwnMod(id: string, path: string) { return backend.AddMod(id, path) },
    async AddMod(id: string, path: string) {
      if (!/\.jar$/i.test(path)) throw new Error('mods must be .jar files')
      const e = fileOf(path); (mods[id] ??= []).unshift(e); return e
    },
    async AddFabricAPI(id: string) {
      await sleep(600)
      if (!(mods[id] ?? []).some((m) => m.name.startsWith('fabric-api'))) (mods[id] ??= []).unshift(fileOf('fabric-api-0.160.0+26.3.jar'))
    },
    async PickMod(id: string) { await sleep(300); return backend.AddMod(id, '/home/player/sodium-fabric-0.5.8.jar') },
    async RemoveMod(id: string, name: string) { mods[id] = (mods[id] ?? []).filter((m) => m.name !== name); installed[id] = (installed[id] ?? []).filter((e) => e.file !== name) },
    async ListShaders(id: string) { return (shaders[id] ?? []).map((s) => ({ ...s })) },
    async AddShader(id: string, path: string) { const e = fileOf(path); (shaders[id] ??= []).unshift(e); return e },
    async PickShader(id: string) { await sleep(300); return backend.AddShader(id, '/home/player/BSL_v8.2.zip') },
    async RemoveShader(id: string, name: string) { shaders[id] = (shaders[id] ?? []).filter((s) => s.name !== name) },
    async AddResourcePack(_id: string, path: string) { return { name: path.split('/').pop()!, sizeBytes: 1000, modTime: new Date().toISOString(), isDir: false } },
    async PickResourcePack() { return { name: 'Picked Pack.zip', sizeBytes: 1000, modTime: new Date().toISOString(), isDir: false } },
    async RemoveResourcePack() {},
    async OpenInstanceFolder() {},
    async SearchContent(projectType: ProjectType, text: string, gameVersion: string, ldr: string, sortBy: SortBy, _categories: string[], _side: Side, offset: number, limit: number) {
      await sleep(200)
      const all = searchResults[projectType].filter((r) =>
        (!text || r.title.toLowerCase().includes(text.toLowerCase())) &&
        (!gameVersion || (mockVersionsById[r.id] ?? []).includes(gameVersion)) &&
        (!ldr || r.loaders.includes(ldr.toLowerCase())))
      if (sortBy === 'downloads') all.sort((a, b) => b.downloads - a.downloads)
      // Like the backend: the releases each project has builds for, oldest first.
      const withVersions = (r: SearchResult) => ({ ...r, gameVersions: [...(mockVersionsById[r.id] ?? ['1.21.1', '1.20.4', '1.20.1', '1.19.2'])].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) })
      return { results: all.slice(offset, offset + limit).map(withVersions), total: all.length, offset }
    },
    async ListSearchGameVersions() { return gameVersions.map((v) => ({ ...v })) },
    async AIStatus() { return { ...ai } },
    async SetAI(provider: AIProvider, key: string, model: string) {
      const hasKey = !!key.trim() || (provider === ai.provider && ai.hasKey)
      if (!hasKey && provider !== 'groq') throw new Error(`an API key is needed for ${provider}`)
      ai = { ...ai, provider, model, hasKey }
      return { ...ai }
    },
    async ResetAI() { ai = { ...ai, provider: 'groq', model: '', hasKey: false }; return { ...ai } },
    // A keyword stand-in for the advisor: enough to click through the page in a browser. It asks when the
    // request is vague, splits the results into two needs, leaves out what the instance has, and varies its words.
    async AskAI(message: string, types: ProjectType[], history: AITurn[], instanceId: string): Promise<AIAnswer> {
      await sleep(1100)
      const m = message.toLowerCase().trim()
      if (m.split(/\s+/).length < 2 || m.includes('cool')) {
        return { understood: '', question: 'Do you want to build, to fight or to explore? That changes what I would look for.', summary: '', groups: [], followUps: [] }
      }
      const inst = instances.find((x) => x.id === instanceId)
      const have = (installed[instanceId] ?? []).map((e) => e.projectId)
      const type = types.find((t) => m.includes(t === 'resourcepack' ? 'texture' : t)) ?? types[0]
      const page = await backend.SearchContent(type, '', inst?.version ?? '', inst && type === 'mod' ? inst.loader.toLowerCase() : '', 'downloads', [], '', 0, 8)
      const pool = page.results.filter((r) => !have.includes(r.id))
      const intent = (categories: string[]): AIIntent => ({ type, query: '', categories, gameVersion: inst?.version ?? '', loader: inst && type === 'mod' ? inst.loader.toLowerCase() : '', sort: 'downloads' })
      const groups: AIGroup[] = [
        { label: 'The essentials', intro: 'These do most of the work.', picks: pool.slice(0, 2), intent: intent(['optimization']) },
        { label: 'Nice extras', intro: 'Worth it once the basics run well.', picks: pool.slice(2, 4), intent: intent([]) },
      ].filter((g) => g.picks.length).map((g) => ({ ...g, total: page.total, picks: g.picks.map((result, i) => ({ result, reason: i === 0 ? `Covers the main thing you asked for and works with ${inst ? inst.name : 'any compatible instance'}.` : `A good partner for ${g.picks[0].title}: they do not overlap.` })) }))
      const openings = ['Think of it as two layers: a base and a few extras.', 'I went for a small set that work well together rather than a long list.', 'Short version: start with the essentials, add the extras only if you want more.']
      return {
        understood: `You want: ${message.trim().slice(0, 60)}`, question: '', followUps: ['Make it lighter', 'Add something for my friends', 'Now for textures'],
        summary: groups.length ? `${openings[history.length % openings.length]} ${inst ? `Everything here runs on ${inst.name} (${inst.version}) and nothing duplicates what it already has.` : 'Pick an instance when you press Add and I will only offer the ones these work on.'}` : '',
        groups,
      }
    },

    async PlanContent(instanceId: string, projectId: string, projectType: ProjectType) { await sleep(400); return planContent(instanceId, projectId, projectType as ContentType) },
    // A mock modpack "pours" one mod (JEI) into the instance.
    async AddContent(instanceId: string, projectId: string, projectType: ProjectType, versionId = '', world = '') {
      canceled.delete('content')
      const plan = planContent(instanceId, projectType === 'modpack' ? 'jei' : projectId, projectType === 'modpack' ? 'mod' : projectType, versionId)
      return plan.alreadyInstalled ? [] : applyContent(instanceId, plan, world)
    },
    // The releases that fit the instance, each marked when installed or when it clashes with something installed.
    async ListProjectVersions(instanceId: string, projectId: string, projectType: ProjectType): Promise<VersionChoice[]> {
      await sleep(250)
      const inst = instances.find((x) => x.id === instanceId)
      if (!inst) throw new Error('instance not found')
      const ldr = projectType === 'mod' ? inst.loader.toLowerCase() : ''
      const have = installed[instanceId] ?? []
      return versionsOf(projectId).filter((v) => v.gameVersions.includes(inst.version) && (!ldr || v.loaders.includes(ldr))).map((v) => ({
        id: v.id, number: v.versionNumber, name: v.name, type: v.type, datePublished: v.datePublished, gameVersions: v.gameVersions, loaders: v.loaders,
        installed: have.some((e) => e.versionId === v.id),
        conflictWith: have.find((e) => e.projectId !== projectId && (v.dependencies.some((d) => d.type === 'incompatible' && d.projectId === e.projectId) || (e.incompatible ?? []).includes(projectId)))?.title,
      }))
    },
    async GetAlternatives(instanceId: string, projectId: string, projectType: ProjectType): Promise<Alternatives> {
      await sleep(400)
      const fits = (await backend.ListProjectVersions(instanceId, projectId, projectType)).filter((v) => !v.installed && !v.conflictWith)
      if (fits.length) return { versions: fits.slice(0, 8), similar: [] }
      const have = (installed[instanceId] ?? []).map((e) => e.projectId)
      const similar: SearchResult[] = []
      for (const r of searchResults[projectType as 'mod'] ?? []) {
        if (r.id === projectId || have.includes(r.id)) continue
        try { const p = planContent(instanceId, r.id, projectType as ContentType); if (!p.alreadyInstalled && p.items.length) similar.push(r) } catch { /* does not fit */ }
        if (similar.length === 3) break
      }
      return { versions: [], similar }
    },
    async ExportServerJoinFile(id: string): Promise<JoinExport> {
      const s = serverOf(id)
      if (s.loader === 'Vanilla') throw new Error('a Vanilla server needs nothing installed: friends can join with plain Minecraft ' + s.version)
      await sleep(700)
      return { path: `/home/player/${s.name}.udeos`, info: { references: s.counts.mods || 3, embedded: 0, sizeBytes: 3_412, hasAddress: !!(s.state.publicAddress || s.internet?.address) } }
    },
    async PickJoinFile() { await sleep(300); return '/home/player/Friends SMP.udeos' },
    async ReadJoinFile(path: string): Promise<JoinInfo> {
      if (!/\.udeos$/i.test(path)) throw new Error('that is not a join file: it should end in .udeos')
      return { name: path.split('/').pop()!.replace(/\.udeos$/i, ''), address: 'udeoslauncher.friends-smp.159-223-171-199.nip.io:41234' }
    },
    async CreateInstanceFromFile(path: string, name: string, icon: string) {
      const info = await backend.ReadJoinFile(path)
      const mc = '1.20.1'
      const inst = await backend.CreateInstance(name || info.name, mc, 'Fabric', '0.16.9', icon)
      emit('content:progress', { phase: 'content', done: 1, total: 3, bytes: 0, totalBytes: 0, current: '' } satisfies Progress)
      await sleep(900)
      await applyContent(inst.id, planContent(inst.id, 'sodium', 'mod'))
      return { ...inst }
    },
    async ListCategories(projectType: ProjectType) {
      const all: Record<string, Record<string, string[]>> = {
        mod: { categories: ['adventure', 'cursed', 'decoration', 'economy', 'equipment', 'food', 'game-mechanics', 'library', 'magic', 'management', 'minigame', 'mobs', 'optimization', 'social', 'storage', 'technology', 'transportation', 'utility', 'worldgen'] },
        resourcepack: {
          categories: ['combat', 'cursed', 'decoration', 'modded', 'realistic', 'simplistic', 'themed', 'tweaks', 'utility', 'vanilla-like'],
          features: ['audio', 'blocks', 'core-shaders', 'entities', 'environment', 'equipment', 'fonts', 'gui', 'items', 'locale', 'models'],
          resolutions: ['8x-', '16x', '32x', '48x', '64x', '128x', '256x', '512x+'],
        },
        shader: {
          categories: ['cartoon', 'cursed', 'fantasy', 'realistic', 'semi-realistic', 'vanilla-like'],
          features: ['atmosphere', 'bloom', 'colored-lighting', 'foliage', 'path-tracing', 'pbr', 'reflections', 'shadows'],
          'performance impact': ['potato', 'low', 'medium', 'high', 'screenshot'],
        },
        modpack: { categories: ['adventure', 'challenging', 'combat', 'kitchen-sink', 'lightweight', 'magic', 'multiplayer', 'optimization', 'quests', 'technology'] },
      }
      return Object.entries(all[projectType === 'datapack' ? 'mod' : projectType] ?? {}).flatMap(([group, names]) => names.map((name) => ({ name, group })))
    },
    async CreateInstanceFromModpack(projectId: string, name: string, icon: string, gameVersion: string) {
      const hit = searchResults.modpack.find((r) => r.id === projectId)!
      const mc = gameVersion || mockVersionsById[projectId][0]
      const inst = await backend.CreateInstance(name || hit.title, mc, 'Forge', `${mc}-47.4.10`, icon)
      await applyContent(inst.id, planContent(inst.id, 'jei', 'mod'))
      return { ...inst }
    },
    async ListInstalledProjects(instanceId: string) { return (installed[instanceId] ?? []).map((e) => e.projectId) },
    async ListContent(instanceId: string) { return (installed[instanceId] ?? []).map((e) => ({ ...e })) },
    async GetProjectDetail(projectId: string) { await sleep(300); return projectDetail(projectId) },
    async CreateServer(name: string, version: string, loader: Loader, loaderVersion: string, icon: string) {
      const used = new Set(instances.filter((i) => i.server).map((i) => (i as Server).port))
      let port = 25565; while (used.has(port)) port++
      const s = newServer('s' + Date.now(), name, version, loader, loaderVersion, icon, port)
      s.public = true
      serverProps[s.id] = { motd: name, 'server-port': String(port), 'online-mode': 'true', login: 'udeos' }
      instances.push(s); return structuredClone(s)
    },
    async CreateServerFromModpack(projectId: string, name: string, icon: string, _iconPNG: string, gameVersion: string) {
      const hit = searchResults.modpack.find((r) => r.id === projectId)!
      const mc = gameVersion || mockVersionsById[projectId][0]
      await sleep(600)
      return backend.CreateServer(name || hit.title, mc, 'Forge', `${mc}-47.4.10`, icon)
    },
    async SetServerIcon() {},
    async StartServer(id: string) {
      const s = serverOf(id)
      if (s.state.running || s.state.starting) throw new Error('this server is already running')
      s.state = { starting: true, running: false, ready: false, stopping: false, players: [] }; s.running = true; serverState(id)
      logLine(id, '[Udeos] Getting the server files and Java ready…')
      for (let i = 0; i < 4; i++) { emit('server:progress', { id, percent: i * 12, etaSec: 8 - i * 2, step: i ? 'download' : 'prepare' } satisfies StartProgress); await sleep(200) }
      s.state.running = true; logLine(id, `[Udeos] Started with 2048 MB of memory on port ${s.port}.`); serverState(id)
      for (const l of ['Starting minecraft server version ' + s.version, `Starting Minecraft server on *:${s.port}`, '**** SERVER IS RUNNING IN OFFLINE/INSECURE MODE!', 'Preparing level "world"']) { await sleep(250); logLine(id, `${stamp()} ${l}`) }
      setTimeout(() => {
        if (!s.state.running || s.state.stopping) return // cancelled while loading
        emit('server:progress', { id, percent: 90, etaSec: 1, step: 'world' } satisfies StartProgress)
        logLine(id, `${stamp()} Done (2.104s)! For help, type "help"`); s.state.starting = false; s.state.ready = true
        if (s.public) openPublic(s)
        serverState(id)
        setTimeout(() => { if (s.state.ready) { s.state.players.push('Steve'); logLine(id, `${stamp()} Steve joined the game`); serverState(id) } }, 2500)
      }, 1200)
    },
    async StopServer(id: string) {
      const s = serverOf(id); logLine(id, '> stop'); logLine(id, `${stamp()} Stopping the server`)
      s.state.stopping = true; serverState(id)
      setTimeout(() => { s.state = { starting: false, running: false, ready: false, stopping: false, players: [] }; s.running = false; s.playTimeSec += 600; logLine(id, '[Udeos] Server stopped (exit code 0).'); serverState(id) }, 1200)
    },
    async ServerCommand(id: string, line: string) {
      const s = serverOf(id); if (!s.state.running) throw new Error('the server is not running')
      const cmd = line.replace(/^\//, ''); logLine(id, `> ${cmd}`)
      const kick = cmd.match(/^kick (\w+)/)
      if (kick) { s.state.players = s.state.players.filter((p) => p !== kick[1]); logLine(id, `${stamp()} ${kick[1]} left the game`); serverState(id) }
      else logLine(id, `${stamp()} ${cmd.startsWith('time') ? 'Set the time to 1000' : cmd.startsWith('weather') ? 'Changing to clear weather' : cmd.startsWith('save') ? 'Saved the game' : 'Unknown or incomplete command'}`)
    },
    async ServerLog(id: string) { return [...(serverLogs[id] ?? [])] },
    async ServerProperties(id: string) { return { ...(serverProps[id] ?? {}) } },
    async SetServerProperties(id: string, props: Record<string, string>) {
      const port = props['server-port']
      if (port !== undefined && !(Number(port) >= 1024 && Number(port) <= 65535)) throw new Error('the port must be a number from 1024 to 65535')
      const clash = instances.find((i) => i.server && i.id !== id && (i as Server).port === Number(port))
      if (clash) throw new Error(`the server "${clash.name}" already uses port ${port}: pick another one`)
      serverProps[id] = { ...(serverProps[id] ?? {}), ...props }
      if (props.login) serverProps[id]['online-mode'] = String(props.login !== 'offline')
      const s = serverOf(id); s.udeosLogin = serverProps[id].login === 'udeos'; s.port = Number(serverProps[id]['server-port'] ?? s.port); s.maxPlayers = Number(serverProps[id]['max-players'] ?? s.maxPlayers)
    },
    async GetServerPlayers(id: string) { return { online: [...serverOf(id).state.players], ...structuredClone(listsOf(id)) } },
    async SetServerPlayer(id: string, list: PlayerList, name: string, add: boolean) {
      if (!/^\w{3,16}$/.test(name)) throw new Error('player names are 3-16 letters, digits or _')
      const l = listsOf(id); l[list] = l[list].filter((n) => n.toLowerCase() !== name.toLowerCase()); if (add) l[list].push(name)
      const s = serverOf(id)
      if (add && list === 'banned' && s.state.players.includes(name)) { s.state.players = s.state.players.filter((p) => p !== name); serverState(id) }
      return backend.GetServerPlayers(id)
    },
    async SetServerPublic(id: string, on: boolean) {
      const s = serverOf(id); s.public = on
      if (!on) { s.state.publicAddress = s.state.publicRaw = s.state.publicError = undefined } else if (s.state.ready) { await sleep(600); openPublic(s) }
      serverState(id)
    },
    async SetServerInternet(id: string, mode: 'relay' | 'router', name: string, relay: string, secret: string) {
      if (name && !/^([a-z0-9]([a-z0-9-]*[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/.test(name)) throw new Error('the address name can use a-z, 0-9, dots and dashes (60 characters at most, each part with a letter)')
      const s = serverOf(id)
      s.internet = { mode, name, relay, secret, relayPort: relay === (s.internet?.relay ?? '') ? s.internet?.relayPort : undefined }
      s.addressName = name || defaultAddressName(s.name)
      if (s.public && s.state.ready) { await sleep(500); openPublic(s) }
      serverState(id)
    },
    async ListBackups(id: string) { return [...(backups[id] ?? [])].sort((a, b) => b.modTime.localeCompare(a.modTime)) },
    async BackupServer(id: string) {
      const s = serverOf(id); if (s.state.running && !s.state.ready) throw new Error('wait until the server has finished starting')
      await sleep(700)
      const d = new Date(); const e: FileEntry = { name: `world-${d.toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '-')}.zip`, sizeBytes: 50_000_000, modTime: d.toISOString(), isDir: false }
      ;(backups[id] ??= []).push(e); return e
    },
    async RestoreBackup(id: string) { if (serverOf(id).state.running) throw new Error('stop the server before restoring a backup'); await backend.BackupServer(id) },
    async RemoveBackup(id: string, name: string) { backups[id] = (backups[id] ?? []).filter((b) => b.name !== name) },
    async ListSkins() {
      await samples
      const me = profile?.nickname ?? ''
      for (const s of skins) s.owner ||= me
      const faces = Object.fromEntries(Object.entries(equipped).map(([n, id]) => [n, skins.find((s) => s.id === id)?.png ?? '']))
      return { skins: structuredClone(skins.filter((s) => s.owner === me)), equipped: { ...equipped }, faces }
    },
    async SaveSkin(id: string, name: string, model: SkinModel, png: string) {
      if (!name.trim()) throw new Error('the skin name must be 1-32 characters')
      let s = skins.find((x) => x.id === id && x.owner === profile?.nickname)
      if (id && !s) throw new Error('skin not found')
      if (!s) { s = { id: 'k' + Date.now(), name: '', model, createdAt: new Date().toISOString(), png: '', owner: profile?.nickname }; skins.unshift(s) }
      Object.assign(s, { name: name.trim(), model, png })
      return { ...s }
    },
    async DeleteSkin(id: string) {
      skins.splice(skins.findIndex((x) => x.id === id), 1)
      for (const [n, sid] of Object.entries(equipped)) if (sid === id) delete equipped[n]
    },
    async EquipSkin(id: string) { if (!profile) return; if (id) equipped[profile.nickname] = id; else delete equipped[profile.nickname] },
    async ReadSkinFile(path: string) {
      if (!path.toLowerCase().endsWith('.png')) throw new Error('a skin must be a 64×64 or 64×32 PNG image')
      return { name: path.split('/').pop()!.replace(/\.png$/i, ''), model: 'slim' as const, png: await sampleSkin('slim', '#c77dba') }
    },
    // Real laby.net renders, so the page looks like itself in a browser; the pictures behind them are the mock's.
    async SearchSkins(text: string, _trending: boolean, offset: number) {
      await sleep(400)
      const all = ([['0fea5ca0b2d2d3d588bdf9454344d8d8', 'Knight', 18240], ['d7345ef14418f5badbfe24462b32dd91', 'Santa Hat', 146], ['714c3ed48a621a41e294f1f41ace63c5', 'Hoodie', 96], ['a1573f3204d08a92619cc70950c761ae', 'Emo', 41], ['72b71616449da69827066100e096fee1', 'Blue Shirt', 60], ['031d10f71d55aa220cd61b5c004287f7', '', 12]] as [string, string, number][])
        .filter(([, name]) => name.toLowerCase().includes(text.toLowerCase()))
        .map(([hash, name, uses], i) => ({ hash, name, model: (i % 2 ? 'slim' : 'classic') as SkinModel, uses, image: `https://laby.net/api/v3/render/skin/${hash}.webp?width=256&height=256` }))
      // One player exists here: Dream.
      const player = text.toLowerCase() === 'dream' && !offset ? 'Dream' : ''
      const worn = [['c66b7fa0df80ef129944a3d420679559', 44229], ['dc31df813af6350d102921799898d978', 32561]] as [string, number][]
      const playerSkins = player ? worn.map(([hash, uses]) => ({ hash, name: player, model: 'classic' as SkinModel, uses, image: `https://laby.net/api/v3/render/skin/${hash}.webp?width=256&height=256` })) : []
      return { skins: all.slice(offset, offset + 4), next: offset + 4 < all.length ? offset + 4 : 0, player, playerSkins }
    },
    async DownloadSkin(_hash: string, name: string, model: SkinModel) { await sleep(500); return { name, model, png: await sampleSkin(model, '#3b6fd4') } },
    async ListTexturePacks() { return packs.map((p) => ({ ...p })) },
    async CreateTexturePack(name: string, description: string, version: string, scale: number, path: string) {
      await sleep(300)
      const now = new Date().toISOString(), p: TexturePack = { id: `pack${Date.now()}`, name, description, version, scale, createdAt: now, updatedAt: now, edited: path ? [texturePath('stone')] : [] }
      packs.unshift(p)
      return p
    },
    async PickTexturePack() { await sleep(300); return '/home/player/Downloads/Cozy Blocks.zip' },
    async ReadTexturePack(path: string) {
      if (!path.toLowerCase().endsWith('.zip')) throw new Error('not a texture pack: it has no pack.mcmeta')
      return { path, name: path.split('/').pop()!.replace(/\.zip$/i, ''), description: 'Warm wood and stone', format: 34, textures: 48 }
    },
    async SetTexturePack(id: string, name: string, description: string, scale: number) { return Object.assign(packOf(id), { name, description, scale }) },
    async DeleteTexturePack(id: string) { packs.splice(packs.findIndex((p) => p.id === id), 1) },
    async OpenTexturePack(id: string) {
      const p = packOf(id)
      await sleep(400)
      return Promise.all([...Object.keys(ICONS).map(texturePath), 'pack.png', GUI].map(async (path) => {
        const { w, h } = await backend.GetTexture(id, path, false).then((f) => readPicture(f.png))
        return { path, w, h, edited: p.edited.includes(path), animated: h > w }
      }))
    },
    async GetTexture(id: string, path: string, vanilla: boolean) {
      const own = vanilla ? undefined : painted.get(id + path)
      return own ?? { png: await gameTexture(path), layers: '', edited: false }
    },
    async SaveTexture(id: string, path: string, png: string, layers: string) {
      await sleep(80)
      painted.set(id + path, { png, layers, edited: true })
      const p = packOf(id)
      p.edited = [...new Set([...p.edited, path])]; p.updatedAt = new Date().toISOString()
    },
    async ResetTexture(id: string, path: string) { painted.delete(id + path); const p = packOf(id); p.edited = p.edited.filter((x) => x !== path) },
    async TextureModels(_id: string, path: string) {
      const name = path.split('/').pop()!.replace('.png', '')
      if (path.includes('/item/')) return [{ name: `item/${name}`, elements: [], layers: [path] }]
      if (!path.includes('/block/')) return []
      const top = name === 'grass_block_side' ? texturePath('emerald_block') : path
      const faces = Object.fromEntries(['up', 'down', 'north', 'south', 'east', 'west'].map((f) => [f, { texture: f === 'up' ? top : path }]))
      return [{ name: `block/${name}`, elements: [{ from: [0, 0, 0], to: [16, 16, 16], faces }], layers: [] }, { name: `block/${name}_slab`, elements: [{ from: [0, 0, 0], to: [16, 8, 16], faces }], layers: [] }]
    },
    async ListPackVersions(id: string) { return packVersions.filter((v) => v.pack === id) },
    async SavePackVersion(id: string, label: string) { saveVersion(id, label, 'manual') },
    async RestorePackVersion(id: string, version: number) { saveVersion(id, '', 'restore'); packVersions.forEach((v) => { if (v.pack === id) v.current = v.id === version }) },
    async ExportTexturePack(id: string) { await sleep(400); saveVersion(id, '', 'export'); return `/home/player/Downloads/${packOf(id).name}.zip` },
    async OpenDownloads() {},
    async PickImage() { await sleep(200); return backend.ReadImage('/home/player/Pictures/diamond_sword.png') },
    async ReadImage(path: string) { return { name: path.split('/').pop()!.replace(/\.\w+$/, ''), url: 'data:image/png;base64,' + await gameTexture(texturePath('diamond_sword')) } },
    async TestTexturePack(id: string) {
      const p = packOf(id)
      if (!p.instanceId) p.instanceId = (await backend.CreateInstance(`${p.name} (test)`, p.version, 'Vanilla', '', 'stone')).id
      return p.instanceId
    },
    async UpdateTexturePack(id: string) {
      await sleep(300); saveVersion(id, '', 'update')
      return { running: !!instances.find((i) => i.id === packOf(id).instanceId)?.running, auto: true }
    },
    async ListModels() { return [...models].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((m) => ({ ...m, layers: '' })) },
    async GetModel(id: string) { return structuredClone(modelOf(id)) },
    async CreateModel(name: string, work: ModelWork) { const now = new Date().toISOString(), m = { ...structuredClone(work), id: `model${Date.now()}`, name, createdAt: now, updatedAt: now }; models.push(m); return m },
    async SaveModel(id: string, work: ModelWork) { await sleep(60); Object.assign(modelOf(id), structuredClone(work), { updatedAt: new Date().toISOString() }) },
    async RenameModel(id: string, name: string) { modelOf(id).name = name },
    async DeleteModel(id: string) { models.splice(models.indexOf(modelOf(id)), 1) },
    async ExportModel(id: string) { await sleep(300); return `/home/player/Downloads/${modelOf(id).name}.zip` },
    async PickModelFile() { await sleep(200); return '/home/player/Downloads/crate.json' },
    async ReadModelFile(_path: string) { return { name: 'crate', model: await backend.GameModel('block/crafting_table'), pictures: { [texturePath('oak_planks')]: await gameTexture(texturePath('oak_planks')) } } },
    async GameModels() { await sleep(500); return ['block/crafting_table', 'block/oak_slab', 'block/stone_stairs'] },
    async GameModel(name: string): Promise<PackModel> {
      const all = (from: number[], to: number[], tex: string) => ({ from, to, faces: Object.fromEntries(['up', 'down', 'north', 'south', 'east', 'west'].map((f) => [f, { texture: texturePath(tex) }])) })
      return { name, layers: [], elements: name.includes('stairs') ? [all([0, 0, 0], [16, 8, 16], 'stone'), all([8, 8, 0], [16, 16, 16], 'stone')] : [all([0, 0, 0], [16, name.includes('slab') ? 8 : 16, 16], 'oak_planks')] }
    },
    async GameTextures() { await sleep(200); return Object.keys(ICONS).map((n) => ({ path: texturePath(n), w: 16, h: 16, edited: false })) },
    async ListModProjects() { return [...mods2].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((m) => ({ ...m, elements: m.elements.length, models: m.elements.flatMap((e) => (e.model ? [e.model] : [])), guis: m.elements.flatMap((e) => (e.gui ? [e.gui] : [])) })) },
    async CreateMod(name: string, modId: string) {
      await sleep(200)
      if (mods2.some((m) => m.modId === modId)) throw new Error(`you already have a mod with the ID ${modId}`)
      const now = new Date().toISOString(), m = { id: `mod${Date.now()}`, name, modId, loader: 'fabric', minecraft: '26.3', version: '1.0.0', description: '', author: 'Steve', license: 'All rights reserved', createdAt: now, updatedAt: now, trusted: true, elements: [] as ModElement[] }
      mods2.push(m); return m
    },
    async PickModFolder() { await sleep(200); return '/home/player/Downloads/sapphire' },
    async ImportMod(_path: string) { const m = await backend.CreateMod('Sapphire', 'sapphire'); modOf(m.id).trusted = false; return { ...m, trusted: false } },
    async TrustMod(id: string) { modOf(id).trusted = true },
    async SetModInfo(id: string, info: ModInfo) { if (!/^\d+\.\d+/.test(info.version)) throw new Error('the version must look like 1.0.0'); Object.assign(modOf(id), info) },
    async DeleteMod(id: string) { mods2.splice(mods2.indexOf(modOf(id)), 1) },
    async OpenModFolder() {},
    async OpenMod(id: string) { const m = modOf(id); return { ...structuredClone(m), problems: modProblems(m), toolsReady: toolsReady, code: structuredClone(codeOf(id)) } },
    async ListEditors() { return structuredClone(editors) },
    async SetEditor(path: string) { editors.chosen = path },
    async PickEditor() { await sleep(200); editors.chosen = '/usr/bin/gedit'; return editors.chosen },
    async OpenModCode() { await sleep(100) },
    async WriteModEvent(mod: string, element: string, on: string) {
      const c = codeOf(mod), e = modOf(mod).elements.find((x) => x.id === element)!, had = c.events.find((s) => s.element === element && s.on === on)
      if (had) return had
      const pascal = (s: string) => s.replace(/(^|_)(.)/g, (_, _u, x) => x.toUpperCase()), file = `src/main/java/com/steve/${modOf(mod).modId}/${e.kind}/${pascal(element)}${pascal(e.kind)}.java`
      const s = { element, on, file, line: 14 + c.events.length * 9, super: true }
      c.events.push(s); if (!c.files.some((f) => f.file === file)) c.files.push({ ...s, on: '', line: 1 })
      return s
    },
    async KeepModFile(mod: string, file: string) { const c = codeOf(mod); c.locked.push(...c.changed.filter((f) => f.file === file)); c.changed = c.changed.filter((f) => f.file !== file) },
    async RestoreModFile(mod: string, file: string) { const c = codeOf(mod); c.changed = c.changed.filter((f) => f.file !== file); c.locked = c.locked.filter((f) => f.file !== file) },
    async AddModElement(mod: string, kind: ModElementKind, id: string, name: string) {
      const m = modOf(mod)
      if (m.elements.some((e) => e.id === id)) throw new Error(`this mod already has ${id}`)
      const e: ModElement = { id, kind, names: { en_us: name }, tab: 'own', model: '', hardness: 1.5, blast: 6, sound: 'stone', light: 0, tool: '', level: '', needsTool: false, facing: '', shape: '', of: '', falls: false, slippery: false, water: false, drop: { what: 'self', item: '', min: 1, max: 1, fortune: false, silk: false, xpMin: 0, xpMax: 0 }, ore: { where: '', veins: 0, size: 0, low: 0, high: 0 },
        picture: '', stack: 64, rarity: 'common', durability: 0, food: 0, saturation: 0, alwaysEat: false, fuel: 0, gear: { what: '', level: '', speed: 0, damage: 0, attack: 0, protection: 0, toughness: 0, enchant: 0, repair: '', worn: '', color: '' }, mob: { health: 10, speed: 0.25, damage: 2, armor: 0, moves: 'walk', width: 0, height: 0, does: ['wander', 'look'], follow: '', voice: '', drops: [], biomes: [], often: 10, min: 1, max: 3, light: 'any', plays: {} }, recipe: { type: 'shaped', grid: Array(9).fill(''), result: '', count: 1, seconds: 10, xp: 0 }, gui: '', links: null, interactable: false, events: null }
      m.elements.push(e); return structuredClone(e)
    },
    async SaveModElement(mod: string, e: ModElement) { const m = modOf(mod); m.elements = m.elements.map((x) => (x.id === e.id ? structuredClone(e) : x)); m.updatedAt = new Date().toISOString() },
    async DeleteModElement(mod: string, id: string) { const m = modOf(mod); m.elements = m.elements.filter((e) => e.id !== id) },
    async GetModPicture(mod: string, id: string) { return pictures.get(`${mod}/${id}`) ?? { png: '', layers: '', edited: false } },
    async SaveModPicture(mod: string, id: string, png: string, layers: string) { await sleep(40); pictures.set(`${mod}/${id}`, { png, layers, edited: true }) },
    async ModModel(_mod: string, id: string) { return structuredClone(modelOf(id)) },
    async ListGuis() { return [...guis].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((m) => ({ ...m, layers: '' })) },
    async GetGui(id: string) { return structuredClone(guiOf(id)) },
    async CreateGui(name: string, work: GuiWork) { const now = new Date().toISOString(), m = { ...structuredClone(work), id: `gui${Date.now()}`, name, createdAt: now, updatedAt: now }; guis.push(m); return m },
    async SaveGui(id: string, work: GuiWork) { await sleep(60); Object.assign(guiOf(id), structuredClone(work), { updatedAt: new Date().toISOString() }) },
    async RenameGui(id: string, name: string) { guiOf(id).name = name },
    async DeleteGui(id: string) { guis.splice(guis.indexOf(guiOf(id)), 1) },
    async ModGui(_mod: string, id: string) { return structuredClone(guiOf(id)) },
    async GameNames() { return { mobs: ['Pig', 'Cow', 'Creeper', 'Zombie'].map((name) => ({ id: `minecraft:${name.toLowerCase()}`, name })), effects: ['Speed', 'Jump Boost', 'Glowing'].map((name) => ({ id: `minecraft:${name.toLowerCase().replace(' ', '_')}`, name })) } },
    async GameItems(locales: string[]): Promise<GameItem[]> { await sleep(200); return Object.keys(ICONS).map((n) => ({ n, en: n.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()), es: locales.length ? ES_NAMES[n] : undefined })).map(({ n, en, es }) => ({ id: `minecraft:${n}`, name: es ?? en, also: es && en, texture: texturePath(n), block: texturePath(n).includes('/block/') })) },
    async TestMod(id: string): Promise<ModBuild> {
      const b = await mockBuild(id)
      if (b.jar) { const i = instances.find((x) => x.testMod === id) ?? await backend.CreateInstance(modOf(id).name, '26.3', 'Fabric', '0.20.1', 'diamond_pickaxe'); i.testMod = id; b.instanceId = i.id; Object.assign(modOf(id), { instanceId: i.id }) }
      return b
    },
    async ExportMod(id: string): Promise<ModBuild> { const b = await mockBuild(id); return b.jar ? { ...b, path: `/home/player/Downloads/${modOf(id).modId}-${modOf(id).version}.jar` } : b },
    async PickSkinFile() { await sleep(300); return backend.ReadSkinFile('/home/player/Downloads/Cherry Blossom.png') },
  }

  const mods2: (Omit<Mod, 'instanceId'> & { elements: ModElement[] })[] = []
  const modOf = (id: string) => { const m = mods2.find((x) => x.id === id); if (!m) throw new Error('mod not found'); return m }
  const editors: EditorList = { found: [{ name: 'VS Code', path: '/usr/bin/code' }, { name: 'IntelliJ IDEA', path: '/opt/idea/bin/idea' }], chosen: '' }
  const codes = new Map<string, ModCode>()
  /** What was written by hand. A name with "changed" in it stands for a file of the launcher's changed outside, once the mod has something. */
  const codeOf = (id: string) => {
    const m = modOf(id), first = m.elements[0]
    if (!codes.has(id)) { if (!first) return { events: [], files: [], changed: [], locked: [] }; codes.set(id, { events: [], files: [], changed: /changed/i.test(m.name) ? [{ element: first.id, on: '', file: `src/generated/java/com/steve/${m.modId}/${first.kind}/${first.id}Base.java`, line: 1, super: false }] : [], locked: [] }) }
    return codes.get(id)!
  }
  const pictures = new Map<string, TextureFile>()
  let toolsReady = false
  const modProblems = (m: { id: string; elements: ModElement[] }) => m.elements.flatMap((e): ModProblem[] => [
    ...(e.shape && !m.elements.some((o) => o.id === e.of && !o.shape) ? [{ element: e.id, code: 'ofGone' as const, detail: e.of }] : []),
    ...((e.kind === 'block' || e.kind === 'mob') && !e.model && !e.shape ? [{ element: e.id, code: 'model' as const, detail: '' }] : []),
    ...(e.kind === 'item' && !e.model && (!e.picture || (e.picture === 'own' && !pictures.has(`${m.id}/${e.id}`))) ? [{ element: e.id, code: 'picture' as const, detail: '' }] : []),
    ...(e.kind === 'gui' && !e.gui ? [{ element: e.id, code: 'gui' as const, detail: '' }] : []),
    ...((e.kind === 'gui' || e.interactable ? e.events : null) ?? []).flatMap((v, i) => (v.do.length ? [] : [{ element: e.id, code: 'eventEmpty' as const, detail: String(i + 1) }])),
    ...(e.kind === 'recipe' && !e.recipe.grid.some(Boolean) ? [{ element: e.id, code: 'ingredients' as const, detail: '' }] : []),
    ...(e.kind === 'recipe' && !e.recipe.result ? [{ element: e.id, code: 'result' as const, detail: '' }] : []),
  ])
  async function mockBuild(id: string): Promise<ModBuild> {
    const m = modOf(id), none = { jar: '', problems: null, faults: null, message: '', log: '', instanceId: '', path: '' }, problems = modProblems(m)
    if (problems.some((p) => p.code !== 'notFood')) return { ...none, problems }
    canceled.delete(`mod:${id}`)
    for (const [step, n] of toolsReady ? [['compile', 3]] as const : [['tools', 10], ['game', 4], ['compile', 3]] as const) for (let i = 0; i < n; i++) { emit('mod:progress', { id, step, percent: step === 'tools' ? i * 10 : -1 }); await sleep(150); if (canceled.has(`mod:${id}`)) throw new Error('context canceled') }
    toolsReady = true
    // A name with "broken" in it stands for a mistake in the creator's own code.
    if (/broken/i.test(m.name)) return { ...none, faults: [{ element: m.elements[0]?.id ?? '', file: 'src/main/java/com/steve/x/block/CrateBlock.java', line: 12, message: "cannot find symbol" }], log: 'CrateBlock.java:12: error: cannot find symbol\n\t\tOops\nBUILD FAILED in 2s' }
    return { ...none, jar: 'x.jar' }
  }
  const guis: MadeGui[] = []
  const guiOf = (id: string) => { const g = guis.find((x) => x.id === id); if (!g) throw new Error('not found'); return g }
  const models: MadeModel[] = []
  const modelOf = (id: string) => { const m = models.find((x) => x.id === id); if (!m) throw new Error('model not found'); return m }
  // The mock's game has the launcher's own icons as textures, and one screen drawn here.
  const packs: TexturePack[] = [{ id: 'p1', name: 'Cozy Blocks', description: 'Warm wood and stone', version: '1.21.1', scale: 1, createdAt: new Date(Date.now() - 3 * 864e5).toISOString(), updatedAt: new Date(Date.now() - 2 * 36e5).toISOString(), edited: ['oak_planks', 'stone', 'diamond_sword'].map((n) => texturePath(n)) }]
  const painted = new Map<string, TextureFile>()
  const packVersions: (PackVersion & { pack: string })[] = []
  const packOf = (id: string) => { const p = packs.find((x) => x.id === id); if (!p) throw new Error('texture pack not found'); return p }
  const saveVersion = (pack: string, label: string, kind: PackVersion['kind']) => {
    const p = packOf(pack)
    packVersions.forEach((v) => { if (v.pack === pack) v.current = false })
    packVersions.unshift({ pack, id: packVersions.length + 1, label, kind, createdAt: new Date().toISOString(), textures: p.edited.length, changed: p.edited.slice(0, 5), current: true })
  }
  /** Some of the game's names in Spanish; the real ones come from the game. */
  const ES_NAMES: Record<string, string> = { diamond: 'Diamante', diamond_sword: 'Espada de diamante', stone: 'Piedra', oak_planks: 'Tablones de roble', cobblestone: 'Piedra labrada' }
  const GUI = 'assets/minecraft/textures/gui/container/crafting_table.png'
  function texturePath(name: string) { return `assets/minecraft/textures/${/block|planks|ore|bricks|stone$|log|dirt|sand|obsidian|bedrock|sponge|side|^ice/.test(name) ? 'block' : 'item'}/${name}.png` }
  async function gameTexture(path: string) {
    if (path === GUI) {
      const px = blank(256, 256), box = (x: number, y: number, w: number, h: number, c: number) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) px.set([c, c, c, 255], (j * 256 + i) * 4) }
      box(0, 0, 176, 166, 198)
      const slot = (x: number, y: number) => { box(x - 1, y - 1, 18, 18, 55); box(x, y, 17, 17, 255); box(x, y, 16, 16, 139) }
      for (let c = 0; c < 9; c++) { for (let r = 0; r < 3; r++) { slot(8 + c * 18, 84 + r * 18); if (c < 3) slot(30 + c * 18, 17 + r * 18) } slot(8 + c * 18, 142) }
      slot(124, 35)
      return toPNG({ w: 256, h: 256, px })
    }
    const img = await loadImg(ICONS[path.split('/').pop()!.replace('.png', '')] ?? ICONS.stone), c = document.createElement('canvas')
    c.width = img.width; c.height = img.height
    c.getContext('2d')!.drawImage(img, 0, 0)
    return c.toDataURL().split(',')[1]
  }

  // The mock has no skin files: its skins are Minecraft's Steve and Alex, the shirt of one recoloured.
  async function sampleSkin(model: SkinModel, shirt?: string) {
    const tex = new SkinTexture()
    await tex.load(DEFAULT_SKINS[model])
    if (shirt) {
      tex.ctx.fillStyle = shirt
      for (const f of faces(boxes(model).find((b) => b.part === 'body' && b.layer === 'base')!)) tex.ctx.fillRect(...f.rect)
    }
    return tex.toBase64()
  }
  const skins: Skin[] = []
  const samples = Promise.all([sampleSkin('classic', '#b5654a'), sampleSkin('slim')]).then(([explorer, aurora]) => {
    skins.push(
      { id: 'k1', name: 'Explorer', model: 'classic', createdAt: new Date(Date.now() - 864e5).toISOString(), png: explorer },
      { id: 'k2', name: 'Aurora', model: 'slim', createdAt: new Date(Date.now() - 2 * 864e5).toISOString(), png: aurora },
    )
  })
  const equipped: Record<string, string> = {}

  async function fakeInstall(loader?: Loader, key = '') {
    for (const [phase, total] of [['version', 1], ['libraries', 40], ['assets', 120], ['client', 1], ['java', 60]] as const) {
      for (let d = 1; d <= total; d++) {
        emit('install:progress', { phase, done: d, total, bytes: d * 1e6, totalBytes: total * 1e6, current: `${phase}-${d}.jar` } satisfies Progress)
        await sleep(total > 10 ? 15 : 200)
        stopIf(key)
      }
    }
    if (loader && loader !== 'Vanilla') {
      for (const line of ['Downloading installer', 'Processing: Patching client jar', 'Patching net/minecraft/client/Minecraft 1/1', 'Successfully installed client']) {
        emit('install:progress', { phase: 'loader', done: 0, total: 0, bytes: 0, totalBytes: 0, current: line } satisfies Progress)
        await sleep(500)
      }
    }
  }

  return { backend, on: on as never }
}
