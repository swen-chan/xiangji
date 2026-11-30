import { NationalMapRenderer } from "./map-renderer.js";
import { drawQRToCanvas } from "./qrcode-mini.js";
import { ico, resolveStallIconName } from "./icons.js";

const FORTUNE_QUOTES = [
  "今日宜慢行全国乡建版图，饮一盏山野热茶，听一段千里之外的返乡故事。",
  "一粒稻米虽微，足以延续一段跨越山海、守望乡土的连接。",
  "市集散场有时，但全国节点与在地商户结下的互助之缘长存。",
  "最好的风物不在算法榜单里，而在农人摊开双手的掌纹与土地间。",
];

const SHIPPING_BOOK_KEY = "xiangji_shipping_book";
const LEGACY_SHIPPING_KEY = "xiangji_shipping_info";

function readLocalJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function createShippingAddressId() {
  if (globalThis.crypto?.randomUUID) return `addr-${crypto.randomUUID()}`;
  return `addr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeShippingAddress(input) {
  if (!input || typeof input !== "object") return null;
  const recipient = String(input.recipient || "").trim().slice(0, 32);
  const phone = String(input.phone || "").trim().slice(0, 24);
  const address = String(input.address || "").trim().slice(0, 140);
  if (!recipient || !phone || !address) return null;
  const createdAt = Number(input.createdAt) || Date.now();
  return {
    id: String(input.id || createShippingAddressId()),
    recipient,
    phone,
    address,
    createdAt,
    updatedAt: Number(input.updatedAt) || createdAt,
  };
}

function loadShippingBook() {
  const stored = readLocalJson(SHIPPING_BOOK_KEY, null);
  let items = Array.isArray(stored?.items)
    ? stored.items.map(normalizeShippingAddress).filter(Boolean).slice(0, 20)
    : [];
  let defaultId = String(stored?.defaultId || "");
  const legacy = readLocalJson(LEGACY_SHIPPING_KEY, {});
  const legacyComplete = normalizeShippingAddress(legacy);

  if (!items.length && legacyComplete) {
    items = [{ ...legacyComplete, id: createShippingAddressId() }];
    defaultId = items[0].id;
    localStorage.setItem(
      SHIPPING_BOOK_KEY,
      JSON.stringify({ version: 1, defaultId, items })
    );
  }

  if (!items.some((item) => item.id === defaultId)) {
    defaultId = items[0]?.id || "";
  }

  return { items, defaultId, legacy };
}

const initialShippingBook = loadShippingBook();

const state = {
  nodes: [],
  stalls: [],
  tasks: [],
  flows: [],
  orders: readLocalJson("xiangji_orders", []),
  shippingInfo: initialShippingBook.legacy,
  shippingProfiles: initialShippingBook.items,
  defaultShippingProfileId: initialShippingBook.defaultId,
  editingShippingProfileId: "",
  pendingDeleteShippingProfileId: "",
  pulses: {},
  favorites: new Set(
    JSON.parse(localStorage.getItem("xiangji_favs") || localStorage.getItem("xjz_favs") || "[]")
  ),
  riceBag: Number(
    localStorage.getItem("xiangji_rice_bag") || localStorage.getItem("xjz_rice_bag") || "20"
  ),
  onlyFavs: false,
  likedStalls: new Set(),
  seenOfflineFlowIds: new Set(),
  offlineFlowsInitialized: false,
  selectedStallId: null,
  sharingStallId: null,
  pendingShareKey: "",
  pendingShareText: "",
  selectedGeo: null,
  lastOnboardedStall: null,
  taskModeFilter: "all",
  mapView: null,
  riceConfig: { configured: false, oauthConfigured: false, semiConfigured: false, apiBaseUrl: "https://xjdao.net" },
  auth: {
    oauthConfigured: false,
    loggedIn: false,
    user: null,
    semiConfigured: false,
    semiLoggedIn: false,
    semiUser: null,
    merchant: null,
  },
  seenBroadcastIds: new Set(),
  broadcastQueue: [],
  broadcastShowing: false,
  taskBroadcastCursor: 0,
  clockOffsetMs: 0,
};

function getActorName() {
  if (state.auth?.loggedIn && state.auth.user?.handle) {
    const h = String(state.auth.user.handle).trim();
    return h.startsWith("@") ? h : `@${h}`;
  }
  if (state.auth?.semiLoggedIn && state.auth.semiUser) {
    const raw = String(
      state.auth.semiUser.handle || state.auth.semiUser.sub || "Semi 伙伴"
    ).trim();
    return raw.startsWith("@") ? raw : `@${raw}`;
  }
  return "赶集伙伴";
}

let mapRenderer = null;
const VOICE_FEEDBACK_DURATION_MS = 8000;
const OFFLINE_HEAT_FEEDBACK_WINDOW_MS = 20000;
const pendingRice = new Set();
let voiceFeedbackTimer = null;
let pendingPhotoDataUrl = "";
let latestHeatVersion = 0;
let latestFullVersion = 0;
let resumeHeatBaseline = false;
const snapshotRequests = new Map();
const daoLogoImg = new Image();
daoLogoImg.src = "/art/xiangji-logo.png";

// 线上点赞后短暂显示“线下已语音播报”状态；不再承载灯笼点亮语义。
function getVoiceFeedbackRemainingMs(stallId) {
  const feedback = state.flows.find(
    (flow) => ["online_like", "like"].includes(flow.type) && flow.fromStallId === stallId
  );
  if (!feedback || !feedback.createdAt) return 0;
  const syncedNow = Date.now() - state.clockOffsetMs;
  return Math.max(0, feedback.createdAt + VOICE_FEEDBACK_DURATION_MS - syncedNow);
}

function getVoiceActiveStallIds() {
  return state.stalls.filter((s) => getVoiceFeedbackRemainingMs(s.id) > 0).map((s) => s.id);
}

function renderHardwareVoiceFeedback() {
  clearTimeout(voiceFeedbackTimer);
  const remainings = state.stalls
    .map((s) => getVoiceFeedbackRemainingMs(s.id))
    .filter((ms) => ms > 0);
  if (remainings.length) {
    voiceFeedbackTimer = setTimeout(() => {
      renderAll();
    }, Math.min(...remainings) + 40);
  }
}

// 摊主上传照片：在浏览器本地用 createImageBitmap + canvas 压缩为 ≤640px 的 WebP/JPEG（不上传原图）
async function compressStallPhoto(file) {
  const bitmap = await createImageBitmap(file);
  const maxSide = 640;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  for (const quality of [0.8, 0.68, 0.55, 0.42]) {
    let url = canvas.toDataURL("image/webp", quality);
    if (!url.startsWith("data:image/webp")) url = canvas.toDataURL("image/jpeg", quality);
    if (url.length <= 290000) return url;
  }
  return "";
}

function resetPhotoUpload() {
  pendingPhotoDataUrl = "";
  const input = document.getElementById("fPhoto");
  const previewWrap = document.getElementById("fPhotoPreviewWrap");
  const previewImg = document.getElementById("fPhotoPreviewImg");
  const btnText = document.getElementById("fPhotoBtnText");
  if (input) input.value = "";
  if (previewWrap) previewWrap.hidden = true;
  if (previewImg) previewImg.removeAttribute("src");
  if (btnText) btnText.textContent = "上传摊位风物照片";
}

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[c]);
}

function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  if (Object.hasOwn(HTMLElement.prototype, "popover")) {
    try {
      if (el.matches(":popover-open")) el.hidePopover();
      el.showPopover();
    } catch {}
  }
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    el.classList.remove("show");
    if (Object.hasOwn(HTMLElement.prototype, "popover")) {
      try {
        if (el.matches(":popover-open")) el.hidePopover();
      } catch {}
    }
  }, 3300);
}

const PUBLIC_VERCEL_ORIGIN = "https://xiangjizhi.vercel.app";

// 扫码链接统一使用公网 HTTPS 地址（避免本地 127.0.0.1 调试时手机扫码打不开）
function getPublicOrigin() {
  const { protocol, hostname, origin } = window.location;
  if (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.startsWith("192.168.") ||
    hostname.startsWith("10.")
  ) {
    return state.riceConfig?.publicOrigin || PUBLIC_VERCEL_ORIGIN;
  }
  return protocol === "https:" ? origin : state.riceConfig?.publicOrigin || PUBLIC_VERCEL_ORIGIN;
}

function saveUserLocal() {
  localStorage.setItem("xiangji_favs", JSON.stringify([...state.favorites]));
  localStorage.setItem("xiangji_rice_bag", String(state.riceBag));
}

function persistShippingBook() {
  if (!state.shippingProfiles.some((item) => item.id === state.defaultShippingProfileId)) {
    state.defaultShippingProfileId = state.shippingProfiles[0]?.id || "";
  }
  localStorage.setItem(
    SHIPPING_BOOK_KEY,
    JSON.stringify({
      version: 1,
      defaultId: state.defaultShippingProfileId,
      items: state.shippingProfiles,
    })
  );
  updateAddressBookCount();
  refreshCheckoutAddressSelector();
}

function getDefaultShippingProfile() {
  return (
    state.shippingProfiles.find((item) => item.id === state.defaultShippingProfileId) ||
    state.shippingProfiles[0] ||
    null
  );
}

function getShippingProfile(profileId) {
  return state.shippingProfiles.find((item) => item.id === profileId) || null;
}

function updateAddressBookCount() {
  const countEl = document.getElementById("addressCount");
  if (!countEl) return;
  const count = state.shippingProfiles.length;
  countEl.textContent = count ? `${count} 条` : "收件信息";
}

function getCheckoutShippingFields() {
  return {
    select: document.getElementById("orderAddressProfileSelect"),
    recipient: document.getElementById("orderRecipientInput"),
    phone: document.getElementById("orderPhoneInput"),
    address: document.getElementById("orderAddressInput"),
  };
}

function fillCheckoutShipping(profile) {
  if (!profile) return;
  const fields = getCheckoutShippingFields();
  if (fields.recipient) fields.recipient.value = profile.recipient;
  if (fields.phone) fields.phone.value = profile.phone;
  if (fields.address) fields.address.value = profile.address;
  if (fields.select && fields.select.querySelector(`option[value="${CSS.escape(profile.id)}"]`)) {
    fields.select.value = profile.id;
  }
}

function refreshCheckoutAddressSelector(preferredId = "") {
  const { select } = getCheckoutShippingFields();
  if (!select) return;
  const previousValue = preferredId || select.value;
  select.replaceChildren();

  const temporary = new Option(
    state.shippingProfiles.length ? "临时填写（不保存）" : "暂无已保存信息，临时填写",
    "temporary"
  );
  select.add(temporary);

  for (const profile of state.shippingProfiles) {
    const suffix = profile.id === state.defaultShippingProfileId ? " · 默认" : "";
    select.add(new Option(`${profile.recipient} · ${profile.phone}${suffix}`, profile.id));
  }

  if (previousValue && [...select.options].some((option) => option.value === previousValue)) {
    select.value = previousValue;
    if (previousValue !== "temporary") {
      fillCheckoutShipping(getShippingProfile(previousValue));
    }
  } else {
    const fallbackProfile = getDefaultShippingProfile();
    select.value = fallbackProfile?.id || "temporary";
    if (fallbackProfile) fillCheckoutShipping(fallbackProfile);
  }
}

function markCheckoutShippingAsTemporary() {
  const { select } = getCheckoutShippingFields();
  if (select && select.value !== "temporary") select.value = "temporary";
}

// ====== 原生 <dialog> Top-Layer 离散过渡检测与平滑退出回退（Modern Web Guidance） ======
let supportsDisplayTransition;
function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.("transition-behavior", "allow-discrete") || !document.body) {
    return false;
  }
  const probe = document.createElement("div");
  probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = "none";
  supportsDisplayTransition = getComputedStyle(probe).display === "block";
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit() {
  return Boolean(window.CSS?.supports?.("overlay", "auto") && canTransitionDisplay());
}

function openDialog(id) {
  if (id !== "fortuneDialog") mapRenderer?.cancelBlindBox();
  const dlg = document.getElementById(id);
  if (!dlg) return;
  dlg.removeAttribute("data-closing");
  if (!dlg.open) {
    dlg.showModal();
  }
}

async function closeDialog(idOrEl) {
  const dlg = typeof idOrEl === "string" ? document.getElementById(idOrEl) : idOrEl;
  if (!dlg || !dlg.open) return;

  if (!supportsTopLayerExit()) {
    dlg.setAttribute("data-closing", "");
    const animations = dlg.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 400)),
      ]);
    }
    if (!dlg.hasAttribute("data-closing")) return;
    dlg.removeAttribute("data-closing");
  }

  if (dlg.open) {
    dlg.close();
  }
}

// 热度随摊位距今未互动天数平滑衰减
export function calcEffectiveHeat(stall) {
  const totalDays = Number(stall.daysAgo) || 0;
  const factor = Math.pow(0.56, totalDays / 5);
  return Math.max(0.6, +(Number(stall.heat || 8) * factor).toFixed(1));
}

function renderAuthHeader() {
  const accountBtn = document.getElementById("accountBtn");
  const accountBtnText = document.getElementById("accountBtnText");
  const shareHint = document.getElementById("sharePublishModeHint");

  const xjLabel =
    state.auth?.loggedIn && state.auth.user
      ? (() => {
          const r = String(state.auth.user.handle || state.auth.user.sub || "已登录");
          return r.startsWith("@") ? r : `@${r}`;
        })()
      : "";
  const semiLabel =
    state.auth?.semiLoggedIn && state.auth.semiUser
      ? String(state.auth.semiUser.handle || state.auth.semiUser.sub || "Semi")
      : "";

  if (accountBtnText) {
    if (xjLabel) accountBtnText.textContent = xjLabel;
    else if (semiLabel) accountBtnText.textContent = `Semi · ${semiLabel}`;
    else accountBtnText.textContent = "登录";
  }
  if (accountBtn) {
    accountBtn.classList.toggle("is-signed-in", Boolean(xjLabel || semiLabel));
  }

  // 同步登录弹窗内的双通道状态
  const xjDesc = document.getElementById("xjdaoAccountDesc");
  const xjLoginBtn = document.getElementById("xjdaoLoginActionBtn");
  const xjLogoutBtn = document.getElementById("xjdaoLogoutActionBtn");
  const xjNeedsReauth = Boolean(xjLabel && !state.auth.user?.canPost);
  if (xjDesc) {
    if (xjLabel && state.auth.user?.canPost) {
      xjDesc.textContent = `已登录 ${xjLabel}（已授发帖权）`;
    } else if (xjLabel && state.auth.user?.tokenExpired) {
      xjDesc.textContent = `已登录 ${xjLabel}（发帖令牌已过期，请重新登录）`;
    } else if (xjLabel) {
      xjDesc.textContent = `已登录 ${xjLabel}（缺少发帖权限，请重新登录）`;
    } else {
      xjDesc.textContent = "未登录 · xjdao.net（支持发帖与稻米记录）";
    }
  }
  if (xjLoginBtn) {
    xjLoginBtn.hidden = Boolean(xjLabel && !xjNeedsReauth);
    xjLoginBtn.textContent = xjNeedsReauth ? "重新登录 乡建DAO" : "使用 乡建DAO 登录";
  }
  if (xjLogoutBtn) xjLogoutBtn.hidden = !xjLabel;

  const semiDesc = document.getElementById("semiAccountDesc");
  const semiLoginBtn = document.getElementById("semiLoginActionBtn");
  const semiLogoutBtn = document.getElementById("semiLogoutActionBtn");
  if (semiDesc) {
    semiDesc.textContent = semiLabel
      ? `已登录 ${semiLabel}（Semi 数字身份）`
      : state.auth.semiConfigured
      ? "未登录 · semi.im（南塘数字身份 openid）"
      : "待配置 SEMI_CLIENT_ID / SECRET 后启用";
  }
  if (semiLoginBtn) semiLoginBtn.hidden = Boolean(semiLabel);
  if (semiLogoutBtn) semiLogoutBtn.hidden = !semiLabel;

  if (shareHint) {
    if (xjLabel && state.auth.user?.canPost) {
      shareHint.innerHTML = `已授权 <code>${escapeHtml(xjLabel)}</code> · 提交后直接公开发布到 <code>xjdao.net</code> 广场`;
    } else if (xjLabel && state.auth.user?.tokenExpired) {
      shareHint.innerHTML = `当前登录账号 <code>${escapeHtml(xjLabel)}</code> 的发帖令牌已过期`;
    } else if (xjLabel) {
      shareHint.innerHTML = `当前登录账号 <code>${escapeHtml(xjLabel)}</code> 缺少发帖权限（posts:write）`;
    } else if (semiLabel) {
      shareHint.innerHTML = `已登录 Semi <code>${escapeHtml(semiLabel)}</code> · 公开发布到广场需登录乡建DAO`;
    } else {
      shareHint.innerHTML = `目标广场：<code>xjdao.net</code> 乡建社区动态流`;
    }
  }

  // 同步右上角商户身份徽章 & 菜单入驻文案（普通用户不显示商户标签）
  const myMerchant = state.auth?.merchant || null;
  const merchantBadgeBtn = document.getElementById("merchantBadgeBtn");
  const merchantBadgeName = document.getElementById("merchantBadgeName");
  if (merchantBadgeBtn && merchantBadgeName) {
    if (myMerchant?.name) {
      merchantBadgeName.textContent = myMerchant.name;
      merchantBadgeBtn.hidden = false;
    } else {
      merchantBadgeBtn.hidden = true;
      merchantBadgeName.textContent = "";
    }
  }
  const menuOnboardLabel = document.getElementById("menuOnboardLabel");
  if (menuOnboardLabel) {
    menuOnboardLabel.textContent = myMerchant ? "管理我的商户" : "商户入驻";
  }

  syncShareActionButtons();
  renderMyMerchantSettings();
}

function renderMapBreadcrumb(ctx) {
  state.mapView = ctx;
  const bar = document.getElementById("mapBreadcrumbBar");
  if (!bar || !ctx) return;

  if (ctx.mode === "favorites") {
    bar.innerHTML = `
      <button type="button" class="crumb-btn" id="crumbBackNational">← 返回全国</button>
      <span class="crumb-sep">/</span>
      <span class="crumb-label">已收藏商户（<strong class="tabular">${state.favorites.size}</strong> 家）</span>
    `;
    document.getElementById("crumbBackNational")?.addEventListener("click", () => {
      state.onlyFavs = false;
      mapRenderer?.goNational();
      renderAll();
    });
    return;
  }

  if (ctx.mode === "cluster") {
    bar.innerHTML = `
      <button type="button" class="crumb-btn" id="crumbBackNational">← 返回全国</button>
      <span class="crumb-sep">/</span>
      <span class="crumb-label"><strong>${escapeHtml(ctx.clusterName)}</strong>（${ctx.clusterNodeCount} 个官方节点 · 点击进入商户）</span>
    `;
    document.getElementById("crumbBackNational")?.addEventListener("click", () => {
      mapRenderer?.goNational();
    });
    return;
  }

  if (ctx.mode === "node" && ctx.activeNode) {
    const n = ctx.activeNode;
    bar.innerHTML = `
      <button type="button" class="crumb-btn" id="crumbBackNational">← 全国</button>
      ${
        ctx.activeClusterId
          ? `<span class="crumb-sep">/</span><button type="button" class="crumb-btn" id="crumbBackCluster">${escapeHtml(ctx.clusterName)}</button>`
          : ""
      }
      <span class="crumb-sep">/</span>
      <span class="crumb-label"><strong>${escapeHtml(n.shortName || n.name)}</strong> · <span class="tabular">${n.merchantCount || 0} 商户 · 热度 ${Number(n.totalHeat || 0).toFixed(1)}</span></span>
    `;
    document.getElementById("crumbBackNational")?.addEventListener("click", () => {
      mapRenderer?.goNational();
    });
    document.getElementById("crumbBackCluster")?.addEventListener("click", () => {
      mapRenderer?.enterCluster(ctx.activeClusterId);
    });
    return;
  }

  bar.innerHTML = `
    <span class="crumb-label">全国 <strong class="tabular">${ctx.totalNodes || 30}</strong> 个乡建DAO官方节点 · <strong class="tabular">${ctx.totalMerchants || state.stalls.length}</strong> 家在地商户 · 点击节点逐级探索</span>
  `;
}

// 顶部全国联动检索（同时检索 30 官方节点 + 全部商户名称/地址/风物）
function renderMapSearchResults(rawQuery) {
  const box = document.getElementById("mapSearchResults");
  if (!box) return;
  const q = String(rawQuery || "").trim().toLowerCase();
  if (!q) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }

  const matchedNodes = state.nodes
    .filter((n) => {
      const hay = `${n.name} ${n.shortName} ${n.province} ${n.city} ${n.clusterName || ""}`.toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => (b.totalHeat || 0) - (a.totalHeat || 0))
    .slice(0, 4);

  const myId = state.auth?.merchant?.id || "";
  const matchedStalls = state.stalls
    .filter((s) => {
      const goodsStr = Array.isArray(s.goods) ? s.goods.map((g) => g.name).join(" ") : "";
      const hay = `${s.name} ${s.node || ""} ${s.nodeShort || ""} ${s.address || ""} ${s.ownerName || ""} ${s.category || ""} ${goodsStr}`.toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => {
      if (a.id === myId) return -1;
      if (b.id === myId) return 1;
      return calcEffectiveHeat(b) - calcEffectiveHeat(a);
    })
    .slice(0, 6);

  const items = [
    ...matchedNodes.map((n) => ({ type: "node", data: n })),
    ...matchedStalls.map((s) => ({ type: "stall", data: s })),
  ].slice(0, 8);

  if (!items.length) {
    box.hidden = false;
    box.innerHTML = `<div class="search-empty">未找到包含「${escapeHtml(rawQuery.trim())}」的节点、商户或风物</div>`;
    return;
  }

  box.hidden = false;
  box.innerHTML = items
    .map((item) => {
      if (item.type === "node") {
        const n = item.data;
        return `
          <button type="button" class="map-search-item" role="option" data-search-type="node" data-target-id="${escapeHtml(n.id)}">
            <span class="search-kind-tag kind-node">节点</span>
            <span class="search-item-body">
              <strong>${escapeHtml(n.shortName || n.name)}</strong>
              <span class="search-item-sub">${escapeHtml(n.province)} · ${escapeHtml(n.city)} · ${n.merchantCount || 0} 家商户 · 热度 ${Number(n.totalHeat || 0).toFixed(1)}</span>
            </span>
          </button>
        `;
      }
      const s = item.data;
      const topGood = Array.isArray(s.goods) && s.goods[0] ? s.goods[0].name : s.category;
      return `
        <button type="button" class="map-search-item" role="option" data-search-type="stall" data-target-id="${escapeHtml(s.id)}">
          <span class="search-kind-tag kind-merchant">商户</span>
          <span class="search-item-body">
            <strong>${escapeHtml(s.name)}</strong>
            <span class="search-item-sub">${escapeHtml(topGood || "")} · ${escapeHtml(s.nodeShort || s.node || "")}${s.address ? ` · ${escapeHtml(s.address)}` : ""}</span>
          </span>
        </button>
      `;
    })
    .join("");

  box.querySelectorAll(".map-search-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const type = btn.dataset.searchType;
      const targetId = btn.dataset.targetId;
      box.hidden = true;
      if (type === "node") {
        mapRenderer?.enterNode(targetId);
      } else {
        const stall = state.stalls.find((x) => x.id === targetId);
        if (stall) {
          mapRenderer?.focusMerchant(stall, { openDetail: true });
        }
      }
    });
  });
}

function updateHeaderWallet(bump = false) {
  const countEl = document.getElementById("riceBagCount");
  if (countEl) countEl.textContent = `${state.riceBag} 🌾`;
  const bag = document.getElementById("riceBagBadge");
  if (bump && bag) {
    bag.classList.remove("bump");
    void bag.offsetWidth;
    bag.classList.add("bump");
    setTimeout(() => bag.classList.remove("bump"), 450);
  }
}

// 主界面「某某摊发布了什么任务」胶囊广播，展示约 5.8 秒后平滑淡去；并支持每 20 秒轮播待揭榜任务
const BROADCAST_DURATION_MS = 5800;
const BROADCAST_CYCLE_INTERVAL_MS = 20000;
let broadcastHideTimer = null;

function enqueueTaskBroadcast(bc, { force = false } = {}) {
  if (!bc) return;
  if (!force && state.seenBroadcastIds.has(bc.id)) return;
  if (bc.id) state.seenBroadcastIds.add(bc.id);
  state.broadcastQueue.push(bc);
  pumpBroadcastQueue();
}

function enqueueNextOpenTaskBroadcast() {
  if (document.hidden || state.broadcastShowing || state.broadcastQueue.length) return;
  if (document.querySelector("dialog.modal-dialog[open]")) return;
  const openTasks = state.tasks.filter((t) => t.status === "open");
  if (!openTasks.length) return;
  const task = openTasks[state.taskBroadcastCursor % openTasks.length];
  state.taskBroadcastCursor = (state.taskBroadcastCursor + 1) % openTasks.length;
  enqueueTaskBroadcast(
    {
      id: `cycle-${task.id}-${Date.now()}`,
      stallId: task.stallId,
      stallName: task.stallName,
      stallIcon: task.stallIcon,
      taskId: task.id,
      title: task.title,
      reward: task.reward,
    },
    { force: true }
  );
}

function pumpBroadcastQueue() {
  if (state.broadcastShowing || !state.broadcastQueue.length) return;
  state.broadcastShowing = true;
  const bc = state.broadcastQueue.shift();
  const slot = document.getElementById("broadcastSlot");
  const iconName = resolveStallIconName(bc.stallId || "");
  slot.innerHTML = `
    <div class="task-broadcast-pill" id="activeBroadcastPill" title="点击前往互助任务揭榜">
      ${ico(iconName, "ico-sm")}
      <span><strong>${escapeHtml(bc.stallName)}</strong> 发布了任务：「${escapeHtml(bc.title.slice(0, 22))}${bc.title.length > 22 ? "…" : ""}」</span>
      <span class="bc-reward">+${Number(bc.reward) || 3} 🌾</span>
      <span class="bc-timer-bar"></span>
    </div>
  `;
  document.getElementById("activeBroadcastPill")?.addEventListener("click", () => {
    clearTimeout(broadcastHideTimer);
    slot.innerHTML = "";
    state.broadcastShowing = false;
    openTaskModal();
  });

  clearTimeout(broadcastHideTimer);
  broadcastHideTimer = setTimeout(() => {
    slot.innerHTML = "";
    state.broadcastShowing = false;
    if (state.broadcastQueue.length) {
      setTimeout(pumpBroadcastQueue, 260);
    }
  }, BROADCAST_DURATION_MS);
}

function getFilteredStalls() {
  if (state.onlyFavs) {
    return state.stalls.filter((s) => state.favorites.has(s.id));
  }
  return state.stalls;
}

function renderAll() {
  updateHeaderWallet(false);

  const openTasks = state.tasks.filter((t) => t.status === "open");
  const openTaskEl = document.getElementById("openTaskCount");
  if (openTaskEl) openTaskEl.textContent = String(openTasks.length);

  const favCountEl = document.getElementById("favCount");
  if (favCountEl) favCountEl.textContent = String(state.favorites.size);

  const orderCountEl = document.getElementById("orderCount");
  if (orderCountEl) orderCountEl.textContent = String((state.orders || []).length);

  updateAddressBookCount();

  const favBanner = document.getElementById("favFilterBanner");
  if (favBanner) {
    if (state.onlyFavs && state.favorites.size === 0) {
      state.onlyFavs = false;
    }
    favBanner.hidden = !state.onlyFavs;
  }

  const filtered = getFilteredStalls();
  const syncedPulses = { ...(state.pulses || {}) };
  for (const activeId of getVoiceActiveStallIds()) {
    syncedPulses[activeId] = {
      ...(syncedPulses[activeId] || { count: 1 }),
      active: true,
    };
  }
  mapRenderer?.setState({
    nodes: state.nodes,
    allStalls: state.stalls,
    stalls: filtered,
    pulses: syncedPulses,
    selectedId: state.selectedStallId,
    onlyFavs: state.onlyFavs,
    ownedMerchantId: state.auth?.merchant?.id || "",
  });

  // Refresh this value in place: polling must not reset quantities or addresses.
  const detailHeat = document.getElementById("detailHeatValue");
  const selectedStall = state.stalls.find((s) => s.id === state.selectedStallId);
  if (detailHeat && selectedStall) {
    detailHeat.textContent = `热度 ${calcEffectiveHeat(selectedStall).toFixed(1)}`;
  }

  renderHardwareVoiceFeedback();
}

// 打开摊位详情对话框（直接点选风物下单、点赞播报硬件、星标收藏与社区分享）
function openStallDetail(stallId) {
  state.selectedStallId = stallId;
  const s = state.stalls.find((x) => x.id === stallId);
  if (!s) return;
  const isFav = state.favorites.has(s.id);
  const isLiked = state.likedStalls.has(s.id);
  const stallTasks = state.tasks.filter((t) => t.stallId === s.id);
  const iconName = resolveStallIconName(s);
  const goods =
    Array.isArray(s.goods) && s.goods.length
      ? s.goods
      : [{ id: `${s.id}-g1`, name: `${s.name}主打风物`, spec: "市集精选 1 份", price: 5 }];

  const qtyByItem = new Map(goods.map((g, idx) => [g.id, idx === 0 ? 1 : 0]));

  const walletBadge =
    s.walletMode === "vendor_direct"
      ? `<span class="status-tag">${ico("check", "ico-xs")}<span>稻米直连摊主钱包</span></span>`
      : "";

  const goodsSectionHtml = `
    <section class="goods-section" aria-label="摊位在售风物与直接下单">
      <div class="goods-section-head">
        <span class="goods-section-title">${ico("bag", "ico-sm")}<span>风物直购 · 现场下单</span></span>
        <span class="meta">选用稻米下单支持摊主</span>
      </div>
      <div class="divided-list" id="goodsList">
        ${goods
          .map(
            (g) => `
          <div class="goods-row" data-item-id="${escapeHtml(g.id)}">
            <div class="goods-info">
              <div class="goods-name">${escapeHtml(g.name)}</div>
              <div class="goods-spec">${escapeHtml(g.spec || "市集直供 1 份")}</div>
            </div>
            <div class="goods-right">
              <span class="goods-price-val">${Number(g.price) || 1} 🌾</span>
              <div class="qty-stepper">
                <button type="button" class="qty-btn" data-act="dec" data-item-id="${escapeHtml(g.id)}" aria-label="减少 ${escapeHtml(g.name)} 数量">−</button>
                <span class="qty-val" data-qty-for="${escapeHtml(g.id)}">${qtyByItem.get(g.id) || 0}</span>
                <button type="button" class="qty-btn" data-act="inc" data-item-id="${escapeHtml(g.id)}" aria-label="增加 ${escapeHtml(g.name)} 数量">+</button>
              </div>
            </div>
          </div>
        `
          )
          .join("")}
      </div>
      <form class="order-checkout-bar" id="stallOrderForm" novalidate>
        <div class="shipping-profile-picker">
          <div class="field-head-row">
            <label for="orderAddressProfileSelect">选择收件信息</label>
            <button type="button" class="text-link-btn" id="manageShippingProfilesBtn">管理收件信息</button>
          </div>
          <select id="orderAddressProfileSelect" name="shippingProfile" aria-describedby="shippingProfileHint"></select>
          <p class="form-hint" id="shippingProfileHint">选择后自动填入；临时修改只用于本次订单，不会覆盖已保存信息。</p>
        </div>

        <div class="shipping-grid">
          <div class="shipping-field">
            <label for="orderRecipientInput">收件人 *</label>
            <input
              type="text"
              id="orderRecipientInput"
              name="recipient"
              autocomplete="section-checkout shipping name"
              required
              maxlength="32"
              placeholder="收件人或自提人姓名"
              aria-invalid="false"
              data-error="orderRecipientError"
            />
            <div id="orderRecipientError" class="field-error-msg">请填写收件人或自提人姓名</div>
          </div>
          <div class="shipping-field">
            <label for="orderPhoneInput">联系电话 *</label>
            <input
              type="tel"
              id="orderPhoneInput"
              name="phone"
              inputmode="tel"
              autocomplete="section-checkout shipping tel"
              required
              maxlength="24"
              placeholder="手机号"
              aria-invalid="false"
              data-error="orderPhoneError"
            />
            <div id="orderPhoneError" class="field-error-msg">请填写联系电话，方便摊主沟通自提或发货</div>
          </div>
        </div>

        <div class="shipping-field">
          <div class="field-head-row">
            <label for="orderAddressInput">收件地址 *</label>
            <button type="button" class="text-link-btn" id="fillSelfPickupBtn">市集现场自提</button>
          </div>
          <textarea
            id="orderAddressInput"
            name="address"
            rows="2"
            autocomplete="section-checkout shipping street-address"
            required
            maxlength="140"
            placeholder="省市区街道及门牌号；现场取货可点右上「市集现场自提」"
            aria-invalid="false"
            data-error="orderAddressError"
          ></textarea>
          <div id="orderAddressError" class="field-error-msg">请填写收件地址，或点击「市集现场自提」</div>
        </div>

        <div class="shipping-field">
          <label for="orderNoteInput">订单备注（选填）</label>
          <input type="text" class="order-note-input" id="orderNoteInput" name="orderNote" autocomplete="off" maxlength="80" placeholder="如现烤、少糖或期望发货时间" />
        </div>

        <div class="checkout-actions-stack">
          <button type="submit" class="gold" id="placeOrderBtn" data-pay-mode="demo">
            ${ico("wheat", "ico-sm")}
            <span id="placeOrderBtnText">立即用体验稻米下单</span>
          </button>
          ${
            s.walletMode === "vendor_direct" || s.walletMode === "env_fallback"
              ? `<button type="button" class="checkout-demo-btn" id="placeRealOrderBtn">
                  <span>前往 xjdao.net 积分收银台真实付款</span>
                </button>`
              : ""
          }
        </div>
        <div id="orderSuccessSlot" hidden></div>
      </form>
    </section>
  `;

  const myMerchantId = state.auth?.merchant?.id || "";
  const tasksHtml = stallTasks.length
    ? `
      <div class="section-subhead">
        ${ico("hands", "ico-sm")}
        <span>商户互助需求</span>
      </div>
      <div class="divided-list">
        ${stallTasks
          .map((t) => {
            const isOpen = t.status === "open";
            const isInProgress = t.status === "in_progress";
            const canConfirm = isInProgress && myMerchantId && myMerchantId === t.stallId;
            return `
          <div class="list-row ${!isOpen && !isInProgress ? "done" : isInProgress ? "in-progress" : ""}">
            <div>
              <div class="task-title">${escapeHtml(t.title)}</div>
              <div class="meta tabular">回馈 +${t.reward} 🌾 · ${escapeHtml(t.perk)}${isInProgress ? ` · 接单人：${escapeHtml(t.acceptedBy || "社区伙伴")}` : ""}</div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
              ${
                isOpen
                  ? `<button type="button" class="soft-gold detail-accept-task tabular" data-task-id="${escapeHtml(t.id)}" style="white-space:nowrap;">接受 +${t.reward} 🌾</button>`
                  : isInProgress
                  ? canConfirm
                    ? `<button type="button" class="primary detail-complete-task tabular" data-task-id="${escapeHtml(t.id)}" style="white-space:nowrap;">确认完成</button>`
                    : `<span class="status-tag in-progress">进行中 · 待商户确认</span>`
                  : `<span class="meta">${ico("check", "ico-xs")} 已完成</span>`
              }
            </div>
          </div>
        `;
          })
          .join("")}
      </div>
    `
    : "";

  const stallPhotoHtml = s.photo
    ? `
      <figure class="stall-plate" id="stallPlate" data-stall="${escapeHtml(s.id)}">
        <img class="stall-plate-img" src="${escapeHtml(s.photo)}" alt="${escapeHtml(s.name)} 风物照片" fetchpriority="low" />
      </figure>
    `
      : "";

  const sheet = document.getElementById("detailSheet");
  sheet.innerHTML = `
    <div class="dialog-head">
      <div>
        <h1 id="detailDialogTitle">${ico(iconName)}<span>${escapeHtml(s.name)}</span></h1>
        <div class="stall-meta-row">
          <span class="booth-chip">${escapeHtml(s.nodeShort || s.node || "乡建节点")}</span>
          <span class="tabular" id="detailHeatValue">热度 ${calcEffectiveHeat(s).toFixed(1)}</span>
          ${walletBadge}
        </div>
        <div class="stall-address-line">
          地址：${escapeHtml(s.address || `${s.province || ""}${s.city || ""}` || "全国乡建节点驻地")}
        </div>
        ${
          s.contactPhone
            ? `<div class="stall-contact-line">联系电话：<a class="contact-phone-link tabular" href="tel:${escapeHtml(s.contactPhone.replace(/[^0-9+]/g, ""))}">${escapeHtml(s.contactPhone)}</a></div>`
            : ""
        }
        <div class="meta" style="margin-top:2px;">
          主理人：${escapeHtml(s.ownerName || "乡建伙伴")} · ${escapeHtml(s.did || "@node.xjdao.net")}
        </div>
      </div>
      <div class="dialog-head-actions">
        <button type="button" class="like-heart-btn ${isLiked ? "liked" : ""}" id="likeStallBtn" aria-label="${isLiked ? "取消点赞" : "点赞支持"}" aria-pressed="${isLiked}" title="${isLiked ? "已点赞，点击可取消" : "点赞支持"}">
          ${ico(isLiked ? "heart-filled" : "heart")}
        </button>
        <button type="button" class="fav-star-btn ${isFav ? "active" : ""}" id="favStallBtn" aria-label="${isFav ? "取消收藏摊位" : "收藏摊位"}" aria-pressed="${isFav}" title="${isFav ? "已收藏，点击取消" : "收藏摊位"}">
          ${ico(isFav ? "star-filled" : "star")}
        </button>
        <button type="button" class="icon-close-btn" id="closeDetailBtn" aria-label="关闭摊位详情" autofocus>
          ${ico("close")}
        </button>
      </div>
    </div>

    ${stallPhotoHtml}

    <p class="stall-story">${escapeHtml(s.story)}</p>

    <div class="guide-note">
      ${ico("compass")}
      <div><strong>逛集向导：</strong>${escapeHtml(s.aiPitch)}</div>
    </div>

    ${goodsSectionHtml}

    ${tasksHtml}
  `;

  const updateOrderSummary = () => {
    let totalQty = 0;
    let totalRice = 0;
    for (const g of goods) {
      const q = qtyByItem.get(g.id) || 0;
      totalQty += q;
      totalRice += q * (Number(g.price) || 1);
    }
    const orderBtn = document.getElementById("placeOrderBtn");
    const realBtn = document.getElementById("placeRealOrderBtn");
    const orderTxt = document.getElementById("placeOrderBtnText");
    const disabled = pendingRice.has(s.id) || totalQty === 0;
    if (orderBtn) orderBtn.disabled = disabled;
    if (realBtn) realBtn.disabled = disabled;
    if (orderTxt) {
      orderTxt.textContent =
        totalQty > 0
          ? `立即下单（${totalRice} 🌾 · 余 ${state.riceBag} 🌾）`
          : "请先选择风物数量";
    }
  };

  sheet.querySelectorAll(".qty-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const itemId = btn.dataset.itemId;
      const cur = qtyByItem.get(itemId) || 0;
      const next = btn.dataset.act === "inc" ? Math.min(20, cur + 1) : Math.max(0, cur - 1);
      qtyByItem.set(itemId, next);
      const valEl = sheet.querySelector(`[data-qty-for="${CSS.escape(itemId)}"]`);
      if (valEl) valEl.textContent = String(next);
      updateOrderSummary();
    });
  });

  document.getElementById("closeDetailBtn").onclick = () => closeDialog("detailDialog");

  const orderForm = document.getElementById("stallOrderForm");
  const recipientEl = document.getElementById("orderRecipientInput");
  const phoneEl = document.getElementById("orderPhoneInput");
  const addressEl = document.getElementById("orderAddressInput");
  const orderButton = document.getElementById("placeOrderBtn");
  const profileSelect = document.getElementById("orderAddressProfileSelect");

  // 默认使用地址簿默认项；无已保存信息时兼容旧版最后一次收件信息。
  refreshCheckoutAddressSelector(state.defaultShippingProfileId);
  const defaultProfile = getDefaultShippingProfile();
  if (defaultProfile) {
    fillCheckoutShipping(defaultProfile);
  } else {
    if (recipientEl) recipientEl.value = state.shippingInfo?.recipient || "";
    if (phoneEl) phoneEl.value = state.shippingInfo?.phone || "";
    if (addressEl) addressEl.value = state.shippingInfo?.address || "";
  }

  const dirtyShipFields = new Set();
  const syncShippingField = (el, force = false) => {
    if (!el) return true;
    const valid = el.value.trim().length > 0 && el.checkValidity();
    const shouldShowError = !valid && (force || dirtyShipFields.has(el.id));
    el.setAttribute("aria-invalid", shouldShowError ? "true" : "false");
    el.classList.toggle("user-invalid-fallback", shouldShowError);
    const errId = el.dataset.error;
    if (errId) {
      if (shouldShowError) el.setAttribute("aria-describedby", errId);
      else el.removeAttribute("aria-describedby");
    }
    return valid;
  };

  [recipientEl, phoneEl, addressEl].forEach((el) => {
    if (!el) return;
    el.addEventListener("blur", () => {
      dirtyShipFields.add(el.id);
      syncShippingField(el, true);
    });
    el.addEventListener("input", () => {
      markCheckoutShippingAsTemporary();
      if (dirtyShipFields.has(el.id)) syncShippingField(el, true);
    });
  });

  profileSelect?.addEventListener("change", () => {
    if (profileSelect.value === "temporary") return;
    const profile = getShippingProfile(profileSelect.value);
    if (!profile) return;
    fillCheckoutShipping(profile);
    [recipientEl, phoneEl, addressEl].forEach((el) => {
      if (!el) return;
      dirtyShipFields.delete(el.id);
      el.setAttribute("aria-invalid", "false");
      el.classList.remove("user-invalid-fallback");
      el.removeAttribute("aria-describedby");
    });
  });

  document.getElementById("manageShippingProfilesBtn")?.addEventListener("click", () => {
    openSettingsModal();
  });

  document.getElementById("fillSelfPickupBtn")?.addEventListener("click", () => {
    if (!addressEl) return;
    addressEl.value = `${s.address || s.node || "商户现场"}（${s.name} 自提）`;
    markCheckoutShippingAsTemporary();
    dirtyShipFields.add(addressEl.id);
    syncShippingField(addressEl, true);
    addressEl.focus();
  });

  const showOrderSuccessCard = (order) => {
    const slot = document.getElementById("orderSuccessSlot");
    if (!slot || !order) return;
    slot.hidden = false;
    slot.innerHTML = `
      <div class="order-success-card" role="status">
        <div class="order-success-head">
          <span>${ico("check", "ico-sm")} 下单成功 · 已存入「我的订单」</span>
          <span class="tabular">${Number(order.totalRice) || 1} 🌾</span>
        </div>
        <div class="order-success-copy">
          已在「${escapeHtml(order.stallName || s.name)}」下单：${escapeHtml(order.orderSummary || "风物选购")}。顺手分享到乡建DAO社区，让更多伙伴看到这家好摊！
        </div>
        <div class="order-success-actions">
          <button type="button" class="gold" id="shareNewOrderBtn">
            ${ico("megaphone", "ico-sm")}
            <span>分享购买到社区动态</span>
          </button>
          <button type="button" id="viewOrdersAfterPayBtn">
            ${ico("receipt", "ico-sm")}
            <span>查看我的订单</span>
          </button>
        </div>
      </div>
    `;
    document.getElementById("shareNewOrderBtn")?.addEventListener("click", async () => {
      await closeDialog("detailDialog");
      openShareModal(order.stallId || s.id, order);
    });
    document.getElementById("viewOrdersAfterPayBtn")?.addEventListener("click", async () => {
      await closeDialog("detailDialog");
      openOrdersModal();
    });
    slot.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const submitOrderWithMode = async (payMode = "demo") => {
    if (pendingRice.has(s.id)) return;
    const pickedItems = goods
      .map((g) => ({
        itemId: g.id,
        name: g.name,
        price: Number(g.price) || 1,
        qty: qtyByItem.get(g.id) || 0,
      }))
      .filter((it) => it.qty > 0);
    if (!pickedItems.length) {
      showToast("请先选择要下单的风物");
      return;
    }

    const shipEls = [recipientEl, phoneEl, addressEl];
    let firstInvalid = null;
    shipEls.forEach((el) => {
      dirtyShipFields.add(el.id);
      const ok = syncShippingField(el, true);
      if (!ok && !firstInvalid) firstInvalid = el;
    });
    if (firstInvalid) {
      firstInvalid.focus();
      showToast("请先填写收件人、联系电话与收件地址");
      return;
    }

    const recipient = recipientEl.value.trim();
    const phone = phoneEl.value.trim();
    const address = addressEl.value.trim();
    const orderNote = document.getElementById("orderNoteInput")?.value.trim() || "";

    state.shippingInfo = { recipient, phone, address };
    localStorage.setItem(LEGACY_SHIPPING_KEY, JSON.stringify(state.shippingInfo));

    pendingRice.add(s.id);
    if (orderButton) orderButton.disabled = true;
    const realButton = document.getElementById("placeRealOrderBtn");
    if (realButton) realButton.disabled = true;
    try {
      const createdOrder = await checkoutStallOrder(
        s.id,
        pickedItems,
        { recipient, phone, address, orderNote },
        { mode: payMode }
      );
      if (createdOrder && state.selectedStallId === s.id) {
        showOrderSuccessCard(createdOrder);
      }
    } finally {
      pendingRice.delete(s.id);
      if (state.selectedStallId === s.id) {
        updateOrderSummary();
      }
    }
  };

  orderForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await submitOrderWithMode("demo");
  });

  document.getElementById("placeRealOrderBtn")?.addEventListener("click", async () => {
    await submitOrderWithMode("real");
  });

  document.getElementById("likeStallBtn").onclick = async () => {
    await handleHeartLikeToggle(s.id);
  };
  document.getElementById("favStallBtn").onclick = () => {
    const favBtn = document.getElementById("favStallBtn");
    if (state.favorites.has(s.id)) {
      state.favorites.delete(s.id);
      showToast("已取消收藏");
    } else {
      state.favorites.add(s.id);
      showToast("已收藏该摊位");
    }
    const nowFav = state.favorites.has(s.id);
    if (favBtn) {
      favBtn.classList.toggle("active", nowFav);
      favBtn.setAttribute("aria-pressed", String(nowFav));
      favBtn.setAttribute("aria-label", nowFav ? "取消收藏摊位" : "收藏摊位");
      favBtn.title = nowFav ? "已收藏，点击取消" : "收藏摊位";
      favBtn.innerHTML = ico(nowFav ? "star-filled" : "star");
    }
    saveUserLocal();
    renderAll();
  };

  sheet.querySelectorAll(".detail-accept-task").forEach((btn) => {
    btn.addEventListener("click", () => handleAcceptTask(btn.dataset.taskId, true));
  });
  sheet.querySelectorAll(".detail-complete-task").forEach((btn) => {
    btn.addEventListener("click", () => handleCompleteTask(btn.dataset.taskId, true));
  });

  updateOrderSummary();
  openDialog("detailDialog");
  renderAll();
}

let pendingLikeStallId = null;

function syncLikeHeartButton(stallId) {
  const btn = document.getElementById("likeStallBtn");
  if (!btn || state.selectedStallId !== stallId) return;
  const liked = state.likedStalls.has(stallId);
  btn.classList.toggle("liked", liked);
  btn.setAttribute("aria-pressed", String(liked));
  btn.setAttribute("aria-label", liked ? "取消点赞" : "点赞支持");
  btn.title = liked ? "已点赞，点击可取消" : "点赞支持";
  btn.innerHTML = ico(liked ? "heart-filled" : "heart");
}

// 点赞与取消：未点赞时弹出 1 🌾 二维码确认；已点赞时再点可取消
async function handleHeartLikeToggle(stallId) {
  if (state.likedStalls.has(stallId)) {
    await unlikeStall(stallId);
    return;
  }
  await openLikePayModal(stallId);
}

async function openLikePayModal(stallId) {
  const stall = state.stalls.find((s) => s.id === stallId);
  if (!stall) return;
  pendingLikeStallId = stallId;

  const titleEl = document.getElementById("likePayDialogTitle");
  const qrHint = document.getElementById("likeQrHint");
  const demoBtn = document.getElementById("confirmDemoLikeBtn");
  const realLink = document.getElementById("openRealLikeCheckoutLink");
  const qrCanvas = document.getElementById("likeQrCanvas");

  if (titleEl) {
    titleEl.textContent = `为「${stall.name}」支持 1 🌾`;
  }
  if (demoBtn) {
    demoBtn.innerHTML = `<span>使用体验余额 1 🌾 确认点赞（余 ${state.riceBag} 🌾）</span>`;
  }
  if (realLink) {
    realLink.hidden = true;
    realLink.removeAttribute("href");
  }

  // 先立即绘制摊位 1 🌾 支持二维码，若已配 xjdao 真实收款则后台无缝升级为真实 1 🌾 收银台二维码
  const fallbackUrl = `${getPublicOrigin()}/?stall=${encodeURIComponent(stallId)}&support=1`;
  if (qrCanvas) {
    drawQRToCanvas(qrCanvas, fallbackUrl, {
      pixelSize: 210,
      margin: 3,
      darkColor: "#1d2d23",
      lightColor: "#ffffff",
    });
  }
  if (qrHint) {
    qrHint.textContent = "扫码支持 1 🌾 点赞摊主，或点击下方按钮使用体验余额完成测试点赞";
  }

  openDialog("likePayDialog");

  if (stall.walletMode === "vendor_direct" || stall.walletMode === "env_fallback") {
    try {
      const resp = await fetch("/api/payment-create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stallId,
          amount: "1",
          orderSummary: `点赞支持「${stall.name}」(1 🌾)`,
          userName: getActorName(),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data?.checkoutUrl && pendingLikeStallId === stallId) {
        if (qrCanvas) {
          drawQRToCanvas(qrCanvas, data.checkoutUrl, {
            pixelSize: 210,
            margin: 3,
            darkColor: "#1d2d23",
            lightColor: "#ffffff",
          });
        }
        if (qrHint) {
          qrHint.textContent = "微信/浏览器扫码可跳转 xjdao.net 真实付 1 🌾，也可下方用体验余额即时确认";
        }
        if (realLink) {
          realLink.href = data.checkoutUrl;
          realLink.hidden = false;
        }
      }
    } catch {}
  }
}

async function confirmDemoLikePayment() {
  const stallId = pendingLikeStallId;
  if (!stallId) return;
  if (state.riceBag < 1) {
    showToast("体验余额不足 1 🌾，先去接一条互助任务赚点 🌾 吧");
    return;
  }
  state.riceBag = Math.max(0, state.riceBag - 1);
  saveUserLocal();
  updateHeaderWallet(false);
  await closeDialog("likePayDialog");
  await likeStall(stallId);
}

// 线上点赞摊位（消耗 1 🌾 后触发）→ 线下硬件麦克风语音播报「有人给我们点赞啦」
async function likeStall(stallId) {
  const stall = state.stalls.find((s) => s.id === stallId);
  if (!stall) return;
  const res = await postStateAction({
    action: "like_stall",
    stallId,
    userName: getActorName(),
  });
  if (res?.ok) {
    state.likedStalls.add(stallId);
    syncLikeHeartButton(stallId);
    const pos = mapRenderer?.getStallScreenPos(stall);
    if (pos) mapRenderer?.addRipple(pos.x, pos.y, "#c98b2d");
    mapRenderer?.triggerRiceFlight(stallId, { fromTop: true, count: 3, label: "点赞 +1 🌾" });
    renderHardwareVoiceFeedback();
    showToast(`已支持 1 🌾 点亮「${stall.name}」`);
  }
}

async function unlikeStall(stallId) {
  const stall = state.stalls.find((s) => s.id === stallId);
  if (!stall) return;
  const res = await postStateAction({
    action: "unlike_stall",
    stallId,
  });
  if (res?.ok) {
    state.likedStalls.delete(stallId);
    syncLikeHeartButton(stallId);
    showToast(`已取消对「${stall.name}」的点赞`);
  }
}

function saveLocalOrder(order) {
  if (!order) return;
  const list = [order, ...(state.orders || []).filter((o) => o.id !== order.id)].slice(0, 40);
  state.orders = list;
  localStorage.setItem("xiangji_orders", JSON.stringify(list));
  renderAll();
}

// 摊位直接用稻米下单（默认体验稻米即时演示下单，亦支持跳转 xjdao.net 积分收银台真实付款）
async function checkoutStallOrder(stallId, items, shipping = {}, options = {}) {
  const stall = state.stalls.find((s) => s.id === stallId);
  if (!stall) return null;

  const recipient = String(shipping.recipient || "").trim();
  const phone = String(shipping.phone || "").trim();
  const address = String(shipping.address || "").trim();
  const orderNote = String(shipping.orderNote || "").trim();

  const totalRice = items.reduce((sum, it) => sum + it.qty * (Number(it.price) || 1), 0);
  const orderSummary = items
    .map((it) => `${it.name}${it.qty > 1 ? ` ×${it.qty}` : ""}`)
    .join("、")
    .slice(0, 80);

  const useRealCheckout =
    options.mode === "real" &&
    (stall.walletMode === "vendor_direct" || stall.walletMode === "env_fallback");

  if (!useRealCheckout) {
    const data = await postStateAction({
      action: "create_order",
      stallId,
      items: items.map((it) => ({ itemId: it.itemId, qty: it.qty })),
      recipient,
      phone,
      address,
      orderNote,
      userName: getActorName(),
    });
    if (data?.ok) {
      const createdOrder = data.order || {
        id: `ord-local-${Date.now().toString(36)}`,
        stallId,
        stallName: stall.name,
        boothId: stall.boothId || "",
        orderSummary,
        totalRice,
        recipient,
        phone,
        address,
        note: orderNote,
        status: "confirmed",
        createdAt: Date.now(),
      };
      saveLocalOrder(createdOrder);
      const hadRice = state.riceBag >= totalRice;
      if (hadRice) {
        state.riceBag = Math.max(0, state.riceBag - totalRice);
        saveUserLocal();
        updateHeaderWallet(false);
      }
      mapRenderer?.triggerRiceFlight(stallId, {
        fromTop: hadRice,
        label: `下单 ${totalRice} 🌾`,
      });
      showToast(`已下单「${orderSummary}」（${totalRice} 🌾），已存入「我的订单」`);
      return createdOrder;
    }
    return null;
  }

  showToast("正在连接 xjdao.net 创建风物收款订单…");
  try {
    const resp = await fetch("/api/payment-create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stallId,
        amount: String(totalRice),
        recipient,
        phone,
        address,
        orderSummary,
        orderNote,
        userName: getActorName(),
      }),
    });
    const data = await resp.json();
    if (!resp.ok || !data.checkoutUrl) {
      showToast("下单提示：" + (data.message || data.error || "请检查收款密钥配置"));
      return null;
    }
    window.location.href = data.checkoutUrl;
    return null;
  } catch {
    showToast("连接 xjdao.net 超时，请稍后重试");
    return null;
  }
}

function openOrdersModal() {
  renderOrdersModalContent();
  openDialog("ordersDialog");
}

function renderOrdersModalContent() {
  const listEl = document.getElementById("ordersListContainer");
  if (!listEl) return;
  const orders = state.orders || [];
  if (!orders.length) {
    listEl.innerHTML = `<div class="meta" style="padding:18px 0;">暂无订单记录。点击地图任意摊位，挑选风物并填写收货信息即可直接下单。</div>`;
    return;
  }

  listEl.innerHTML = orders
    .map((o) => {
      const dt = o.createdAt
        ? new Date(o.createdAt).toLocaleString("zh-CN", {
            month: "numeric",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })
        : "";
      const statusLabel = o.status === "paid" ? "已付稻米" : "已确认订单";
      return `
        <div class="order-record-row">
          <div class="order-record-top">
            <span class="order-record-title">${escapeHtml(o.stallName || "市集摊位")} · ${escapeHtml(o.orderSummary || "风物选购")}</span>
            <span class="order-record-rice">${Number(o.totalRice) || 1} 🌾</span>
          </div>
          <div class="order-record-ship">
            收件人：${escapeHtml(o.recipient || "-")} · 电话：${escapeHtml(o.phone || "-")} · 地址：${escapeHtml(o.address || "-")}${o.note ? ` · 备注：${escapeHtml(o.note)}` : ""}
          </div>
          <div class="order-record-foot">
            <span class="meta">${escapeHtml(statusLabel)}${dt ? ` · ${escapeHtml(dt)}` : ""}</span>
            <div class="order-record-actions">
              <button type="button" class="text-link-btn order-share-btn" data-order-id="${escapeHtml(o.id)}">分享动态</button>
              ${
                o.stallId
                  ? `<button type="button" class="text-link-btn order-visit-btn" data-stall-id="${escapeHtml(o.stallId)}">回看摊位 →</button>`
                  : ""
              }
            </div>
          </div>
        </div>
      `;
    })
    .join("");

  listEl.querySelectorAll(".order-share-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const targetOrder = orders.find((item) => item.id === btn.dataset.orderId);
      if (!targetOrder) return;
      await closeDialog("ordersDialog");
      openShareModal(targetOrder.stallId || null, targetOrder);
    });
  });

  listEl.querySelectorAll(".order-visit-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const targetId = btn.dataset.stallId;
      await closeDialog("ordersDialog");
      openStallDetail(targetId);
    });
  });
}

function renderMyMerchantSettings() {
  const section = document.getElementById("myMerchantSettingsSection");
  const metaEl = document.getElementById("myMerchantSettingsMeta");
  if (!section) return;
  const m = state.auth?.merchant || null;
  if (!m) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  if (metaEl) {
    metaEl.textContent = `${m.name} · 所属节点：${m.node || m.nodeShort || ""}${m.address ? ` · ${m.address}` : ""}`;
  }
}

function openSettingsModal() {
  state.pendingDeleteShippingProfileId = "";
  renderMyMerchantSettings();
  renderAddressBook();
  openDialog("settingsDialog");
}

function resetAddressEditor() {
  state.editingShippingProfileId = "";
  const form = document.getElementById("addressBookForm");
  if (!form) return;
  form.reset();
  form.hidden = true;
  form.querySelectorAll("[aria-invalid]").forEach((field) => {
    field.setAttribute("aria-invalid", "false");
    field.classList.remove("user-invalid-fallback");
    field.removeAttribute("aria-describedby");
  });
}

function openAddressEditor(profileId = "") {
  if (!profileId && state.shippingProfiles.length >= 20) {
    showToast("当前设备最多保存 20 条收件信息");
    return;
  }
  state.pendingDeleteShippingProfileId = "";
  state.editingShippingProfileId = profileId;
  const profile = profileId ? getShippingProfile(profileId) : null;
  const form = document.getElementById("addressBookForm");
  const title = document.getElementById("addressEditorTitle");
  const recipient = document.getElementById("addressRecipientInput");
  const phone = document.getElementById("addressPhoneInput");
  const address = document.getElementById("addressStreetInput");
  const defaultInput = document.getElementById("addressDefaultInput");
  if (!form || !recipient || !phone || !address || !defaultInput) return;

  form.hidden = false;
  title.textContent = profile ? "编辑收件信息" : "新增收件信息";
  recipient.value = profile?.recipient || "";
  phone.value = profile?.phone || "";
  address.value = profile?.address || "";
  defaultInput.checked = profile
    ? profile.id === state.defaultShippingProfileId
    : state.shippingProfiles.length === 0;
  form.querySelectorAll("[aria-invalid]").forEach((field) => {
    field.setAttribute("aria-invalid", "false");
    field.classList.remove("user-invalid-fallback");
    field.removeAttribute("aria-describedby");
  });
  renderAddressBook();
  requestAnimationFrame(() => recipient.focus());
}

const ADDRESS_FIELD_ERRORS = {
  addressRecipientInput: "addressRecipientError",
  addressPhoneInput: "addressPhoneError",
  addressStreetInput: "addressStreetError",
};

function syncAddressEditorField(field, force = false) {
  if (!field) return false;
  const valid = field.value.trim().length > 0 && field.checkValidity();
  const shouldShowError = !valid && (force || field.getAttribute("aria-invalid") === "true");
  const errorId = ADDRESS_FIELD_ERRORS[field.id];
  field.setAttribute("aria-invalid", shouldShowError ? "true" : "false");
  field.classList.toggle("user-invalid-fallback", shouldShowError);
  if (errorId && shouldShowError) field.setAttribute("aria-describedby", errorId);
  else field.removeAttribute("aria-describedby");
  return valid;
}

function renderAddressBook() {
  const list = document.getElementById("addressBookList");
  if (!list) return;
  updateAddressBookCount();
  const addButton = document.getElementById("addAddressBtn");
  if (addButton) {
    addButton.disabled = state.shippingProfiles.length >= 20;
    addButton.title = addButton.disabled ? "当前设备最多保存 20 条收件信息" : "";
  }

  if (!state.shippingProfiles.length) {
    list.innerHTML = `
      <div class="address-empty-state">
        <strong>还没有保存收件信息</strong>
        <span>新增后，下单时可直接选择并自动填入。</span>
      </div>
    `;
    return;
  }

  list.innerHTML = state.shippingProfiles
    .map((profile) => {
      const isDefault = profile.id === state.defaultShippingProfileId;
      const confirmingDelete = profile.id === state.pendingDeleteShippingProfileId;
      return `
        <article class="address-book-row" data-address-id="${escapeHtml(profile.id)}">
          <div class="address-book-copy">
            <div class="address-book-title">
              <strong>${escapeHtml(profile.recipient)}</strong>
              <span class="tabular">${escapeHtml(profile.phone)}</span>
              ${isDefault ? '<span class="status-tag">默认</span>' : ""}
            </div>
            <p>${escapeHtml(profile.address)}</p>
          </div>
          <div class="address-book-actions">
            ${
              isDefault
                ? ""
                : `<button type="button" class="text-link-btn address-default-btn" data-address-id="${escapeHtml(profile.id)}">设为默认</button>`
            }
            <button type="button" class="text-link-btn address-edit-btn" data-address-id="${escapeHtml(profile.id)}" aria-label="编辑 ${escapeHtml(profile.recipient)} 的收件信息">编辑</button>
            <button type="button" class="text-link-btn danger-link address-delete-btn" data-address-id="${escapeHtml(profile.id)}" aria-label="删除 ${escapeHtml(profile.recipient)} 的收件信息">删除</button>
          </div>
          ${
            confirmingDelete
              ? `<div class="address-delete-confirm" role="group" aria-label="确认删除 ${escapeHtml(profile.recipient)} 的收件信息">
                  <span>删除后不能恢复。</span>
                  <button type="button" class="address-delete-cancel-btn">取消</button>
                  <button type="button" class="danger address-delete-confirm-btn" data-address-id="${escapeHtml(profile.id)}">确认删除</button>
                </div>`
              : ""
          }
        </article>
      `;
    })
    .join("");

  list.querySelectorAll(".address-default-btn").forEach((button) => {
    button.addEventListener("click", () => {
      state.defaultShippingProfileId = button.dataset.addressId;
      persistShippingBook();
      renderAddressBook();
      showToast("已设为默认收件信息");
    });
  });

  list.querySelectorAll(".address-edit-btn").forEach((button) => {
    button.addEventListener("click", () => openAddressEditor(button.dataset.addressId));
  });

  list.querySelectorAll(".address-delete-btn").forEach((button) => {
    button.addEventListener("click", () => {
      state.pendingDeleteShippingProfileId = button.dataset.addressId;
      renderAddressBook();
      list.querySelector(".address-delete-cancel-btn")?.focus();
    });
  });

  list.querySelector(".address-delete-cancel-btn")?.addEventListener("click", () => {
    state.pendingDeleteShippingProfileId = "";
    renderAddressBook();
  });

  list.querySelector(".address-delete-confirm-btn")?.addEventListener("click", (event) => {
    const profileId = event.currentTarget.dataset.addressId;
    state.shippingProfiles = state.shippingProfiles.filter((item) => item.id !== profileId);
    if (state.editingShippingProfileId === profileId) resetAddressEditor();
    state.pendingDeleteShippingProfileId = "";
    persistShippingBook();
    renderAddressBook();
    showToast("收件信息已删除");
  });
}

function handleAddressBookSubmit(event) {
  event.preventDefault();
  const recipient = document.getElementById("addressRecipientInput");
  const phone = document.getElementById("addressPhoneInput");
  const address = document.getElementById("addressStreetInput");
  const defaultInput = document.getElementById("addressDefaultInput");
  const fields = [recipient, phone, address];
  const firstInvalid = fields.find((field) => !syncAddressEditorField(field, true));
  if (firstInvalid) {
    firstInvalid.focus();
    showToast("请补全收件人、手机号和收件地址");
    return;
  }

  const existing = getShippingProfile(state.editingShippingProfileId);
  if (!existing && state.shippingProfiles.length >= 20) {
    showToast("当前设备最多保存 20 条收件信息");
    return;
  }
  const now = Date.now();
  const profile = normalizeShippingAddress({
    id: existing?.id || createShippingAddressId(),
    recipient: recipient.value,
    phone: phone.value,
    address: address.value,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  });
  if (!profile) return;

  if (existing) {
    state.shippingProfiles = state.shippingProfiles.map((item) =>
      item.id === existing.id ? profile : item
    );
  } else {
    state.shippingProfiles = [...state.shippingProfiles, profile];
  }
  if (defaultInput.checked || !state.defaultShippingProfileId) {
    state.defaultShippingProfileId = profile.id;
  }

  persistShippingBook();
  resetAddressEditor();
  renderAddressBook();
  showToast(existing ? "收件信息已更新" : "收件信息已保存");
}

function openFavoritesModal() {
  renderFavoritesModalContent();
  openDialog("favoritesDialog");
}

function renderFavoritesModalContent() {
  const favStalls = state.stalls.filter((s) => state.favorites.has(s.id));
  const toolbar = document.getElementById("favoritesToolbar");
  const countEl = document.getElementById("favoritesModalCount");
  const filterBtn = document.getElementById("toggleFavMapFilterBtn");
  const listEl = document.getElementById("favoritesListContainer");

  if (countEl) countEl.textContent = String(favStalls.length);
  if (toolbar) toolbar.hidden = favStalls.length === 0;
  if (filterBtn) {
    filterBtn.textContent = state.onlyFavs ? "在地图显示全部摊位" : "只在地图显示收藏";
  }

  if (!favStalls.length) {
    listEl.innerHTML = `<div class="meta" style="padding:18px 0;">还没有收藏的摊位，在地图点击任意摊位，再点右上角星标即可收存。</div>`;
    return;
  }

  listEl.innerHTML = favStalls
    .map(
      (s) => `
      <div class="list-row">
        <div style="flex:1;min-width:0;">
          <div style="font-size:14px;font-weight:600;color:var(--ink);">${escapeHtml(s.name)}</div>
          <div class="meta">${escapeHtml(s.nodeShort || s.node || "")}${s.address ? ` · ${escapeHtml(s.address)}` : ""}</div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
          <button type="button" class="gold fav-visit-btn" data-stall-id="${escapeHtml(s.id)}">进摊选购</button>
          <button type="button" class="fav-remove-btn" data-stall-id="${escapeHtml(s.id)}" title="取消收藏" aria-label="取消收藏 ${escapeHtml(s.name)}">${ico("close", "ico-xs")}</button>
        </div>
      </div>
    `
    )
    .join("");

  listEl.querySelectorAll(".fav-visit-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const targetId = btn.dataset.stallId;
      await closeDialog("favoritesDialog");
      openStallDetail(targetId);
    });
  });

  listEl.querySelectorAll(".fav-remove-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.favorites.delete(btn.dataset.stallId);
      saveUserLocal();
      renderFavoritesModalContent();
      renderAll();
    });
  });
}

// 互助任务大厅渲染与一键接受任务涨稻米
function openTaskModal() {
  renderTaskModalContent();
  openDialog("taskDialog");
}

function renderTaskModalContent() {
  const myMerchant = state.auth?.merchant || null;
  const hintEl = document.getElementById("taskToolbarHint");
  const joinBtn = document.getElementById("taskJoinMerchantBtn");
  const toggleBtn = document.getElementById("toggleNewTaskFormBtn");
  const formBox = document.getElementById("newTaskFormBox");
  const lockedNameEl = document.getElementById("taskLockedMerchantName");

  if (myMerchant) {
    if (hintEl) {
      hintEl.textContent = `已认证商户身份，发布的任务将自动以「${myMerchant.name}」名义全网广播`;
    }
    if (toggleBtn) toggleBtn.hidden = false;
    if (joinBtn) joinBtn.hidden = true;
    if (lockedNameEl) {
      lockedNameEl.textContent = `${myMerchant.name}（${myMerchant.nodeShort || myMerchant.node || "乡建节点"}）`;
    }
  } else {
    if (hintEl) {
      hintEl.textContent = "仅已入驻商户可发布互助任务；社区成员可随时接单赚 🌾";
    }
    if (toggleBtn) toggleBtn.hidden = true;
    if (formBox) formBox.hidden = true;
    if (joinBtn) joinBtn.hidden = false;
  }

  const container = document.getElementById("taskListContainer");
  if (!state.tasks.length) {
    container.innerHTML = `<div class="meta" style="padding:14px 0;">暂无互助任务，请等待入驻商户发布。</div>`;
    return;
  }

  const modeFilter = state.taskModeFilter || "all";
  document.querySelectorAll("#taskModeFilterBar .task-filter-btn").forEach((btn) => {
    const active = btn.dataset.taskMode === modeFilter;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });

  const visibleTasks =
    modeFilter === "all"
      ? state.tasks
      : state.tasks.filter((t) => (t.mode || "online") === modeFilter);

  if (!visibleTasks.length) {
    container.innerHTML = `<div class="meta" style="padding:14px 0;">当前筛选下暂无互助任务，可切换「全部任务」查看。</div>`;
    return;
  }

  const inProgressTasks = visibleTasks.filter((t) => t.status === "in_progress");
  const openTasks = visibleTasks.filter((t) => t.status === "open");
  const doneTasks = visibleTasks.filter((t) => t.status !== "open" && t.status !== "in_progress");
  const myMerchantId = myMerchant?.id || "";

  const renderTaskRow = (t) => {
    const isOpen = t.status === "open";
    const isInProgress = t.status === "in_progress";
    const isDone = !isOpen && !isInProgress;
    const isOnline = (t.mode || "online") === "online";
    const canConfirm = isInProgress && myMerchantId && myMerchantId === t.stallId;
    const iconName = resolveStallIconName(t.stallId || "");
    return `
      <div class="list-row ${isDone ? "done" : isInProgress ? "in-progress" : ""}">
        <div style="flex:1;min-width:0;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span class="task-mode-badge ${isOnline ? "online" : "offline"}">${isOnline ? "线上远程" : "线下在地"}</span>
            <span class="task-tag">${escapeHtml(t.tag || "共创互助")}</span>
            ${isInProgress ? `<span class="status-tag in-progress">进行中</span>` : ""}
            <button type="button" class="task-merchant-link" data-visit-stall="${escapeHtml(t.stallId || "")}" title="点击查看商户地址与联系方式">
              ${ico(iconName, "ico-xs")}
              <span>${escapeHtml(t.stallName)}</span>
            </button>
          </div>
          <div class="task-title">${escapeHtml(t.title)}</div>
          <div class="task-perk">
            ${
              isInProgress
                ? `接单人：${escapeHtml(t.acceptedBy || "社区伙伴")} · 待「${escapeHtml(t.stallName)}」确认完成后结算 +${t.reward} 🌾`
                : `回馈：${escapeHtml(t.perk || "商户诚挚致谢")}`
            }
          </div>
        </div>
        <div class="task-row-actions">
          ${
            isOpen
              ? `<button type="button" class="gold accept-task-btn tabular" data-task-id="${escapeHtml(t.id)}">
                  接受任务 · +${t.reward} 🌾
                </button>`
              : isInProgress
              ? `${
                  canConfirm
                    ? `<button type="button" class="primary complete-task-btn tabular" data-task-id="${escapeHtml(t.id)}">
                        确认完成 · 结 ${t.reward} 🌾
                      </button>`
                    : `<span class="status-tag in-progress tabular">待商户确认</span>`
                }
                <button type="button" class="text-link-btn visit-task-stall-btn" data-visit-stall="${escapeHtml(t.stallId || "")}">
                  前往商户联系 →
                </button>`
              : `<span class="status-tag tabular">${ico("check", "ico-xs")}<span>已完成 · +${t.reward} 🌾</span></span>`
          }
        </div>
      </div>
    `;
  };

  let html = "";
  if (inProgressTasks.length) {
    html += `<div class="task-group-heading">进行中的任务（${inProgressTasks.length}）· 需所属商户确认完成</div>`;
    html += inProgressTasks.map(renderTaskRow).join("");
  }
  if (openTasks.length) {
    html += `<div class="task-group-heading">待揭榜任务（${openTasks.length}）</div>`;
    html += openTasks.map(renderTaskRow).join("");
  }
  if (doneTasks.length) {
    html += `<div class="task-group-heading">已完成记录（${doneTasks.length}）</div>`;
    html += doneTasks.map(renderTaskRow).join("");
  }

  container.innerHTML = html;

  container.querySelectorAll(".accept-task-btn").forEach((btn) => {
    btn.addEventListener("click", () => handleAcceptTask(btn.dataset.taskId, false));
  });
  container.querySelectorAll(".complete-task-btn").forEach((btn) => {
    btn.addEventListener("click", () => handleCompleteTask(btn.dataset.taskId, false));
  });
  container.querySelectorAll("[data-visit-stall]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const targetId = btn.dataset.visitStall;
      if (!targetId) return;
      await closeDialog("taskDialog");
      const found = state.stalls.find((s) => s.id === targetId);
      if (found) {
        mapRenderer?.focusMerchant(found, { openDetail: true });
      } else {
        openStallDetail(targetId);
      }
    });
  });
}

async function handleAcceptTask(taskId, fromDetail = false) {
  const res = await postStateAction({
    action: "accept_task",
    taskId,
    userName: getActorName(),
  });
  if (!res?.ok) return;
  if (res.alreadyAccepted) {
    showToast("该互助任务已被接取");
    renderTaskModalContent();
    return;
  }

  const reward = Number(res.reward) || 3;

  if (fromDetail) {
    openStallDetail(res.task.stallId);
  } else {
    renderTaskModalContent();
  }

  showToast(`已接取「${res.task.stallName}」任务，已进入「进行中」，待商户确认完成后发放 ${reward} 🌾`);
}

async function handleCompleteTask(taskId, fromDetail = false) {
  const res = await postStateAction({
    action: "complete_task",
    taskId,
  });
  if (!res?.ok) return;

  const reward = Number(res.reward) || 3;
  state.riceBag += reward;
  saveUserLocal();
  updateHeaderWallet(true);

  if (fromDetail) {
    openStallDetail(res.task.stallId);
  } else {
    renderTaskModalContent();
  }

  mapRenderer?.triggerRiceFlight(res.task.stallId, {
    reverse: true,
    count: Math.min(6, reward + 1),
    label: `任务完成 +${reward} 🌾`,
  });
  showToast(`已确认任务完成，已为接单伙伴结算 +${reward} 🌾`);
}

async function handleCreateTask() {
  const myMerchant = state.auth?.merchant || null;
  if (!myMerchant) {
    showToast("仅已入驻商户可发布互助任务，请先完成商户入驻");
    return;
  }

  const reward = Number(document.getElementById("taskRewardInput").value) || 5;
  const mode = document.getElementById("taskModeSelect")?.value === "offline" ? "offline" : "online";
  const title = document.getElementById("taskTitleInput").value.trim();
  const perk = document.getElementById("taskPerkInput").value.trim();

  if (!title) {
    showToast("请填写需要大家协助的任务内容");
    return;
  }

  const res = await postStateAction({
    action: "create_task",
    mode,
    reward,
    title,
    perk,
  });

  if (res?.needsLogin || res?.needsMerchant) {
    renderTaskModalContent();
    return;
  }

  if (res?.ok) {
    document.getElementById("taskTitleInput").value = "";
    document.getElementById("taskPerkInput").value = "";
    document.getElementById("newTaskFormBox").hidden = true;
    await closeDialog("taskDialog");
    if (res.broadcast) {
      enqueueTaskBroadcast(res.broadcast);
    }
    const ownedStall = state.stalls.find((s) => s.id === myMerchant.id);
    if (ownedStall && mapRenderer) {
      const pos = mapRenderer.getStallScreenPos(ownedStall);
      mapRenderer.addRipple(pos.x, pos.y, "#c98b2d");
    }
    showToast(`「${myMerchant.name}」的互助任务已发布并广播给全网伙伴`);
  }
}

// 独立扫码入驻立牌（始终使用公网 Vercel HTTPS 地址，确保手机扫码可直接打开）
function openQrStandeeModal() {
  const pubOrigin = getPublicOrigin();
  const onboardUrl = `${pubOrigin}/?mode=onboard`;

  const hintEl = document.getElementById("qrBoothHint");
  if (hintEl) {
    hintEl.textContent = "手机扫码填写商户信息并定位，提交后即刻上架全国乡建活地图";
  }

  document.getElementById("onboardDirectUrl").textContent = onboardUrl;
  const canvas = document.getElementById("onboardQrCanvas");
  drawQRToCanvas(canvas, onboardUrl, {
    pixelSize: 240,
    margin: 3,
    darkColor: "#1d2d23",
    lightColor: "#ffffff",
  });
  openDialog("qrStandeeDialog");
}

function downloadStandeeImage() {
  const pubOrigin = getPublicOrigin();
  const onboardUrl = `${pubOrigin}/?mode=onboard`;
  const out = document.createElement("canvas");
  out.width = 720;
  out.height = 960;
  const ctx = out.getContext("2d");

  ctx.fillStyle = "#f5f2ea";
  ctx.fillRect(0, 0, 720, 960);
  ctx.strokeStyle = "#355441";
  ctx.lineWidth = 5;
  ctx.strokeRect(28, 28, 664, 904);
  ctx.strokeStyle = "#c98f36";
  ctx.lineWidth = 1.8;
  ctx.strokeRect(40, 40, 640, 880);

  ctx.fillStyle = "#263f30";
  ctx.font = 'bold 42px "Noto Serif SC", "Songti SC", serif';
  ctx.textAlign = "center";
  ctx.fillText("乡集 · 商户极速入驻", 360, 128);

  ctx.fillStyle = "#495b4e";
  ctx.font = "22px sans-serif";
  ctx.fillText("全国 30 乡建节点活地图 · 扫码入驻并精准定位落点", 360, 176);

  const qrTemp = document.createElement("canvas");
  drawQRToCanvas(qrTemp, onboardUrl, {
    pixelSize: 440,
    margin: 3,
    darkColor: "#1d2d23",
    lightColor: "#ffffff",
  });
  ctx.drawImage(qrTemp, 140, 230, 440, 440);

  ctx.fillStyle = "#263f30";
  ctx.font = "bold 24px sans-serif";
  ctx.fillText("微信 / 手机相机扫码直达入驻表单", 360, 738);

  ctx.fillStyle = "#633f0b";
  ctx.font = "19px sans-serif";
  ctx.fillText("支持绑定个人 xjdao.net 收款密钥 · 稻米 100% 直达商户钱包", 360, 782);

  ctx.fillStyle = "#495b4e";
  ctx.font = "15px monospace";
  ctx.fillText(onboardUrl, 360, 845);

  if (daoLogoImg.complete && daoLogoImg.naturalWidth > 0) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(daoLogoImg, 64, 66, 54, 54);
    ctx.restore();
  }

  const a = document.createElement("a");
  a.download = "乡集-商户扫码入驻立牌.png";
  a.href = out.toDataURL("image/png");
  a.click();
}

// 摊主入驻：动态多件在售风物清单（最多 8 件）
let onboardGoodsDraft = [{ name: "", spec: "", price: 5 }];

function renderOnboardGoodsList() {
  const box = document.getElementById("onboardGoodsList");
  if (!box) return;
  box.innerHTML = onboardGoodsDraft
    .map(
      (item, idx) => `
      <div class="onboard-good-row" data-good-idx="${idx}">
        <input
          type="text"
          data-good-field="name"
          data-good-idx="${idx}"
          value="${escapeHtml(item.name)}"
          maxlength="28"
          placeholder="${idx === 0 ? "例如：喜洲古法红糖块" : "再添一件风物名称"}"
          aria-label="在售风物 ${idx + 1} 名称"
        />
        <input
          type="text"
          data-good-field="spec"
          data-good-idx="${idx}"
          value="${escapeHtml(item.spec)}"
          maxlength="24"
          placeholder="规格（如 300g/罐）"
          aria-label="在售风物 ${idx + 1} 规格"
        />
        <input
          type="number"
          data-good-field="price"
          data-good-idx="${idx}"
          value="${Number(item.price) || 5}"
          min="1"
          max="200"
          placeholder="单价 🌾"
          title="单价（🌾）"
          aria-label="在售风物 ${idx + 1} 单价（🌾）"
        />
        ${
          onboardGoodsDraft.length > 1
            ? `<button type="button" class="onboard-good-remove" data-remove-good="${idx}" aria-label="移除该风物">移除</button>`
            : `<span style="width:36px;"></span>`
        }
      </div>
    `
    )
    .join("");

  box.querySelectorAll("input[data-good-field]").forEach((inp) => {
    inp.addEventListener("input", () => {
      const idx = Number(inp.dataset.goodIdx);
      const field = inp.dataset.goodField;
      if (!onboardGoodsDraft[idx]) return;
      onboardGoodsDraft[idx][field] =
        field === "price" ? Number(inp.value) || 1 : inp.value;
    });
  });

  box.querySelectorAll("[data-remove-good]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.removeGood);
      if (onboardGoodsDraft.length <= 1) return;
      onboardGoodsDraft.splice(idx, 1);
      renderOnboardGoodsList();
    });
  });

  const addBtn = document.getElementById("addOnboardGoodBtn");
  if (addBtn) addBtn.disabled = onboardGoodsDraft.length >= 8;
}

function populateOnboardNodes(preferredNodeId = "") {
  const select = document.getElementById("fNodeId");
  if (!select) return;
  const list = state.nodes || [];
  select.replaceChildren();
  for (const n of list) {
    select.add(new Option(`${n.province} · ${n.name}`, n.id));
  }
  if (preferredNodeId && list.some((n) => n.id === preferredNodeId)) {
    select.value = preferredNodeId;
  } else if (list.length) {
    select.value = list[0].id;
  }
}

function setSelectedGeo(geo) {
  state.selectedGeo = geo || null;
  const hint = document.getElementById("selectedGeoHint");
  if (!hint) return;
  if (geo && Number.isFinite(Number(geo.lat)) && Number.isFinite(Number(geo.lng))) {
    hint.innerHTML = `<span style="color:var(--moss-dark);font-weight:600;">已精准定位：${escapeHtml(geo.name || geo.address)}（${Number(geo.lat).toFixed(4)}°N, ${Number(geo.lng).toFixed(4)}°E）</span>`;
  } else {
    hint.textContent = "输入全国任意地点后点「搜索定位」或从联想列表中选择，即自动获取地图坐标。";
  }
}

let geoSearchTimer = null;
let geoSearchSeq = 0;

async function searchOnboardGeo(query, { silent = false } = {}) {
  const q = String(query || "").trim();
  const box = document.getElementById("geoSearchResults");
  if (!box) return [];
  if (q.length < 2) {
    box.hidden = true;
    box.innerHTML = "";
    return [];
  }

  const seq = ++geoSearchSeq;
  if (!silent) {
    box.hidden = false;
    box.innerHTML = `<div class="geo-result-empty">正在检索全国地点坐标…</div>`;
  }

  try {
    const resp = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`, { cache: "no-store" });
    const data = await resp.json().catch(() => ({}));
    if (seq !== geoSearchSeq) return [];
    const results = Array.isArray(data?.results) ? data.results : [];
    if (!results.length) {
      box.hidden = false;
      box.innerHTML = `<div class="geo-result-empty">未找到匹配地点，请补充省市或地标关键词再试</div>`;
      return [];
    }

    box.hidden = false;
    box.innerHTML = results
      .map(
        (item, idx) => `
        <button type="button" class="geo-result-item" data-geo-idx="${idx}">
          <strong>${escapeHtml(item.name)}</strong>
          <span>${escapeHtml(item.address || `${item.region || ""}${item.city || ""}`)} · ${Number(item.lat).toFixed(4)}°N, ${Number(item.lng).toFixed(4)}°E</span>
        </button>
      `
      )
      .join("");

    box.querySelectorAll(".geo-result-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const picked = results[Number(btn.dataset.geoIdx)];
        if (!picked) return;
        const locInput = document.getElementById("fLocation");
        if (locInput) locInput.value = picked.name || picked.address || q;
        setSelectedGeo(picked);
        box.hidden = true;
      });
    });

    return results;
  } catch {
    if (seq === geoSearchSeq && !silent) {
      box.hidden = false;
      box.innerHTML = `<div class="geo-result-empty">地址检索暂时超时，请重试</div>`;
    }
    return [];
  }
}

// 商户入驻表单 + 30 官方节点归属 + 全国地址检索 + 宣纸风物海报
function openOnboardModal(standaloneScanMode = false) {
  const subHintEl = document.getElementById("onboardSubHint");
  if (subHintEl) subHintEl.textContent = "加入全国乡建DAO官方节点";

  const isLoggedIn = Boolean(state.auth?.loggedIn || state.auth?.semiLoggedIn);
  const loginGate = document.getElementById("onboardLoginGate");
  if (loginGate) loginGate.hidden = isLoggedIn;

  const existingMerchant = state.auth?.merchant
    ? state.stalls.find((s) => s.id === state.auth.merchant.id) || null
    : null;

  populateOnboardNodes(existingMerchant?.nodeId || "");

  const geoBox = document.getElementById("geoSearchResults");
  if (geoBox) {
    geoBox.hidden = true;
    geoBox.innerHTML = "";
  }

  const submitBtnText = document.querySelector("#submitStallBtn span");
  if (existingMerchant) {
    document.getElementById("fName").value = existingMerchant.name || "";
    document.getElementById("fOwner").value = existingMerchant.ownerName || "";
    const phoneInp = document.getElementById("fContactPhone");
    if (phoneInp) phoneInp.value = existingMerchant.contactPhone || "";
    document.getElementById("fCat").value = existingMerchant.category || "生态农产";
    document.getElementById("fLocation").value = existingMerchant.address || "";
    document.getElementById("fStory").value = existingMerchant.story || "";
    setSelectedGeo(
      Number.isFinite(Number(existingMerchant.lat))
        ? {
            name: existingMerchant.address || existingMerchant.name,
            address: existingMerchant.address || "",
            lat: Number(existingMerchant.lat),
            lng: Number(existingMerchant.lng),
          }
        : null
    );
    onboardGoodsDraft =
      Array.isArray(existingMerchant.goods) && existingMerchant.goods.length
        ? existingMerchant.goods.map((g) => ({
            name: g.name || "",
            spec: g.spec || "",
            price: Number(g.price) || 5,
          }))
        : [{ name: "", spec: "", price: 5 }];
    if (submitBtnText) submitBtnText.textContent = "保存修改";
  } else {
    setSelectedGeo(state.selectedGeo);
    if (!onboardGoodsDraft.length) {
      onboardGoodsDraft = [{ name: "", spec: "", price: 5 }];
    }
    if (submitBtnText) submitBtnText.textContent = "一键上架";
  }

  renderOnboardGoodsList();

  const dlg = document.getElementById("onboardDialog");
  if (standaloneScanMode) {
    document.body.classList.add("scan-onboard-mode");
    dlg?.setAttribute("closedby", "closerequest");
  } else {
    dlg?.setAttribute("closedby", "any");
  }
  openDialog("onboardDialog");
}

async function exitOnboardModal() {
  const wasScanMode = document.body.classList.contains("scan-onboard-mode");
  const newlyOnboarded = state.lastOnboardedStall;
  state.lastOnboardedStall = null;
  await closeDialog("onboardDialog");

  if (!wasScanMode) {
    if (newlyOnboarded) {
      mapRenderer?.focusMerchant(newlyOnboarded, { openDetail: false });
    }
    return;
  }

  const revealMap = () => {
    document.body.classList.remove("scan-onboard-mode");
    window.history.replaceState({}, "", "/");
    mapRenderer?.resize();
    renderAll();
    if (newlyOnboarded) {
      mapRenderer?.focusMerchant(newlyOnboarded, { openDetail: false });
    }
  };

  if (!document.startViewTransition) {
    revealMap();
    document.getElementById("appTitle")?.focus();
    return;
  }

  const transition = document.startViewTransition(() => {
    revealMap();
  });
  transition.finished.finally(() => {
    document.getElementById("appTitle")?.focus();
  });
}

async function handleSubmitStall() {
  const isLoggedIn = Boolean(state.auth?.loggedIn || state.auth?.semiLoggedIn);
  if (!isLoggedIn) {
    showToast("请先登录乡建DAO或 Semi 账号，再完成商户入驻");
    document.getElementById("onboardLoginGate")?.scrollIntoView({ behavior: "smooth" });
    return;
  }

  const name = document.getElementById("fName").value.trim();
  const ownerName = document.getElementById("fOwner").value.trim() || getActorName();
  const contactPhone = document.getElementById("fContactPhone")?.value.trim() || "";
  const nodeId = document.getElementById("fNodeId")?.value || "";
  const matchedNode = state.nodes.find((n) => n.id === nodeId);
  const location = document.getElementById("fLocation")?.value.trim() || "";
  const category = document.getElementById("fCat").value;
  const goods = onboardGoodsDraft
    .map((g) => ({
      name: String(g.name || "").trim(),
      spec: String(g.spec || "").trim() || "产地直供 1 份",
      price: Math.max(1, Math.min(200, Math.round(Number(g.price) || 5))),
    }))
    .filter((g) => g.name);
  const story = document.getElementById("fStory").value.trim();
  const paymentKey = document.getElementById("fPaymentKey").value.trim();
  const firstTaskTitle = document.getElementById("fFirstTask").value.trim();

  if (!name || !story) {
    showToast("请至少填写「商户名称」与「主打风物故事」");
    return;
  }

  // 若用户输入了地址但未主动点候选列表，提交前自动帮忙检索首个精确坐标
  if (location && (!state.selectedGeo || !Number.isFinite(Number(state.selectedGeo.lat)))) {
    const autoList = await searchOnboardGeo(location, { silent: true });
    if (autoList.length) {
      setSelectedGeo(autoList[0]);
      const geoBox = document.getElementById("geoSearchResults");
      if (geoBox) geoBox.hidden = true;
    }
  }

  const res = await postStateAction({
    action: "onboard_stall",
    name,
    ownerName,
    contactPhone,
    nodeId: matchedNode?.id || nodeId,
    node: matchedNode?.name || "",
    address: location || state.selectedGeo?.name || matchedNode?.city || "",
    lat: state.selectedGeo?.lat,
    lng: state.selectedGeo?.lng,
    category,
    goods,
    story,
    photoDataUrl: pendingPhotoDataUrl,
    paymentKey,
    firstTaskTitle,
  });

  if (res?.needsLogin) {
    const loginGate = document.getElementById("onboardLoginGate");
    if (loginGate) loginGate.hidden = false;
    return;
  }

  if (!res?.ok || !res.stall) return;

  if (res.merchant) {
    state.auth.merchant = res.merchant;
    renderAuthHeader();
    renderAll();
  }
  state.lastOnboardedStall = res.stall;

  resetPhotoUpload();
  drawStallPoster(res.stall);
  showToast(`「${res.stall.name}」已入驻全国活地图，你现在已点亮商户身份并可发布互助任务`);
  document.getElementById("posterBox").scrollIntoView({ behavior: "smooth" });

  if (res.broadcast) {
    setTimeout(() => enqueueTaskBroadcast(res.broadcast), 400);
  }
}

function wrapCanvasLines(ctx, text, maxWidth) {
  const lines = [];
  let line = "";
  for (const ch of String(text)) {
    if (ch === "\n") {
      lines.push(line);
      line = "";
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawStallPoster(stall) {
  const box = document.getElementById("posterBox");
  const canvas = document.getElementById("posterCanvas");
  const ctx = canvas.getContext("2d");
  box.hidden = false;

  const W = 720;
  const H = 1000;
  canvas.width = W;
  canvas.height = H;

  // 宣纸温润底色
  ctx.fillStyle = "#f6f3ea";
  ctx.fillRect(0, 0, W, H);

  // 宋锦双线边框
  ctx.strokeStyle = "#355441";
  ctx.lineWidth = 5;
  ctx.strokeRect(28, 28, W - 56, H - 56);
  ctx.strokeStyle = "#c98f36";
  ctx.lineWidth = 1.8;
  ctx.strokeRect(40, 40, W - 80, H - 80);

  // 顶部刊头、《乡集》主品牌 Logo 与篆刻红章
  if (daoLogoImg.complete && daoLogoImg.naturalWidth > 0) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(daoLogoImg, 68, 66, 44, 44);
    ctx.restore();
  }
  ctx.fillStyle = "#263f30";
  ctx.font = 'bold 22px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText("乡集 · 全国乡建节点商户风物档案", daoLogoImg.complete && daoLogoImg.naturalWidth > 0 ? 122 : 68, 96);

  // 右上角红泥篆刻章
  ctx.fillStyle = "#ab3f30";
  ctx.fillRect(W - 142, 66, 74, 74);
  ctx.strokeStyle = "#fff6f0";
  ctx.lineWidth = 2;
  ctx.strokeRect(W - 136, 72, 62, 62);
  ctx.fillStyle = "#fff8f2";
  ctx.font = 'bold 20px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText("乡建", W - 125, 100);
  ctx.fillText("共创", W - 125, 124);

  // 所属节点铭牌
  ctx.fillStyle = "#e4ece5";
  ctx.fillRect(68, 126, 460, 42);
  ctx.fillStyle = "#263f30";
  ctx.font = "600 18px sans-serif";
  ctx.fillText(`${stall.nodeShort || stall.node}`, 84, 154);

  // 商户主标题
  ctx.fillStyle = "#1d2d23";
  ctx.font = 'bold 46px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(stall.name, 68, 246);

  // 金色分隔线与主理人信息
  ctx.fillStyle = "#c98f36";
  ctx.fillRect(68, 274, 150, 4);
  ctx.fillStyle = "#495b4e";
  ctx.font = "18px sans-serif";
  ctx.fillText(
    `坐标：${(stall.address || stall.node || "").slice(0, 22)}  |  主理人：${stall.ownerName || "乡建伙伴"}  |  ${stall.category}`,
    68,
    314
  );

  // 风物故事自动优雅折行
  ctx.fillStyle = "#24382c";
  ctx.font = '26px "Noto Serif SC", "Songti SC", serif';
  const lines = wrapCanvasLines(ctx, stall.story, W - 136);
  let ty = 382;
  lines.slice(0, 7).forEach((ln) => {
    ctx.fillText(ln, 68, ty);
    ty += 44;
  });

  // 底部扫码直达区
  ctx.fillStyle = "#263f30";
  ctx.fillRect(68, 720, W - 136, 206);

  const stallUrl = `${getPublicOrigin()}/?stall=${encodeURIComponent(stall.id)}`;
  const qrCanvas = document.createElement("canvas");
  drawQRToCanvas(qrCanvas, stallUrl, {
    pixelSize: 152,
    margin: 2,
    darkColor: "#1d2d23",
    lightColor: "#ffffff",
  });
  ctx.drawImage(qrCanvas, W - 240, 747, 152, 152);

  ctx.fillStyle = "#fdfaf2";
  ctx.font = 'bold 25px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText("扫码进入乡集，支持本摊", 94, 778);
  ctx.fillStyle = "#f2d399";
  ctx.font = "18px sans-serif";
  ctx.fillText("扫码领 1 🌾 · 接任务 · 结识摊主", 94, 822);
  ctx.fillStyle = "rgba(255,255,255,0.84)";
  ctx.font = "16px sans-serif";
  ctx.fillText("参与去中心化长期互助", 94, 864);
}

async function openLoginFromShareDialog() {
  const text = document.getElementById("shareTextInput")?.value || "";
  try {
    sessionStorage.setItem(
      "xiangji_pending_share",
      JSON.stringify({
        text,
        stallId: state.sharingStallId || null,
        idempotencyKey: state.pendingShareKey || "",
      })
    );
  } catch {}
  await closeDialog("shareDialog");
  renderAuthHeader();
  openDialog("loginDialog");
}

function syncShareActionButtons() {
  const publishBtn = document.getElementById("confirmShareBtn");
  const reloginBtn = document.getElementById("shareReloginBtn");
  const reloginTxt = document.getElementById("shareReloginBtnText");
  if (!publishBtn || !reloginBtn) return;

  const loggedIn = Boolean(state.auth?.loggedIn && state.auth.user);
  const canPost = Boolean(loggedIn && state.auth.user?.canPost);
  const tokenExpired = Boolean(loggedIn && state.auth.user?.tokenExpired);

  if (canPost) {
    publishBtn.hidden = false;
    reloginBtn.hidden = true;
    return;
  }

  publishBtn.hidden = true;
  reloginBtn.hidden = false;
  if (reloginTxt) {
    if (tokenExpired) {
      reloginTxt.textContent = "令牌已过期，点击重新登录";
    } else if (loggedIn) {
      reloginTxt.textContent = "缺少发帖权限，点击重新登录";
    } else {
      reloginTxt.textContent = "点击登录后发布到乡建DAO广场";
    }
  }
}

// 纯文字「分享到乡建DAO社区动态」弹窗（支持传入订单对象自动生成购入动态文案）
function openShareModal(stallId = null, order = null, presetText = "") {
  const targetStallId = stallId || order?.stallId || null;
  state.sharingStallId = targetStallId;
  state.pendingShareKey = "";
  state.pendingShareText = "";
  const publishedBox = document.getElementById("sharePublishedBox");
  if (publishedBox) {
    publishedBox.hidden = true;
    publishedBox.innerHTML = "";
  }
  renderAuthHeader();

  const stall = targetStallId ? state.stalls.find((s) => s.id === targetStallId) : null;
  const input = document.getElementById("shareTextInput");
  const linkedBox = document.getElementById("shareLinkedStallBox");

  if (presetText) {
    input.value = presetText;
    if (stall) {
      linkedBox.hidden = false;
      linkedBox.innerHTML = `
        <div style="display:flex;justify-content:space-between;gap:8px;font-weight:600;color:var(--moss-dark);margin-bottom:2px;">
          <span>关联摊位：${escapeHtml(stall.boothId || "")} ${escapeHtml(stall.name)}</span>
          <span>${escapeHtml(stall.node)}</span>
        </div>
        <div class="meta">${escapeHtml(getPublicOrigin())}/?stall=${escapeHtml(stall.id)}</div>
      `;
    } else {
      linkedBox.hidden = true;
    }
  } else if (order) {
    const shopName = order.stallName || stall?.name || "乡集商户";
    const itemsText = order.orderSummary || "一份乡土风物";
    const riceCost = Number(order.totalRice) || 1;
    input.value = `刚在《乡集》的「${shopName}」用 ${riceCost} 🌾 买了${itemsText}！乡建好物很有温度，推荐大家来逛逛～ #乡建DAO #乡集`;
    if (stall) {
      linkedBox.hidden = false;
      linkedBox.innerHTML = `
        <div style="display:flex;justify-content:space-between;gap:8px;font-weight:600;color:var(--moss-dark);margin-bottom:2px;">
          <span>关联订单商户：${escapeHtml(stall.name)}</span>
          <span>${escapeHtml(stall.nodeShort || stall.node)}</span>
        </div>
        <div class="meta">${escapeHtml(getPublicOrigin())}/?stall=${escapeHtml(stall.id)}</div>
      `;
    } else {
      linkedBox.hidden = true;
    }
  } else if (stall) {
    input.value = `在《乡集》全国活地图发现了来自「${stall.nodeShort || stall.node}」的【${stall.name}】！${stall.story.slice(0, 68)} 欢迎大家用 🌾 支持、为商户增加热度～ #乡建DAO #乡集`;
    linkedBox.hidden = false;
    linkedBox.innerHTML = `
      <div style="display:flex;justify-content:space-between;gap:8px;font-weight:600;color:var(--moss-dark);margin-bottom:2px;">
        <span>关联商户：${escapeHtml(stall.name)}</span>
        <span>${escapeHtml(stall.nodeShort || stall.node)}</span>
      </div>
      <div class="meta">${escapeHtml(getPublicOrigin())}/?stall=${escapeHtml(stall.id)}</div>
    `;
  } else {
    input.value = `正在逛《乡集》全国 30 节点活地图！各地乡建合作社与在地商户热力相连，做互助任务领 🌾、支持有温度的乡土风物 #乡建DAO #乡集`;
    linkedBox.hidden = true;
  }

  document.getElementById("shareCharCount").textContent = `${[...input.value].length} / 300`;
  openDialog("shareDialog");
}

async function handleConfirmShare() {
  const text = document.getElementById("shareTextInput").value.trim();
  if (!text) {
    showToast("请输入要发布的动态文字");
    return;
  }
  const stall = state.sharingStallId
    ? state.stalls.find((s) => s.id === state.sharingStallId)
    : null;

  if (!state.pendingShareKey || state.pendingShareText !== text) {
    state.pendingShareText = text;
    state.pendingShareKey =
      globalThis.crypto?.randomUUID?.() ||
      `xj-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  const confirmBtn = document.getElementById("confirmShareBtn");
  if (confirmBtn) confirmBtn.disabled = true;
  let res = null;
  try {
    res = await postStateAction({
      action: "share_post",
      author: getActorName(),
      stallId: stall?.id || null,
      stallName: stall?.name || "",
      text,
      idempotencyKey: state.pendingShareKey,
    });
  } finally {
    if (confirmBtn) confirmBtn.disabled = false;
  }

  if (res?.needsReauth) {
    if (state.auth.user) {
      state.auth.user.canPost = false;
      if (res.reason === "token_expired") state.auth.user.tokenExpired = true;
    }
    renderAuthHeader();
    return;
  }

  if (res?.ok) {
    state.pendingShareKey = "";
    state.pendingShareText = "";
    if (res.mode === "live") {
      const publishedBox = document.getElementById("sharePublishedBox");
      const postHref = res.postUrl || "https://xjdao.net";
      if (publishedBox) {
        publishedBox.hidden = false;
        publishedBox.innerHTML = `
          <div><strong>已公开发布到 xjdao.net 乡建广场！</strong></div>
          <div><a href="${escapeHtml(postHref)}" target="_blank" rel="noopener noreferrer">前往 xjdao.net 查看刚发的帖子 →</a></div>
        `;
      }
      showToast("已公开发布到 xjdao.net 乡建广场");
    } else {
      await closeDialog("shareDialog");
      showToast("已保存为本地预览（登录乡建DAO后可直发 xjdao.net 广场）");
    }
  }
}

// 缘分盲盒全国飞跃漫游 + 签文弹窗
function handleBlindBox() {
  const list = getFilteredStalls();
  if (!list.length) {
    showToast("当前没有可抽取的商户");
    return;
  }
  if (mapRenderer?.isBlindBoxRunning) return;
  mapRenderer?.runBlindBoxSpotlight((picked) => {
    const quote = FORTUNE_QUOTES[Math.floor(Math.random() * FORTUNE_QUOTES.length)];
    const box = document.getElementById("fortuneCardBox");
    const iconName = resolveStallIconName(picked);
    box.innerHTML = `
      <div class="dialog-head" style="justify-content:center;border-bottom:none;padding-bottom:2px;">
        <h1 id="fortuneDialogTitle">${ico(iconName)}<span>${escapeHtml(picked.name)}</span></h1>
      </div>
      <div class="meta">${escapeHtml(picked.nodeShort || picked.node)} · ${escapeHtml(picked.address || picked.category)}</div>
      <div class="fortune-stamp">全国乡集 · 上上缘签</div>
      <p class="fortune-quote">「${escapeHtml(quote)}」</p>
      <div class="actions-row">
        <button type="button" id="closeFortuneOnlyBtn" autofocus>收下签文</button>
        <button type="button" class="gold" id="goFortuneStallBtn">去逛逛这家商户 →</button>
      </div>
    `;
    document.getElementById("closeFortuneOnlyBtn").onclick = () => closeDialog("fortuneDialog");
    document.getElementById("goFortuneStallBtn").onclick = async () => {
      await closeDialog("fortuneDialog");
      openStallDetail(picked.id);
    };
    openDialog("fortuneDialog");
  });
}

// 与服务端 /api/state 通信同步
async function fetchServerState(isInitial = false) {
  return fetchSnapshot("full", isInitial);
}

function fetchSnapshot(kind, isInitial = false) {
  if (snapshotRequests.has(kind)) return snapshotRequests.get(kind);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  const request = (async () => {
    try {
      const resp = await fetch(kind === "heat" ? "/api/state?view=heat" : "/api/state", {
        cache: "no-store", signal: controller.signal,
      });
      if (!resp.ok) return;
      applyServerSnapshot(await resp.json(), isInitial);
    } catch {
      // No invented heat or animation when a response is missing.
    } finally {
      clearTimeout(timeout);
      snapshotRequests.delete(kind);
    }
  })();
  snapshotRequests.set(kind, request);
  return request;
}

function startLiveSync() {
  let generation = 0;
  const timers = new Map();
  // 降低轮询频次，显著减少 Upstash Redis / Vercel Serverless 额度占用，同时保留 3 秒内硬件回响响应
  const intervals = { heat: 3000, full: 9000 };
  async function tick(kind, run) {
    if (run !== generation || document.hidden) return;
    const started = performance.now();
    await fetchSnapshot(kind);
    if (run !== generation || document.hidden) return;
    timers.set(kind, setTimeout(() => tick(kind, run),
      Math.max(200, intervals[kind] - (performance.now() - started))));
  }
  function restart() {
    generation += 1;
    timers.forEach(clearTimeout);
    timers.clear();
    if (document.hidden) {
      resumeHeatBaseline = true;
      return;
    }
    for (const kind of Object.keys(intervals)) tick(kind, generation);
  }
  document.addEventListener("visibilitychange", restart);
  restart();
}

function applyServerSnapshot(data, isInitial = false) {
  if (!data) return;
  // Full details and heat have separate clocks. A slower full response can
  // still update tasks/merchant details, while preserving newer confirmed heat.
  const version = Number(data.updatedAt) || 0;
  const heatOnly = data.heatOnly === true;
  if (version && version < (heatOnly ? latestHeatVersion : latestFullVersion)) return;
  const preserveNewerHeat = !heatOnly && version > 0 && version < latestHeatVersion;
  if (!heatOnly) latestFullVersion = Math.max(latestFullVersion, version);
  latestHeatVersion = Math.max(latestHeatVersion, version);
  const previousStalls = new Map(state.stalls.map((s) => [s.id, s]));
  const previousNodes = new Map(state.nodes.map((n) => [n.id, n]));
  const previousHeat = new Map(state.stalls.map((s) => [s.id, calcEffectiveHeat(s)]));
  const freshOfflineStalls = new Set();
  const canAnimate = state.offlineFlowsInitialized && !isInitial &&
    !document.hidden && !resumeHeatBaseline && !preserveNewerHeat;
  const serverNow = Number(data.serverNow) || Date.now() - state.clockOffsetMs;
  for (const flow of data.flows || []) {
    if (!["offline_like", "offline_rice"].includes(flow.type) || !flow.id) continue;
    const alreadySeen = state.seenOfflineFlowIds.has(flow.id);
    state.seenOfflineFlowIds.add(flow.id);
    const age = serverNow - Number(flow.createdAt);
    if (canAnimate && !alreadySeen && age >= 0 && age < OFFLINE_HEAT_FEEDBACK_WINDOW_MS) {
      freshOfflineStalls.add(flow.fromStallId);
    }
  }
  if (Array.isArray(data.flows)) state.offlineFlowsInitialized = true;
  while (state.seenOfflineFlowIds.size > 200) {
    state.seenOfflineFlowIds.delete(state.seenOfflineFlowIds.values().next().value);
  }
  if (!document.hidden) resumeHeatBaseline = false;
  if (typeof data.serverNow === "number") {
    state.clockOffsetMs = Date.now() - data.serverNow;
  }
  if (heatOnly) {
    const heatById = new Map((data.stalls || []).map((s) => [s.id, s]));
    const nodesById = new Map((data.nodes || []).map((n) => [n.id, n]));
    state.stalls = state.stalls.map((s) => {
      const update = heatById.get(s.id);
      return update ? { ...s, heat: update.heat, daysAgo: update.daysAgo } : s;
    });
    state.nodes = state.nodes.map((n) => {
      const update = nodesById.get(n.id);
      return update ? { ...n, totalHeat: update.totalHeat } : n;
    });
  } else {
    if (Array.isArray(data.nodes)) state.nodes = data.nodes.map((n) => {
      const current = preserveNewerHeat && previousNodes.get(n.id);
      return current ? { ...n, totalHeat: current.totalHeat } : n;
    });
    if (Array.isArray(data.stalls)) state.stalls = data.stalls.map((s) => {
      const current = preserveNewerHeat && previousStalls.get(s.id);
      return current ? { ...s, heat: current.heat, daysAgo: current.daysAgo } : s;
    });
  }
  if (Array.isArray(data.tasks)) state.tasks = data.tasks;
  if (data.heatOnly !== true && Array.isArray(data.flows)) state.flows = data.flows;
  if (Array.isArray(data.orders)) {
    const serverIds = new Set(data.orders.map((o) => o.id));
    const localOnly = (state.orders || []).filter((o) => !serverIds.has(o.id));
    const merged = [...data.orders, ...localOnly]
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, 40);
    state.orders = merged;
    localStorage.setItem("xiangji_orders", JSON.stringify(merged));
  }
  if (data.pulses) state.pulses = data.pulses;

  if (Array.isArray(data.broadcasts) && data.broadcasts.length) {
    if (isInitial) {
      data.broadcasts.slice(1).forEach((b) => state.seenBroadcastIds.add(b.id));
      const latest = data.broadcasts[0];
      setTimeout(() => enqueueTaskBroadcast(latest), 1100);
    } else {
      [...data.broadcasts].reverse().forEach((b) => enqueueTaskBroadcast(b));
    }
  }

  renderAll();
  for (const stallId of freshOfflineStalls) {
    const stall = state.stalls.find((s) => s.id === stallId);
    if (!stall || !previousHeat.has(stallId)) continue;
    const heat = calcEffectiveHeat(stall);
    const delta = +(heat - previousHeat.get(stallId)).toFixed(1);
    if (delta > 0) mapRenderer?.triggerHeatGain(stallId, { delta, heat });
  }
}

async function postStateAction(payload) {
  try {
    const resp = await fetch("/api/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      showToast(data.error || "操作未成功，请重试");
      return { ok: false, ...data };
    }
    if (data.state) {
      if (data.broadcast) {
        data.state.broadcasts?.forEach((b) => {
          if (b.id !== data.broadcast.id) state.seenBroadcastIds.add(b.id);
        });
      }
      applyServerSnapshot(data.state, false);
    }
    return data;
  } catch {
    showToast("网络请求异常，请检查连接");
    return null;
  }
}

function bindGlobalUI() {
  // 统一接管原生 <dialog> 的 Esc 关闭动效、returnValue 重置与 closedby="any" 跨浏览器兼容回退
  document.querySelectorAll("dialog.modal-dialog").forEach((dlg) => {
    dlg.addEventListener("cancel", (event) => {
      event.preventDefault();
      if (dlg.id === "onboardDialog") {
        exitOnboardModal();
      } else {
        closeDialog(dlg);
      }
    });

    dlg.addEventListener("close", () => {
      dlg.returnValue = "";
      if (dlg.id === "detailDialog") {
        state.selectedStallId = null;
        renderAll();
      } else if (dlg.id === "settingsDialog") {
        state.pendingDeleteShippingProfileId = "";
        resetAddressEditor();
        refreshCheckoutAddressSelector();
      }
    });
  });

  // Fallback for browsers without native <dialog closedby="any"> support (e.g. Safari)
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const isOutsideDialog = (event, dialog) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };

    document.querySelectorAll("dialog.modal-dialog").forEach((dialog) => {
      let pressedOutside = false;
      dialog.addEventListener("pointerdown", (event) => {
        pressedOutside =
          dialog.getAttribute("closedby") === "any" &&
          event.target === dialog &&
          isOutsideDialog(event, dialog);
      });
      dialog.addEventListener("pointerup", (event) => {
        if (
          pressedOutside &&
          dialog.getAttribute("closedby") === "any" &&
          event.target === dialog &&
          isOutsideDialog(event, dialog)
        ) {
          if (dialog.id === "onboardDialog") {
            exitOnboardModal();
          } else {
            closeDialog(dialog);
          }
        }
        pressedOutside = false;
      });
    });
  }

  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.close === "onboardDialog") {
        exitOnboardModal();
      } else {
        closeDialog(btn.dataset.close);
      }
    });
  });

  document.getElementById("accountBtn").onclick = () => {
    try {
      sessionStorage.removeItem("xiangji_pending_share");
    } catch {}
    renderAuthHeader();
    openDialog("loginDialog");
  };

  document.getElementById("xjdaoLoginActionBtn").onclick = () => {
    window.location.href = "/api/auth-login";
  };

  document.getElementById("xjdaoLogoutActionBtn").onclick = async () => {
    try {
      await fetch("/api/auth-session?provider=xjdao", { method: "POST" });
      const authResp = await fetch("/api/auth-session", { cache: "no-store" });
      if (authResp.ok) {
        const authData = await authResp.json();
        state.auth = {
          oauthConfigured: Boolean(authData.oauthConfigured),
          loggedIn: Boolean(authData.loggedIn),
          user: authData.user || null,
          semiConfigured: Boolean(authData.semiConfigured),
          semiLoggedIn: Boolean(authData.semiLoggedIn),
          semiUser: authData.semiUser || null,
          merchant: authData.merchant || null,
        };
      }
    } catch {
      state.auth.loggedIn = false;
      state.auth.user = null;
      if (!state.auth.semiLoggedIn) state.auth.merchant = null;
    }
    renderAuthHeader();
    renderAll();
    showToast("已退出乡建DAO登录");
  };

  document.getElementById("semiLoginActionBtn").onclick = () => {
    window.location.href = "/auth/semi/start";
  };

  document.getElementById("semiLogoutActionBtn").onclick = async () => {
    try {
      await fetch("/api/auth-session?provider=semi", { method: "POST" });
      const authResp = await fetch("/api/auth-session", { cache: "no-store" });
      if (authResp.ok) {
        const authData = await authResp.json();
        state.auth = {
          oauthConfigured: Boolean(authData.oauthConfigured),
          loggedIn: Boolean(authData.loggedIn),
          user: authData.user || null,
          semiConfigured: Boolean(authData.semiConfigured),
          semiLoggedIn: Boolean(authData.semiLoggedIn),
          semiUser: authData.semiUser || null,
          merchant: authData.merchant || null,
        };
      }
    } catch {
      state.auth.semiLoggedIn = false;
      state.auth.semiUser = null;
      if (!state.auth.loggedIn) state.auth.merchant = null;
    }
    renderAuthHeader();
    renderAll();
    showToast("已退出 Semi 登录");
  };

  // 右上角商户身份徽章：点击直接飞往并定位自己的入驻商户
  document.getElementById("merchantBadgeBtn")?.addEventListener("click", () => {
    const m = state.auth?.merchant;
    if (!m) return;
    const stall = state.stalls.find((s) => s.id === m.id);
    if (stall) {
      mapRenderer?.focusMerchant(stall, { openDetail: true });
    } else if (m.nodeId) {
      mapRenderer?.enterNode(m.nodeId);
    }
  });

  // 顶部全国联动检索框（搜 30 节点 / 商户 / 风物）
  const mapSearchInput = document.getElementById("mapSearchInput");
  const mapSearchWrap = document.getElementById("mapSearchWrap");
  const mapSearchResults = document.getElementById("mapSearchResults");
  mapSearchInput?.addEventListener("input", () => {
    renderMapSearchResults(mapSearchInput.value);
  });
  mapSearchInput?.addEventListener("focus", () => {
    if (mapSearchInput.value.trim()) renderMapSearchResults(mapSearchInput.value);
  });
  mapSearchInput?.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && mapSearchResults) {
      mapSearchResults.hidden = true;
      mapSearchInput.blur();
    } else if (e.key === "Enter" && mapSearchResults && !mapSearchResults.hidden) {
      const firstItem = mapSearchResults.querySelector(".map-search-item");
      if (firstItem) {
        e.preventDefault();
        firstItem.click();
      }
    }
  });
  document.addEventListener("click", (e) => {
    if (mapSearchResults && !mapSearchResults.hidden && mapSearchWrap && !mapSearchWrap.contains(e.target)) {
      mapSearchResults.hidden = true;
    }
  });

  // 右上角单一方框悬浮/点击菜单（使用原生 Popover API + 显式 source 锚定 + 渐进降级）
  const menuTrigger = document.getElementById("menuTriggerBtn");
  const menuPanel = document.getElementById("marketMenuPopover");
  const hasNativePopover = Object.hasOwn(HTMLElement.prototype, "popover");
  let menuHoverCloseTimer = null;
  let openedByMouseHoverAt = 0;

  const isMenuOpen = () => {
    if (!menuPanel) return false;
    if (hasNativePopover) return menuPanel.matches(":popover-open");
    return menuPanel.hasAttribute("data-popover-open");
  };

  const openMenuPopover = () => {
    clearTimeout(menuHoverCloseTimer);
    if (!menuPanel || isMenuOpen()) return;
    if (hasNativePopover) {
      try {
        menuPanel.showPopover({ source: menuTrigger || undefined });
      } catch {}
    } else {
      menuPanel.setAttribute("data-popover-open", "");
    }
  };

  const hideMenuPopover = () => {
    clearTimeout(menuHoverCloseTimer);
    if (!menuPanel || !isMenuOpen()) return;
    if (hasNativePopover) {
      try {
        menuPanel.hidePopover();
      } catch {}
    } else {
      menuPanel.removeAttribute("data-popover-open");
    }
  };

  if (menuTrigger && menuPanel) {
    if (hasNativePopover) {
      // 若鼠标刚通过悬浮打开菜单并紧接着点击触发按钮，阻止原生 popovertarget 立刻把它反关
      menuTrigger.addEventListener("click", (e) => {
        if (e.detail > 0 && Date.now() - openedByMouseHoverAt < 650 && isMenuOpen()) {
          e.preventDefault();
        }
      });
    } else {
      menuTrigger.addEventListener("click", (e) => {
        e.stopPropagation();
        if (isMenuOpen()) hideMenuPopover();
        else openMenuPopover();
      });
      document.addEventListener("click", (e) => {
        if (isMenuOpen() && !menuPanel.contains(e.target) && e.target !== menuTrigger) {
          hideMenuPopover();
        }
      });
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && isMenuOpen()) hideMenuPopover();
      });
    }

    // 仅鼠标指针触发悬浮展开（触摸点击交由原生 click / popovertarget 一次直开）
    const scheduleClose = () => {
      clearTimeout(menuHoverCloseTimer);
      menuHoverCloseTimer = setTimeout(hideMenuPopover, 180);
    };
    menuTrigger.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "mouse") return;
      if (!isMenuOpen()) openedByMouseHoverAt = Date.now();
      openMenuPopover();
    });
    menuTrigger.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse") scheduleClose();
    });
    menuPanel.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "mouse") clearTimeout(menuHoverCloseTimer);
    });
    menuPanel.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse") scheduleClose();
    });
  }

  document.getElementById("openTasksBtn").onclick = () => {
    hideMenuPopover();
    openTaskModal();
  };
  document.querySelectorAll("#taskModeFilterBar .task-filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.taskModeFilter = btn.dataset.taskMode || "all";
      renderTaskModalContent();
    });
  });
  document.getElementById("taskJoinMerchantBtn")?.addEventListener("click", async () => {
    await closeDialog("taskDialog");
    openOnboardModal(false);
  });
  document.getElementById("toggleNewTaskFormBtn").onclick = () => {
    const box = document.getElementById("newTaskFormBox");
    box.hidden = !box.hidden;
  };
  document.getElementById("submitNewTaskBtn").onclick = handleCreateTask;

  // 设置里的「我的入驻商户」定位 / 编辑 / 注销测试商户
  document.getElementById("locateMyMerchantBtn")?.addEventListener("click", async () => {
    const m = state.auth?.merchant;
    if (!m) return;
    await closeDialog("settingsDialog");
    const stall = state.stalls.find((s) => s.id === m.id);
    if (stall) mapRenderer?.focusMerchant(stall, { openDetail: false });
  });
  document.getElementById("editMyMerchantBtn")?.addEventListener("click", async () => {
    await closeDialog("settingsDialog");
    openOnboardModal(false);
  });
  document.getElementById("resetMyMerchantBtn")?.addEventListener("click", async () => {
    const m = state.auth?.merchant;
    if (!m) return;
    if (!window.confirm(`确定注销测试商户「${m.name}」并恢复为普通社区成员身份吗？`)) return;
    const res = await postStateAction({ action: "delete_my_merchant" });
    if (res?.ok) {
      state.auth.merchant = null;
      renderAuthHeader();
      renderAll();
      showToast(`已注销测试商户「${m.name}」，当前账号已恢复普通社区成员身份`);
    }
  });

  document.getElementById("openOrdersBtn").onclick = () => {
    hideMenuPopover();
    openOrdersModal();
  };

  document.getElementById("openSettingsBtn").onclick = () => {
    hideMenuPopover();
    openSettingsModal();
  };
  document.getElementById("addAddressBtn").onclick = () => openAddressEditor();
  document.getElementById("cancelAddressEditBtn").onclick = resetAddressEditor;
  document.getElementById("addressBookForm").addEventListener("submit", handleAddressBookSubmit);
  ["addressRecipientInput", "addressPhoneInput", "addressStreetInput"].forEach((id) => {
    const field = document.getElementById(id);
    field?.addEventListener("blur", () => syncAddressEditorField(field, true));
    field?.addEventListener("input", () => {
      if (field.getAttribute("aria-invalid") === "true") syncAddressEditorField(field, false);
    });
  });

  document.getElementById("openFavsBtn").onclick = () => {
    hideMenuPopover();
    openFavoritesModal();
  };
  document.getElementById("toggleFavMapFilterBtn").onclick = async () => {
    state.onlyFavs = !state.onlyFavs;
    renderAll();
    await closeDialog("favoritesDialog");
    showToast(state.onlyFavs ? "地图已切换为仅显示已收藏摊位" : "已恢复显示全部市集摊位");
  };
  document.getElementById("clearFavFilterBtn").onclick = () => {
    state.onlyFavs = false;
    renderAll();
    showToast("已恢复显示全部市集摊位");
  };

  // 点击菜单中「商户入驻」：已入驻商户直接打开资料编辑，未入驻弹出扫码立牌（可一键进电脑演示表单）
  document.getElementById("openOnboardBtn").onclick = () => {
    hideMenuPopover();
    if (state.auth?.merchant) {
      openOnboardModal(false);
    } else {
      openQrStandeeModal();
    }
  };
  document.getElementById("downloadStandeeBtn").onclick = downloadStandeeImage;
  document.getElementById("jumpToOnboardBtn").onclick = async () => {
    await closeDialog("qrStandeeDialog");
    openOnboardModal(false);
  };
  document.getElementById("onboardGoLoginBtn")?.addEventListener("click", async () => {
    try {
      sessionStorage.setItem("xiangji_pending_onboard", "1");
    } catch {}
    await closeDialog("onboardDialog");
    renderAuthHeader();
    openDialog("loginDialog");
  });

  // 商户入驻全国地址检索（/api/geocode）
  const locInput = document.getElementById("fLocation");
  document.getElementById("searchGeoBtn")?.addEventListener("click", () => {
    searchOnboardGeo(locInput?.value || "", { silent: false });
  });
  locInput?.addEventListener("input", () => {
    setSelectedGeo(null);
    clearTimeout(geoSearchTimer);
    const val = locInput.value.trim();
    if (val.length >= 2) {
      geoSearchTimer = setTimeout(() => searchOnboardGeo(val, { silent: true }), 420);
    } else {
      const box = document.getElementById("geoSearchResults");
      if (box) box.hidden = true;
    }
  });
  locInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      searchOnboardGeo(locInput.value, { silent: false });
    }
  });

  document.getElementById("submitStallBtn").onclick = handleSubmitStall;
  document.getElementById("addOnboardGoodBtn")?.addEventListener("click", () => {
    if (onboardGoodsDraft.length >= 8) {
      showToast("单次入驻最多添加 8 件在售风物");
      return;
    }
    onboardGoodsDraft.push({ name: "", spec: "", price: 5 });
    renderOnboardGoodsList();
  });
  document.getElementById("confirmDemoLikeBtn")?.addEventListener("click", confirmDemoLikePayment);

  // 摊主上传风物照片预览与本地压缩
  const photoInput = document.getElementById("fPhoto");
  const clearPhotoBtn = document.getElementById("clearPhotoBtn");
  photoInput?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("请选择常见图片格式（JPG / PNG / WebP）");
      photoInput.value = "";
      return;
    }
    try {
      const compressed = await compressStallPhoto(file);
      if (!compressed) {
        showToast("图片体积过大，请换一张或裁剪后重试");
        photoInput.value = "";
        return;
      }
      pendingPhotoDataUrl = compressed;
      const previewImg = document.getElementById("fPhotoPreviewImg");
      const previewWrap = document.getElementById("fPhotoPreviewWrap");
      const btnText = document.getElementById("fPhotoBtnText");
      if (previewImg) previewImg.src = compressed;
      if (previewWrap) previewWrap.hidden = false;
      if (btnText) btnText.textContent = "更换摊位风物照片";
    } catch {
      showToast("图片读取失败，请换一张图片试试");
      photoInput.value = "";
    }
  });
  clearPhotoBtn?.addEventListener("click", resetPhotoUpload);
  document.getElementById("downloadPosterBtn").onclick = () => {
    const canvas = document.getElementById("posterCanvas");
    const a = document.createElement("a");
    a.download = "乡集-风物海报.png";
    a.href = canvas.toDataURL("image/png");
    a.click();
  };

  document.getElementById("openShareGlobalBtn").onclick = () => {
    hideMenuPopover();
    openShareModal(null);
  };
  document.getElementById("shareTextInput").addEventListener("input", (e) => {
    document.getElementById("shareCharCount").textContent = `${[...e.target.value].length} / 300`;
  });
  document.getElementById("confirmShareBtn").onclick = handleConfirmShare;
  document.getElementById("shareReloginBtn")?.addEventListener("click", openLoginFromShareDialog);

  document.getElementById("blindBoxBtn").onclick = () => {
    hideMenuPopover();
    handleBlindBox();
  };
}

async function init() {
  mapRenderer = new NationalMapRenderer({
    mapContainer: document.getElementById("leafletMap"),
    canvas: document.getElementById("mapCanvasSurface"),
    onSelectStall: (stallId) => openStallDetail(stallId),
    onViewChange: (ctx) => renderMapBreadcrumb(ctx),
    calcHeat: calcEffectiveHeat,
  });

  bindGlobalUI();
  updateHeaderWallet(false);
  renderAuthHeader();

  // 1. 并行读取运行配置与 OAuth 登录会话状态（含当前账号已绑定商户身份）
  try {
    const [cfgResp, authResp] = await Promise.all([
      fetch("/api/config"),
      fetch("/api/auth-session", { cache: "no-store" }),
    ]);
    if (cfgResp.ok) {
      state.riceConfig = await cfgResp.json();
    }
    if (authResp.ok) {
      const authData = await authResp.json();
      state.auth = {
        oauthConfigured: Boolean(authData.oauthConfigured),
        loggedIn: Boolean(authData.loggedIn),
        user: authData.user || null,
        semiConfigured: Boolean(authData.semiConfigured),
        semiLoggedIn: Boolean(authData.semiLoggedIn),
        semiUser: authData.semiUser || null,
        merchant: authData.merchant || null,
      };
      renderAuthHeader();
    }
  } catch {}

  // 2. 拉取初始共享状态（30 个官方节点 + 300+ 商户 + 互助任务）
  await fetchServerState(true);

  // 3. 解析 URL 直达路由与回调（扫码入驻 ?mode=onboard、商户 ?stall=...、OAuth ?auth_status / ?semi_status、支付回调 ?rice_status=...）
  const qs = new URLSearchParams(window.location.search);
  const mode = qs.get("mode");
  const targetStall = qs.get("stall");
  const authStatus = qs.get("auth_status");
  const authError = qs.get("auth_error");
  const semiStatus = qs.get("semi_status");
  const semiError = qs.get("semi_error");
  const missingVars = qs.get("missing") || "";
  const riceStatus = qs.get("rice_status");
  const supportedStall = qs.get("supported_stall") || qs.get("lit_stall");
  const txId = qs.get("tx_id");
  const walletMode = qs.get("wallet_mode");
  const orderIdParam = qs.get("order_id") || "";
  const amountParam = qs.get("amount") || "";
  const orderSummary = qs.get("order_summary") || "";

  if (mode === "onboard") {
    openOnboardModal(true);
  } else if (targetStall) {
    const found = state.stalls.find((s) => s.id === targetStall);
    if (found) {
      mapRenderer?.focusMerchant(found, { openDetail: true });
    } else {
      openStallDetail(targetStall);
    }
  }

  const restorePendingFlowAfterLogin = () => {
    try {
      if (sessionStorage.getItem("xiangji_pending_onboard") === "1") {
        sessionStorage.removeItem("xiangji_pending_onboard");
        setTimeout(() => openOnboardModal(false), 260);
        return;
      }
      const savedDraftRaw = sessionStorage.getItem("xiangji_pending_share");
      if (savedDraftRaw) {
        sessionStorage.removeItem("xiangji_pending_share");
        const draft = JSON.parse(savedDraftRaw);
        if (draft?.text) {
          setTimeout(() => {
            openShareModal(draft.stallId || null, null, draft.text);
            if (draft.idempotencyKey) {
              state.pendingShareKey = draft.idempotencyKey;
              state.pendingShareText = draft.text;
            }
          }, 260);
        }
      }
    } catch {}
  };

  if (authStatus === "ok") {
    showToast(`已登录乡建DAO（${getActorName()}）`);
    window.history.replaceState({}, "", "/");
    restorePendingFlowAfterLogin();
  } else if (semiStatus === "ok") {
    const semiName = state.auth.semiUser?.handle || state.auth.semiUser?.sub || "Semi 伙伴";
    showToast(`已登录 Semi 数字身份（${semiName}）`);
    window.history.replaceState({}, "", "/");
    restorePendingFlowAfterLogin();
  } else if (authError) {
    const missingDesc = missingVars
      ? `（Production 环境未读到 ${missingVars.replace("client_id", "XJDAO_CLIENT_ID").replace("client_secret", "XJDAO_CLIENT_SECRET")}）`
      : "（请检查 Vercel Production 环境变量并 Redeploy）";
    const errMsgMap = {
      not_configured: `服务端未读取到 OAuth 凭证${missingDesc}`,
      access_denied: "已取消乡建DAO登录授权",
      invalid_state: "登录校验已过期，请重新点击登录",
      token_exchange_failed: "换取登录令牌失败，请核对 client_secret 与回调地址",
    };
    showToast(errMsgMap[authError] || `登录提示：${authError}`);
    window.history.replaceState({}, "", "/");
  } else if (semiError) {
    const semiMissingDesc = missingVars
      ? `（请配置 ${missingVars.replace("client_id", "SEMI_CLIENT_ID").replace("client_secret", "SEMI_CLIENT_SECRET")}）`
      : "（请前往 semi.im/oauth/apps 注册并填入 Vercel）";
    const semiErrMap = {
      not_configured: `尚未配置 Semi OAuth 凭证${semiMissingDesc}`,
      access_denied: "已取消 Semi 登录授权",
      invalid_state: "Semi 登录校验已过期，请重新点击登录",
      token_exchange_failed: "Semi 换取令牌失败，请核对 client_secret 与回调地址",
    };
    showToast(semiErrMap[semiError] || `Semi 登录提示：${semiError}`);
    window.history.replaceState({}, "", "/");
  } else if (riceStatus === "succeeded" && supportedStall) {
    const s = state.stalls.find((x) => x.id === supportedStall);
    const matchedOrder =
      (orderIdParam && state.orders.find((o) => o.id === orderIdParam)) ||
      (txId && state.orders.find((o) => o.txId === txId)) ||
      {
        id: orderIdParam || `ord-${Date.now().toString(36)}`,
        stallId: supportedStall,
        stallName: s?.name || supportedStall,
        orderSummary: orderSummary || `${s?.name || "风物"} 支持订单`,
        totalRice: Number(amountParam) || 1,
        status: "paid",
        createdAt: Date.now(),
      };
    saveLocalOrder(matchedOrder);
    setTimeout(() => {
      mapRenderer?.triggerRiceFlight(supportedStall, {
        count: 6,
        label: "下单支付成功",
      });
      const destMsg =
        walletMode === "vendor_direct" ? "稻米已直达摊主钱包" : "核验通过";
      const orderDesc = orderSummary ? `「${orderSummary}」已下单` : `已支持「${s?.name || supportedStall}」`;
      showToast(
        `${orderDesc}（${destMsg}${txId ? ` · 交易号 ${txId.slice(0, 8)}…` : ""}），可顺手分享动态`
      );
      openShareModal(supportedStall, matchedOrder);
    }, 350);
    window.history.replaceState({}, "", "/");
  } else if (riceStatus === "verification_failed") {
    showToast("xjdao.net 支付核验未通过，请重新尝试或联系现场志愿者");
    window.history.replaceState({}, "", "/");
  } else if (riceStatus && riceStatus !== "succeeded") {
    showToast(`xjdao.net 支付回跳状态：${riceStatus}`);
    window.history.replaceState({}, "", "/");
  }

  // 4. Small heat snapshots every ~1s; full state separately, no overlapping polls.
  startLiveSync();

  // 5. 每 20 秒轮播弹出一条待揭榜互助任务广播（有弹窗打开时自动避让，每次停留约 5.8 秒）
  setInterval(() => {
    enqueueNextOpenTaskBroadcast();
  }, BROADCAST_CYCLE_INTERVAL_MS);
}

init();
