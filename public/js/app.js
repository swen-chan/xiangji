import { CangErMapRenderer, DEFAULT_BOOTH_SLOTS } from "./map-renderer.js";
import { drawQRToCanvas } from "./qrcode-mini.js";
import { ico, resolveStallIconName } from "./icons.js";

const FORTUNE_QUOTES = [
  "今日宜慢行苍洱间，饮一盏山野热茶，听一段千里之外的返乡故事。",
  "一粒稻米虽微，足以温热一盏守望乡土的风灯。",
  "市集散场有时，但人与土地结下的互助之缘长存。",
  "最好的风物不在算法榜单里，而在摊主摊开双手的掌纹间。",
];

const state = {
  boothSlots: DEFAULT_BOOTH_SLOTS,
  stalls: [],
  tasks: [],
  flows: [],
  pulses: {},
  favorites: new Set(
    JSON.parse(localStorage.getItem("xiangji_favs") || localStorage.getItem("xjz_favs") || "[]")
  ),
  riceBag: Number(
    localStorage.getItem("xiangji_rice_bag") || localStorage.getItem("xjz_rice_bag") || "6"
  ),
  activeCat: "全部",
  selectedStallId: null,
  sharingStallId: null,
  pendingShareKey: "",
  pendingShareText: "",
  preferredBoothId: "",
  riceConfig: { configured: false, oauthConfigured: false, apiBaseUrl: "https://xjdao.net" },
  auth: { oauthConfigured: false, loggedIn: false, user: null },
  seenBroadcastIds: new Set(),
  broadcastQueue: [],
  broadcastShowing: false,
  clockOffsetMs: 0,
};

function getActorName() {
  if (state.auth?.loggedIn && state.auth.user?.handle) {
    const h = String(state.auth.user.handle).trim();
    return h.startsWith("@") ? h : `@${h}`;
  }
  return "赶集伙伴";
}

let mapRenderer = null;
const LAMP_DURATION_MS = 8000;
const pendingRice = new Set();
let lampTimer = null;
let pendingPhotoDataUrl = "";
const daoLogoImg = new Image();
daoLogoImg.src = "/art/xjdao-logo.png";

// 按服务端同步时间计算摊位最新一次赠米的 8 秒亮灯剩余时长（避免端云时钟偏差）
function getStallLampRemainingMs(stallId) {
  const gift = state.flows.find(
    (flow) => flow.type === "light" && flow.fromStallId === stallId
  );
  if (!gift || !gift.createdAt) return 0;
  const syncedNow = Date.now() - state.clockOffsetMs;
  return Math.max(0, gift.createdAt + LAMP_DURATION_MS - syncedNow);
}

function getLitStallIds() {
  return state.stalls.filter((s) => getStallLampRemainingMs(s.id) > 0).map((s) => s.id);
}

function renderFieldLamps() {
  const plate = document.getElementById("stallPlate");
  if (plate) {
    const lit = getStallLampRemainingMs(plate.dataset.stall) > 0;
    plate.classList.toggle("is-lit", lit);
    const caption = plate.querySelector(".stall-plate-text");
    if (caption) {
      caption.textContent = lit ? "收到稻米 · 摊头风灯亮起" : "摊头风灯待机";
    }
  }

  clearTimeout(lampTimer);
  const remainings = state.stalls
    .map((s) => getStallLampRemainingMs(s.id))
    .filter((ms) => ms > 0);
  if (remainings.length) {
    lampTimer = setTimeout(() => {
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
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove("show"), 3300);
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
  const loginBtn = document.getElementById("authLoginBtn");
  const sessionBox = document.getElementById("userSessionBox");
  const handleEl = document.getElementById("userHandleLabel");
  const shareHint = document.getElementById("sharePublishModeHint");

  if (state.auth?.loggedIn && state.auth.user) {
    const raw = String(state.auth.user.handle || state.auth.user.sub || "已登录");
    const label = raw.startsWith("@") ? raw : `@${raw}`;
    if (handleEl) handleEl.textContent = label;
    if (loginBtn) loginBtn.hidden = true;
    if (sessionBox) sessionBox.hidden = false;
    if (shareHint) {
      shareHint.innerHTML = state.auth.user.canPost
        ? `已授权 <code>${escapeHtml(label)}</code> · 提交后直接发布到 <code>xjdao.net</code> 广场`
        : `已登录 <code>${escapeHtml(label)}</code>（缺少发帖权限，请退出后重新授权）`;
    }
  } else {
    if (loginBtn) loginBtn.hidden = false;
    if (sessionBox) sessionBox.hidden = true;
    if (shareHint) {
      shareHint.innerHTML = `目标广场：<code>xjdao.net</code> 乡建社区动态流（登录后直接公开发布）`;
    }
  }
}

function updateHeaderWallet(bump = false) {
  const countEl = document.getElementById("riceBagCount");
  if (countEl) countEl.textContent = `${state.riceBag} 稻米`;
  const bag = document.getElementById("riceBagBadge");
  if (bump && bag) {
    bag.classList.remove("bump");
    void bag.offsetWidth;
    bag.classList.add("bump");
    setTimeout(() => bag.classList.remove("bump"), 450);
  }
}

// 主界面「某某摊发布了什么任务」胶囊广播，展示约 3.2 秒后自动平滑淡去
function enqueueTaskBroadcast(bc) {
  if (!bc || state.seenBroadcastIds.has(bc.id)) return;
  state.seenBroadcastIds.add(bc.id);
  state.broadcastQueue.push(bc);
  pumpBroadcastQueue();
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
      <span class="bc-reward">+${Number(bc.reward) || 3} 稻米</span>
      <span class="bc-timer-bar"></span>
    </div>
  `;
  document.getElementById("activeBroadcastPill")?.addEventListener("click", () => {
    slot.innerHTML = "";
    state.broadcastShowing = false;
    openTaskModal();
  });

  setTimeout(() => {
    slot.innerHTML = "";
    state.broadcastShowing = false;
    if (state.broadcastQueue.length) {
      setTimeout(pumpBroadcastQueue, 260);
    }
  }, 3200);
}

function getFilteredStalls() {
  return state.stalls.filter((s) => {
    if (state.activeCat === "全部") return true;
    if (state.activeCat === "已收藏") return state.favorites.has(s.id);
    return s.category === state.activeCat;
  });
}

function renderAll() {
  updateHeaderWallet(false);

  const openTasks = state.tasks.filter((t) => t.status === "open");
  document.getElementById("openTaskCount").textContent = String(openTasks.length);

  const filtered = getFilteredStalls();
  const syncedPulses = { ...(state.pulses || {}) };
  for (const litId of getLitStallIds()) {
    syncedPulses[litId] = {
      ...(syncedPulses[litId] || { count: 1 }),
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

  renderFieldLamps();
  renderHardwareMonitor();
}

function renderHardwareMonitor() {
  const bulb = document.getElementById("hwBulb");
  const txt = document.getElementById("hwStatusText");
  const entries = Object.entries(state.pulses || {});
  const activeEntry = entries.find(([, p]) => p.active);
  if (activeEntry) {
    const [sId, p] = activeEntry;
    const st = state.stalls.find((x) => x.id === sId);
    bulb.classList.add("on");
    txt.textContent = `实体灯已触发：${st ? st.name : sId}（累计 ${p.count} 次）`;
  } else {
    bulb.classList.remove("on");
    const totalCount = entries.reduce((sum, [, p]) => sum + (p.count || 0), 0);
    txt.textContent =
      totalCount > 0
        ? `实体摊头灯笼 · 已联动 ${totalCount} 次`
        : `实体摊头灯笼 · 轮询待命`;
  }
}

// 打开摊位详情对话框（纯粹游客视角：主标题领衔、右上角星标收藏、无冗余状态词与后台按钮）
function openStallDetail(stallId) {
  state.selectedStallId = stallId;
  const s = state.stalls.find((x) => x.id === stallId);
  if (!s) return;
  const isFav = state.favorites.has(s.id);
  const stallTasks = state.tasks.filter((t) => t.stallId === s.id);
  const iconName = resolveStallIconName(s);

  const walletBadge =
    s.walletMode === "vendor_direct"
      ? `<span class="status-tag">${ico("check", "ico-xs")}<span>稻米直连摊主钱包</span></span>`
      : "";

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
              <div class="meta tabular">回馈 +${t.reward} 稻米 · ${escapeHtml(t.perk)}</div>
            </div>
            ${
              t.status === "open"
                ? `<button type="button" class="soft-gold detail-accept-task tabular" data-task-id="${escapeHtml(t.id)}" style="white-space:nowrap;">接受 +${t.reward} 稻米</button>`
                : `<span class="meta">${ico("check", "ico-xs")} ${escapeHtml(t.acceptedBy || "已接")}</span>`
            }
          </div>
        `
          )
          .join("")}
      </div>
    `
    : "";

  const mushroomPlateHtml = s.photo
    ? `
      <figure class="stall-plate" id="stallPlate" data-stall="${escapeHtml(s.id)}">
        <img class="stall-plate-img" src="${escapeHtml(s.photo)}" alt="${escapeHtml(s.name)} 风物照片" fetchpriority="low" />
        <svg class="stall-plate-lamp" viewBox="0 0 44 102" aria-hidden="true">
          <line x1="22" y1="0" x2="22" y2="34" stroke="currentColor" stroke-width="1.5" />
          <line x1="15" y1="35" x2="29" y2="35" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          <rect class="lamp-body" x="9" y="38" width="26" height="40" rx="11" stroke="currentColor" stroke-width="1.75" />
          <ellipse class="lamp-core" cx="22" cy="58" rx="6.5" ry="12" />
          <line x1="16" y1="38" x2="16" y2="78" stroke="currentColor" stroke-width="1.2" opacity="0.45" />
          <line x1="28" y1="38" x2="28" y2="78" stroke="currentColor" stroke-width="1.2" opacity="0.45" />
          <line x1="15" y1="81" x2="29" y2="81" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          <line x1="22" y1="81" x2="22" y2="92" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
        </svg>
        <figcaption class="stall-plate-caption" role="status">
          <span class="stall-plate-dot" aria-hidden="true"></span>
          <span class="stall-plate-text">摊头风灯待机</span>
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
        <button type="button" class="fav-star-btn ${isFav ? "active" : ""}" id="favStallBtn" aria-label="${isFav ? "取消收藏摊位" : "收藏摊位"}" aria-pressed="${isFav}" title="${isFav ? "已收藏，点击取消" : "收藏摊位"}">
          ${ico(isFav ? "star-filled" : "star")}
        </button>
        <button type="button" class="icon-close-btn" id="closeDetailBtn" aria-label="关闭摊位详情" autofocus>
          ${ico("close")}
        </button>
      </div>
    </div>

    ${mushroomPlateHtml}

    <p class="stall-story">${escapeHtml(s.story)}</p>

    <div class="guide-note">
      ${ico("compass")}
      <div><strong>逛集向导：</strong>${escapeHtml(s.aiPitch)}</div>
    </div>

    ${tasksHtml}

    <div class="actions-row">
      <button type="button" class="gold" id="payRiceBtn">
        ${ico("wheat", "ico-sm")}
        <span>送 1 粒稻米点亮摊位</span>
      </button>
      <button type="button" id="shareStallBtn">
        ${ico("megaphone", "ico-sm")}
        <span>分享到社区动态</span>
      </button>
    </div>
  `;

  document.getElementById("closeDetailBtn").onclick = () => closeDialog("detailDialog");
  const payButton = document.getElementById("payRiceBtn");
  payButton.disabled = pendingRice.has(s.id);
  payButton.onclick = async () => {
    if (pendingRice.has(s.id)) return;
    pendingRice.add(s.id);
    payButton.disabled = true;
    try {
      await lightStallWithRice(s.id);
    } finally {
      pendingRice.delete(s.id);
      const currentPayBtn = document.getElementById("payRiceBtn");
      if (currentPayBtn && state.selectedStallId === s.id) {
        currentPayBtn.disabled = false;
      }
    }
  };
  document.getElementById("shareStallBtn").onclick = () => openShareModal(s.id);
  document.getElementById("favStallBtn").onclick = () => {
    if (state.favorites.has(s.id)) {
      state.favorites.delete(s.id);
      showToast("已取消收藏");
    } else {
      state.favorites.add(s.id);
      showToast("已收藏该摊位");
    }
    saveUserLocal();
    openStallDetail(s.id);
    renderAll();
  };

  sheet.querySelectorAll(".detail-accept-task").forEach((btn) => {
    btn.addEventListener("click", () => handleAcceptTask(btn.dataset.taskId, true));
  });

  openDialog("detailDialog");
  renderAll();
}

// 送出稻米点亮摊位（支持直连 xjdao.net 收银台 或 演示点亮）
async function lightStallWithRice(stallId) {
  const stall = state.stalls.find((s) => s.id === stallId);
  if (!stall) return;

  const canUseRealCheckout =
    stall.walletMode === "vendor_direct" || stall.walletMode === "env_fallback";

  if (!canUseRealCheckout) {
    const data = await postStateAction({
      action: "demo_light_stall",
      stallId,
      amount: 1,
      userName: getActorName(),
    });
    if (data?.ok) {
      const hadRice = state.riceBag > 0;
      if (hadRice) {
        state.riceBag = Math.max(0, state.riceBag - 1);
        saveUserLocal();
        updateHeaderWallet(false);
      }
      if (!stall.photo && state.selectedStallId === stallId) {
        await closeDialog("detailDialog");
      }
      mapRenderer?.triggerRiceFlight(stallId, {
        fromTop: hadRice,
        label: "+3 点亮风灯",
      });
      renderFieldLamps();
      showToast(`已为「${stall.name}」送出稻米点亮风灯（绑定 xjdao.net 密钥后可跳转真实收银台）`);
    }
    return;
  }

  showToast("正在连接 xjdao.net 测试站创建摊主收款单…");
  try {
    const resp = await fetch("/api/payment-create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stallId,
        amount: "1",
        userName: getActorName(),
      }),
    });
    const data = await resp.json();
    if (!resp.ok || !data.checkoutUrl) {
      showToast("建单提示：" + (data.message || data.error || "请检查密钥配置"));
      return;
    }
    window.location.href = data.checkoutUrl;
  } catch {
    showToast("连接 xjdao.net 超时，请稍后重试");
  }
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
                    接受任务 · +${t.reward} 稻米
                  </button>`
                : `<span class="status-tag tabular">${ico("check", "ico-xs")}<span>${escapeHtml(t.acceptedBy || "已接")} +${t.reward} 稻米</span></span>`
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
      ? `已选定空闲展位 ${cleanBooth} · 手机扫码填表后即刻点亮该展位`
      : "手机扫码填写摊位信息，提交后大屏活地图自动亮起风灯";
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
  ctx.fillText("大理乡建市集活地图 · 扫码 10 秒点亮你的风物灯笼", 360, 176);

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

// 摊主扫码直达入驻表单 + 确定性宣纸风物海报
function openOnboardModal(standaloneScanMode = false, presetBooth = "") {
  const targetBooth = presetBooth || state.preferredBoothId || "";
  document.getElementById("returnUrlHint").textContent = `${getPublicOrigin()}/rice/return`;
  document.getElementById("onboardSubHint").textContent = standaloneScanMode
    ? `手机扫码极速入驻表单${targetBooth ? `（已锁定展位 ${targetBooth}）` : ""} · 提交后实时同步市集活地图`
    : "填写摊位风物与来源公社，10 秒上架集市展位并生成专属宣纸海报";

  const taken = new Set(state.stalls.map((s) => s.boothId).filter(Boolean));
  const boothSelect = document.getElementById("fBoothId");
  const freeSlots = state.boothSlots.filter((b) => !taken.has(b.boothId));
  if (freeSlots.length) {
    boothSelect.innerHTML = freeSlots
      .map(
        (b) =>
          `<option value="${escapeHtml(b.boothId)}" ${b.boothId === targetBooth ? "selected" : ""}>展位 ${escapeHtml(b.boothId)}（空闲可入驻）</option>`
      )
      .join("");
  } else {
    boothSelect.innerHTML = `<option value="">展位已满 · 自动加设临时展位</option>`;
  }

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
  const boothId = document.getElementById("fBoothId").value.trim();
  const ownerName = document.getElementById("fOwner").value.trim() || getActorName();
  const node = document.getElementById("fNode").value.trim() || "大理·苍洱乡建节点";
  const distanceKm = Number(document.getElementById("fDistanceKm").value) || 35;
  const category = document.getElementById("fCat").value;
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
    boothId,
    ownerName,
    node,
    distanceKm,
    category,
    story,
    photoDataUrl: pendingPhotoDataUrl,
    paymentKey,
    firstTaskTitle,
  });

  if (!res?.ok || !res.stall) return;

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

  // 顶部刊头、乡建 DAO 官方像素印章与篆刻红章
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
  ctx.fillText("扫码进入《乡集》点亮本摊", 94, 778);
  ctx.fillStyle = "#f2d399";
  ctx.font = "17.5px sans-serif";
  ctx.fillText("送 1 粒稻米温热风灯 · 接任务结识摊主", 94, 822);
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

// 纯文字「分享到乡建 DAO 社区动态」弹窗
function openShareModal(stallId = null) {
  state.sharingStallId = stallId;
  state.pendingShareKey = "";
  state.pendingShareText = "";
  renderAuthHeader();

  const stall = stallId ? state.stalls.find((s) => s.id === stallId) : null;
  const input = document.getElementById("shareTextInput");
  const linkedBox = document.getElementById("shareLinkedStallBox");

  if (stall) {
    input.value = `在大理《乡集》偶遇了来自「${stall.node}」的【${stall.name}】！${stall.story.slice(0, 68)} 欢迎大家用稻米点亮支持～ #乡建DAO #大理乡集`;
    linkedBox.hidden = false;
    linkedBox.innerHTML = `
      <div style="display:flex;justify-content:space-between;gap:8px;font-weight:600;color:var(--moss-dark);margin-bottom:2px;">
        <span>关联摊位：${escapeHtml(stall.boothId || "")} ${escapeHtml(stall.name)}</span>
        <span>${escapeHtml(stall.node)}</span>
      </div>
      <div class="meta">${escapeHtml(getPublicOrigin())}/?stall=${escapeHtml(stall.id)}</div>
    `;
  } else {
    input.value = `正在大理逛《乡集》乡建市集！五湖四海的合作社与新农人聚在苍山洱海间，做互助任务还能领稻米点亮摊头风灯 #乡建DAO #大理乡集`;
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

  const res = await postStateAction({
    action: "share_post",
    author: getActorName(),
    stallId: stall?.id || null,
    stallName: stall?.name || "",
    text,
    idempotencyKey: state.pendingShareKey,
  });

  if (res?.needsReauth) {
    state.auth.loggedIn = false;
    state.auth.user = null;
    renderAuthHeader();
    return;
  }

  if (res?.ok) {
    state.pendingShareKey = "";
    state.pendingShareText = "";
    await closeDialog("shareDialog");
    if (res.mode === "live") {
      showToast(
        res.postUrl
          ? "已公开发布到 xjdao.net 乡建广场"
          : "动态已发布到 xjdao.net 乡建广场"
      );
    } else {
      showToast("动态预览已记录（登录乡建 DAO 后将直接公开发布到广场）");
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
    const data = await resp.json();
    if (!resp.ok) {
      showToast(data.error || "操作未成功，请重试");
      return null;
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

  document.getElementById("authLoginBtn").onclick = () => {
    if (!state.auth.oauthConfigured) {
      showToast("尚未配置 xjdao OAuth 凭证（请前往 xjdao.net/developer/oauth 登记后填入 Vercel）");
      return;
    }
    window.location.href = "/api/auth-login";
  };

  document.getElementById("authLogoutBtn").onclick = async () => {
    try {
      await fetch("/api/auth-session", { method: "POST" });
    } catch {}
    state.auth.loggedIn = false;
    state.auth.user = null;
    renderAuthHeader();
    showToast("已退出乡建 DAO 登录");
  };

  document.getElementById("openTasksBtn").onclick = openTaskModal;
  document.getElementById("toggleNewTaskFormBtn").onclick = () => {
    const box = document.getElementById("newTaskFormBox");
    box.hidden = !box.hidden;
  };
  document.getElementById("submitNewTaskBtn").onclick = handleCreateTask;

  // 点击顶栏唯一的「摊主入驻」按钮 → 弹出入驻二维码，扫码后进入独立表单页
  document.getElementById("openOnboardBtn").onclick = () => openQrStandeeModal("");
  document.getElementById("downloadStandeeBtn").onclick = downloadStandeeImage;
  document.getElementById("jumpToOnboardBtn").onclick = async () => {
    await closeDialog("qrStandeeDialog");
    openOnboardModal(false, state.preferredBoothId);
  };

  document.getElementById("submitStallBtn").onclick = handleSubmitStall;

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

  document.getElementById("openShareGlobalBtn").onclick = () => openShareModal(null);
  document.getElementById("shareTextInput").addEventListener("input", (e) => {
    document.getElementById("shareCharCount").textContent = `${[...e.target.value].length} / 300`;
  });
  document.getElementById("confirmShareBtn").onclick = handleConfirmShare;

  document.getElementById("blindBoxBtn").onclick = handleBlindBox;

  // 硬件灯笼手动测试按钮
  document.getElementById("testHwPulseBtn").onclick = async () => {
    const targetId = state.selectedStallId || state.stalls[0]?.id || "stall-puhan";
    await fetch(`/api/hardware-pulse?stall_id=${encodeURIComponent(targetId)}`, {
      method: "POST",
    });
    await fetchServerState(false);
    mapRenderer?.triggerRiceFlight(targetId, { label: "硬件脉冲已触发" });
    showToast(`已向「${targetId}」发送实体摊头灯笼亮灯脉冲`);
  };

  // 品类筛选
  document.getElementById("filters").addEventListener("click", (e) => {
    const btn = e.target.closest(".pill");
    if (!btn) return;
    document.querySelectorAll("#filters .pill").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    state.activeCat = btn.dataset.cat;
    renderAll();
  });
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

  // 1. 并行检测 xjdao.net 测试站环境与 OAuth 登录会话状态
  try {
    const [cfgResp, authResp] = await Promise.all([
      fetch("/api/config"),
      fetch("/api/auth-session", { cache: "no-store" }),
    ]);
    if (cfgResp.ok) {
      const cfg = await cfgResp.json();
      state.riceConfig = cfg;
      const badge = document.getElementById("envBadge");
      const badgeText = document.getElementById("envBadgeText");
      if (cfg.configured) {
        badgeText.textContent = "已连 xjdao.net 测试站";
        badge.classList.add("live");
      } else {
        badgeText.textContent = "测试站待配密钥 · 支持摊主独立绑码";
      }
    }
    if (authResp.ok) {
      const authData = await authResp.json();
      state.auth = {
        oauthConfigured: Boolean(authData.oauthConfigured),
        loggedIn: Boolean(authData.loggedIn),
        user: authData.user || null,
      };
      renderAuthHeader();
    }
  } catch {}

  // 2. 拉取初始共享状态
  await fetchServerState(true);

  // 3. 解析 URL 直达路由与回调（扫码入驻 ?mode=onboard、摊位 ?stall=...、OAuth ?auth_status=...、支付回调 ?rice_status=...）
  const qs = new URLSearchParams(window.location.search);
  const mode = qs.get("mode");
  const boothParam = qs.get("booth") || "";
  const targetStall = qs.get("stall");
  const authStatus = qs.get("auth_status");
  const authError = qs.get("auth_error");
  const riceStatus = qs.get("rice_status");
  const litStall = qs.get("lit_stall");
  const txId = qs.get("tx_id");
  const walletMode = qs.get("wallet_mode");

  if (mode === "onboard") {
    openOnboardModal(true, boothParam);
  } else if (targetStall) {
    openStallDetail(targetStall);
  }

  if (authStatus === "ok") {
    showToast(`已登录乡建 DAO（${getActorName()}）`);
    window.history.replaceState({}, "", "/");
  } else if (authError) {
    const errMsgMap = {
      not_configured: "尚未配置 xjdao OAuth 凭证（请先到 xjdao.net/developer/oauth 登记）",
      access_denied: "已取消乡建 DAO 登录授权",
      invalid_state: "登录校验已过期，请重新点击登录",
      token_exchange_failed: "换取登录令牌失败，请核对 client_secret 与回调地址",
    };
    showToast(errMsgMap[authError] || `登录提示：${authError}`);
    window.history.replaceState({}, "", "/");
  } else if (riceStatus === "succeeded" && litStall) {
    const s = state.stalls.find((x) => x.id === litStall);
    setTimeout(() => {
      mapRenderer?.triggerRiceFlight(litStall, {
        count: 6,
        label: "xjdao 支付成功",
      });
      if (s) openStallDetail(litStall);
      const destMsg =
        walletMode === "vendor_direct" ? "稻米已直达摊主个人钱包" : "测试站核验通过";
      showToast(
        `支付成功，已点亮「${s?.name || litStall}」（${destMsg}${txId ? ` · 交易号 ${txId.slice(0, 8)}…` : ""}）`
      );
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
}

init();
