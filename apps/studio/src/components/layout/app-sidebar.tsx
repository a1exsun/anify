import { Shield, ScrollText } from 'lucide-react'
import { useAuthStore } from '@/stores/auth-store'
import { useLayout } from '@/context/layout-provider'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from '@/components/ui/sidebar'
import { useStudioSession } from '@/features/admin/session'
// import { AppTitle } from './app-title'
import { sidebarData } from './data/sidebar-data'
import { NavGroup } from './nav-group'
import { NavUser } from './nav-user'
import { WorldSwitcher } from './world-switcher'

const defaultUser = {
  name: 'User',
  email: '',
  avatar: '/avatars/default.png',
}

export function AppSidebar() {
  const session = useStudioSession()
  const { collapsible, variant } = useLayout()
  const user = useAuthStore((state) => state.user)

  return (
    <Sidebar collapsible={collapsible} variant={variant}>
      <SidebarHeader>
        <WorldSwitcher />

        {/* Replace <WorldSwitcher /> with <AppTitle /> if you want
         to use the normal app title instead of World dropdown */}
        {/* <AppTitle /> */}
      </SidebarHeader>
      <SidebarContent>
        {sidebarData.navGroups.map((props) => (
          <NavGroup key={props.title} {...props} />
        ))}
        {session.data?.role === 'admin' && (
          <NavGroup
            title='Administration'
            items={[
              { title: 'Prompts', url: '/prompts', icon: ScrollText },
              {
                title: 'Test player saves',
                url: '/player-saves',
                icon: Shield,
              },
            ]}
          />
        )}
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={user ?? defaultUser} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
