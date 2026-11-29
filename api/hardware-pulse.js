import {
  consumeHardwarePulse,
  ensureHydrated,
  persistStore,
  recordHardwareWave,
  triggerHardwarePulse,
} from "./_store.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  await ensureHydrated();

  const body =
    req.method === "POST"
      ? typeof req.body === "string"
        ? JSON.parse(req.body || "{}")
        : req.body || {}
      : {};

  const stallId = String(req.query?.stall_id || body.stallId || "stall-puhan").trim();
  const peekOnly = req.query?.peek === "1" || req.query?.peek === "true";

  // 线下硬件交互：POST event="wave"（默认）上报线下挥手连线升温；event="like" 手动触发麦克风点赞播报
  if (req.method === "POST") {
    const event = String(body.event || req.query?.event || "wave").trim();
    if (event === "wave") {
      const result = recordHardwareWave(stallId, body.boost);
      if (!result) {
        return res.status(404).json({ error: "未找到对应摊位" });
      }
      await persistStore();
      return res.status(200).json({
        ok: true,
        stallId,
        event: "wave",
        heat: result.heat,
        message: "线下挥手互动已记录，摊位热度上升",
      });
    }

    const speech = String(body.speech || "有人给我们点赞啦").trim().slice(0, 60);
    triggerHardwarePulse(stallId, { event: "like", speech });
    await persistStore();
    return res.status(200).json({
      ok: true,
      stallId,
      event: "like",
      speech,
      message: "已触发线上点赞到硬件播报脉冲",
    });
  }

  const data = consumeHardwarePulse(stallId, peekOnly);
  return res.status(200).json({
    stall_id: stallId,
    ...data,
  });
}
