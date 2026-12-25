const texts = {
  zh: {
    'common.close': '关闭',
    'panel.game.character': '角色', 'panel.game.inventory': '背包', 'panel.game.map': '地图', 'panel.game.shop': '商店', 'panel.game.tasks': '任务',
    'dock.home': '首页', 'dock.memories': '回忆', 'dock.explore': '探索', 'dock.me': '我', 'dock.settings': '设置',
    'pending': '这部分还没有从原版迁入。',
  },
  en: {
    'common.close': 'Close',
    'panel.game.character': 'Character', 'panel.game.inventory': 'Inventory', 'panel.game.map': 'Map', 'panel.game.shop': 'Shop', 'panel.game.tasks': 'Tasks',
    'dock.home': 'Home', 'dock.memories': 'Memories', 'dock.explore': 'Explore', 'dock.me': 'Me', 'dock.settings': 'Settings',
    'pending': 'This part has not been moved from the original app yet.',
  },
}

export const language = navigator.language.startsWith('zh') ? 'zh' : 'en'
export const useAppI18n = () => ({ t: (key: keyof typeof texts.zh) => texts[language][key] })
