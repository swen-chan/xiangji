import {
  consumeHardwarePulseAsync,
  ensureHydrated,
  findRawStall,
  persistStore,
  recordOfflineInteraction,
  triggerHardwarePulse,
} from "./_store.js";

function parseBodySafe(rawBody) {
  if (!rawBody) return {};
  if (typeof rawBody === "object") return rawBody;
  if (typeof rawBody === "string") {
    try {
      return JSON.parse(rawBody);
    } catch {
      return {};
    }
  }
  return {};
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  const body = req.method === "POST" ? parseBodySafe(req.body) : {};
  const stallId = String(req.query?.stall_id || body.stallId || "stall-puhan").trim();
  const peekOnly = req.query?.peek === "1" || req.query?.peek === "true";

  // 双向联动：线上点赞触发硬件语音；线下「我的喜欢」或扫码支付 1 稻米回传线上热度。
  if (req.method === "POST") {
    await ensureHydrated();
    const event = String(body.event || req.query?.event || "wave").trim();
    if (["offline_like", "offline_rice", "wave"].includes(event)) {
      const canonicalEvent = event === "offline_rice" ? "offline_rice" : "offline_like";
      const eventId = String(body.event_id || body.eventId || "").trim();
      if (eventId && !/^[A-Za-z0-9._:-]{1,96}$/.test(eventId)) {
        return res.status(400).json({ error: "event_id 格式无效" });
      }
      const result = recordOfflineInteraction(
        stallId,
        canonicalEvent,
        body.boost ?? req.query?.boost,
        eventId
      );
      if (!result) {
        return res.status(404).json({ error: "未找到对应摊位" });
      }
      if (result.conflict) {
        return res.status(409).json({ error: "event_id 已被其他摊位或事件使用" });
      }
      const persistence = await persistStore();
      if (!persistence.stateSaved) {
        return res.status(503).json({
          error: "热度暂未确认写入，请使用相同 event_id 重试",
          retryable: true,
          event_id: eventId || null,
        });
      }
      return res.status(200).json({
        ok: true,
        stallId,
        event: result.event,
        event_id: result.eventId || null,
        duplicate: Boolean(result.duplicate),
        heat: result.heat,
        boost: result.boost,
        message:
          result.event === "offline_rice"
            ? "线下扫码支付 1 稻米已同步，线上摊位热度上升"
            : "线下「我的喜欢」已同步，线上摊位热度上升",
      });
    }

    if (event !== "like" && event !== "online_like") {
      return res.status(400).json({
        error: "不支持的 event",
        supportedEvents: ["online_like", "offline_like", "offline_rice"],
      });
    }

    if (!findRawStall(stallId)) {
      return res.status(404).json({ error: "未找到对应摊位" });
    }

    const speech = String(body.speech || "有人给我们点赞啦").trim().slice(0, 60);
    triggerHardwarePulse(stallId, { event: "online_like", speech });
    const persistence = await persistStore();
    if (!persistence.stateSaved || !persistence.pulsesSaved) {
      return res.status(503).json({ error: "点赞语音暂未确认写入，请稍后重试", retryable: true });
    }
    return res.status(200).json({
      ok: true,
      stallId,
      event: "online_like",
      speech,
      message: "线上点赞语音已等待硬件播报",
    });
  }

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const data = await consumeHardwarePulseAsync(stallId, peekOnly);
  return res.status(200).json({
    stall_id: stallId,
    ...data,
  });
}
