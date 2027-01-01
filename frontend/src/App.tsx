import { Component, Fragment, lazy, Suspense, useEffect } from 'react'
import type { ReactNode } from 'react'
import { AppProvider, useApp } from './state'
import BackButton from './components/molecules/BackButton'
import Sidebar from './components/organisms/Sidebar'
import TitleBar from './components/organisms/TitleBar'
import PrivacyDialog from './components/organisms/PrivacyDialog'
import LaunchDialog from './components/organisms/LaunchDialog'
import CloseDialog from './components/organisms/CloseDialog'
import UpdateDialog from './components/organisms/UpdateDialog'
import AutoLoader from './components/atoms/Loader'
import Backdrop from './components/templates/Backdrop'
import ErrorMessage from './components/molecules/ErrorMessage'
import Login from './screens/Login'
import Dashboard from './screens/Dashboard'
import CreateInstance from './screens/CreateInstance'
import InstancePage from './screens/instance/InstancePage'
import Search from './screens/Search'
import Advisor from './screens/Advisor'
import ProjectDetail from './screens/ProjectDetail'
import Servers from './screens/Servers'
import ServerPage from './screens/server/ServerPage'
import Skins from './screens/Skins'
import SkinEditor from './screens/SkinEditor'

// Develop's pages load when first opened: whoever only plays never pays for them.
const Development = lazy(() => import('./screens/development/Development'))
const PackEditor = lazy(() => import('./screens/development/PackEditor'))
const Models = lazy(() => import('./screens/models/Models'))
const ModelEditor = lazy(() => import('./screens/models/ModelEditor'))
const Guis = lazy(() => import('./screens/guis/Guis'))
const GuiEditor = lazy(() => import('./screens/guis/GuiEditor'))
const Mods = lazy(() => import('./screens/mods/Mods'))
const ModEditor = lazy(() => import('./screens/mods/ModEditor'))

/** A page that throws while rendering shows the error instead of a blank window; Back or the nav leave it. */
class PageGuard extends Component<{ screen: unknown; children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidUpdate(prev: { screen: unknown }) { if (prev.screen !== this.props.screen && this.state.error) this.setState({ error: undefined }) }
  render() {
    if (!this.state.error) return this.props.children
    return <main className="flex-1 pt-8 px-10"><ErrorMessage message={String(this.state.error.stack ?? this.state.error)} /></main>
  }
}

function Shell() {
  const { ready, screen, language, profile } = useApp()
  // Login has no sidebar: the page takes the whole window (tokens.css, #root[data-bare]).
  useEffect(() => { document.getElementById('root')?.toggleAttribute('data-bare', screen.name === 'login') }, [screen.name])
  // Boot (profile + instance list) is an async state like any other: a loader, not a blank window.
  if (!ready) return <><TitleBar /><AutoLoader overlay active /></>
  return (
    <>
      <TitleBar />
      <Backdrop />
      {/* Keyed by language: changing it remounts the nav and the page, so every size and border is laid out fresh for the new text instead of carrying over the old language's. Login is excluded (its own language picker would wipe the typed nickname) and remounts itself instead. */}
      <Fragment key={screen.name === 'login' ? 'login' : language}>
      {screen.name !== 'login' && <Sidebar />}
      {(((['create', 'instance', 'ai', 'server', 'detail', 'skinEditor'] as string[]).includes(screen.name)) || (screen.name === 'search' && !!screen.instanceId)) && (
        <BackButton inner={screen.name === 'create' ? 'px-[max(2rem,calc(50%-280px))]' : ''} />
      )}
      {/* Keyed by profile: after a switch the same page may open again, and must read the other profile's things. */}
      <PageGuard key={screen.name === 'login' ? 'login' : profile?.nicknames.join()} screen={screen}>
      <Suspense>
      {screen.name === 'login' && <Login key={String(!!screen.adding)} adding={screen.adding} />}
      {screen.name === 'dashboard' && <Dashboard />}
      {screen.name === 'create' && <CreateInstance key={`${!!screen.server}|${screen.modpack?.id ?? ''}`} server={screen.server} modpack={screen.modpack} />}
      {screen.name === 'instance' && <InstancePage id={screen.id} />}
      {/* Keyed by what the page was opened for: Addons for an instance, for a server and plain Addons are different visits, so none inherits another's search, tab or filters. */}
      {screen.name === 'search' && <Search key={`${screen.instanceId ?? ''}|${screen.type ?? ''}|${screen.prefill ? JSON.stringify(screen.prefill) : ''}`} instanceId={screen.instanceId} type={screen.type} prefill={screen.prefill} />}
      {screen.name === 'ai' && <Advisor key={screen.instanceId ?? ''} instanceId={screen.instanceId} />}
      {screen.name === 'servers' && <Servers />}
      {screen.name === 'server' && <ServerPage id={screen.id} />}
      {screen.name === 'detail' && <ProjectDetail result={screen.result} instanceId={screen.instanceId} />}
      {screen.name === 'skins' && <Skins />}
      {screen.name === 'skinEditor' && <SkinEditor key={screen.id ?? ''} id={screen.id} />}
      {screen.name === 'development' && <Development create={screen.create} />}
      {/* Its own header holds the Back button: every pixel of height goes to the canvas. */}
      {screen.name === 'packEditor' && <PackEditor key={screen.id} id={screen.id} texture={screen.texture} />}
      {screen.name === 'models' && <Models create={screen.create} />}
      {screen.name === 'modelEditor' && <ModelEditor key={screen.id} id={screen.id} />}
      {screen.name === 'mods' && <Mods create={screen.create} />}
      {screen.name === 'modEditor' && <ModEditor key={screen.id} id={screen.id} />}
      {screen.name === 'guis' && <Guis create={screen.create} />}
      {screen.name === 'guiEditor' && <GuiEditor key={screen.id} id={screen.id} />}
      </Suspense>
      </PageGuard>
      </Fragment>
      <LaunchDialog />
      <PrivacyDialog />
      <CloseDialog />
      {screen.name !== 'login' && <UpdateDialog />}
    </>
  )
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  )
}
