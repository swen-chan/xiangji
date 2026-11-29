import { consumeHardwarePulse, triggerHardwarePulse } from "./_store.js";

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const stallId = String(req.query?.stall_id || "stall-puhan");
  const peekOnly = req.query?.peek === "1" || req.query?.peek === "true";

  // 支持 POST 手动测试触发硬件亮灯（联调神器）
  if (req.method === "POST") {
    triggerHardwarePulse(stallId);
    return res.status(200).json({ ok: true, stallId, message: "Pulse triggered" });
  }

  const data = consumeHardwarePulse(stallId, peekOnly);
  return res.status(200).json({
    stall_id: stallId,
    ...data,
  });
}
