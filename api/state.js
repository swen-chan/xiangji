import { randomUUID } from "node:crypto";
import {
  acceptTask,
  addCommunityPost,
  addOrderRecord,
  addStall,
  addTask,
  bindStallWallet,
  completeTask,
  ensureHydrated,
  findMerchantByOwner,
  findRawStall,
  getCurrentSessionIdentity,
  getPublicState,
  removeMerchantByOwner,
  supportStallRecord,
  likeStallRecord,
  unlikeStallRecord,
  persistStore,
  readCookie,
  sanitizeStall,
  unsealOrderContext,
} from "./_store.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  await ensureHydrated();

  if (req.method === "GET") {
    const snapshot = getPublicState();
    if (req.query?.view === "heat") {
      // A small read-only projection for live map feedback. Merchant details,
      // orders and the hardware's consuming pulse endpoint are not involved.
      return res.status(200).json({
        heatOnly: true,
        stalls: snapshot.stalls.map(({ id, heat, daysAgo }) => ({ id, heat, daysAgo })),
        nodes: snapshot.nodes.map(({ id, totalHeat }) => ({ id, totalHeat })),
        flows: snapshot.flows
          .filter(({ type }) => type === "offline_like" || type === "offline_rice")
          .map(({ id, fromStallId, type, createdAt }) => ({ id, fromStallId, type, createdAt })),
        serverNow: snapshot.serverNow,
        updatedAt: snapshot.updatedAt,
      });
    }
    return res.status(200).json(snapshot);
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const action = String(body.action || "");

    if (action === "onboard_stall") {
      if (!body.name || !body.story) {
        return res.status(400).json({ error: "请填写商户名称与主打风物故事" });
      }
      const identity = getCurrentSessionIdentity(req);
      if (!identity.loggedIn) {
        return res.status(401).json({
          error: "请先登录乡建DAO或 Semi 账号，再完成商户入驻以绑定商户身份",
          needsLogin: true,
        });
      }
      const stall = addStall(body, identity);
      let firstTaskResult = null;
      if (body.firstTaskTitle && String(body.firstTaskTitle).trim()) {
        firstTaskResult = addTask({
          stallId: stall.id,
          title: body.firstTaskTitle,
          reward: body.firstTaskReward || 4,
          perk: body.firstTaskPerk || "商户主理人现场热情招待",
          tag: "新店互助",
        });
      }
      await persistStore();
      return res.status(201).json({
        ok: true,
        stall: sanitizeStall(stall),
        merchant: {
          id: stall.id,
          name: stall.name,
          nodeId: stall.nodeId,
          node: stall.node,
          nodeShort: stall.nodeShort || stall.node,
          address: stall.address || "",
          lat: stall.lat,
          lng: stall.lng,
        },
        broadcast: firstTaskResult?.broadcast || null,
        state: getPublicState(),
      });
    }

    if (action === "delete_my_merchant") {
      const identity = getCurrentSessionIdentity(req);
      if (!identity.loggedIn) {
        return res.status(401).json({ error: "请先登录账号" });
      }
      const removed = removeMerchantByOwner(identity.ownerSubs);
      if (!removed) {
        return res.status(404).json({ error: "当前账号名下暂无已入驻商户" });
      }
      await persistStore();
      return res.status(200).json({
        ok: true,
        removedId: removed.id,
        removedName: removed.name,
        state: getPublicState(),
      });
    }

    if (action === "bind_stall_wallet") {
      if (!body.stallId) {
        return res.status(400).json({ error: "缺少摊位 ID" });
      }
      const identity = getCurrentSessionIdentity(req);
      if (!identity.loggedIn) {
        return res.status(401).json({ error: "请先登录所属商户账号", needsLogin: true });
      }
      const ownedMerchant = findRawStall(String(body.stallId));
      if (!ownedMerchant) {
        return res.status(404).json({ error: "未找到该摊位" });
      }
      if (!ownedMerchant.ownerSub || !identity.ownerSubs.includes(ownedMerchant.ownerSub)) {
        return res.status(403).json({ error: "仅该商户的所属账号可修改收款信息" });
      }
      const updated = bindStallWallet(ownedMerchant.id, body.paymentKey, body.pointId);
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
      // 严格服务端鉴权（RBAC）：仅已入驻商户可发布互助任务，且自动锁定以当前登录账号名下商户发起
      const identity = getCurrentSessionIdentity(req);
      if (!identity.loggedIn) {
        return res.status(401).json({
          error: "请先登录并完成商户入驻后，再发布互助任务",
          needsLogin: true,
        });
      }
      const ownedMerchant = findMerchantByOwner(identity.ownerSubs);
      if (!ownedMerchant) {
        return res.status(403).json({
          error: "当前为普通社区成员身份，仅已入驻商户可发布互助任务（你仍可接取任务赚 🌾）",
          needsMerchant: true,
        });
      }
      const created = addTask({
        ...body,
        stallId: ownedMerchant.id,
      });
      if (!created) {
        return res.status(404).json({ error: "未找到当前商户信息" });
      }
      await persistStore();
      return res.status(201).json({
        ok: true,
        task: created.task,
        broadcast: created.broadcast,
        state: getPublicState(),
      });
    }

    if (action === "accept_task") {
      if (!body.taskId) {
        return res.status(400).json({ error: "缺少任务 ID" });
      }
      const identity = getCurrentSessionIdentity(req);
      const result = acceptTask(body.taskId, body.userName, identity);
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

    if (action === "complete_task") {
      if (!body.taskId) {
        return res.status(400).json({ error: "缺少任务 ID" });
      }
      const identity = getCurrentSessionIdentity(req);
      if (!identity.loggedIn) {
        return res.status(401).json({ error: "请先登录所属商户账号再确认任务完成", needsLogin: true });
      }
      const result = completeTask(body.taskId, identity);
      if (result.forbidden) {
        return res.status(403).json({ error: result.error });
      }
      if (result.error) {
        return res.status(result.status || 404).json({ error: result.error });
      }
      await persistStore();
      return res.status(200).json({
        ok: true,
        ...result,
        state: getPublicState(),
      });
    }

    if (["demo_support_stall", "demo_light_stall"].includes(action)) {
      if (!body.stallId) {
        return res.status(400).json({ error: "缺少摊位 ID" });
      }
      const amount = Math.max(1, Math.min(10, Number(body.amount) || 1));
      const { stall } = supportStallRecord(body.stallId, amount, body.userName || "赶集伙伴");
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

    if (action === "like_stall") {
      if (!body.stallId) {
        return res.status(400).json({ error: "缺少摊位 ID" });
      }
      const result = likeStallRecord(String(body.stallId), body.userName || "赶集伙伴");
      if (!result) {
        return res.status(404).json({ error: "未找到该摊位" });
      }
      await persistStore();
      return res.status(200).json({
        ok: true,
        stall: sanitizeStall(result.stall),
        speech: result.speech,
        state: getPublicState(),
      });
    }

    if (action === "unlike_stall") {
      if (!body.stallId) {
        return res.status(400).json({ error: "缺少摊位 ID" });
      }
      const result = unlikeStallRecord(String(body.stallId));
      if (!result) {
        return res.status(404).json({ error: "未找到该摊位" });
      }
      await persistStore();
      return res.status(200).json({
        ok: true,
        stall: sanitizeStall(result.stall),
        state: getPublicState(),
      });
    }

    if (action === "create_order") {
      const stallId = String(body.stallId || "").trim();
      if (!stallId) {
        return res.status(400).json({ error: "缺少摊位 ID" });
      }
      const rawStall = findRawStall(stallId);
      if (!rawStall) {
        return res.status(404).json({ error: "未找到该摊位" });
      }
      const goods = Array.isArray(rawStall.goods) ? rawStall.goods : [];
      const reqItems = Array.isArray(body.items) ? body.items : [];
      const goodsById = new Map(goods.map((g) => [g.id, g]));

      const normalized = [];
      let totalRice = 0;
      for (const entry of reqItems) {
        const item = goodsById.get(String(entry?.itemId || ""));
        const qty = Math.max(0, Math.min(20, Math.round(Number(entry?.qty) || 0)));
        if (item && qty > 0) {
          normalized.push({
            itemId: item.id,
            name: item.name,
            qty,
            price: Number(item.price) || 1,
          });
          totalRice += qty * (Number(item.price) || 1);
        }
      }

      if (!normalized.length || totalRice <= 0) {
        return res.status(400).json({ error: "请至少选择 1 件摊位风物" });
      }

      const recipient = String(body.recipient || "").trim().slice(0, 32);
      const phone = String(body.phone || "").trim().slice(0, 24);
      const address = String(body.address || "").trim().slice(0, 140);
      if (!recipient || !phone || !address) {
        return res.status(400).json({ error: "请填写收件人、联系电话与收件地址" });
      }

      const orderSummary = normalized
        .map((it) => `${it.name}${it.qty > 1 ? ` ×${it.qty}` : ""}`)
        .join("、")
        .slice(0, 80);
      const orderNote = String(body.orderNote || "").trim().slice(0, 80);

      const { stall } = supportStallRecord(
        stallId,
        totalRice,
        body.userName || recipient || "赶集伙伴",
        null,
        { orderSummary, orderNote }
      );
      const order = addOrderRecord({
        stallId,
        stallName: rawStall.name,
        boothId: rawStall.boothId || "",
        orderSummary,
        totalRice,
        recipient,
        phone,
        address,
        note: orderNote,
        actor: body.userName || recipient || "赶集伙伴",
        status: "confirmed",
        walletMode: "demo",
      });
      await persistStore();
      return res.status(200).json({
        ok: true,
        order: { ...order, items: normalized },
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

      const sess = unsealOrderContext(readCookie(req, "xiangji_session"));
      const scopes = String(sess?.scope || "").split(/\s+/).filter(Boolean);
      const hasSession = Boolean(sess?.sub);
      const tokenAlive = Boolean(sess?.accessToken) && Date.now() < Number(sess?.tokenExp || 0);
      const hasPostScope = scopes.includes("posts:write");

      // 已登录 xjdao 但 15 分钟令牌过期或缺少 posts:write 时，明确提示一键重新授权，不再悄悄降级成未发布的本地预览
      if (hasSession && !tokenAlive) {
        return res.status(401).json({
          error: "乡建DAO发帖令牌（15 分钟有效）已过期，点击一键重新授权后即可直接发布到广场",
          needsReauth: true,
          reason: "token_expired",
        });
      }
      if (hasSession && !hasPostScope) {
        return res.status(403).json({
          error: "当前登录授权未包含发帖权限（posts:write），请在 xjdao.net 确认勾选「发布公开帖子」后重新授权",
          needsReauth: true,
          reason: "missing_scope",
        });
      }

      if (hasSession && tokenAlive && hasPostScope) {
        const apiOrigin = (
          process.env.XJDAO_API_ORIGIN ||
          process.env.RICE_API_BASE_URL ||
          "https://xjdao.net"
        ).replace(/\/$/, "");
        const reqHost = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
        const reqProto = String(req.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
        const derivedOrigin = reqHost && !reqHost.includes("127.0.0.1") && !reqHost.includes("localhost")
          ? `${reqProto}://${reqHost}`
          : "https://xiangjizhi.vercel.app";
        const publicOrigin = (
          process.env.PUBLIC_SITE_URL || derivedOrigin
        ).replace(/\/$/, "");

        const rawKey = String(body.idempotencyKey || "").trim();
        const idempotencyKey = /^[A-Za-z0-9._:-]{1,128}$/.test(rawKey) ? rawKey : randomUUID();

        const stall = body.stallId ? findRawStall(String(body.stallId)) : null;
        const postBody = { text };
        if (stall && publicOrigin.startsWith("https://")) {
          postBody.article = {
            url: `${publicOrigin}/?stall=${encodeURIComponent(stall.id)}`,
            title: `乡集摊位 · ${stall.name}`.slice(0, 200),
            description: `${stall.node} · ${stall.story.slice(0, 120)}`,
          };
        }

        const upstream = await fetch(`${apiOrigin}/v1/posts`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${sess.accessToken}`,
            "Idempotency-Key": idempotencyKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(postBody),
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        });

        const payload = await upstream.json().catch(() => ({}));
        if (upstream.status === 401 || upstream.status === 403) {
          return res.status(upstream.status).json({
            error:
              payload?.message ||
              (upstream.status === 403
                ? "当前应用或账号缺少 posts:write 发帖权限，请重新授权"
                : "乡建DAO发帖令牌已失效，请重新授权后重试"),
            needsReauth: true,
            reason: upstream.status === 403 ? "missing_scope" : "token_expired",
          });
        }
        if (!upstream.ok) {
          return res.status(upstream.status || 502).json({
            error: payload?.message || payload?.error || `发布到乡建DAO失败（HTTP ${upstream.status}），请稍后重试`,
          });
        }

        const handleLabel = sess.handle ? `@${String(sess.handle).replace(/^@/, "")}` : body.author;
        const post = addCommunityPost({
          ...body,
          author: handleLabel,
          text,
        });
        await persistStore();
        return res.status(201).json({
          ok: true,
          mode: "live",
          post,
          uri: payload?.uri || "",
          cid: payload?.cid || "",
          postUrl: payload?.post_url || "",
          state: getPublicState(),
        });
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
