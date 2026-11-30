import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { OFFICIAL_NODES, SEEDED_MERCHANTS } from "./_nodes.js";

export { OFFICIAL_NODES };

export function getOAuthConfig() {
  const clientId = (
    process.env.XJDAO_CLIENT_ID ||
    process.env.XJDAO_OAUTH_CLIENT_ID ||
    process.env.OAUTH_CLIENT_ID ||
    process.env.CLIENT_ID ||
    ""
  ).trim();
  const clientSecret = (
    process.env.XJDAO_CLIENT_SECRET ||
    process.env.XJDAO_OAUTH_CLIENT_SECRET ||
    process.env.OAUTH_CLIENT_SECRET ||
    process.env.CLIENT_SECRET ||
    ""
  ).trim();
  const frontendOrigin = (
    process.env.XJDAO_FRONTEND_ORIGIN ||
    process.env.RICE_API_BASE_URL ||
    "https://xjdao.net"
  ).replace(/\/$/, "");
  const apiOrigin = (
    process.env.XJDAO_API_ORIGIN ||
    process.env.RICE_API_BASE_URL ||
    "https://xjdao.net"
  ).replace(/\/$/, "");
  const redirectUri = (process.env.XJDAO_REDIRECT_URI || "").trim();

  return {
    clientId,
    clientSecret,
    hasClientId: Boolean(clientId),
    hasClientSecret: Boolean(clientSecret),
    configured: Boolean(clientId && clientSecret),
    frontendOrigin,
    apiOrigin,
    redirectUri,
  };
}

export function getSemiOAuthConfig() {
  const clientId = (
    process.env.SEMI_CLIENT_ID ||
    process.env.SEMI_OAUTH_CLIENT_ID ||
    ""
  ).trim();
  const clientSecret = (
    process.env.SEMI_CLIENT_SECRET ||
    process.env.SEMI_OAUTH_CLIENT_SECRET ||
    ""
  ).trim();
  const frontendUrl = (process.env.SEMI_FRONTEND_URL || "https://www.semi.im").replace(/\/$/, "");
  const issuer = (process.env.SEMI_ISSUER || "https://api.semi.im").replace(/\/$/, "");
  const redirectUri = (process.env.SEMI_REDIRECT_URI || "").trim();

  return {
    clientId,
    clientSecret,
    hasClientId: Boolean(clientId),
    hasClientSecret: Boolean(clientSecret),
    configured: Boolean(clientId && clientSecret),
    frontendUrl,
    issuer,
    redirectUri,
  };
}

export function calcEffectiveHeat(stall) {
  const totalDays = Number(stall?.daysAgo) || 0;
  const factor = Math.pow(0.56, totalDays / 5);
  return Math.max(0.6, +(Number(stall?.heat || 8) * factor).toFixed(1));
}

// 商户上传照片：仅接受前端压缩后的 data:image/(jpeg|webp|png) Base64，上限约 220KB
const MAX_PHOTO_CHARS = 300000;
export function sanitizePhoto(input) {
  const v = String(input || "").trim();
  if (!v) return "";
  if (v.length > MAX_PHOTO_CHARS) return "";
  if (!/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(v)) return "";
  return v;
}

const seededIdSet = new Set(SEEDED_MERCHANTS.map((m) => m.id));
const seededById = new Map(SEEDED_MERCHANTS.map((m) => [m.id, m]));
const nodeById = new Map(OFFICIAL_NODES.map((n) => [n.id, n]));

const now = Date.now();

const DEFAULT_TASKS = [
  {
    id: "task-init-1",
    stallId: "m-vvsjr5-1",
    nodeId: "3mtluovvvsjr5",
    stallName: "凤凰岭有机时蔬园",
    nodeName: "北京小毛驴市民农园",
    title: "帮忙整理本季度 10 家生态农户的 CSA 产销台账数据并汇总表格",
    reward: 6,
    perk: "署名致谢并寄送一袋农园应季干菜体验装",
    tag: "数据整理",
    mode: "online",
    status: "open",
    acceptedBy: null,
    createdAt: now - 240000,
  },
  {
    id: "task-init-2",
    stallId: "stall-puhan",
    nodeId: "3mtluovtv2er5",
    stallName: "帮帮乡味生活馆",
    nodeName: "云南云丰耕乡",
    title: "帮忙整理生态丝瓜络与古法菜籽油价签并拍照上架",
    reward: 5,
    perk: "赠生态丝瓜络随身清洁块一块",
    tag: "现场搭把手",
    mode: "offline",
    status: "open",
    acceptedBy: null,
    createdAt: now - 180000,
  },
  {
    id: "task-init-3",
    stallId: "m-26ptr5-1",
    nodeId: "3mtluow26ptr5",
    stallName: "贵州村超·榕江村超酸汤非遗坊",
    nodeName: "贵州村超研究院",
    title: "帮忙撰写一篇「苗家非遗红酸汤与村超共创」800 字观察简报",
    reward: 6,
    perk: "寄送木姜子蘸水试吃装一瓶",
    tag: "报告撰写",
    mode: "online",
    status: "open",
    acceptedBy: null,
    createdAt: now - 120000,
  },
  {
    id: "task-init-4",
    stallId: "m-xuqyr5-2",
    nodeId: "3mtluovxuqyr5",
    stallName: "四坪霜降柿饼小院",
    nodeName: "屏南爱故乡合作社",
    title: "帮忙设计四坪古村霜降柿饼的小红书图文推广文案与排版",
    reward: 5,
    perk: "寄送高山霜降吊柿饼尝鲜包",
    tag: "内容共创",
    mode: "online",
    status: "open",
    acceptedBy: null,
    createdAt: now - 75000,
  },
  {
    id: "task-init-5",
    stallId: "m-7pbfr5-1",
    nodeId: "3mtluow7pbfr5",
    stallName: "广州国仁·岭南荔枝蜜蜂农社",
    nodeName: "广州国仁绿洲",
    title: "帮忙核对大湾区社区团购的 8 份荔枝原蜜在线发货清单",
    reward: 4,
    perk: "赠岭南荔枝蜜便携体验条",
    tag: "清单核对",
    mode: "online",
    status: "open",
    acceptedBy: null,
    createdAt: now - 30000,
  },
];

// 互助任务自动补给池：线上远程 + 线下在地均衡搭配，全国跨省伙伴随时可参与
const REPLENISH_TASK_POOL = [
  {
    stallId: "m-kfcjr5-1",
    nodeId: "3mtluowkfcjr5",
    stallName: "湖南爱故·湘西山茶油古法榨坊",
    nodeName: "湖南爱故乡网络",
    title: "帮忙校对古法木榨山茶油产地溯源调研报告的图文与数据",
    reward: 5,
    perk: "寄送一块手工山茶籽洁面皂",
    tag: "报告校对",
    mode: "online",
  },
  {
    stallId: "m-rsvor5-1",
    nodeId: "3mtluovrsvor5",
    stallName: "上海乐闲·江南稻鸭共生新米社",
    nodeName: "上海乐闲谷农场",
    title: "帮忙将稻鸭共生自然农法的田间素材整理成 30 秒传播脚本",
    reward: 5,
    perk: "寄送手磨黑米糕粉一袋",
    tag: "传播脚本",
    mode: "online",
  },
  {
    stallId: "m-tv2er5-2",
    nodeId: "3mtluovtv2er5",
    stallName: "喜洲古法红糖铺",
    nodeName: "云南云丰耕乡",
    title: "帮忙把刚切块封装好的古法老姜红糖装箱入库",
    reward: 5,
    perk: "请喝一杯现熬玫瑰姜糖茶",
    tag: "现场搭把手",
    mode: "offline",
  },
  {
    stallId: "m-5hhsr5-1",
    nodeId: "3mtluow5hhsr5",
    stallName: "山西晋土·晋土旱作老麦面坊",
    nodeName: "山西晋土耕耘",
    title: "帮忙整理 54 位社员的旱作有机小麦收成统计表并做可视化摘要",
    reward: 6,
    perk: "寄送 500g 旱作老麦面试吃装",
    tag: "数据分析",
    mode: "online",
  },
  {
    stallId: "m-h6y2r5-1",
    nodeId: "3mtluowh6y2r5",
    stallName: "广西公平·喀斯特山泉沃柑园",
    nodeName: "广西公平田野",
    title: "帮忙抽检刚采摘的树熟生态沃柑甜度并整理装箱",
    reward: 5,
    perk: "回赠 3 斤现摘生态沃柑",
    tag: "产地直供",
    mode: "offline",
  },
  {
    stallId: "m-j5emr5-3",
    nodeId: "3mtluowj5emr5",
    stallName: "永春古法老醋手作社",
    nodeName: "永春生态文明院",
    title: "帮忙把永春老醋五年陈酿酿造口述史整理成社区科普长文",
    reward: 5,
    perk: "寄送老醋泡黑豆体验瓶",
    tag: "文案整理",
    mode: "online",
  },
  {
    stallId: "m-eykqr5-3",
    nodeId: "3mtluoweykqr5",
    stallName: "山野古树茶寮",
    nodeName: "玉溪晶喜庄园",
    title: "帮忙整理本季林下古树茶试饮包并按节点分类",
    reward: 5,
    perk: "请喝头道古树炭火烤茶",
    tag: "以茶会友",
    mode: "offline",
  },
  {
    stallId: "m-sukvr5-4",
    nodeId: "3mtluovsukvr5",
    stallName: "新会陈皮古法晒场",
    nodeName: "香港岭南彩园",
    title: "帮忙汇总大湾区可持续农耕社区分享会的参会问卷与洞察报告",
    reward: 6,
    perk: "寄送五年陈化新会陈皮试泡装",
    tag: "调研报告",
    mode: "online",
  },
];

let taskReplenishCursor = 0;

function ensureOpenTasksAndOrder(minOpen = 5) {
  if (!Array.isArray(globalStore.tasks)) globalStore.tasks = [];
  const inProgressTasks = globalStore.tasks.filter((t) => t.status === "in_progress");
  const openTasks = globalStore.tasks.filter((t) => t.status === "open");
  const doneTasks = globalStore.tasks.filter(
    (t) => t.status !== "open" && t.status !== "in_progress"
  );
  const existingOpenTitles = new Set([
    ...openTasks.map((t) => t.title),
    ...inProgressTasks.map((t) => t.title),
  ]);
  const added = [];

  let guard = 0;
  while (openTasks.length < minOpen && guard < REPLENISH_TASK_POOL.length * 2) {
    const tpl = REPLENISH_TASK_POOL[taskReplenishCursor % REPLENISH_TASK_POOL.length];
    taskReplenishCursor += 1;
    guard += 1;
    if (existingOpenTitles.has(tpl.title) && guard < REPLENISH_TASK_POOL.length) {
      continue;
    }
    const stall = findRawStall(tpl.stallId);
    const node = nodeById.get(stall?.nodeId || tpl.nodeId);
    const fresh = {
      id: `task-auto-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      stallId: stall?.id || tpl.stallId,
      nodeId: node?.id || tpl.nodeId,
      targetStallId: null,
      stallName: stall?.name || tpl.stallName,
      nodeName: node?.shortName || tpl.nodeName || "",
      title: tpl.title,
      reward: tpl.reward,
      perk: tpl.perk,
      tag: tpl.tag,
      mode: tpl.mode || "online",
      status: "open",
      acceptedBy: null,
      createdAt: Date.now(),
    };
    openTasks.push(fresh);
    existingOpenTitles.add(fresh.title);
    added.push(fresh);
  }

  inProgressTasks.sort((a, b) => (b.acceptedAt || b.createdAt || 0) - (a.acceptedAt || a.createdAt || 0));
  doneTasks.sort((a, b) => (b.completedAt || b.acceptedAt || b.createdAt || 0) - (a.completedAt || a.acceptedAt || a.createdAt || 0));
  globalStore.tasks = [...inProgressTasks, ...openTasks, ...doneTasks.slice(0, 24)];
  return added;
}

function createInitialStore() {
  return {
    stalls: structuredClone(SEEDED_MERCHANTS),
    tasks: structuredClone(DEFAULT_TASKS),
    flows: [],
    broadcasts: [
      {
        id: "bc-init-1",
        stallId: "stall-puhan",
        nodeId: "3mtluovtv2er5",
        stallName: "帮帮乡味生活馆",
        nodeName: "云南云丰耕乡",
        taskId: "task-init-1",
        title: "帮忙整理生态丝瓜络与古法菜籽油价签并拍照上架",
        reward: 5,
        createdAt: now - 15000,
      },
    ],
    posts: [],
    orderRecords: [],
    orders: new Map(),
    fulfilledTxIds: new Set(),
    hardwarePulses: new Map(),
    updatedAt: Date.now(),
  };
}

const globalStore = globalThis.__XIANGJI_STORE_V5__ || createInitialStore();
globalThis.__XIANGJI_STORE_V5__ = globalStore;

// Upstash Redis / Vercel KV REST 轻量增量同步（仅存自定义商户 + 热度变更 + 任务订单，体积极小）
const REDIS_STATE_KEY = "xiangji:v5:state";
const PERSISTED_SCHEMA_VERSION = 6;
const dirtyPulseIds = new Set();

// 只迁移已失效的关联和旧任务状态；不改写有效任务、订单或互动内容。
function normalizeHydratedHistory() {
  const stallIds = new Set(globalStore.stalls.map((stall) => stall.id));
  let changed = false;

  globalStore.tasks = globalStore.tasks.map((task) => {
    if (task?.status !== "accepted") return task;
    changed = true;
    return {
      ...task,
      status: "completed",
      completedAt:
        Number(task.completedAt) || Number(task.acceptedAt) || Number(task.createdAt) || 0,
    };
  });

  const validFlows = globalStore.flows.filter((flow) => {
    const fromStallId = String(flow?.fromStallId || "");
    const toStallId = String(flow?.toStallId || "");
    return (
      (!fromStallId || stallIds.has(fromStallId)) &&
      (!toStallId || stallIds.has(toStallId))
    );
  });
  if (validFlows.length !== globalStore.flows.length) changed = true;
  globalStore.flows = validFlows;

  const validBroadcasts = globalStore.broadcasts.filter((broadcast) => {
    const stallId = String(broadcast?.stallId || "");
    return !stallId || stallIds.has(stallId);
  });
  if (validBroadcasts.length !== globalStore.broadcasts.length) changed = true;
  globalStore.broadcasts = validBroadcasts;

  return changed;
}

export function getRedisConfig() {
  const url = (
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    ""
  ).replace(/\/$/, "");
  const token = (
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    ""
  ).trim();
  return {
    url,
    token,
    enabled: Boolean(url && token),
  };
}

async function redisCmd(command) {
  const { url, token, enabled } = getRedisConfig();
  if (!enabled) return null;
  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(2500),
    });
    if (!resp.ok) return null;
    const json = await resp.json();
    return json?.result ?? null;
  } catch {
    return null;
  }
}

export async function ensureHydrated() {
  if (!getRedisConfig().enabled) {
    normalizeHydratedHistory();
    ensureOpenTasksAndOrder(5);
    return globalStore;
  }
  let needsPersistence = false;
  const raw = await redisCmd(["GET", REDIS_STATE_KEY]);
  if (typeof raw === "string" && raw) {
    try {
      const parsed = JSON.parse(raw);
      const overrides = parsed.heatOverrides && typeof parsed.heatOverrides === "object"
        ? parsed.heatOverrides
        : {};
      const customMerchants = Array.isArray(parsed.customMerchants)
        ? parsed.customMerchants
        : [];

      const customById = new Map(
        customMerchants.filter((m) => m && m.id).map((m) => [m.id, m])
      );

      const hydratedSeeded = SEEDED_MERCHANTS.map((base) => {
        const legacyCustom = customById.get(base.id);
        const ov = overrides[base.id];
        const merged = legacyCustom
          ? {
              ...structuredClone(base),
              ...legacyCustom,
              contactPhone: legacyCustom.contactPhone || base.contactPhone || "",
            }
          : structuredClone(base);
        if (!ov) return merged;
        return {
          ...merged,
          heat: Number.isFinite(Number(ov.heat)) ? Number(ov.heat) : merged.heat,
          daysAgo: Number.isFinite(Number(ov.daysAgo)) ? Number(ov.daysAgo) : merged.daysAgo,
          _paymentKey: String(ov._paymentKey ?? merged._paymentKey ?? ""),
          _pointId: String(ov._pointId ?? merged._pointId ?? ""),
        };
      });

      const normalizedCustom = customMerchants
        .filter((m) => m && m.id && !seededIdSet.has(m.id))
        .map((m) => {
          const node = nodeById.get(m.nodeId) || OFFICIAL_NODES[0];
          return {
            ...m,
            nodeId: node.id,
            node: m.node || node.name,
            nodeShort: m.nodeShort || node.shortName,
            province: m.province || node.province,
            city: m.city || node.city,
            lat: Number.isFinite(Number(m.lat)) ? Number(m.lat) : node.lat,
            lng: Number.isFinite(Number(m.lng)) ? Number(m.lng) : node.lng,
            thumb: m.thumb || m.photo || "/art/prod-seed.jpg",
            photo: m.photo || m.thumb || "/art/prod-seed.jpg",
            goods:
              Array.isArray(m.goods) && m.goods.length
                ? m.goods
                : [{ id: `${m.id}-g1`, name: `${m.name || "风物"}主打`, spec: "产地直供 1 份", price: 5 }],
          };
        });

      globalStore.stalls = [...normalizedCustom, ...hydratedSeeded];

      if (Array.isArray(parsed.tasks)) {
        globalStore.tasks = parsed.tasks.map((t) => {
          const direct = findRawStall(t.stallId);
          const healed =
            direct ||
            globalStore.stalls.find((s) => s.nodeId === t.nodeId && s.name === t.stallName) ||
            globalStore.stalls.find((s) => s.nodeId === t.nodeId);
          return {
            ...t,
            stallId: healed?.id || t.stallId,
            stallName: healed?.name || t.stallName,
            mode:
              t.mode === "online" || t.mode === "offline"
                ? t.mode
                : /数据|报告|文案|笔记|清单|校对|脚本|汇总|调研|推广|分享/.test(String(t.title || ""))
                ? "online"
                : "offline",
          };
        });
      }
      if (Array.isArray(parsed.flows)) globalStore.flows = parsed.flows;
      if (Array.isArray(parsed.broadcasts)) globalStore.broadcasts = parsed.broadcasts;
      if (Array.isArray(parsed.posts)) globalStore.posts = parsed.posts;
      if (Array.isArray(parsed.orderRecords)) globalStore.orderRecords = parsed.orderRecords;
      if (Array.isArray(parsed.fulfilledTxIds)) {
        globalStore.fulfilledTxIds = new Set(parsed.fulfilledTxIds);
      }
      if (parsed.hardwarePulses && typeof parsed.hardwarePulses === "object") {
        globalStore.hardwarePulses = new Map(Object.entries(parsed.hardwarePulses));
      }
      if (typeof parsed.updatedAt === "number") {
        globalStore.updatedAt = parsed.updatedAt;
      }

      needsPersistence =
        normalizeHydratedHistory() ||
        !Number.isFinite(Number(parsed.schemaVersion)) ||
        Number(parsed.schemaVersion) < PERSISTED_SCHEMA_VERSION;
    } catch {}
  }

  const replenished = ensureOpenTasksAndOrder(5);
  if (needsPersistence || replenished.length > 0) {
    await persistStore();
  }
  return globalStore;
}

export async function persistStore() {
  globalStore.updatedAt = Date.now();
  if (!getRedisConfig().enabled) {
    dirtyPulseIds.clear();
    return { stateSaved: true, pulsesSaved: true };
  }

  const heatOverrides = {};
  const customMerchants = [];
  for (const s of globalStore.stalls) {
    if (seededIdSet.has(s.id)) {
      const base = seededById.get(s.id);
      if (
        s.heat !== base.heat ||
        s.daysAgo !== base.daysAgo ||
        (s._paymentKey && s._paymentKey !== base._paymentKey) ||
        (s._pointId && s._pointId !== base._pointId)
      ) {
        heatOverrides[s.id] = {
          heat: s.heat,
          daysAgo: s.daysAgo,
          _paymentKey: s._paymentKey || "",
          _pointId: s._pointId || "",
        };
      }
    } else {
      customMerchants.push(s);
    }
  }

  const snapshot = {
    schemaVersion: PERSISTED_SCHEMA_VERSION,
    heatOverrides,
    customMerchants: customMerchants.slice(0, 120),
    tasks: globalStore.tasks.slice(0, 60),
    flows: globalStore.flows.slice(0, 60),
    broadcasts: globalStore.broadcasts.slice(0, 20),
    posts: globalStore.posts.slice(0, 30),
    orderRecords: (globalStore.orderRecords || []).slice(0, 80),
    fulfilledTxIds: [...globalStore.fulfilledTxIds].slice(-200),
    hardwarePulses: Object.fromEntries(globalStore.hardwarePulses.entries()),
    updatedAt: globalStore.updatedAt,
  };

  const stateSaved = (await redisCmd(["SET", REDIS_STATE_KEY, JSON.stringify(snapshot)])) === "OK";
  if (!stateSaved) {
    return { stateSaved: false, pulsesSaved: false };
  }

  let pulsesSaved = true;
  const savedPulseIds = [];
  for (const stallId of dirtyPulseIds) {
    const pulse = globalStore.hardwarePulses.get(stallId);
    if (pulse) {
      const saved =
        (await redisCmd(["SET", `xiangji:v2:pulse:${stallId}`, JSON.stringify(pulse)])) === "OK";
      pulsesSaved = pulsesSaved && saved;
      if (saved) savedPulseIds.push(stallId);
    }
  }
  for (const stallId of savedPulseIds) dirtyPulseIds.delete(stallId);
  return { stateSaved: true, pulsesSaved };
}

// 从 HttpOnly 加密 Cookie 读取当前请求者的真实登录身份（乡建DAO 优先，兼容 Semi）
export function getCurrentSessionIdentity(req) {
  const xjSess = unsealOrderContext(readCookie(req, "xiangji_session"));
  const semiSess = unsealOrderContext(readCookie(req, "xiangji_semi_session"));
  const ownerSubs = [];
  if (xjSess?.sub) ownerSubs.push(`xjdao:${String(xjSess.sub)}`);
  if (semiSess?.sub) ownerSubs.push(`semi:${String(semiSess.sub)}`);

  if (xjSess?.sub) {
    const h = String(xjSess.handle || xjSess.sub).trim();
    return {
      loggedIn: true,
      provider: "xjdao",
      sub: String(xjSess.sub),
      ownerSub: `xjdao:${String(xjSess.sub)}`,
      ownerSubs,
      handle: h.startsWith("@") ? h : `@${h}`,
    };
  }
  if (semiSess?.sub) {
    const h = String(semiSess.handle || semiSess.sub).trim();
    return {
      loggedIn: true,
      provider: "semi",
      sub: String(semiSess.sub),
      ownerSub: `semi:${String(semiSess.sub)}`,
      ownerSubs,
      handle: h.startsWith("@") ? h : `@${h}`,
    };
  }
  return {
    loggedIn: false,
    provider: null,
    sub: "",
    ownerSub: "",
    ownerSubs: [],
    handle: "",
  };
}

export function findMerchantByOwner(ownerSubOrList) {
  const list = Array.isArray(ownerSubOrList)
    ? ownerSubOrList.filter(Boolean)
    : ownerSubOrList
    ? [ownerSubOrList]
    : [];
  if (!list.length) return null;
  const set = new Set(list);
  return globalStore.stalls.find((s) => s.ownerSub && set.has(s.ownerSub)) || null;
}

export function removeMerchantByOwner(ownerSubOrList) {
  const merchant = findMerchantByOwner(ownerSubOrList);
  if (!merchant || seededIdSet.has(merchant.id)) return null;
  globalStore.stalls = globalStore.stalls.filter((s) => s.id !== merchant.id);
  return merchant;
}

// 脱敏输出给前端：绝不暴露摊主私有 _paymentKey
export function sanitizeStall(stall) {
  const { _paymentKey, _pointId, ...pub } = stall;
  const hasDirectWallet = Boolean(_paymentKey && _paymentKey.trim());
  const hasEnvFallback = Boolean(process.env.RICE_PAYMENT_KEY);
  return {
    ...pub,
    hasDirectWallet,
    walletMode: hasDirectWallet ? "vendor_direct" : hasEnvFallback ? "env_fallback" : "demo",
  };
}

export function getPublicState() {
  const pulses = {};
  for (const [stallId, p] of globalStore.hardwarePulses.entries()) {
    const pending = Boolean(p.pending ?? p.lit);
    const lastTriggeredAt = p.lastTriggeredAt || p.lastLitAt || null;
    pulses[stallId] = {
      active: Boolean(pending || (lastTriggeredAt && Date.now() - lastTriggeredAt < 18000)),
      pendingHardwareRead: pending,
      event: p.event || "online_like",
      speech: p.speech || "",
      count: p.count || 0,
      lastTriggeredAt,
      lastLitAt: lastTriggeredAt,
    };
  }

  // 严格按「节点总热度 = 该节点下所有商户有效热度之和」实时聚合全国 30 个官方节点
  const nodeStats = new Map();
  for (const n of OFFICIAL_NODES) {
    nodeStats.set(n.id, { merchantCount: 0, totalHeat: 0 });
  }
  for (const s of globalStore.stalls) {
    const stat = nodeStats.get(s.nodeId);
    if (stat) {
      stat.merchantCount += 1;
      stat.totalHeat += calcEffectiveHeat(s);
    }
  }

  const nodes = OFFICIAL_NODES.map((n) => {
    const stat = nodeStats.get(n.id) || { merchantCount: 0, totalHeat: 0 };
    return {
      ...n,
      merchantCount: stat.merchantCount,
      totalHeat: +stat.totalHeat.toFixed(1),
    };
  });

  return {
    nodes,
    stalls: globalStore.stalls.map(sanitizeStall),
    tasks: globalStore.tasks,
    flows: globalStore.flows.slice(0, 25),
    broadcasts: globalStore.broadcasts.slice(0, 12),
    posts: globalStore.posts.slice(0, 20),
    orders: (globalStore.orderRecords || []).slice(0, 40),
    pulses,
    serverNow: Date.now(),
    updatedAt: globalStore.updatedAt,
  };
}

export function findRawStall(stallId) {
  return globalStore.stalls.find((s) => s.id === stallId) || null;
}

const DEFAULT_THUMB_BY_CAT = {
  生态农产: "/art/prod-seed.jpg",
  美食饮品: "/art/real-sugar-stall.jpg",
  手作器物: "/art/real-pottery-stall.jpg",
};

export function addStall(input, ownerIdentity = null) {
  const category = ["生态农产", "美食饮品", "手作器物"].includes(input.category)
    ? input.category
    : "生态农产";

  const requestedNodeId = String(input.nodeId || "").trim();
  const targetNode =
    nodeById.get(requestedNodeId) ||
    OFFICIAL_NODES.find((n) => n.name === String(input.node || "").trim()) ||
    OFFICIAL_NODES[0];

  const latNum = Number(input.lat);
  const lngNum = Number(input.lng);
  const hasRealGeo =
    Number.isFinite(latNum) &&
    Number.isFinite(lngNum) &&
    latNum >= 15 &&
    latNum <= 55 &&
    lngNum >= 72 &&
    lngNum <= 136;

  const lat = hasRealGeo
    ? +latNum.toFixed(6)
    : +(targetNode.lat + (Math.random() - 0.5) * 0.04).toFixed(6);
  const lng = hasRealGeo
    ? +lngNum.toFixed(6)
    : +(targetNode.lng + (Math.random() - 0.5) * 0.05).toFixed(6);

  const ownerSub = ownerIdentity?.ownerSub || "";
  const existingOwned = ownerSub ? findMerchantByOwner(ownerIdentity.ownerSubs || ownerSub) : null;
  const id =
    existingOwned?.id ||
    "stall-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 5);

  const ownerName = (input.ownerName || ownerIdentity?.handle || "新农人").trim().slice(0, 24);
  const cleanName = String(input.name).trim().slice(0, 28);
  const cleanAddress = String(input.address || input.location || `${targetNode.province}${targetNode.city}`).trim().slice(0, 80);

  let goods = [];
  if (Array.isArray(input.goods) && input.goods.length) {
    goods = input.goods
      .slice(0, 8)
      .map((item, idx) => {
        const gName = String(item?.name || "").trim().slice(0, 28);
        if (!gName) return null;
        return {
          id: `${id}-g${idx + 1}`,
          name: gName,
          spec: String(item?.spec || "产地直供 1 份").trim().slice(0, 24),
          price: Math.max(1, Math.min(200, Math.round(Number(item?.price) || 5))),
        };
      })
      .filter(Boolean);
  }
  if (!goods.length) {
    const rawGoodName = String(input.goodName || "").trim().slice(0, 28);
    const rawGoodPrice = Math.max(1, Math.min(200, Math.round(Number(input.goodPrice) || 5)));
    goods = rawGoodName
      ? [{ id: `${id}-g1`, name: rawGoodName, spec: "产地直供 1 份", price: rawGoodPrice }]
      : [{ id: `${id}-g1`, name: `${cleanName}主打风物`, spec: "产地精选 1 份", price: 5 }];
  }

  const uploadedPhoto = sanitizePhoto(input.photoDataUrl);
  const fallbackImg = existingOwned?.photo || DEFAULT_THUMB_BY_CAT[category] || "/art/prod-seed.jpg";
  const finalPhoto = uploadedPhoto || fallbackImg;

  const stall = {
    id,
    boothId: existingOwned?.boothId || `M${String(globalStore.stalls.length + 1).slice(-3)}`,
    nodeId: targetNode.id,
    node: targetNode.name,
    nodeShort: targetNode.shortName,
    province: targetNode.province,
    city: targetNode.city,
    address: cleanAddress,
    contactPhone: String(input.contactPhone || existingOwned?.contactPhone || "138-0013-8000").trim().slice(0, 24),
    name: cleanName,
    category,
    lat,
    lng,
    heat: existingOwned ? existingOwned.heat : 12.5,
    daysAgo: 0,
    ownerName,
    ownerSub,
    did: ownerIdentity?.handle || existingOwned?.did || `@${id.slice(-6)}.xjdao.net`,
    story: String(input.story).trim().slice(0, 220),
    photo: finalPhoto,
    thumb: finalPhoto,
    aiPitch: `新入驻「${targetNode.shortName}」节点的真实商户，位于${cleanAddress}，主打${goods[0].name}，欢迎下单或点亮喜欢支持。`,
    goods,
    _paymentKey: String(input.paymentKey || existingOwned?._paymentKey || "").trim(),
    _pointId: String(input.pointId || existingOwned?._pointId || "").trim(),
  };

  if (existingOwned) {
    globalStore.stalls = [stall, ...globalStore.stalls.filter((s) => s.id !== existingOwned.id)];
  } else {
    globalStore.stalls.unshift(stall);
  }

  globalStore.flows.unshift({
    id: "flow-" + Date.now().toString(36),
    fromStallId: stall.id,
    toStallId: null,
    actor: `${ownerName} 入驻「${targetNode.shortName}」`,
    summary: `「${stall.name}」加入全国乡建活地图`,
    rice: 0,
    type: "onboard",
    createdAt: Date.now(),
  });
  return stall;
}

export function bindStallWallet(stallId, paymentKey, pointId = "") {
  const stall = findRawStall(stallId);
  if (!stall) return null;
  stall._paymentKey = String(paymentKey || "").trim();
  stall._pointId = String(pointId || "").trim();
  return stall;
}

export function addTask(input) {
  const stall = findRawStall(input.stallId);
  if (!stall) return null;
  const node = nodeById.get(stall.nodeId);
  const reward = Math.max(1, Math.min(20, Math.round(Number(input.reward) || 4)));
  const task = {
    id: "task-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 5),
    stallId: stall.id,
    nodeId: stall.nodeId || "",
    targetStallId: input.targetStallId || null,
    stallName: stall.name,
    nodeName: node?.shortName || stall.nodeShort || "",
    title: String(input.title).trim().slice(0, 80),
    reward,
    perk: String(input.perk || "商户主理人诚挚致谢与风物分享").trim().slice(0, 50),
    tag: String(input.tag || (input.mode === "offline" ? "线下搭把手" : "线上共创")).trim().slice(0, 14),
    mode: input.mode === "offline" ? "offline" : "online",
    status: "open",
    acceptedBy: null,
    createdAt: Date.now(),
  };
  globalStore.tasks.unshift(task);
  const broadcast = {
    id: "bc-" + task.id,
    stallId: stall.id,
    nodeId: stall.nodeId || "",
    stallName: stall.name,
    nodeName: task.nodeName,
    taskId: task.id,
    title: task.title,
    reward: task.reward,
    createdAt: task.createdAt,
  };
  globalStore.broadcasts.unshift(broadcast);
  globalStore.broadcasts = globalStore.broadcasts.slice(0, 12);
  return { task, broadcast };
}

export function acceptTask(taskId, userName = "社区伙伴", accepterIdentity = null) {
  const task = globalStore.tasks.find((t) => t.id === taskId);
  if (!task) return { error: "TASK_NOT_FOUND" };
  if (task.status !== "open") {
    return { alreadyAccepted: true, task };
  }
  task.status = "in_progress";
  task.acceptedBy = String(userName || "社区伙伴").trim().slice(0, 24);
  task.acceptedBySub = accepterIdentity?.ownerSub || "";
  task.acceptedAt = Date.now();

  const stall = findRawStall(task.stallId);
  if (stall) {
    stall.heat = +(Number(stall.heat || 8) + 1.2).toFixed(1);
    stall.daysAgo = 0;
  }

  const flow = {
    id: "flow-" + Date.now().toString(36),
    fromStallId: task.stallId,
    toStallId: task.targetStallId || null,
    actor: `${task.acceptedBy} ⇄ ${task.stallName}`,
    summary: `已接取任务「${task.title.slice(0, 18)}…」（进行中）`,
    rice: 0,
    type: "task_accept",
    createdAt: Date.now(),
  };
  globalStore.flows.unshift(flow);

  const addedTasks = ensureOpenTasksAndOrder(5);
  if (addedTasks.length) {
    const newest = addedTasks[0];
    globalStore.broadcasts.unshift({
      id: "bc-" + newest.id,
      stallId: newest.stallId,
      nodeId: newest.nodeId || "",
      stallName: newest.stallName,
      nodeName: newest.nodeName || "",
      taskId: newest.id,
      title: newest.title,
      reward: newest.reward,
      createdAt: newest.createdAt,
    });
    globalStore.broadcasts = globalStore.broadcasts.slice(0, 12);
  }
  return { task, flow, reward: task.reward };
}

export function completeTask(taskId, ownerIdentity = null) {
  const task = globalStore.tasks.find((t) => t.id === taskId);
  if (!task) return { error: "TASK_NOT_FOUND" };
  if (task.status === "completed" || task.status === "accepted") {
    return { alreadyCompleted: true, task };
  }
  if (task.status !== "in_progress") {
    return { error: "该任务尚未被接取，无需确认完成", status: 400 };
  }

  const ownedMerchant = ownerIdentity?.ownerSubs?.length
    ? findMerchantByOwner(ownerIdentity.ownerSubs)
    : null;
  if (!ownedMerchant || ownedMerchant.id !== task.stallId) {
    return {
      forbidden: true,
      error: "仅发布该任务的所属商户可确认任务完成",
    };
  }

  task.status = "completed";
  task.completedAt = Date.now();
  task.completedBy = ownedMerchant.name;

  const stall = findRawStall(task.stallId);
  if (stall) {
    stall.heat = +(Number(stall.heat || 8) + 2).toFixed(1);
    stall.daysAgo = 0;
  }

  const flow = {
    id: "flow-" + Date.now().toString(36),
    fromStallId: task.stallId,
    toStallId: task.targetStallId || null,
    actor: `${task.stallName} ✓ ${task.acceptedBy || "社区伙伴"}`,
    summary: `确认完成互助「${task.title.slice(0, 18)}…」`,
    rice: task.reward,
    type: "task_complete",
    createdAt: Date.now(),
  };
  globalStore.flows.unshift(flow);
  ensureOpenTasksAndOrder(5);
  return { task, flow, reward: task.reward };
}

export function supportStallRecord(stallId, amount = 1, actor = "社区伙伴", txId = null, orderMeta = null) {
  if (txId && globalStore.fulfilledTxIds.has(txId)) {
    const existing = findRawStall(stallId);
    return { stall: existing, duplicate: true };
  }
  if (txId) {
    globalStore.fulfilledTxIds.add(txId);
  }
  const stall = findRawStall(stallId);
  if (!stall) return { stall: null, duplicate: false };

  const boost = Math.max(2, Number(amount) * 2.5);
  stall.heat = +(Number(stall.heat || 8) + boost).toFixed(1);
  stall.daysAgo = 0;

  const orderSummary = String(orderMeta?.orderSummary || "").trim();
  const summary = orderSummary
    ? `下单「${orderSummary}」(${amount} 🌾)`
    : txId
    ? `xjdao 稻米直连支持 (${amount} 🌾)`
    : `下单支持商户 (${amount} 🌾)`;

  globalStore.flows.unshift({
    id: "flow-" + Date.now().toString(36),
    fromStallId: stall.id,
    toStallId: null,
    actor: `${actor} → ${stall.name}`,
    summary,
    rice: Number(amount) || 1,
    type: "rice",
    txId,
    createdAt: Date.now(),
  });

  return { stall, duplicate: false };
}

export const lightStallRecord = supportStallRecord;

export function likeStallRecord(stallId, actor = "社区伙伴") {
  const stall = findRawStall(stallId);
  if (!stall) return null;

  stall.heat = +(Number(stall.heat || 8) + 1).toFixed(1);
  stall.daysAgo = 0;

  globalStore.flows.unshift({
    id: "flow-" + Date.now().toString(36),
    fromStallId: stall.id,
    toStallId: null,
    actor: `${String(actor || "社区伙伴").trim().slice(0, 24)} → ${stall.name}`,
    summary: "线上点赞支持商户",
    rice: 0,
    type: "online_like",
    createdAt: Date.now(),
  });

  triggerHardwarePulse(stall.id, { event: "online_like", speech: "有人给我们点赞啦" });
  return { stall, speech: "有人给我们点赞啦" };
}

export function unlikeStallRecord(stallId) {
  const stall = findRawStall(stallId);
  if (!stall) return null;
  stall.heat = Math.max(1, +(Number(stall.heat || 8) - 1).toFixed(1));
  return { stall };
}

export function recordOfflineInteraction(stallId, event = "offline_like", boost, eventId = "") {
  const stall = findRawStall(stallId);
  if (!stall) return null;

  const isRice = event === "offline_rice";
  const canonicalEvent = isRice ? "offline_rice" : "offline_like";
  const normalizedEventId = String(eventId || "").trim().slice(0, 96);
  const existing = normalizedEventId
    ? globalStore.flows.find((flow) => flow.hardwareEventId === normalizedEventId)
    : null;
  if (existing) {
    if (existing.fromStallId !== stallId || existing.type !== canonicalEvent) {
      return { conflict: true, eventId: normalizedEventId };
    }
    return {
      stall,
      heat: Number(stall.heat),
      event: canonicalEvent,
      boost: Number(existing.heatBoost) || 0,
      eventId: normalizedEventId,
      duplicate: true,
    };
  }
  const defaultBoost = isRice ? 2.5 : 1;
  const delta = Math.max(0.5, Math.min(10, Number(boost) || defaultBoost));
  stall.heat = +(Number(stall.heat || 8) + delta).toFixed(1);
  stall.daysAgo = 0;

  globalStore.flows.unshift({
    id: "flow-" + Date.now().toString(36),
    fromStallId: stall.id,
    toStallId: null,
    actor: isRice ? "线下扫码支付" : "线下「我的喜欢」",
    summary: isRice
      ? "线下扫码支付 1 稻米，线上热度同步上升"
      : "线下「我的喜欢」，线上热度同步上升",
    rice: isRice ? 1 : 0,
    type: canonicalEvent,
    hardwareEventId: normalizedEventId || undefined,
    heatBoost: delta,
    createdAt: Date.now(),
  });

  return {
    stall,
    heat: stall.heat,
    event: canonicalEvent,
    boost: delta,
    eventId: normalizedEventId,
    duplicate: false,
  };
}

export function recordHardwareWave(stallId, boost = 1) {
  return recordOfflineInteraction(stallId, "offline_like", boost);
}

export function addCommunityPost(input) {
  const post = {
    id: "post-" + Date.now().toString(36),
    author: String(input.author || "社区伙伴").trim().slice(0, 24),
    stallId: input.stallId || null,
    stallName: input.stallName || "",
    text: String(input.text || "").trim().slice(0, 300),
    createdAt: Date.now(),
  };
  globalStore.posts.unshift(post);
  globalStore.posts = globalStore.posts.slice(0, 30);
  return post;
}

export function addOrderRecord(input) {
  if (!Array.isArray(globalStore.orderRecords)) {
    globalStore.orderRecords = [];
  }
  const txId = input.txId ? String(input.txId).trim() : null;
  if (txId) {
    const existing = globalStore.orderRecords.find((o) => o.txId && o.txId === txId);
    if (existing) return existing;
  }
  const stall = input.stallId ? findRawStall(String(input.stallId)) : null;
  const order = {
    id: String(input.id || `ord-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`),
    stallId: String(input.stallId || ""),
    stallName: String(input.stallName || stall?.name || "乡集商户").slice(0, 36),
    boothId: String(input.boothId || stall?.boothId || ""),
    orderSummary: String(input.orderSummary || "").trim().slice(0, 90),
    totalRice: Math.max(1, Math.round(Number(input.totalRice) || 1)),
    recipient: String(input.recipient || "").trim().slice(0, 32),
    phone: String(input.phone || "").trim().slice(0, 24),
    address: String(input.address || "").trim().slice(0, 140),
    note: String(input.note || "").trim().slice(0, 80),
    actor: String(input.actor || "社区伙伴").trim().slice(0, 24),
    txId,
    status: String(input.status || "confirmed"),
    walletMode: String(input.walletMode || "demo"),
    createdAt: Number(input.createdAt) || Date.now(),
  };
  globalStore.orderRecords.unshift(order);
  globalStore.orderRecords = globalStore.orderRecords.slice(0, 80);
  return order;
}

export function readCookie(req, name) {
  const header = req.headers?.cookie || "";
  const match = header
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(name + "="));
  return match ? match.slice(name.length + 1) : "";
}

export function saveOrder(riceOrderId, data) {
  globalStore.orders.set(riceOrderId, { ...data, createdAt: Date.now() });
}

export function getOrder(riceOrderId) {
  return globalStore.orders.get(riceOrderId) || null;
}

function getCookieKey() {
  const seed =
    process.env.COOKIE_SECRET ||
    process.env.RICE_PAYMENT_KEY ||
    "xiangji-xjdao-hackathon-fallback-seed";
  return createHash("sha256").update(seed).digest();
}

export function sealOrderContext(payload) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getCookieKey(), iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${enc.toString("base64url")}`;
}

export function unsealOrderContext(token) {
  try {
    const [ivB64, tagB64, encB64] = String(token || "").split(".");
    if (!ivB64 || !tagB64 || !encB64) return null;
    const decipher = createDecipheriv(
      "aes-256-gcm",
      getCookieKey(),
      Buffer.from(ivB64, "base64url")
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(encB64, "base64url")),
      decipher.final(),
    ]);
    const data = JSON.parse(dec.toString("utf8"));
    if (!data || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

export function triggerHardwarePulse(stallId, meta = {}) {
  const prev = globalStore.hardwarePulses.get(stallId) || { count: 0 };
  const lastTriggeredAt = Date.now();
  globalStore.hardwarePulses.set(stallId, {
    pending: true,
    lastTriggeredAt,
    count: prev.count + 1,
    event: meta.event || "online_like",
    speech: meta.speech ?? "有人给我们点赞啦",
  });
  dirtyPulseIds.add(stallId);
}

export function consumeHardwarePulse(stallId, peekOnly = false) {
  const pulse = globalStore.hardwarePulses.get(stallId);
  if (!pulse) {
    return {
      trigger: false,
      event: "idle",
      speech: "",
      count: 0,
      lastTriggeredAt: null,
      lastLitAt: null,
    };
  }
  const pending = Boolean(pulse.pending ?? pulse.lit);
  const lastTriggeredAt = pulse.lastTriggeredAt || pulse.lastLitAt || null;
  const result = {
    trigger: pending,
    event: pulse.event || "online_like",
    speech: pulse.speech || "",
    count: pulse.count,
    lastTriggeredAt,
    lastLitAt: lastTriggeredAt,
  };
  if (pending && !peekOnly) {
    globalStore.hardwarePulses.set(stallId, { ...pulse, pending: false, lit: false });
  }
  return result;
}

export async function consumeHardwarePulseAsync(stallId, peekOnly = false) {
  if (!getRedisConfig().enabled) {
    return consumeHardwarePulse(stallId, peekOnly);
  }
  const pulseKey = `xiangji:v2:pulse:${stallId}`;
  const raw = await redisCmd(["GET", pulseKey]);
  if (typeof raw !== "string" || !raw) {
    return {
      trigger: false,
      event: "idle",
      speech: "",
      count: 0,
      lastTriggeredAt: null,
      lastLitAt: null,
    };
  }
  try {
    const pulse = JSON.parse(raw);
    globalStore.hardwarePulses.set(stallId, pulse);
    const pending = Boolean(pulse.pending ?? pulse.lit);
    const lastTriggeredAt = pulse.lastTriggeredAt || pulse.lastLitAt || null;
    const result = {
      trigger: pending,
      event: pulse.event || "online_like",
      speech: pulse.speech || "",
      count: pulse.count || 0,
      lastTriggeredAt,
      lastLitAt: lastTriggeredAt,
    };
    if (pending && !peekOnly) {
      const consumed = { ...pulse, pending: false, lit: false };
      globalStore.hardwarePulses.set(stallId, consumed);
      await redisCmd(["SET", pulseKey, JSON.stringify(consumed)]);
    }
    return result;
  } catch {
    return {
      trigger: false,
      event: "idle",
      speech: "",
      count: 0,
      lastTriggeredAt: null,
      lastLitAt: null,
    };
  }
}
