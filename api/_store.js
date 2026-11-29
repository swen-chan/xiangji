import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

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

// 苍山洱海田野节点坐标（保留 A01~C04 编号以兼容硬件脉冲绑定，呈自然散落分布）
export const BOOTH_SLOTS = [
  { boothId: "A01", x: 24.0, y: 40.0 },
  { boothId: "A02", x: 36.0, y: 25.0 },
  { boothId: "A03", x: 78.0, y: 29.0 },
  { boothId: "A04", x: 86.0, y: 42.0 },
  { boothId: "B01", x: 15.0, y: 55.0 },
  { boothId: "B02", x: 49.0, y: 31.0 },
  { boothId: "B03", x: 56.0, y: 48.0 },
  { boothId: "B04", x: 72.0, y: 51.0 },
  { boothId: "C01", x: 36.0, y: 66.0 },
  { boothId: "C02", x: 21.0, y: 71.0 },
  { boothId: "C03", x: 61.0, y: 71.0 },
  { boothId: "C04", x: 83.0, y: 66.0 },
];

const DEFAULT_STALLS = [
  {
    id: "stall-puhan",
    boothId: "A01",
    name: "蒲韩风物小摊",
    node: "山西·蒲韩新青年公社",
    distance: "跨越 1,820 公里来到大理",
    distanceKm: 1820,
    originAngle: -38,
    originLabel: "山西永济 · 1,820km",
    category: "生态农产",
    icon: "🌾",
    x: 24.0,
    y: 40.0,
    heat: 14,
    daysAgo: 0,
    ownerName: "阿禾",
    did: "@puhan.xjdao.net",
    story: "来自山西永济的乡村合作社，几十户农人共耕共治，带来生态冬小麦石磨面粉、古法杂粮与新青年的返乡故事。",
    aiPitch: "如果你只有 10 分钟，推荐先来 A01 展位聊聊：他们把北方麦田的合作社实践跨越山海带到了市集。",
    goods: [
      { id: "puhan-flour", name: "石磨生态冬小麦面粉", spec: "1kg 袋装", price: 8 },
      { id: "puhan-grain", name: "合作社古法五谷杂粮包", spec: "500g 装", price: 5 },
      { id: "puhan-guoba", name: "手工全麦脆锅巴", spec: "现烤 1 袋", price: 3 },
    ],
    _paymentKey: "",
    _pointId: "",
  },
  {
    id: "stall-seed",
    boothId: "A03",
    name: "老种子交换驿站",
    node: "安徽·南塘兴农合作社",
    distance: "跨越 1,960 公里来到大理",
    distanceKm: 1960,
    originAngle: 24,
    originLabel: "安徽南塘 · 1,960km",
    category: "生态农产",
    icon: "🌱",
    x: 78.0,
    y: 29.0,
    heat: 9,
    daysAgo: 2,
    ownerName: "晓芸",
    did: "@nantang.xjdao.net",
    story: "守护农家自留老品种番茄、紫糯玉米与丝瓜种，不卖工业杂交种，欢迎以种换种或用乡土故事领春播种子。",
    aiPitch: "乡建老友必打卡！一粒老种子就是一段活着的乡村记忆，欢迎来苍山脚下 A03 驿站交换种子。",
    goods: [
      { id: "seed-tomato", name: "农家自留老品种番茄种", spec: "春播 1 份", price: 2 },
      { id: "seed-corn", name: "南塘紫糯玉米老种子", spec: "春播 1 份", price: 2 },
      { id: "seed-pack", name: "四季老品种风物种子盲袋", spec: "3 种组合", price: 5 },
    ],
    _paymentKey: "",
    _pointId: "",
  },
  {
    id: "stall-tea",
    boothId: "B02",
    name: "山野古树茶寮",
    node: "云南·景迈山合作社",
    distance: "跨越 520 公里来到大理",
    distanceKm: 520,
    originAngle: 126,
    originLabel: "普洱景迈 · 520km",
    category: "美食饮品",
    icon: "🍵",
    x: 49.0,
    y: 31.0,
    heat: 11,
    daysAgo: 1,
    ownerName: "岩温",
    did: "@jingmai.xjdao.net",
    story: "林下生态共生的古树普洱与炭火陶罐烤茶，现场免费试饮一杯热茶，以茶会友、以米连心。",
    aiPitch: "位于田野中央 B02 点位！炭火烤茶香气四溢，摊主非常乐意分享景迈山林茶共生的护林故事。",
    goods: [
      { id: "tea-pot", name: "现场炭火陶罐烤茶", spec: "现煮 1 壶", price: 4 },
      { id: "tea-leaf", name: "景迈山林下古树普洱散茶", spec: "50g 试饮装", price: 12 },
    ],
    _paymentKey: "",
    _pointId: "",
  },
  {
    id: "stall-mushroom",
    boothId: "B04",
    name: "苍山菌菇实验室",
    node: "大理·银桥乡建小院",
    distance: "本地节点 · 距离 8 公里",
    distanceKm: 8,
    originAngle: -132,
    originLabel: "大理银桥 · 8km",
    category: "生态农产",
    icon: "🍄",
    x: 72.0,
    y: 51.0,
    heat: 9,
    daysAgo: 3,
    ownerName: "林生",
    did: "@yinqiao.xjdao.net",
    story: "返乡农人用苍山落叶与咖啡渣基质培育的生态菌包与风干野菌，现场可近距离观察白色菌丝呼吸生长。",
    aiPitch: "好奇心爆棚的 B04 菌菇点位！可以把一盒喷水就会自己长出平菇的生态菌包领回家，展后也支持直寄。",
    goods: [
      { id: "mushroom-kit", name: "喷水自长平菇生态菌包", spec: "1 盒 · 自提/可寄", price: 6 },
      { id: "mushroom-dry", name: "苍山风干野生茶树菇", spec: "100g 袋装", price: 10 },
    ],
    _paymentKey: "",
    _pointId: "",
  },
  {
    id: "stall-dye",
    boothId: "C01",
    name: "草木蓝染工坊",
    node: "大理·周城手作互助社",
    distance: "本地节点 · 距离 18 公里",
    distanceKm: 18,
    originAngle: -56,
    originLabel: "大理周城 · 18km",
    category: "手作器物",
    icon: "🧵",
    x: 36.0,
    y: 66.0,
    heat: 7,
    daysAgo: 5,
    ownerName: "阿月",
    did: "@zhoucheng.xjdao.net",
    story: "纯植物板蓝根自然发酵染缸，白族阿姐与驻村青年共创，每一块方巾与布袋都留着大理阳光与风的纹路。",
    aiPitch: "想带一件有苍洱风物温度的手作伴手礼？来茶马古道旁 C01 工坊摸摸天然植物染粗布的肌理。",
    goods: [
      { id: "dye-scarf", name: "板蓝根植物染纯棉方巾", spec: "手工扎染 1 条", price: 15 },
      { id: "dye-pouch", name: "周城蓝染粗布随身束口袋", spec: "1 只", price: 9 },
    ],
    _paymentKey: "",
    _pointId: "",
  },
  {
    id: "stall-coffee",
    boothId: "C03",
    name: "高黎贡小粒手冲车",
    node: "云南·保山咖啡农社",
    distance: "跨越 210 公里来到大理",
    distanceKm: 210,
    originAngle: -168,
    originLabel: "保山高黎贡 · 210km",
    category: "美食饮品",
    icon: "☕",
    x: 61.0,
    y: 71.0,
    heat: 10,
    daysAgo: 1,
    ownerName: "老周",
    did: "@gaoligong.xjdao.net",
    story: "高海拔红土蜜处理铁皮卡小粒咖啡，由咖农亲自烘焙带到市集，每一杯都在支持山野小农直采。",
    aiPitch: "午后提神首选（C03 摊位），风味偏柑橘与焦糖甜感，冲完的咖啡渣还会送去 B04 菌菇摊做生态堆肥。",
    goods: [
      { id: "coffee-pour", name: "红土蜜处理铁皮卡手冲", spec: "现冲 1 杯", price: 5 },
      { id: "coffee-drip", name: "咖农自烘高黎贡挂耳包", spec: "5 袋盒装", price: 10 },
    ],
    _paymentKey: "",
    _pointId: "",
  },
];

// 默认摊位风物插画（摊主入驻时可上传实拍照片替换）
const DEFAULT_PHOTOS = {
  "stall-puhan": "/art/puhan-wheat.jpg",
  "stall-seed": "/art/heirloom-seed.jpg",
  "stall-tea": "/art/ancient-tea.jpg",
  "stall-mushroom": "/art/mushroom.webp",
  "stall-dye": "/art/indigo-dye.jpg",
  "stall-coffee": "/art/highland-coffee.jpg",
};
DEFAULT_STALLS.forEach((s) => {
  s.photo = DEFAULT_PHOTOS[s.id] || "";
});

// 摊主上传照片：仅接受前端压缩后的 data:image/(jpeg|webp|png) Base64，上限约 220KB
const MAX_PHOTO_CHARS = 300000;
export function sanitizePhoto(input) {
  const v = String(input || "").trim();
  if (!v) return "";
  if (v.length > MAX_PHOTO_CHARS) return "";
  if (!/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(v)) return "";
  return v;
}

const now = Date.now();

const DEFAULT_TASKS = [
  {
    id: "task-tea-water",
    stallId: "stall-tea",
    stallName: "山野古树茶寮",
    stallIcon: "🍵",
    title: "帮忙看摊 10 分钟，摊主去接一桶苍山泉水煮茶",
    reward: 5,
    perk: "回来请喝头道炭火百抖烤茶",
    tag: "现场搭把手",
    status: "open",
    acceptedBy: null,
    createdAt: now - 240000,
  },
  {
    id: "task-puhan-sign",
    stallId: "stall-puhan",
    stallName: "蒲韩风物小摊",
    stallIcon: "🌾",
    title: "帮石磨面粉袋手写 3 张毛笔风物价签",
    reward: 4,
    perk: "赠合作社手工全麦锅巴一小袋",
    tag: "手艺互助",
    status: "open",
    acceptedBy: null,
    createdAt: now - 180000,
  },
  {
    id: "task-coffee-compost",
    stallId: "stall-coffee",
    targetStallId: "stall-mushroom",
    stallName: "高黎贡小粒手冲车",
    stallIcon: "☕",
    title: "把刚攒满的一桶咖啡渣送到「苍山菌菇实验室」做生态基质",
    reward: 4,
    perk: "解锁两家摊位联合互助印记",
    tag: "摊际内循环",
    status: "open",
    acceptedBy: null,
    createdAt: now - 120000,
  },
  {
    id: "task-mushroom-rope",
    stallId: "stall-mushroom",
    stallName: "苍山菌菇实验室",
    stallIcon: "🍄",
    title: "借一把剪刀修剪麻绳，加固菌包展示木架",
    reward: 3,
    perk: "送风干野生茶树菇试吃包",
    tag: "器物互借",
    status: "open",
    acceptedBy: null,
    createdAt: now - 75000,
  },
  {
    id: "task-dye-photo",
    stallId: "stall-dye",
    stallName: "草木蓝染工坊",
    stallIcon: "🧵",
    title: "帮忙在阳光下举起板蓝根染布拍一张自然光影照",
    reward: 3,
    perk: "送蓝染碎布手作书签一枚",
    tag: "共创记录",
    status: "open",
    acceptedBy: null,
    createdAt: now - 30000,
  },
];

const DEFAULT_FLOWS = [
  {
    id: "flow-init-1",
    fromStallId: "stall-coffee",
    toStallId: "stall-mushroom",
    actor: "老周 → 林生",
    summary: "咖啡渣循环培育平菇基质",
    rice: 3,
    type: "cycle",
    createdAt: now - 600000,
  },
  {
    id: "flow-init-2",
    fromStallId: "stall-tea",
    toStallId: "stall-dye",
    actor: "岩温 ⇄ 阿月",
    summary: "古树烤茶换蓝染茶席桌旗",
    rice: 4,
    type: "barter",
    createdAt: now - 420000,
  },
  {
    id: "flow-init-3",
    fromStallId: "stall-puhan",
    toStallId: "stall-seed",
    actor: "阿禾 ⇄ 晓芸",
    summary: "永济老麦种与南塘自留种互换登记",
    rice: 5,
    type: "seed",
    createdAt: now - 300000,
  },
  {
    id: "flow-init-4",
    fromStallId: "stall-mushroom",
    toStallId: "stall-tea",
    actor: "林生 → 岩温",
    summary: "苍山风干野菌佐景迈炭火百抖茶",
    rice: 3,
    type: "barter",
    createdAt: now - 190000,
  },
];

function createInitialStore() {
  return {
    stalls: structuredClone(DEFAULT_STALLS),
    tasks: structuredClone(DEFAULT_TASKS),
    flows: structuredClone(DEFAULT_FLOWS),
    broadcasts: [
      {
        id: "bc-init-1",
        stallId: "stall-tea",
        stallName: "山野古树茶寮",
        stallIcon: "🍵",
        taskId: "task-tea-water",
        title: "帮忙看摊 10 分钟，摊主去接一桶苍山泉水煮茶",
        reward: 5,
        createdAt: now - 15000,
      },
    ],
    posts: [],
    orders: new Map(), // riceOrderId -> { stallId, externalOrderId, amount, paymentKey, pointId, fulfilledTxId, createdAt }
    fulfilledTxIds: new Set(),
    hardwarePulses: new Map(), // stallId -> { lit: boolean, lastLitAt: number, count: number }
    updatedAt: Date.now(),
  };
}

const globalStore = globalThis.__XIANGJI_STORE__ || createInitialStore();
globalThis.__XIANGJI_STORE__ = globalStore;

// 可选 Upstash Redis / Vercel KV REST 同步（配置环境变量后跨 Serverless 实例持久互通，零 npm 依赖）
const REDIS_STATE_KEY = "xiangji:v2:state";
const dirtyPulseIds = new Set();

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
  if (!getRedisConfig().enabled) return globalStore;
  const raw = await redisCmd(["GET", REDIS_STATE_KEY]);
  if (typeof raw === "string" && raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.stalls) && parsed.stalls.length) {
        const defaultGoodsMap = new Map(DEFAULT_STALLS.map((d) => [d.id, d.goods]));
        globalStore.stalls = parsed.stalls.map((s) => ({
          ...s,
          photo: s.photo || DEFAULT_PHOTOS[s.id] || "",
          goods:
            Array.isArray(s.goods) && s.goods.length
              ? s.goods
              : structuredClone(defaultGoodsMap.get(s.id) || [{ id: `${s.id}-g1`, name: `${s.name}主打风物`, spec: "市集精选 1 份", price: 5 }]),
        }));
      }
      if (Array.isArray(parsed.tasks)) globalStore.tasks = parsed.tasks;
      if (Array.isArray(parsed.flows)) globalStore.flows = parsed.flows;
      if (Array.isArray(parsed.broadcasts)) globalStore.broadcasts = parsed.broadcasts;
      if (Array.isArray(parsed.posts)) globalStore.posts = parsed.posts;
      if (Array.isArray(parsed.fulfilledTxIds)) {
        globalStore.fulfilledTxIds = new Set(parsed.fulfilledTxIds);
      }
      if (parsed.hardwarePulses && typeof parsed.hardwarePulses === "object") {
        globalStore.hardwarePulses = new Map(Object.entries(parsed.hardwarePulses));
      }
      if (typeof parsed.updatedAt === "number") {
        globalStore.updatedAt = parsed.updatedAt;
      }
    } catch {}
  }
  return globalStore;
}

export async function persistStore() {
  globalStore.updatedAt = Date.now();
  if (!getRedisConfig().enabled) {
    dirtyPulseIds.clear();
    return;
  }
  const snapshot = {
    stalls: globalStore.stalls,
    tasks: globalStore.tasks.slice(0, 60),
    flows: globalStore.flows.slice(0, 60),
    broadcasts: globalStore.broadcasts.slice(0, 20),
    posts: globalStore.posts.slice(0, 30),
    fulfilledTxIds: [...globalStore.fulfilledTxIds].slice(-200),
    hardwarePulses: Object.fromEntries(globalStore.hardwarePulses.entries()),
    updatedAt: globalStore.updatedAt,
  };
  await redisCmd(["SET", REDIS_STATE_KEY, JSON.stringify(snapshot)]);
  for (const stallId of dirtyPulseIds) {
    const pulse = globalStore.hardwarePulses.get(stallId);
    if (pulse) {
      await redisCmd(["SET", `xiangji:v2:pulse:${stallId}`, JSON.stringify(pulse)]);
    }
  }
  dirtyPulseIds.clear();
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
    pulses[stallId] = {
      active: Boolean(p.lit || (p.lastLitAt && Date.now() - p.lastLitAt < 18000)),
      pendingHardwareRead: Boolean(p.lit),
      event: p.event || "like",
      speech: p.speech || "",
      count: p.count || 0,
      lastLitAt: p.lastLitAt || null,
    };
  }
  return {
    boothSlots: BOOTH_SLOTS,
    stalls: globalStore.stalls.map(sanitizeStall),
    tasks: globalStore.tasks,
    flows: globalStore.flows.slice(0, 25),
    broadcasts: globalStore.broadcasts.slice(0, 10),
    posts: globalStore.posts.slice(0, 20),
    pulses,
    serverNow: Date.now(),
    updatedAt: globalStore.updatedAt,
  };
}

export function findRawStall(stallId) {
  return globalStore.stalls.find((s) => s.id === stallId) || null;
}

export function addStall(input) {
  const id = "stall-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 5);
  const category = ["生态农产", "美食饮品", "手作器物"].includes(input.category)
    ? input.category
    : "生态农产";
  const defaultIcon =
    category === "美食饮品" ? "🍵" : category === "手作器物" ? "🏺" : "🌿";
  const distanceKm = Math.max(1, Math.min(3500, Number(input.distanceKm) || 120));
  const distanceText =
    input.distance?.trim() ||
    (distanceKm <= 35
      ? `本地节点 · 距离 ${distanceKm} 公里`
      : `跨越 ${distanceKm.toLocaleString()} 公里来到大理`);

  // 优先分配指定展位号，否则自动落座到下一个空闲标准展位格（4×3 博览展位布局）
  const takenBooths = new Set(globalStore.stalls.map((s) => s.boothId).filter(Boolean));
  const requestedBooth = String(input.boothId || "").trim().toUpperCase();
  let chosenSlot =
    BOOTH_SLOTS.find((b) => b.boothId === requestedBooth && !takenBooths.has(b.boothId)) ||
    BOOTH_SLOTS.find((b) => !takenBooths.has(b.boothId)) ||
    null;

  const angleSeed = Math.floor(Math.random() * 340) - 170;
  const x = chosenSlot
    ? chosenSlot.x
    : Math.max(16, Math.min(84, 22 + Math.floor(Math.random() * 56)));
  const y = chosenSlot
    ? chosenSlot.y
    : Math.max(22, Math.min(76, 26 + Math.floor(Math.random() * 48)));
  const boothId = chosenSlot ? chosenSlot.boothId : `D0${globalStore.stalls.length - 11}`;

  const ownerName = (input.ownerName || "新农人").trim().slice(0, 20);
  const slug = id.replace(/[^a-z0-9]/gi, "").slice(-6).toLowerCase();
  const cleanName = String(input.name).trim().slice(0, 28);
  const rawGoodName = String(input.goodName || "").trim().slice(0, 28);
  const rawGoodPrice = Math.max(1, Math.min(200, Math.round(Number(input.goodPrice) || 5)));
  const goods = rawGoodName
    ? [
        {
          id: `${id}-g1`,
          name: rawGoodName,
          spec: String(input.goodSpec || "市集直供 1 份").trim().slice(0, 24),
          price: rawGoodPrice,
        },
      ]
    : [
        {
          id: `${id}-g1`,
          name: `${cleanName}主打风物`,
          spec: "市集精选 1 份",
          price: 5,
        },
      ];

  const stall = {
    id,
    boothId,
    name: cleanName,
    node: String(input.node || "大理乡建共创节点").trim().slice(0, 32),
    distance: distanceText,
    distanceKm,
    originAngle: angleSeed,
    originLabel: `${String(input.node || "乡建节点").split("·")[0]} · ${distanceKm}km`,
    category,
    icon: (input.icon || defaultIcon).trim().slice(0, 4),
    x,
    y,
    heat: 10,
    daysAgo: 0,
    ownerName,
    did: input.did?.trim() || `@${slug}.xjdao.net`,
    story: String(input.story).trim().slice(0, 220),
    photo: sanitizePhoto(input.photoDataUrl),
    aiPitch: `新入驻 ${boothId} 展位！来自「${String(input.node || "大理乡建节点").trim()}」，主打${category}，欢迎逛摊选购下单。`,
    goods,
    _paymentKey: String(input.paymentKey || "").trim(),
    _pointId: String(input.pointId || "").trim(),
  };

  globalStore.stalls.unshift(stall);
  globalStore.flows.unshift({
    id: "flow-" + Date.now().toString(36),
    fromStallId: stall.id,
    toStallId: "stall-puhan",
    actor: `${ownerName} 入驻市集`,
    summary: `「${stall.name}」点亮苍洱市集新灯笼`,
    rice: 2,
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
  const stall = findRawStall(input.stallId) || globalStore.stalls[0];
  const reward = Math.max(1, Math.min(20, Math.round(Number(input.reward) || 3)));
  const task = {
    id: "task-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 5),
    stallId: stall.id,
    targetStallId: input.targetStallId || null,
    stallName: stall.name,
    stallIcon: stall.icon || "🏮",
    title: String(input.title).trim().slice(0, 80),
    reward,
    perk: String(input.perk || "摊主当面致谢与风物分享").trim().slice(0, 50),
    tag: String(input.tag || "现场搭把手").trim().slice(0, 14),
    status: "open",
    acceptedBy: null,
    createdAt: Date.now(),
  };
  globalStore.tasks.unshift(task);
  const broadcast = {
    id: "bc-" + task.id,
    stallId: stall.id,
    stallName: stall.name,
    stallIcon: stall.icon || "🏮",
    taskId: task.id,
    title: task.title,
    reward: task.reward,
    createdAt: task.createdAt,
  };
  globalStore.broadcasts.unshift(broadcast);
  globalStore.broadcasts = globalStore.broadcasts.slice(0, 12);
  return { task, broadcast };
}

export function acceptTask(taskId, userName = "赶集伙伴") {
  const task = globalStore.tasks.find((t) => t.id === taskId);
  if (!task) return { error: "TASK_NOT_FOUND" };
  if (task.status === "accepted") {
    return { alreadyAccepted: true, task };
  }
  task.status = "accepted";
  task.acceptedBy = String(userName || "赶集伙伴").trim().slice(0, 24);
  task.acceptedAt = Date.now();

  const stall = findRawStall(task.stallId);
  if (stall) {
    stall.heat = +(stall.heat + 2).toFixed(1);
    stall.daysAgo = 0;
  }

  const flow = {
    id: "flow-" + Date.now().toString(36),
    fromStallId: task.stallId,
    toStallId: task.targetStallId || null,
    actor: `${task.acceptedBy} ⇄ ${task.stallName}`,
    summary: `揭榜互助「${task.title.slice(0, 18)}…」`,
    rice: task.reward,
    type: "task",
    createdAt: Date.now(),
  };
  globalStore.flows.unshift(flow);
  return { task, flow, reward: task.reward };
}

export function lightStallRecord(stallId, amount = 1, actor = "赶集伙伴", txId = null, orderMeta = null) {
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
  stall.heat = +(stall.heat + boost).toFixed(1);
  stall.daysAgo = 0;

  const orderSummary = String(orderMeta?.orderSummary || "").trim();
  const summary = orderSummary
    ? `下单「${orderSummary}」(${amount} 稻米)`
    : txId
    ? `xjdao 稻米直连支持 (${amount} 稻米)`
    : `下单支持摊位 (${amount} 稻米)`;

  globalStore.flows.unshift({
    id: "flow-" + Date.now().toString(36),
    fromStallId: stall.id,
    toStallId: null,
    actor: `${actor} → ${stall.name}`,
    summary,
    rice: Number(amount) || 1,
    type: "light",
    txId,
    createdAt: Date.now(),
  });

  triggerHardwarePulse(stall.id, { event: "like", speech: "有人给我们点赞啦" });
  return { stall, duplicate: false };
}

export function likeStallRecord(stallId, actor = "赶集伙伴") {
  const stall = findRawStall(stallId);
  if (!stall) return null;

  stall.heat = +(Number(stall.heat || 8) + 1).toFixed(1);
  stall.daysAgo = 0;

  globalStore.flows.unshift({
    id: "flow-" + Date.now().toString(36),
    fromStallId: stall.id,
    toStallId: null,
    actor: `${String(actor || "赶集伙伴").trim().slice(0, 24)} → ${stall.name}`,
    summary: "线上点赞支持，摊头麦克风已播报",
    rice: 0,
    type: "like",
    createdAt: Date.now(),
  });

  triggerHardwarePulse(stall.id, { event: "like", speech: "有人给我们点赞啦" });
  return { stall, speech: "有人给我们点赞啦" };
}

export function recordHardwareWave(stallId, boost = 1.5) {
  const stall = findRawStall(stallId);
  if (!stall) return null;

  const delta = Math.max(0.5, Math.min(10, Number(boost) || 1.5));
  stall.heat = +(Number(stall.heat || 8) + delta).toFixed(1);
  stall.daysAgo = 0;

  globalStore.flows.unshift({
    id: "flow-" + Date.now().toString(36),
    fromStallId: stall.id,
    toStallId: null,
    actor: "线下摊前挥手",
    summary: "线下挥手互动，摊位升温",
    rice: 0,
    type: "wave",
    createdAt: Date.now(),
  });

  const prev = globalStore.hardwarePulses.get(stall.id) || { count: 0 };
  globalStore.hardwarePulses.set(stall.id, {
    lit: false,
    lastLitAt: Date.now(),
    count: prev.count + 1,
    event: "wave",
    speech: "",
  });
  dirtyPulseIds.add(stall.id);

  return { stall, heat: stall.heat };
}

export function addCommunityPost(input) {
  const post = {
    id: "post-" + Date.now().toString(36),
    author: String(input.author || "赶集青年").trim().slice(0, 24),
    stallId: input.stallId || null,
    stallName: input.stallName || "",
    text: String(input.text || "").trim().slice(0, 300),
    createdAt: Date.now(),
  };
  globalStore.posts.unshift(post);
  globalStore.posts = globalStore.posts.slice(0, 30);
  return post;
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

// 用服务端派生密钥加密短期回跳上下文 Cookie，防止 Serverless 冷启动丢失摊主密钥关联且绝不泄露明文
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
  globalStore.hardwarePulses.set(stallId, {
    lit: true,
    lastLitAt: Date.now(),
    count: prev.count + 1,
    event: meta.event || "like",
    speech: meta.speech ?? "有人给我们点赞啦",
  });
  dirtyPulseIds.add(stallId);
}

export function consumeHardwarePulse(stallId, peekOnly = false) {
  const pulse = globalStore.hardwarePulses.get(stallId);
  if (!pulse) {
    return { trigger: false, event: "idle", speech: "", count: 0, lastLitAt: null };
  }
  const result = {
    trigger: pulse.lit,
    event: pulse.event || "like",
    speech: pulse.speech || "",
    count: pulse.count,
    lastLitAt: pulse.lastLitAt,
  };
  // 真实 ESP32 硬件读取时消费 trigger 并发声播报；前端只观察不抢占信号
  if (pulse.lit && !peekOnly) {
    globalStore.hardwarePulses.set(stallId, { ...pulse, lit: false });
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
    return { trigger: false, event: "idle", speech: "", count: 0, lastLitAt: null };
  }
  try {
    const pulse = JSON.parse(raw);
    globalStore.hardwarePulses.set(stallId, pulse);
    const result = {
      trigger: Boolean(pulse.lit),
      event: pulse.event || "like",
      speech: pulse.speech || "",
      count: pulse.count || 0,
      lastLitAt: pulse.lastLitAt || null,
    };
    if (pulse.lit && !peekOnly) {
      const consumed = { ...pulse, lit: false };
      globalStore.hardwarePulses.set(stallId, consumed);
      await redisCmd(["SET", pulseKey, JSON.stringify(consumed)]);
    }
    return result;
  } catch {
    return { trigger: false, event: "idle", speech: "", count: 0, lastLitAt: null };
  }
}
