/** The words of the debug panel. They stay out of the i18n resources, which players download. */
export const TEXT = {
  zh: {
    title: '本机调试', open: '打开调试面板', close: '收起', now: '现在', none: '没有',
    page: '页面', state: '状态', account: '账号', world: '世界', area: '区域', phase: '阶段', prologueStep: '序章已完成步数', revision: '存档版本', fps: '公寓帧率',
    jump: '跳到', again: '重来', reset: '清空重来', signIn: '登录测试账号', working: '正在准备…',
    send: '发送', cannotSend: '在冒险页或首页聊天里才能发送，回复途中也不行。',
    calls: '工具调用', errors: '错误', frame: '页面',
  },
  en: {
    title: 'Local debugging', open: 'Open the debug panel', close: 'Close', now: 'Now', none: 'none',
    page: 'Page', state: 'State', account: 'Account', world: 'World', area: 'Area', phase: 'Phase', prologueStep: 'Prologue steps done', revision: 'Save revision', fps: 'Apartment fps',
    jump: 'Jump to', again: 'Again', reset: 'Start over', signIn: 'Sign in to the test account', working: 'Preparing…',
    send: 'Send', cannotSend: 'Only on the adventure page or in the chat of the home page, and not during a reply.',
    calls: 'Tool calls', errors: 'Errors', frame: 'Page',
  },
} as const;
