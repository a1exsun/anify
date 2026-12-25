interface StatusBar {
  current: number;
  max: number;
}

interface BattlePortraitStatus {
  avatarUrl?: string;
  name: string;
  hp: StatusBar;
  mp: StatusBar;
  stateIcon?: string;
  state: string;
}

/** 战斗场景里可点击的立绘 */
export interface BattlePortrait {
  id: string;
  side: 'ally' | 'enemy';
  imageScale: number;
  imageUrl?: string;
  /** 受击特效，版本号变化时触发 */
  hitEffect?: { intensity?: number; version: number };
  status?: BattlePortraitStatus;
  statusDisplayMode?: 'compact' | 'full';
  /** x, y, z 世界坐标 */
  position: [number, number, number];
}
