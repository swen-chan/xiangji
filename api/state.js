import {
  acceptTask,
  addCommunityPost,
  addStall,
  addTask,
  bindStallWallet,
  ensureHydrated,
  getPublicState,
  lightStallRecord,
  persistStore,
  sanitizeStall,
} from "./_store.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  await ensureHydrated();

  if (req.method === "GET") {
    return res.status(200).json(getPublicState());
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const action = String(body.action || "");

    if (action === "onboard_stall") {
      if (!body.name || !body.story) {
        return res.status(400).json({ error: "请填写摊位名称与主打风物故事" });
      }
      const stall = addStall(body);
      let firstTaskResult = null;
      if (body.firstTaskTitle && String(body.firstTaskTitle).trim()) {
        firstTaskResult = addTask({
          stallId: stall.id,
          title: body.firstTaskTitle,
          reward: body.firstTaskReward || 4,
          perk: body.firstTaskPerk || "摊主现场热情招待",
          tag: "新摊互助",
        });
      }
      await persistStore();
      return res.status(201).json({
        ok: true,
        stall: sanitizeStall(stall),
        broadcast: firstTaskResult?.broadcast || null,
        state: getPublicState(),
      });
    }

    if (action === "bind_stall_wallet") {
      if (!body.stallId) {
        return res.status(400).json({ error: "缺少摊位 ID" });
      }
      const updated = bindStallWallet(body.stallId, body.paymentKey, body.pointId);
      if (!updated) {
        return res.status(404).json({ error: "未找到该摊位" });
      }
      await persistStore();
      return res.status(200).json({
        ok: true,
        stall: sanitizeStall(updated),
        state: getPublicState(),
      });
    }

    if (action === "create_task") {
      if (!body.title || !String(body.title).trim()) {
        return res.status(400).json({ error: "请填写互助任务内容" });
      }
      const { task, broadcast } = addTask(body);
      await persistStore();
      return res.status(201).json({
        ok: true,
        task,
        broadcast,
        state: getPublicState(),
      });
    }

    if (action === "accept_task") {
      if (!body.taskId) {
        return res.status(400).json({ error: "缺少任务 ID" });
      }
      const result = acceptTask(body.taskId, body.userName);
      if (result.error) {
        return res.status(404).json({ error: result.error });
      }
      await persistStore();
      return res.status(200).json({
        ok: true,
        ...result,
        state: getPublicState(),
      });
    }

    if (action === "demo_light_stall") {
      if (!body.stallId) {
        return res.status(400).json({ error: "缺少摊位 ID" });
      }
      const amount = Math.max(1, Math.min(10, Number(body.amount) || 1));
      const { stall } = lightStallRecord(body.stallId, amount, body.userName || "赶集伙伴");
      if (!stall) {
        return res.status(404).json({ error: "未找到该摊位" });
      }
      await persistStore();
      return res.status(200).json({
        ok: true,
        stall: sanitizeStall(stall),
        state: getPublicState(),
      });
    }

    if (action === "share_post") {
      const text = String(body.text || "").trim();
      if (!text) {
        return res.status(400).json({ error: "请输入要分享的动态文字" });
      }
      if ([...text].length > 300) {
        return res.status(422).json({ error: "动态文字最多 300 字" });
      }
      const post = addCommunityPost(body);
      await persistStore();
      return res.status(201).json({
        ok: true,
        post,
        mode: "demo_preview",
        state: getPublicState(),
      });
    }

    return res.status(400).json({ error: "未知操作类型" });
  } catch (err) {
    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: err?.message || "Server error",
    });
  }
}
