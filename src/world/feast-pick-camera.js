import { feastTableSize } from '../art/feast-table.js';
import { TEA_FEAST_CENTER } from '../content/maps/village.js';

export function feastPickCamera(scene) {
  const { platform } = scene.deps;
  const camera = scene.cameras.main;
  const bottom = TEA_FEAST_CENTER.y + feastTableSize.height - feastTableSize.originY;
  let base, size;
  return {
    open() {
      base = { x: camera.followOffset.x, y: camera.followOffset.y };
      size = '';
    },
    frame() {
      const { compact } = platform.device.profile();
      const { width, height } = platform.viewport.size();
      const key = [width, height, camera.zoom].join(':');
      if (size !== key) {
        size = key;
        camera.setFollowOffset(base.x, base.y);
        return;
      }
      // 要把桌腿也留在席间条上方；按实际投影校正，而不是猜手机的缩放比。
      const limit = height - (compact ? 70 : 92) - 40;
      const over = bottom - camera.worldView.top - limit / camera.zoom;
      const want = camera.followOffset.y - Math.round(over);
      const upper = base.y + (compact ? 18 : 0);
      const y = Math.max(base.y - 80, Math.min(upper, want));
      if (Math.abs(y - camera.followOffset.y) > 1) camera.setFollowOffset(base.x, y);
    },
    close() {
      camera.setFollowOffset(base.x, base.y);
    },
  };
}
