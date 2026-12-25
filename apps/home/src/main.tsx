import { createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from '@tanstack/react-router'
import { AnimatePresence } from 'motion/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AppDock } from './components/AppDock.tsx'
import { GameDock } from './components/GameDock.tsx'
import { GamePanel } from './components/panels/GamePanel.tsx'
import { language, useAppI18n } from './i18n/useAppI18n.ts'
import './index.css'

/** The docks and the panel frame are the original ones. What belongs on the pages and in the panels has not moved yet, and says so. */
function Pending({ name }: { name: Parameters<ReturnType<typeof useAppI18n>['t']>[0] }) {
  const { t } = useAppI18n()
  return <main className="grid min-h-dvh place-content-center gap-2 p-8 text-center text-white"><h1 className="text-2xl">{t(name)}</h1><p className="text-white/70">{t('pending')}</p></main>
}
const PendingPanel = () => <p className="text-white/70">{useAppI18n().t('pending')}</p>
const panels = { character: PendingPanel, inventory: PendingPanel, map: PendingPanel, tasks: PendingPanel }

const root = createRootRoute({ component: Outlet, notFoundComponent: () => <><Pending name="dock.home" /><AppDock /></> })
const pages = createRoute({ getParentRoute: () => root, id: 'pages', component: () => <><Outlet /><AnimatePresence><AppDock key="app-dock" /></AnimatePresence></> })
const page = <Path extends string>(path: Path, name: Parameters<typeof Pending>[0]['name']) => createRoute({ getParentRoute: () => pages, path, component: () => <Pending name={name} /> })
const explore = createRoute({ getParentRoute: () => root, path: '/explore', component: () => <><Pending name="dock.explore" /><GameDock /><GamePanel panels={panels} /></> })
const router = createRouter({
  routeTree: root.addChildren([pages.addChildren([page('/', 'dock.home'), page('/memories', 'dock.memories'), page('/me', 'dock.me'), page('/settings', 'dock.settings')]), explore]),
})
declare module '@tanstack/react-router' { interface Register { router: typeof router } }

document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en'
createRoot(document.getElementById('root')!).render(<StrictMode><RouterProvider router={router} /></StrictMode>)
