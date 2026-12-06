/** 把世界里的点投到横屏界面；相机只在这里换算。 */
export function pointOnScreen(scene, x, y) {
  const { worldView, zoom } = scene.cameras.main;
  return { x: (x - worldView.x) * zoom, y: (y - worldView.y) * zoom };
}
