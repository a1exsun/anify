import {
  BookOpen,
  Boxes,
  Castle,
  CircleUserRound,
  Compass,
  Drama,
  Gamepad2,
  Globe,
  ImageIcon,
  Map,
  MapPin,
  PackageOpen,
  ScrollText,
  Shield,
  Sparkles,
  Swords,
  Users,
} from 'lucide-react'
import type { SidebarData } from '../types'

export const sidebarData: SidebarData = {
  worlds: [],
  navGroups: [
    {
      title: 'General',
      items: [
        { title: 'Worlds', url: '/worlds', icon: Globe },
        { title: 'Collaborators', url: '/collaborators', icon: Users },
        { title: 'Games', url: '/games', icon: Gamepad2 },
      ],
    },
    {
      title: 'World',
      items: [
        {
          title: 'Geography',
          icon: Map,
          items: [
            {
              title: 'Locations',
              url: '/content?dimension=metadata:areas',
              icon: MapPin,
            },
            {
              title: 'Scenes',
              url: '/content?dimension=metadata:scenes',
              icon: Compass,
            },
            {
              title: 'Scene Catalog',
              url: '/content?dimension=sceneCatalog',
              icon: ImageIcon,
            },
            {
              title: 'Realms',
              url: '/content?dimension=metadata:realms',
              icon: Castle,
            },
            {
              title: 'Regions',
              url: '/content?dimension=metadata:regions',
              icon: Map,
            },
          ],
        },
        {
          title: 'Character',
          icon: CircleUserRound,
          items: [
            {
              title: 'Characters',
              url: '/content?dimension=metadata:characters',
              icon: CircleUserRound,
            },
            {
              title: 'Enemies',
              url: '/content?dimension=metadata:enemies',
              icon: Swords,
            },
            {
              title: 'Abilities',
              url: '/content?dimension=metadata:grimoire',
              icon: Sparkles,
            },
          ],
        },
        {
          title: 'Narration',
          icon: BookOpen,
          items: [
            {
              title: 'Campaigns',
              url: '/content?dimension=campaigns',
              icon: Drama,
            },
            {
              title: 'Quests',
              url: '/content?dimension=metadata:quests',
              icon: ScrollText,
            },
          ],
        },
        {
          title: 'Objects',
          icon: Boxes,
          items: [
            {
              title: 'Items',
              url: '/content?dimension=metadata:items',
              icon: PackageOpen,
            },
            {
              title: 'Equipment',
              url: '/content?dimension=metadata:equipment',
              icon: Shield,
            },
            {
              title: 'Outfits',
              url: '/content?dimension=metadata:outfits',
              icon: Sparkles,
            },
          ],
        },
      ],
    },
    {
      title: 'Data',
      items: [
        {
          title: 'World Definition',
          url: '/content?dimension=metadata:world',
          icon: Globe,
        },
        {
          title: 'Starter Kit',
          url: '/content?dimension=metadata:starterKit',
          icon: PackageOpen,
        },
      ],
    },
  ],
}
