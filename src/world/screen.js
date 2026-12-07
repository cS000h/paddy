/** 把世界里的点投到横屏界面；相机只在这里换算。 */
export function pointOnScreen(scene, x, y) {
  const { worldView, zoom } = scene.cameras.main;
  return { x: (x - worldView.x) * zoom, y: (y - worldView.y) * zoom };
}

// 字幕只跟踪画面里的角色；离开镜头时由面板回退到底栏。
export function headPoint(scene, actor) {
  let who = actor;
  if (typeof actor === 'string') {
    who =
      actor === scene.heroId
        ? scene.player
        : (scene.villagers.find(v => v.id === actor) ??
          scene.extras.allWalkers().find(v => v.id === actor));
  }
  if (!who?.sprite.visible) return null;
  const point = pointOnScreen(scene, who.px, who.py - 30);
  const { width, height } = scene.scale.gameSize;
  return point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height ? point : null;
}
