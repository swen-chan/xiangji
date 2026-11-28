// 轻量内存状态（用于黑客松期间记录订单与摊位映射、以及硬件开发板轮询）
// 注：Serverless 冷启动会重置内存，前端同时使用 localStorage 兜底持久化展示。
const globalStore = globalThis.__XIANGJIZHI_STORE__ || {
  orders: new Map(), // rice_order_id -> { stallId, externalOrderId, amount, status, createdAt }
  hardwarePulses: new Map(), // stallId -> { lit: boolean, lastLitAt: number, count: number }
};
globalThis.__XIANGJIZHI_STORE__ = globalStore;

export function saveOrder(riceOrderId, data) {
  globalStore.orders.set(riceOrderId, { ...data, createdAt: Date.now() });
}

export function getOrder(riceOrderId) {
  return globalStore.orders.get(riceOrderId) || null;
}

export function triggerHardwarePulse(stallId) {
  const prev = globalStore.hardwarePulses.get(stallId) || { count: 0 };
  globalStore.hardwarePulses.set(stallId, {
    lit: true,
    lastLitAt: Date.now(),
    count: prev.count + 1,
  });
}

export function consumeHardwarePulse(stallId) {
  const pulse = globalStore.hardwarePulses.get(stallId);
  if (!pulse) {
    return { trigger: false, count: 0, lastLitAt: null };
  }
  const result = {
    trigger: pulse.lit,
    count: pulse.count,
    lastLitAt: pulse.lastLitAt,
  };
  // 硬件读走后重置 trigger，避免重复触发
  if (pulse.lit) {
    globalStore.hardwarePulses.set(stallId, { ...pulse, lit: false });
  }
  return result;
}
