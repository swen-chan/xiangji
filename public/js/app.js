import { CangErMapRenderer, DEFAULT_BOOTH_SLOTS } from "./map-renderer.js";
import { drawQRToCanvas } from "./qrcode-mini.js";
import { ico, resolveStallIconName } from "./icons.js";

const FORTUNE_QUOTES = [
  "今日宜慢行苍洱间，饮一盏山野热茶，听一段千里之外的返乡故事。",
  "一粒稻米虽微，足以延续一段守望乡土的关系。",
  "市集散场有时，但人与土地结下的互助之缘长存。",
  "最好的风物不在算法榜单里，而在摊主摊开双手的掌纹间。",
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
  boothSlots: DEFAULT_BOOTH_SLOTS,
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
  preferredBoothId: "",
  riceConfig: { configured: false, oauthConfigured: false, semiConfigured: false, apiBaseUrl: "https://xjdao.net" },
  auth: {
    oauthConfigured: false,
    loggedIn: false,
    user: null,
    semiConfigured: false,
    semiLoggedIn: false,
    semiUser: null,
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
const pendingRice = new Set();
let voiceFeedbackTimer = null;
let pendingPhotoDataUrl = "";
const daoLogoImg = new Image();
daoLogoImg.src = "/art/xjdao-logo.png";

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
  const plate = document.getElementById("stallPlate");
  if (plate) {
    const active = getVoiceFeedbackRemainingMs(plate.dataset.stall) > 0;
    plate.classList.toggle("has-voice-feedback", active);
    const caption = plate.querySelector(".stall-plate-text");
    if (caption) {
      caption.textContent = active ? "线下已语音播报：有人给我们点赞啦" : "";
    }
  }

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

  syncShareActionButtons();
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
  const offlineFlows = state.flows.filter((flow) =>
    ["offline_like", "offline_rice"].includes(flow.type)
  );
  if (!state.offlineFlowsInitialized) {
    offlineFlows.forEach((flow) => state.seenOfflineFlowIds.add(flow.id));
    state.offlineFlowsInitialized = true;
  } else {
    for (const flow of offlineFlows) {
      if (state.seenOfflineFlowIds.has(flow.id)) continue;
      state.seenOfflineFlowIds.add(flow.id);
      const targetStall = state.stalls.find((stall) => stall.id === flow.fromStallId);
      if (targetStall && mapRenderer) {
        const pos = mapRenderer.getStallScreenPos(targetStall);
        mapRenderer.addRipple(pos.x, pos.y, "#c98b2d");
        const actionLabel = flow.type === "offline_rice" ? "扫码付出 1 稻米" : "点了「我的喜欢」";
        showToast(`线下${actionLabel}：「${targetStall.name}」线上热度已增加`);
      }
    }
  }
  for (const activeId of getVoiceActiveStallIds()) {
    syncedPulses[activeId] = {
      ...(syncedPulses[activeId] || { count: 1 }),
      active: true,
    };
  }
  mapRenderer?.setState({
    boothSlots: state.boothSlots,
    allStalls: state.stalls,
    stalls: filtered,
    flows: state.flows,
    pulses: syncedPulses,
    selectedId: state.selectedStallId,
  });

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

  const tasksHtml = stallTasks.length
    ? `
      <div class="section-subhead">
        ${ico("hands", "ico-sm")}
        <span>摊主互助需求</span>
      </div>
      <div class="divided-list">
        ${stallTasks
          .map(
            (t) => `
          <div class="list-row ${t.status === "accepted" ? "done" : ""}">
            <div>
              <div class="task-title">${escapeHtml(t.title)}</div>
              <div class="meta tabular">回馈 +${t.reward} 🌾 · ${escapeHtml(t.perk)}</div>
            </div>
            ${
              t.status === "open"
                ? `<button type="button" class="soft-gold detail-accept-task tabular" data-task-id="${escapeHtml(t.id)}" style="white-space:nowrap;">接受 +${t.reward} 🌾</button>`
                : `<span class="meta">${ico("check", "ico-xs")} ${escapeHtml(t.acceptedBy || "已接")}</span>`
            }
          </div>
        `
          )
          .join("")}
      </div>
    `
    : "";

  const stallPhotoHtml = s.photo
    ? `
      <figure class="stall-plate" id="stallPlate" data-stall="${escapeHtml(s.id)}">
        <img class="stall-plate-img" src="${escapeHtml(s.photo)}" alt="${escapeHtml(s.name)} 风物照片" fetchpriority="low" />
        <figcaption class="stall-voice-caption" role="status">
          ${ico("megaphone", "ico-xs")}
          <span class="stall-plate-text"></span>
        </figcaption>
      </figure>
    `
      : "";

  const sheet = document.getElementById("detailSheet");
  sheet.innerHTML = `
    <div class="dialog-head">
      <div>
        <h1 id="detailDialogTitle">${ico(iconName)}<span>${escapeHtml(s.name)}</span></h1>
        <div class="stall-meta-row">
          <span class="booth-chip">${escapeHtml(s.boothId || "A01")}</span>
          <span class="tabular">${escapeHtml(s.node)} · ${escapeHtml(s.distance)}</span>
          ${walletBadge}
        </div>
        <div class="meta" style="margin-top:4px;">
          主理人：${escapeHtml(s.ownerName || "乡建伙伴")} · ${escapeHtml(s.did || "@node.xjdao.net")}
        </div>
      </div>
      <div class="dialog-head-actions">
        <button type="button" class="like-heart-btn ${isLiked ? "liked" : ""}" id="likeStallBtn" aria-label="${isLiked ? "已点赞支持" : "点赞支持摊位"}" aria-pressed="${isLiked}" title="点赞支持（同步线下语音播报）">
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
    addressEl.value = `大理苍洱《乡集》${s.boothId || ""} ${s.name} 摊前自提`;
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
  btn.setAttribute("aria-label", liked ? "取消点赞" : "支持 1 🌾 点赞");
  btn.title = liked ? "已点赞，点击可取消" : "支付 1 🌾 点赞支持（同步线下语音播报）";
  btn.innerHTML = ico(liked ? "heart-filled" : "heart");
}

// 点赞防刷与取消：未点赞时弹出 1 🌾 二维码支付确认；已点赞时再点可取消点赞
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

  const subEl = document.getElementById("likePaySubtitle");
  const qrHint = document.getElementById("likeQrHint");
  const demoBtn = document.getElementById("confirmDemoLikeBtn");
  const realLink = document.getElementById("openRealLikeCheckoutLink");
  const qrCanvas = document.getElementById("likeQrCanvas");

  if (subEl) {
    subEl.textContent = `为「${stall.name}」支持 1 🌾（防止刷热度），并触发摊头播报「有人给我们点赞啦」`;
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
    showToast(`已付 1 🌾 点赞「${stall.name}」，硬件已播报「有人给我们点赞啦」`);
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

function openSettingsModal() {
  state.pendingDeleteShippingProfileId = "";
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
          <div class="meta">${escapeHtml(s.boothId || "")} · ${escapeHtml(s.node)}</div>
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
  const select = document.getElementById("taskStallSelect");
  select.innerHTML = state.stalls
    .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.boothId ? `${s.boothId} · ` : "")}${escapeHtml(s.name)}</option>`)
    .join("");

  const container = document.getElementById("taskListContainer");
  if (!state.tasks.length) {
    container.innerHTML = `<div class="meta" style="padding:14px 0;">暂无互助任务，点击上方发布第一条吧。</div>`;
    return;
  }

  container.innerHTML = state.tasks
    .map((t) => {
      const isOpen = t.status === "open";
      const iconName = resolveStallIconName(t.stallId || "");
      return `
        <div class="list-row ${isOpen ? "" : "done"}">
          <div style="flex:1;">
            <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
              <span class="task-tag">${escapeHtml(t.tag || "现场搭把手")}</span>
              <span style="font-size:12.5px;font-weight:600;color:var(--moss-dark);display:inline-flex;align-items:center;gap:4px;">
                ${ico(iconName, "ico-xs")}
                <span>${escapeHtml(t.stallName)}</span>
              </span>
            </div>
            <div class="task-title">${escapeHtml(t.title)}</div>
            <div class="task-perk">线下回馈：${escapeHtml(t.perk || "摊主当面致谢")}</div>
          </div>
          <div>
            ${
              isOpen
                ? `<button type="button" class="gold accept-task-btn tabular" data-task-id="${escapeHtml(t.id)}">
                    接受任务 · +${t.reward} 🌾
                  </button>`
                : `<span class="status-tag tabular">${ico("check", "ico-xs")}<span>${escapeHtml(t.acceptedBy || "已接")} +${t.reward} 🌾</span></span>`
            }
          </div>
        </div>
      `;
    })
    .join("");

  container.querySelectorAll(".accept-task-btn").forEach((btn) => {
    btn.addEventListener("click", () => handleAcceptTask(btn.dataset.taskId, false));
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
    showToast("该互助任务刚刚已被其他伙伴接下");
    renderTaskModalContent();
    return;
  }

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
    label: `互助达成 +${reward} 稻米`,
  });
  showToast(`已接受「${res.task.stallName}」互助任务，稻米 +${reward} 粒已入袋`);
}

async function handleCreateTask() {
  const stallId = document.getElementById("taskStallSelect").value;
  const reward = Number(document.getElementById("taskRewardInput").value) || 4;
  const title = document.getElementById("taskTitleInput").value.trim();
  const perk = document.getElementById("taskPerkInput").value.trim();

  if (!title) {
    showToast("请填写需要大家搭把手的任务内容");
    return;
  }

  const res = await postStateAction({
    action: "create_task",
    stallId,
    reward,
    title,
    perk,
  });

  if (res?.ok) {
    document.getElementById("taskTitleInput").value = "";
    document.getElementById("taskPerkInput").value = "";
    document.getElementById("newTaskFormBox").hidden = true;
    await closeDialog("taskDialog");
    if (res.broadcast) {
      enqueueTaskBroadcast(res.broadcast);
    }
    mapRenderer?.addRipple(
      mapRenderer.width * 0.5,
      mapRenderer.height * 0.45,
      "#c98b2d"
    );
  }
}

// 独立扫码入驻立牌（始终使用公网 Vercel HTTPS 地址，确保手机扫码可直接打开）
function openQrStandeeModal(boothId = "") {
  const cleanBooth = typeof boothId === "string" ? boothId : "";
  state.preferredBoothId = cleanBooth;
  const pubOrigin = getPublicOrigin();
  const onboardUrl = cleanBooth
    ? `${pubOrigin}/?mode=onboard&booth=${encodeURIComponent(cleanBooth)}`
    : `${pubOrigin}/?mode=onboard`;

  const hintEl = document.getElementById("qrBoothHint");
  if (hintEl) {
    hintEl.textContent = cleanBooth
      ? `已选定空闲展位 ${cleanBooth} · 手机扫码填表后即刻上架该展位`
      : "手机扫码填写摊位信息，提交后即刻上架大屏活地图";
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
  const onboardUrl = state.preferredBoothId
    ? `${pubOrigin}/?mode=onboard&booth=${encodeURIComponent(state.preferredBoothId)}`
    : `${pubOrigin}/?mode=onboard`;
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
  ctx.fillText("乡集 · 摊主极速入驻", 360, 128);

  ctx.fillStyle = "#495b4e";
  ctx.font = "22px sans-serif";
  ctx.fillText("大理乡建市集活地图 · 扫码 10 秒上架你的风物摊位", 360, 176);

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
  ctx.fillText("支持绑定个人 xjdao.net 收款密钥 · 稻米 100% 直达摊主钱包", 360, 782);

  ctx.fillStyle = "#495b4e";
  ctx.font = "15px monospace";
  ctx.fillText(onboardUrl, 360, 845);

  if (daoLogoImg.complete && daoLogoImg.naturalWidth > 0) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(daoLogoImg, 64, 66, 54, 54);
    ctx.restore();
  }

  const a = document.createElement("a");
  a.download = "乡集-摊主扫码入驻立牌.png";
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

// 摊主扫码直达入驻表单 + 确定性宣纸风物海报
function openOnboardModal(standaloneScanMode = false, presetBooth = "") {
  const targetBooth = presetBooth || state.preferredBoothId || "";
  state.preferredBoothId = targetBooth;
  document.getElementById("returnUrlHint").textContent = `${getPublicOrigin()}/rice/return`;
  document.getElementById("onboardSubHint").textContent = standaloneScanMode
    ? "手机扫码极速入驻 · 一键上架集市展位并生成专属宣纸海报"
    : "一键上架集市展位并生成专属宣纸海报";

  if (!onboardGoodsDraft.length) {
    onboardGoodsDraft = [{ name: "", spec: "", price: 5 }];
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
  await closeDialog("onboardDialog");
  if (!wasScanMode) return;

  const revealMap = () => {
    document.body.classList.remove("scan-onboard-mode");
    window.history.replaceState({}, "", "/");
    mapRenderer?.resize();
    renderAll();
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
  const name = document.getElementById("fName").value.trim();
  const ownerName = document.getElementById("fOwner").value.trim() || getActorName();
  const node = document.getElementById("fNode").value.trim() || "大理·苍洱乡建节点";
  const location = document.getElementById("fLocation")?.value.trim() || "";
  const category = document.getElementById("fCat").value;
  const goods = onboardGoodsDraft
    .map((g) => ({
      name: String(g.name || "").trim(),
      spec: String(g.spec || "").trim() || "市集直供 1 份",
      price: Math.max(1, Math.min(200, Math.round(Number(g.price) || 5))),
    }))
    .filter((g) => g.name);
  const story = document.getElementById("fStory").value.trim();
  const paymentKey = document.getElementById("fPaymentKey").value.trim();
  const firstTaskTitle = document.getElementById("fFirstTask").value.trim();

  if (!name || !story) {
    showToast("请至少填写「摊位名称」与「主打风物故事」");
    return;
  }

  const res = await postStateAction({
    action: "onboard_stall",
    name,
    boothId: state.preferredBoothId || "",
    ownerName,
    node,
    location,
    category,
    goods,
    story,
    photoDataUrl: pendingPhotoDataUrl,
    paymentKey,
    firstTaskTitle,
  });

  if (!res?.ok || !res.stall) return;

  onboardGoodsDraft = [{ name: "", spec: "", price: 5 }];
  renderOnboardGoodsList();
  resetPhotoUpload();
  drawStallPoster(res.stall);
  showToast(`「${res.stall.name}」已上架《乡集》活地图并生成专属风物海报`);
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

  // 顶部刊头、乡建DAO官方像素印章与篆刻红章
  if (daoLogoImg.complete && daoLogoImg.naturalWidth > 0) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(daoLogoImg, 68, 66, 42, 42);
    ctx.restore();
  }
  ctx.fillStyle = "#263f30";
  ctx.font = 'bold 22px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText("乡集 · 大理苍洱乡建市集风物档案", daoLogoImg.complete && daoLogoImg.naturalWidth > 0 ? 122 : 68, 96);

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

  // 来源公社铭牌
  ctx.fillStyle = "#e4ece5";
  ctx.fillRect(68, 126, 440, 42);
  ctx.fillStyle = "#263f30";
  ctx.font = "600 19px sans-serif";
  ctx.fillText(`${stall.node} · ${stall.distance}`, 84, 154);

  // 摊位主标题（纯粹宋体大字，无系统贴纸 Emoji）
  ctx.fillStyle = "#1d2d23";
  ctx.font = 'bold 48px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(stall.name, 68, 246);

  // 金色分隔线与主理人信息
  ctx.fillStyle = "#c98f36";
  ctx.fillRect(68, 274, 150, 4);
  ctx.fillStyle = "#495b4e";
  ctx.font = "19px sans-serif";
  ctx.fillText(
    `展位号：${stall.boothId || "A01"}  |  主理人：${stall.ownerName || "乡建伙伴"}  |  品类：${stall.category}`,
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
  ctx.fillText("扫码进入《乡集》支持本摊", 94, 778);
  ctx.fillStyle = "#f2d399";
  ctx.font = "17.5px sans-serif";
  ctx.fillText("送 1 粒稻米增加热度 · 接任务结识摊主", 94, 822);
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.font = "15px sans-serif";
  ctx.fillText(
    stall.walletMode === "vendor_direct"
      ? "已直连摊主个人 xjdao 钱包，散集后长期连接"
      : "让每一次线下市集偶遇，生长为去中心化长期互助",
    94,
    864
  );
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
    const shopName = order.stallName || stall?.name || "乡集摊位";
    const itemsText = order.orderSummary || "一份乡土风物";
    const riceCost = Number(order.totalRice) || 1;
    input.value = `刚在大理《乡集》的「${shopName}」用 ${riceCost} 🌾 买了${itemsText}！乡建好物很有温度，推荐大家来逛逛～ #乡建DAO #大理乡集`;
    if (stall) {
      linkedBox.hidden = false;
      linkedBox.innerHTML = `
        <div style="display:flex;justify-content:space-between;gap:8px;font-weight:600;color:var(--moss-dark);margin-bottom:2px;">
          <span>关联订单摊位：${escapeHtml(stall.boothId || "")} ${escapeHtml(stall.name)}</span>
          <span>${escapeHtml(stall.node)}</span>
        </div>
        <div class="meta">${escapeHtml(getPublicOrigin())}/?stall=${escapeHtml(stall.id)}</div>
      `;
    } else {
      linkedBox.hidden = true;
    }
  } else if (stall) {
    input.value = `在大理《乡集》偶遇了来自「${stall.node}」的【${stall.name}】！${stall.story.slice(0, 68)} 欢迎大家用 🌾 支持、为摊位增加热度～ #乡建DAO #大理乡集`;
    linkedBox.hidden = false;
    linkedBox.innerHTML = `
      <div style="display:flex;justify-content:space-between;gap:8px;font-weight:600;color:var(--moss-dark);margin-bottom:2px;">
        <span>关联摊位：${escapeHtml(stall.boothId || "")} ${escapeHtml(stall.name)}</span>
        <span>${escapeHtml(stall.node)}</span>
      </div>
      <div class="meta">${escapeHtml(getPublicOrigin())}/?stall=${escapeHtml(stall.id)}</div>
    `;
  } else {
    input.value = `正在大理逛《乡集》乡建市集！五湖四海的合作社与新农人聚在苍山洱海间，做互助任务还能领 🌾、为喜欢的摊位增加热度 #乡建DAO #大理乡集`;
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

// 缘分盲盒聚光灯漫游 + 签文弹窗
function handleBlindBox() {
  const list = getFilteredStalls();
  if (!list.length) {
    showToast("当前分类没有可抽取的摊位，先切回「全部风物」试试");
    return;
  }
  showToast("聚光灯正在市集街巷间寻访今日有缘摊主…");
  mapRenderer?.runBlindBoxSpotlight((picked) => {
    const quote = FORTUNE_QUOTES[Math.floor(Math.random() * FORTUNE_QUOTES.length)];
    const box = document.getElementById("fortuneCardBox");
    const iconName = resolveStallIconName(picked);
    box.innerHTML = `
      <div class="dialog-head" style="justify-content:center;border-bottom:none;padding-bottom:2px;">
        <h1 id="fortuneDialogTitle">${ico(iconName)}<span>${escapeHtml(picked.name)}</span></h1>
      </div>
      <div class="meta">${escapeHtml(picked.boothId || "A01")} 展位 · ${escapeHtml(picked.node)} · ${escapeHtml(picked.distance)}</div>
      <div class="fortune-stamp">苍洱赶集 · 上上缘签</div>
      <p class="fortune-quote">「${escapeHtml(quote)}」</p>
      <div class="actions-row">
        <button type="button" id="closeFortuneOnlyBtn" autofocus>收下签文</button>
        <button type="button" class="gold" id="goFortuneStallBtn">去逛逛这家摊位 →</button>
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
  try {
    const resp = await fetch("/api/state", { cache: "no-store" });
    if (!resp.ok) return;
    const data = await resp.json();
    applyServerSnapshot(data, isInitial);
  } catch {}
}

function applyServerSnapshot(data, isInitial = false) {
  if (!data) return;
  if (typeof data.serverNow === "number") {
    state.clockOffsetMs = Date.now() - data.serverNow;
  }
  if (Array.isArray(data.boothSlots) && data.boothSlots.length) state.boothSlots = data.boothSlots;
  if (Array.isArray(data.stalls)) state.stalls = data.stalls;
  if (Array.isArray(data.tasks)) state.tasks = data.tasks;
  if (Array.isArray(data.flows)) state.flows = data.flows;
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
    } catch {}
    state.auth.loggedIn = false;
    state.auth.user = null;
    renderAuthHeader();
    showToast("已退出乡建DAO登录");
  };

  document.getElementById("semiLoginActionBtn").onclick = () => {
    window.location.href = "/auth/semi/start";
  };

  document.getElementById("semiLogoutActionBtn").onclick = async () => {
    try {
      await fetch("/api/auth-session?provider=semi", { method: "POST" });
    } catch {}
    state.auth.semiLoggedIn = false;
    state.auth.semiUser = null;
    renderAuthHeader();
    showToast("已退出 Semi 登录");
  };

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
  document.getElementById("toggleNewTaskFormBtn").onclick = () => {
    const box = document.getElementById("newTaskFormBox");
    box.hidden = !box.hidden;
  };
  document.getElementById("submitNewTaskBtn").onclick = handleCreateTask;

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

  // 点击菜单中「摊主入驻」→ 弹出入驻二维码，扫码后进入独立表单页
  document.getElementById("openOnboardBtn").onclick = () => {
    hideMenuPopover();
    openQrStandeeModal("");
  };
  document.getElementById("downloadStandeeBtn").onclick = downloadStandeeImage;
  document.getElementById("jumpToOnboardBtn").onclick = async () => {
    await closeDialog("qrStandeeDialog");
    openOnboardModal(false, state.preferredBoothId);
  };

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
  mapRenderer = new CangErMapRenderer({
    canvas: document.getElementById("mapCanvasSurface"),
    pinsContainer: document.getElementById("pinsLayer"),
    onSelectStall: (stallId) => openStallDetail(stallId),
    calcHeat: calcEffectiveHeat,
  });

  bindGlobalUI();
  updateHeaderWallet(false);
  renderAuthHeader();

  // 1. 并行读取运行配置与 OAuth 登录会话状态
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
      };
      renderAuthHeader();
    }
  } catch {}

  // 2. 拉取初始共享状态
  await fetchServerState(true);

  // 3. 解析 URL 直达路由与回调（扫码入驻 ?mode=onboard、摊位 ?stall=...、OAuth ?auth_status / ?semi_status、支付回调 ?rice_status=...）
  const qs = new URLSearchParams(window.location.search);
  const mode = qs.get("mode");
  const boothParam = qs.get("booth") || "";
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
    openOnboardModal(true, boothParam);
  } else if (targetStall) {
    openStallDetail(targetStall);
  }

  const restorePendingShareDraft = () => {
    try {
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
    restorePendingShareDraft();
  } else if (semiStatus === "ok") {
    const semiName = state.auth.semiUser?.handle || state.auth.semiUser?.sub || "Semi 伙伴";
    showToast(`已登录 Semi 数字身份（${semiName}）`);
    window.history.replaceState({}, "", "/");
    restorePendingShareDraft();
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

  // 4. 每 3.2 秒轻量同步多端状态
  setInterval(() => {
    if (!document.hidden) fetchServerState(false);
  }, 3200);

  // 5. 每 20 秒轮播弹出一条待揭榜互助任务广播（有弹窗打开时自动避让，每次停留约 5.8 秒）
  setInterval(() => {
    enqueueNextOpenTaskBroadcast();
  }, BROADCAST_CYCLE_INTERVAL_MS);
}

init();
