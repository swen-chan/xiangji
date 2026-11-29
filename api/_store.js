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

// 苍山（西/左）— 大理坝子（中）— 洱海（东/右）正北向上高清地形图坐标（Esri World_Topo_Map z=12 精裁版 1520×1220）
// 全部 10 个初始风物摊位 + 2 个空闲入驻展位均落在苍山脚与洱海西岸之间的大理坝子平地走廊（绝不落入洱海水域或深山）
export const BOOTH_SLOTS = [
  { boothId: "A02", x: 36.6, y: 27.5 }, // 喜洲北平坝（G214/S221 平地）
  { boothId: "A04", x: 36.2, y: 23.2 }, // 空闲展位：上关南平坝
  { boothId: "A01", x: 40.8, y: 32.8 }, // 喜洲半岛中心（主演示摊位）
  { boothId: "B01", x: 37.4, y: 37.8 }, // 喜洲南—周城平坝
  { boothId: "C01", x: 39.2, y: 44.2 }, // 周城—银桥西坝
  { boothId: "B02", x: 38.0, y: 50.8 }, // 银桥北平坝
  { boothId: "B04", x: 40.6, y: 56.8 }, // 银桥—大丽线平坝
  { boothId: "B03", x: 44.2, y: 62.5 }, // 湾桥—古城北中心
  { boothId: "A03", x: 47.2, y: 68.5 }, // 才村滨湖平坝
  { boothId: "C03", x: 44.0, y: 74.2 }, // 大理古城西侧
  { boothId: "C02", x: 49.8, y: 77.2 }, // 龙龛滨湖平坝
  { boothId: "C04", x: 51.4, y: 83.2 }, // 空闲展位：龙龛南平坝
];

const DEFAULT_STALLS = [
  {
    id: "stall-puhan",
    boothId: "A01",
    name: "帮帮乡味生活馆",
    node: "大理·帮帮乡村生活馆",
    distance: "本地共创 · 距离 3 公里",
    distanceKm: 3,
    originAngle: -38,
    originLabel: "大理古城 · 3km",
    category: "生态农产",
    icon: "🌾",
    x: 16.0,
    y: 31.0,
    heat: 14,
    daysAgo: 0,
    ownerName: "阿禾",
    did: "@bangbang.xjdao.net",
    story: "摊头挂着牛皮纸手绘「本摊位支持稻米兑换 · 乡建DAO」牌匾，带来生态丝瓜络清洁刷、古法菜籽油与乡村风物。",
    aiPitch: "帮帮乡味生活馆精选生态丝瓜络、古法小榨菜籽油与农家水豆豉酱，欢迎逛摊选购或点亮喜欢支持摊主。",
    goods: [
      { id: "puhan-loofah", name: "天然老熟丝瓜络清洁刷", spec: "无漂白 2 个装", price: 3 },
      { id: "puhan-oil", name: "古法物理压榨小榨菜籽油", spec: "500ml 玻璃瓶", price: 12 },
      { id: "puhan-sauce", name: "农家柴火自制水豆豉酱", spec: "260g 罐装", price: 6 },
    ],
    _paymentKey: "",
    _pointId: "",
  },
  {
    id: "stall-mumu",
    boothId: "A02",
    name: "穆亩 MUMU 农场",
    node: "宁夏·沙漠生态农社",
    distance: "跨越 1,680 公里来到大理",
    distanceKm: 1680,
    originAngle: -16,
    originLabel: "宁夏银川 · 1,680km",
    category: "生态农产",
    icon: "🌽",
    x: 39.0,
    y: 27.0,
    heat: 12,
    daysAgo: 0,
    ownerName: "穆亩伙伴",
    did: "@mumu.xjdao.net",
    story: "从黄沙土地长出的甜糯粮食！白帆布摊棚下摆满现蒸真空鲜食玉米与沙漠日晒石磨面粉，欢迎趁热尝鲜。",
    aiPitch: "逛集必吃的现蒸甜糯玉米，日照充足、不催熟，面粉也支持填地址后稻米下单直寄回家。",
    goods: [
      { id: "mumu-corn", name: "真空鲜食沙漠甜糯玉米", spec: "现蒸/真空 2 棒", price: 5 },
      { id: "mumu-flour", name: "沙漠日晒石磨全麦面粉", spec: "1kg 袋装", price: 9 },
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
    x: 63.0,
    y: 28.0,
    heat: 11,
    daysAgo: 1,
    ownerName: "岩温",
    did: "@jingmai.xjdao.net",
    story: "林下生态共生的古树普洱与炭火陶罐烤茶，现场免费试饮一杯热茶，以茶会友、以米连心。",
    aiPitch: "位于田野北畔 B02 点位！炭火烤茶香气四溢，摊主非常乐意分享景迈山林茶共生的护林故事。",
    goods: [
      { id: "tea-pot", name: "现场炭火陶罐烤茶", spec: "现煮 1 壶", price: 4 },
      { id: "tea-leaf", name: "景迈山林下古树普洱散茶", spec: "50g 试饮装", price: 12 },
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
    x: 84.0,
    y: 33.0,
    heat: 9,
    daysAgo: 2,
    ownerName: "晓芸",
    did: "@nantang.xjdao.net",
    story: "守护农家自留老品种番茄、紫糯玉米与丝瓜种，不卖工业杂交种，欢迎以种换种或用乡土故事领春播种子。",
    aiPitch: "乡建老友必打卡！一粒老种子就是一段活着的乡村记忆，欢迎来 A03 驿站交换种子。",
    goods: [
      { id: "seed-tomato", name: "农家自留老品种番茄种", spec: "春播 1 份", price: 2 },
      { id: "seed-corn", name: "南塘紫糯玉米老种子", spec: "春播 1 份", price: 2 },
      { id: "seed-pack", name: "四季老品种风物种子盲袋", spec: "3 种组合", price: 5 },
    ],
    _paymentKey: "",
    _pointId: "",
  },
  {
    id: "stall-sugar",
    boothId: "B01",
    name: "喜洲古法红糖铺",
    node: "大理·喜洲蔗农互助社",
    distance: "本地节点 · 距离 16 公里",
    distanceKm: 16,
    originAngle: -92,
    originLabel: "大理喜洲 · 16km",
    category: "美食饮品",
    icon: "🍯",
    x: 24.0,
    y: 52.0,
    heat: 10,
    daysAgo: 1,
    ownerName: "杨阿叔",
    did: "@xizhou.xjdao.net",
    story: "喜洲坝子生态甘蔗连锅慢熬十八道火候切块的老红糖，甘醇带蔗香，摊头还有现熬的玫瑰姜糖水。",
    aiPitch: "B01 展位飘着现熬红糖香，冬天揣一块古法老姜红糖块回去煮水特别暖身。",
    goods: [
      { id: "sugar-block", name: "古法连锅老姜红糖块", spec: "300g 牛皮纸包", price: 6 },
      { id: "sugar-cup", name: "现熬大理玫瑰红糖姜茶", spec: "热饮 1 杯", price: 3 },
    ],
    _paymentKey: "",
    _pointId: "",
  },
  {
    id: "stall-rice-hub",
    boothId: "B03",
    name: "乡建稻米兑换驿站",
    node: "大理·乡建DAO联合摊",
    distance: "市集中心 · 核心服务摊",
    distanceKm: 1,
    originAngle: 12,
    originLabel: "乡建DAO驿站",
    category: "手作器物",
    icon: "🌾",
    x: 49.0,
    y: 49.0,
    heat: 13,
    daysAgo: 0,
    ownerName: "小满",
    did: "@xjdao.net",
    story: "市集中央的「稻米兑换」示范总台：新朋友可以在这里了解稻米积分怎么花、如何把赶集互助带回各自社区。",
    aiPitch: "就在市集十字街心 B03！有稻米支付问题、换物指南或想领《苍洱赶集风物志》都可以先逛这里。",
    goods: [
      { id: "hub-kit", name: "稻米兑换手工丝瓜络礼袋", spec: "环保棉麻 1 套", price: 4 },
      { id: "hub-zine", name: "《苍洱赶集风物志》特刊", spec: "手工线装 1 册", price: 8 },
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
    x: 74.0,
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
    x: 19.0,
    y: 72.0,
    heat: 7,
    daysAgo: 5,
    ownerName: "阿月",
    did: "@zhoucheng.xjdao.net",
    story: "纯植物板蓝根自然发酵染缸，白族阿姐与驻村青年共创，每一块方巾与布袋都留着大理阳光与风的纹路。",
    aiPitch: "想带一件有苍洱风物温度的手作伴手礼？来 C01 工坊摸摸天然植物染粗布的肌理。",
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
    x: 48.0,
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
  {
    id: "stall-pottery",
    boothId: "C02",
    name: "瓦猫柴烧土陶坊",
    node: "大理·鹤庆手作陶社",
    distance: "跨越 68 公里来到大理",
    distanceKm: 68,
    originAngle: 68,
    originLabel: "大理鹤庆 · 68km",
    category: "手作器物",
    icon: "🏺",
    x: 78.0,
    y: 70.0,
    heat: 8,
    daysAgo: 2,
    ownerName: "段师傅",
    did: "@heqing.xjdao.net",
    story: "松木柴窑七天慢烧而成的本地红泥土陶，每一只张大嘴巴守屋纳福的小瓦猫与茶杯都有独一无二的火痕。",
    aiPitch: "C02 洱海边的人气手作摊！段师傅带来的迷你小瓦猫很适合带回家镇宅，也支持填地址直寄。",
    goods: [
      { id: "pottery-cup", name: "松木柴烧粗陶主人茶杯", spec: "手工拉坯 1 只", price: 14 },
      { id: "pottery-wamao", name: "迷你手工守屋小瓦猫", spec: "红泥柴烧 1 尊", price: 11 },
    ],
    _paymentKey: "",
    _pointId: "",
  },
];

// 真实商品特写与现场摊位实拍配置（地图缩略图使用商品近景一目了然，详情头图展示真实摊头或实物）
const DEFAULT_THUMBS = {
  "stall-puhan": "/art/prod-loofah.jpg",
  "stall-mumu": "/art/prod-corn.jpg",
  "stall-tea": "/art/prod-tea.jpg",
  "stall-seed": "/art/prod-seed.jpg",
  "stall-sugar": "/art/real-sugar-stall.jpg",
  "stall-rice-hub": "/art/real-rice-sign.jpg",
  "stall-mushroom": "/art/prod-mushroom.jpg",
  "stall-dye": "/art/prod-indigo.jpg",
  "stall-coffee": "/art/prod-coffee.jpg",
  "stall-pottery": "/art/real-pottery-stall.jpg",
};
const DEFAULT_PHOTOS = {
  "stall-puhan": "/art/real-bangbang-stall.jpg",
  "stall-mumu": "/art/real-mumu-corn.jpg",
  "stall-tea": "/art/prod-tea.jpg",
  "stall-seed": "/art/prod-seed.jpg",
  "stall-sugar": "/art/real-sugar-stall.jpg",
  "stall-rice-hub": "/art/real-rice-sign.jpg",
  "stall-mushroom": "/art/prod-mushroom.jpg",
  "stall-dye": "/art/prod-indigo.jpg",
  "stall-coffee": "/art/prod-coffee.jpg",
  "stall-pottery": "/art/real-pottery-stall.jpg",
};
const slotCoordMap = new Map(BOOTH_SLOTS.map((b) => [b.boothId, b]));
DEFAULT_STALLS.forEach((s) => {
  const sc = slotCoordMap.get(s.boothId);
  if (sc) {
    s.x = sc.x;
    s.y = sc.y;
  }
  s.thumb = DEFAULT_THUMBS[s.id] || DEFAULT_PHOTOS[s.id] || "";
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
    stallName: "帮帮乡味生活馆",
    stallIcon: "🌾",
    title: "帮忙把手工丝瓜络与菜籽油价签挂到帆布棚上",
    reward: 4,
    perk: "赠生态丝瓜络随身清洁块一块",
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

// 互助任务自动补给池：每当有任务被接走，已完成任务自动沉底，并从这里补充新的待接任务（避免演示时任务耗尽无 🌾 可赚）
const REPLENISH_TASK_POOL = [
  {
    stallId: "stall-sugar",
    stallName: "喜洲古法红糖铺",
    stallIcon: "🍯",
    title: "帮忙把一箱刚切块封装好的古法红糖搬到遮阳棚下",
    reward: 5,
    perk: "现熬大理玫瑰红糖姜茶免费喝一杯",
    tag: "现场搭把手",
  },
  {
    stallId: "stall-mumu",
    stallName: "穆亩 MUMU 农场",
    stallIcon: "🌽",
    title: "替摊主看摊 8 分钟，去后厨续蒸一锅沙漠甜糯玉米",
    reward: 5,
    perk: "出锅趁热赠一根现蒸甜糯玉米",
    tag: "临时看摊",
  },
  {
    stallId: "stall-seed",
    stallName: "老种子交换驿站",
    stallIcon: "🌱",
    title: "帮忙用牛皮纸笔给春播番茄老种子袋写手绘标签",
    reward: 4,
    perk: "赠一包农家自留老品种番茄种子",
    tag: "手艺互助",
  },
  {
    stallId: "stall-pottery",
    stallName: "瓦猫柴烧土陶坊",
    stallIcon: "🏺",
    title: "帮忙整理打包柴烧茶杯的稻草防震垫并摆上展桌",
    reward: 6,
    perk: "现场体验亲手捏一只迷你小陶铃",
    tag: "器物布展",
  },
  {
    stallId: "stall-rice-hub",
    stallName: "乡建稻米兑换驿站",
    stallIcon: "🌾",
    title: "给刚到市集的新朋友指路并介绍如何逛摊互助",
    reward: 4,
    perk: "赠《苍洱赶集》手绘风物贴纸一套",
    tag: "市集向导",
  },
  {
    stallId: "stall-coffee",
    stallName: "高黎贡小粒手冲车",
    stallIcon: "☕",
    title: "帮忙去山泉接水点提一壶手冲热水回到咖啡车",
    reward: 5,
    perk: "回请一杯蜜处理铁皮卡手冲",
    tag: "现场搭把手",
  },
  {
    stallId: "stall-puhan",
    stallName: "帮帮乡味生活馆",
    stallIcon: "🌾",
    title: "帮忙把菜籽油与生态丝瓜络按高低摆进木框展架",
    reward: 4,
    perk: "赠天然老熟丝瓜络随身清洁块一块",
    tag: "摊头整理",
  },
  {
    stallId: "stall-tea",
    stallName: "山野古树茶寮",
    stallIcon: "🍵",
    title: "帮忙照看炭火陶罐烤茶 5 分钟，摊主去拿新茶饼",
    reward: 5,
    perk: "请喝头道景迈山林下古树烤茶",
    tag: "以茶会友",
  },
  {
    stallId: "stall-mushroom",
    stallName: "苍山菌菇实验室",
    stallIcon: "🍄",
    title: "帮忙用细雾喷壶给展示架上的生态平菇菌包补水",
    reward: 4,
    perk: "送苍山风干野生茶树菇试吃小包",
    tag: "生态照护",
  },
  {
    stallId: "stall-dye",
    stallName: "草木蓝染工坊",
    stallIcon: "🧵",
    title: "帮忙把刚漂洗好的板蓝根方巾挂到向阳麻绳上晾晒",
    reward: 5,
    perk: "赠周城植物蓝染碎布小香囊一只",
    tag: "手作共创",
  },
];

let taskReplenishCursor = 0;

function ensureOpenTasksAndOrder(minOpen = 5) {
  if (!Array.isArray(globalStore.tasks)) globalStore.tasks = [];
  const openTasks = globalStore.tasks.filter((t) => t.status === "open");
  const doneTasks = globalStore.tasks.filter((t) => t.status !== "open");
  const existingOpenTitles = new Set(openTasks.map((t) => t.title));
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
    const fresh = {
      id: `task-auto-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      stallId: stall?.id || tpl.stallId,
      targetStallId: null,
      stallName: stall?.name || tpl.stallName,
      stallIcon: stall?.icon || tpl.stallIcon || "🌾",
      title: tpl.title,
      reward: tpl.reward,
      perk: tpl.perk,
      tag: tpl.tag,
      status: "open",
      acceptedBy: null,
      createdAt: Date.now(),
    };
    openTasks.push(fresh);
    existingOpenTitles.add(fresh.title);
    added.push(fresh);
  }

  // 未接任务始终置顶，已完成任务保留并自动沉底（按完成时间倒序，最多保留 20 条已完成）
  doneTasks.sort((a, b) => (b.acceptedAt || b.createdAt || 0) - (a.acceptedAt || a.createdAt || 0));
  globalStore.tasks = [...openTasks, ...doneTasks.slice(0, 20)];
  return added;
}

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
    orderRecords: [],
    orders: new Map(), // riceOrderId -> { stallId, externalOrderId, amount, paymentKey, pointId, fulfilledTxId, createdAt }
    fulfilledTxIds: new Set(),
    hardwarePulses: new Map(), // stallId -> { pending: boolean, lastTriggeredAt: number, count: number, speech: string }
    updatedAt: Date.now(),
  };
}

const globalStore = globalThis.__XIANGJI_STORE__ || createInitialStore();
globalThis.__XIANGJI_STORE__ = globalStore;

// 可选 Upstash Redis / Vercel KV REST 同步（配置环境变量后跨 Serverless 实例持久互通，零 npm 依赖）
const REDIS_STATE_KEY = "xiangji:v4:state";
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
  let catalogDrifted = false;
  if (typeof raw === "string" && raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.stalls) && parsed.stalls.length) {
        const persistedById = new Map(parsed.stalls.map((stall) => [stall.id, stall]));
        const canonicalIds = new Set(DEFAULT_STALLS.map((stall) => stall.id));
        const catalogView = (stall = {}) => ({
          id: stall.id,
          boothId: stall.boothId,
          name: stall.name,
          node: stall.node,
          distance: stall.distance,
          distanceKm: stall.distanceKm,
          originAngle: stall.originAngle,
          originLabel: stall.originLabel,
          category: stall.category,
          icon: stall.icon,
          x: stall.x,
          y: stall.y,
          ownerName: stall.ownerName,
          did: stall.did,
          story: stall.story,
          photo: stall.photo,
          thumb: stall.thumb,
          aiPitch: stall.aiPitch,
          goods: stall.goods,
        });
        catalogDrifted = DEFAULT_STALLS.some(
          (defaults) =>
            JSON.stringify(catalogView(persistedById.get(defaults.id))) !==
            JSON.stringify(catalogView(defaults))
        );

        // 默认 10 摊位的目录字段以当前代码为准，避免旧 Redis 快照继续保留 6 摊位/14 商品版本。
        // 仅保留会在运行中变化的热度、衰减时间，以及摊主私有收款配置。
        const canonicalStalls = DEFAULT_STALLS.map((defaults) => {
          const persisted = persistedById.get(defaults.id) || {};
          return {
            ...structuredClone(defaults),
            heat: Number.isFinite(Number(persisted.heat))
              ? Number(persisted.heat)
              : defaults.heat,
            daysAgo: Number.isFinite(Number(persisted.daysAgo))
              ? Number(persisted.daysAgo)
              : defaults.daysAgo,
            _paymentKey: String(persisted._paymentKey ?? defaults._paymentKey ?? ""),
            _pointId: String(persisted._pointId ?? defaults._pointId ?? ""),
          };
        });

        // 非默认 ID 视为真实扫码入驻摊位，完整保留；只补足旧记录可能缺失的展示字段。
        const customStalls = parsed.stalls
          .filter((stall) => stall?.id && !canonicalIds.has(stall.id))
          .map((stall) => ({
            ...stall,
            thumb: stall.thumb || stall.photo || "",
            photo: stall.photo || "",
            goods:
              Array.isArray(stall.goods) && stall.goods.length
                ? stall.goods
                : [
                    {
                      id: `${stall.id}-g1`,
                      name: `${stall.name || "入驻摊位"}主打风物`,
                      spec: "市集精选 1 份",
                      price: 5,
                    },
                  ],
          }));

        globalStore.stalls = [...canonicalStalls, ...customStalls];
      }
      if (Array.isArray(parsed.tasks)) globalStore.tasks = parsed.tasks;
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
    } catch {}
  }
  const replenished = ensureOpenTasksAndOrder(5);
  if (catalogDrifted || replenished.length > 0) {
    await persistStore();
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
    orderRecords: (globalStore.orderRecords || []).slice(0, 80),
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
    const pending = Boolean(p.pending ?? p.lit);
    const lastTriggeredAt = p.lastTriggeredAt || p.lastLitAt || null;
    pulses[stallId] = {
      active: Boolean(pending || (lastTriggeredAt && Date.now() - lastTriggeredAt < 18000)),
      pendingHardwareRead: pending,
      event: p.event || "online_like",
      speech: p.speech || "",
      count: p.count || 0,
      lastTriggeredAt,
      // 兼容旧版前端读取；新代码使用 lastTriggeredAt。
      lastLitAt: lastTriggeredAt,
    };
  }
  return {
    boothSlots: BOOTH_SLOTS,
    stalls: globalStore.stalls.map(sanitizeStall),
    tasks: globalStore.tasks,
    flows: globalStore.flows.slice(0, 25),
    broadcasts: globalStore.broadcasts.slice(0, 10),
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

export function addStall(input) {
  const id = "stall-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 5);
  const category = ["生态农产", "美食饮品", "手作器物"].includes(input.category)
    ? input.category
    : "生态农产";
  const defaultIcon =
    category === "美食饮品" ? "🍵" : category === "手作器物" ? "🏺" : "🌿";
  const rawNode = String(input.node || "大理乡建共创节点").trim().slice(0, 32);
  const rawLocation = String(input.location || "").trim().slice(0, 48);
  const distanceKm = Number(input.distanceKm) > 0 ? Math.max(1, Math.min(3500, Number(input.distanceKm))) : 0;
  const distanceText =
    input.distance?.trim() ||
    (rawLocation
      ? rawLocation
      : distanceKm > 0
      ? distanceKm <= 35
        ? `本地节点 · 距离 ${distanceKm} 公里`
        : `跨越 ${distanceKm.toLocaleString()} 公里来到大理`
      : `来自 ${rawNode}`);

  // 自动分配空闲展位坐标（不再强制要求摊主手选展位号）
  const takenBooths = new Set(globalStore.stalls.map((s) => s.boothId).filter(Boolean));
  const requestedBooth = String(input.boothId || "").trim().toUpperCase();
  let chosenSlot =
    (requestedBooth && BOOTH_SLOTS.find((b) => b.boothId === requestedBooth && !takenBooths.has(b.boothId))) ||
    BOOTH_SLOTS.find((b) => !takenBooths.has(b.boothId)) ||
    null;

  const angleSeed = Math.floor(Math.random() * 340) - 170;
  // 超出 12 个预设展位时，仍沿大理坝子中轴线（北西向南东）分配坐标，绝不落入洱海
  const fallbackY = 28 + Math.random() * 50;
  const plainCenterX = 36.6 + ((fallbackY - 26) / 54) * 12.6;
  const x = chosenSlot
    ? chosenSlot.x
    : +(plainCenterX + (Math.random() - 0.5) * 2.2).toFixed(1);
  const y = chosenSlot
    ? chosenSlot.y
    : +fallbackY.toFixed(1);
  const boothId = chosenSlot ? chosenSlot.boothId : `D0${Math.max(1, globalStore.stalls.length - 11)}`;

  const ownerName = (input.ownerName || "新农人").trim().slice(0, 20);
  const slug = id.replace(/[^a-z0-9]/gi, "").slice(-6).toLowerCase();
  const cleanName = String(input.name).trim().slice(0, 28);

  // 支持多件在售风物数组（最多 8 件），向下兼容旧版单件 goodName/goodPrice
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
          spec: String(item?.spec || "市集直供 1 份").trim().slice(0, 24),
          price: Math.max(1, Math.min(200, Math.round(Number(item?.price) || 5))),
        };
      })
      .filter(Boolean);
  }
  if (!goods.length) {
    const rawGoodName = String(input.goodName || "").trim().slice(0, 28);
    const rawGoodPrice = Math.max(1, Math.min(200, Math.round(Number(input.goodPrice) || 5)));
    goods = rawGoodName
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
  }

  const stall = {
    id,
    boothId,
    name: cleanName,
    node: rawNode,
    location: rawLocation,
    distance: distanceText,
    distanceKm,
    originAngle: angleSeed,
    originLabel: rawNode.split("·")[0],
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
    summary: `「${stall.name}」加入苍洱市集活地图`,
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
    stallIcon: stall.icon || "🌾",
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
    stallIcon: stall.icon || "🌾",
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
  // 已完成任务不消失，自动沉底，并立即补充新任务保证随时可接
  const addedTasks = ensureOpenTasksAndOrder(5);
  if (addedTasks.length) {
    const newest = addedTasks[0];
    globalStore.broadcasts.unshift({
      id: "bc-" + newest.id,
      stallId: newest.stallId,
      stallName: newest.stallName,
      stallIcon: newest.stallIcon || "🌾",
      taskId: newest.id,
      title: newest.title,
      reward: newest.reward,
      createdAt: newest.createdAt,
    });
    globalStore.broadcasts = globalStore.broadcasts.slice(0, 12);
  }
  return { task, flow, reward: task.reward };
}

export function supportStallRecord(stallId, amount = 1, actor = "赶集伙伴", txId = null, orderMeta = null) {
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
    type: "rice",
    txId,
    createdAt: Date.now(),
  });

  return { stall, duplicate: false };
}

// 兼容旧 Serverless 调用名；新代码统一使用 supportStallRecord。
export const lightStallRecord = supportStallRecord;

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
    summary: "线上点赞支持摊位",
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

export function recordOfflineInteraction(stallId, event = "offline_like", boost) {
  const stall = findRawStall(stallId);
  if (!stall) return null;

  const isRice = event === "offline_rice";
  const canonicalEvent = isRice ? "offline_rice" : "offline_like";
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
    createdAt: Date.now(),
  });

  return { stall, heat: stall.heat, event: canonicalEvent, boost: delta };
}

// 兼容旧硬件 demo：原 wave 事件按一次线下「我的喜欢」处理。
export function recordHardwareWave(stallId, boost = 1) {
  return recordOfflineInteraction(stallId, "offline_like", boost);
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
    stallName: String(input.stallName || stall?.name || "市集摊位").slice(0, 36),
    boothId: String(input.boothId || stall?.boothId || ""),
    orderSummary: String(input.orderSummary || "").trim().slice(0, 90),
    totalRice: Math.max(1, Math.round(Number(input.totalRice) || 1)),
    recipient: String(input.recipient || "").trim().slice(0, 32),
    phone: String(input.phone || "").trim().slice(0, 24),
    address: String(input.address || "").trim().slice(0, 140),
    note: String(input.note || "").trim().slice(0, 80),
    actor: String(input.actor || "赶集伙伴").trim().slice(0, 24),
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
  // 真实 ESP32 硬件读取时消费 trigger 并发声播报；前端只观察不抢占信号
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
