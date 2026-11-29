import { CangErMapRenderer, DEFAULT_BOOTH_SLOTS } from "./map-renderer.js";
import { drawQRToCanvas } from "./qrcode-mini.js";

const PERSONAS = [
  { name: "赶集青年·小周", tag: "大理数字游民" },
  { name: "返乡农人·阿禾", tag: "蒲韩公社社员" },
  { name: "茶山行者·岩温", tag: "景迈山护林人" },
  { name: "黑客松评委·体验官", tag: "乡建共创观察员" },
];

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
  favorites: new Set(JSON.parse(localStorage.getItem("xjz_favs") || "[]")),
  userName: localStorage.getItem("xjz_user_name") || PERSONAS[0].name,
  riceBag: Number(localStorage.getItem("xjz_rice_bag") || "6"),
  activeCat: "全部",
  viewMode: "local",
  showFlows: true,
  simDays: 0,
  selectedStallId: null,
  sharingStallId: null,
  preferredBoothId: "",
  riceConfig: { configured: false, apiBaseUrl: "https://xjdao.net" },
  seenBroadcastIds: new Set(),
  broadcastQueue: [],
  broadcastShowing: false,
};

let mapRenderer = null;
const mushroomStallId = "stall-mushroom";
const guide = document.getElementById("fieldGuide");
const guidePins = [...guide.querySelectorAll("[data-stall]")];
const pendingRice = new Set();
let lampTimer;

// Both lamps read the same confirmed rice event, including after a checkout redirect.
function renderFieldLamps() {
  const gift = state.flows.find((flow) =>
    flow.type === "light" && flow.fromStallId === mushroomStallId
  );
  const remaining = gift ? gift.createdAt + 8000 - Date.now() : 0;
  const lit = remaining > 0;
  guide.querySelector(".mushroom").classList.toggle("is-lit", lit);
  document.getElementById("guideLampLabel").textContent = lit ? "· 亮灯中" : "›";
  const plate = document.querySelector(".mushroom-plate");
  if (plate) {
    plate.classList.toggle("is-lit", lit);
    plate.querySelector(".lamp-caption").textContent = lit ? "收到稻米 · 菌菇灯亮起" : "菌菇灯待机";
  }
  clearTimeout(lampTimer);
  if (lit) lampTimer = setTimeout(renderFieldLamps, remaining);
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

function saveUserLocal() {
  localStorage.setItem("xjz_favs", JSON.stringify([...state.favorites]));
  localStorage.setItem("xjz_user_name", state.userName);
  localStorage.setItem("xjz_rice_bag", String(state.riceBag));
}

// 热度时间衰减：每过 5 天显著衰减，唯有持续互动才常明
export function calcEffectiveHeat(stall) {
  const totalDays = (Number(stall.daysAgo) || 0) + state.simDays;
  const factor = Math.pow(0.56, totalDays / 5);
  return Math.max(0.6, +(Number(stall.heat || 8) * factor).toFixed(1));
}

function updateHeaderWallet(bump = false) {
  document.getElementById("userNameLabel").textContent = `👤 ${state.userName}`;
  const bag = document.getElementById("riceBagBadge");
  bag.textContent = `🌾 ${state.riceBag} 稻米`;
  if (bump) {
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
  slot.innerHTML = `
    <div class="task-broadcast-pill" id="activeBroadcastPill" title="点击前往互助任务揭榜">
      <span>${escapeHtml(bc.stallIcon || "🏮")}</span>
      <span><strong>${escapeHtml(bc.stallName)}</strong> 发布了任务：「${escapeHtml(bc.title.slice(0, 22))}${bc.title.length > 22 ? "…" : ""}」</span>
      <span class="bc-reward">+${Number(bc.reward) || 3}🌾</span>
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
  for (const pin of guidePins) {
    pin.disabled = !state.stalls.some((s) => s.id === pin.dataset.stall);
  }
  renderFieldLamps();

  const openTasks = state.tasks.filter((t) => t.status === "open");
  document.getElementById("openTaskCount").textContent = String(openTasks.length);

  const filtered = getFilteredStalls();
  mapRenderer?.setState({
    boothSlots: state.boothSlots,
    allStalls: state.stalls,
    stalls: filtered,
    flows: state.flows,
    pulses: state.pulses,
    selectedId: state.selectedStallId,
    simDays: state.simDays,
    mode: state.viewMode,
    showFlows: state.showFlows,
  });

  // 渲染底部精炼横向「市集互助流转志」（不再重复渲染冗余摊位卡片名录）
  const ledgerEl = document.getElementById("ledgerList");
  ledgerEl.innerHTML = state.flows
    .slice(0, 4)
    .map(
      (f) => `
      <div class="ledger-item">
        <div class="ledger-item-top">
          <span>${escapeHtml(f.actor)}</span>
          <span style="color:var(--gold);">+${Number(f.rice) || 1} 🌾</span>
        </div>
        <div class="ledger-item-sub">${escapeHtml(f.summary)}</div>
      </div>
    `
    )
    .join("");

  // 更新硬件灯笼数字孪生角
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
    txt.textContent = `🏮 实体灯已触发：${st ? st.name : sId}（累计 ${p.count} 次）`;
  } else {
    bulb.classList.remove("on");
    const totalCount = entries.reduce((sum, [, p]) => sum + (p.count || 0), 0);
    txt.textContent =
      totalCount > 0
        ? `🏮 实体摊头灯笼 · 已联动 ${totalCount} 次`
        : `🏮 实体摊头灯笼 · 轮询待命`;
  }
}

// 打开摊位详情抽屉
function openStallDetail(stallId) {
  state.selectedStallId = stallId;
  const s = state.stalls.find((x) => x.id === stallId);
  if (!s) return;
  const eff = calcEffectiveHeat(s);
  const isFav = state.favorites.has(s.id);
  const stallTasks = state.tasks.filter((t) => t.stallId === s.id);

  const walletBadge =
    s.walletMode === "vendor_direct"
      ? `<span class="node-pill direct">🟢 已绑定摊主本人收款密钥 · 稻米 100% 直达摊主钱包</span>`
      : s.walletMode === "env_fallback"
      ? `<span class="node-pill">🟢 已连接 xjdao.net 测试站收银台（可绑定摊主专属密钥）</span>`
      : `<span class="node-pill">🟡 演示点亮模式（绑定 xjdao.net 密钥后即可真扣稻米）</span>`;

  const tasksHtml = stallTasks.length
    ? `
      <div style="margin:12px 0;">
        <div style="font-size:13px;font-weight:600;color:var(--moss-dark);margin-bottom:6px;">🤝 本摊互助小黑板</div>
        ${stallTasks
          .map(
            (t) => `
          <div class="task-card ${t.status === "accepted" ? "done" : ""}" style="margin-bottom:7px;padding:10px 12px;">
            <div>
              <div style="font-size:13.5px;font-weight:600;">${escapeHtml(t.title)}</div>
              <div class="meta">回馈：+${t.reward} 🌾 · ${escapeHtml(t.perk)}</div>
            </div>
            ${
              t.status === "open"
                ? `<button type="button" class="soft-gold detail-accept-task" data-task-id="${escapeHtml(t.id)}" style="white-space:nowrap;">接受 +${t.reward}🌾</button>`
                : `<span class="meta">✓ ${escapeHtml(t.acceptedBy || "已接")}</span>`
            }
          </div>
        `
          )
          .join("")}
      </div>
    `
    : "";

  const heatStateLabel =
    eff >= 10
      ? "🔥 炉火正旺"
      : eff >= 6.5
      ? "🔥 余温融融"
      : eff >= 3.2
      ? "🕯 微火守望"
      : "🕯 余温渐淡（待点亮）";

  const sheet = document.getElementById("detailSheet");
  sheet.innerHTML = `
    <div class="sheet-head">
      <div>
        <span class="node-pill">展位 ${escapeHtml(s.boothId || "A01")} · ${escapeHtml(s.node)} · ${escapeHtml(s.distance)}</span>
        ${walletBadge}
        <h2>${escapeHtml(s.icon || "🏮")} ${escapeHtml(s.name)}</h2>
        <div class="meta">
          主理人：${escapeHtml(s.ownerName || "乡建伙伴")}（${escapeHtml(s.did || "@node.xjdao.net")}） ·
          热度状态：<strong>${heatStateLabel}</strong>（${s.daysAgo + state.simDays === 0 ? "今日刚有互动" : `距上次互动 ${s.daysAgo + state.simDays} 天`}）
        </div>
      </div>
      <button type="button" id="closeDetailBtn">回到市集</button>
    </div>

    ${s.id === mushroomStallId ? `<div class="mushroom-plate" aria-label="平菇与摊位灯笼插画">
      <span class="field-lamp" aria-hidden="true"></span><span class="lamp-caption" role="status"></span>
    </div>` : ""}
    <div class="story-box">${escapeHtml(s.story)}</div>
    <div class="ai-box"><strong>🧭 田野逛集向导：</strong>${escapeHtml(s.aiPitch)}</div>

    ${s.id === mushroomStallId ? "" : tasksHtml}

    <div class="actions-row">
      <button type="button" class="gold" id="payRiceBtn">
        🌾 送 1 粒稻米点亮摊位${s.walletMode === "vendor_direct" ? "（直达摊主）" : ""}
      </button>
      <button type="button" id="shareStallBtn">📢 分享到社区动态</button>
    </div>
    <div class="actions-row" style="margin-top:8px;">
      <button type="button" id="favStallBtn">${isFav ? "★ 已收藏（散集后可找回）" : "☆ 收藏摊位"}</button>
      <button type="button" id="posterFromDetailBtn">🖼 生成本摊风物海报</button>
      <button type="button" id="toggleBindKeyBtn">🔑 绑定摊主收款密钥</button>
    </div>

    <div id="inlineWalletBindBox" class="wallet-config-box" style="display:none;margin-top:12px;">
      <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px;">
        为「${escapeHtml(s.name)}」绑定摊主本人的 xjdao.net 收款密钥
      </label>
      <input type="password" id="inlinePaymentKeyInput" placeholder="粘贴 xjdao.net 积分支付密钥（返回地址填 ${escapeHtml(window.location.origin)}/rice/return）" />
      <div class="actions-row" style="margin-top:8px;">
        <button type="button" class="primary" id="saveInlineKeyBtn">保存密钥（稻米将直入该摊主钱包）</button>
      </div>
    </div>
    ${s.id === mushroomStallId ? tasksHtml : ""}
  `;

  document.getElementById("closeDetailBtn").onclick = () => closeOverlay("detailOverlay");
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
      if (state.selectedStallId === s.id) document.getElementById("payRiceBtn").disabled = false;
    }
  };
  document.getElementById("shareStallBtn").onclick = () => openShareModal(s.id);
  document.getElementById("favStallBtn").onclick = () => {
    if (state.favorites.has(s.id)) {
      state.favorites.delete(s.id);
      showToast("已取消收藏");
    } else {
      state.favorites.add(s.id);
      showToast("★ 已收藏，散集后随时回访连接摊主");
    }
    saveUserLocal();
    openStallDetail(s.id);
    renderAll();
  };
  document.getElementById("posterFromDetailBtn").onclick = () => {
    closeOverlay("detailOverlay");
    openOnboardModal();
    drawStallPoster(s);
    document.getElementById("posterBox").scrollIntoView({ behavior: "smooth" });
  };
  document.getElementById("toggleBindKeyBtn").onclick = () => {
    const box = document.getElementById("inlineWalletBindBox");
    box.style.display = box.style.display === "none" ? "block" : "none";
  };
  document.getElementById("saveInlineKeyBtn").onclick = async () => {
    const key = document.getElementById("inlinePaymentKeyInput").value.trim();
    if (!key) {
      showToast("请先粘贴从 xjdao.net 复制的收款密钥");
      return;
    }
    const resp = await postStateAction({
      action: "bind_stall_wallet",
      stallId: s.id,
      paymentKey: key,
    });
    if (resp?.ok) {
      showToast("🟢 已成功绑定摊主个人收款密钥！后续稻米将直达摊主钱包");
      openStallDetail(s.id);
    }
  };

  sheet.querySelectorAll(".detail-accept-task").forEach((btn) => {
    btn.addEventListener("click", () => handleAcceptTask(btn.dataset.taskId, true));
  });

  openOverlay("detailOverlay");
  renderAll();
}

// 送出稻米点亮摊位（支持直连 xjdao.net 收银台 或 演示点亮）
async function lightStallWithRice(stallId) {
  const stall = state.stalls.find((s) => s.id === stallId);
  if (!stall) return;

  const canUseRealCheckout =
    stall.walletMode === "vendor_direct" || stall.walletMode === "env_fallback";

  if (!canUseRealCheckout) {
    // 演示点亮模式：触发飞米入灯动画、热度增加与硬件脉冲
    const data = await postStateAction({
      action: "demo_light_stall",
      stallId,
      amount: 1,
      userName: state.userName,
    });
    if (data?.ok) {
      if (stallId !== mushroomStallId && state.selectedStallId === stallId) closeOverlay("detailOverlay");
      mapRenderer?.triggerRiceFlight(stallId, { fromTop: state.riceBag > 0, label: "🌾 收到一粒稻米" });
      state.riceBag = Math.max(0, state.riceBag - 1);
      saveUserLocal();
      updateHeaderWallet(false);
      showToast(`🌾 已为「${stall.name}」送出稻米点亮风灯！（绑定 xjdao.net 密钥后可跳转真实收银台）`);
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
        userName: state.userName,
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
  openOverlay("taskOverlay");
}

function renderTaskModalContent() {
  const select = document.getElementById("taskStallSelect");
  select.innerHTML = state.stalls
    .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.icon || "🏮")} ${escapeHtml(s.name)}</option>`)
    .join("");

  const container = document.getElementById("taskListContainer");
  if (!state.tasks.length) {
    container.innerHTML = `<div class="meta">暂无互助任务，点击上方发布第一条吧！</div>`;
    return;
  }

  container.innerHTML = state.tasks
    .map((t) => {
      const isOpen = t.status === "open";
      return `
        <div class="task-card ${isOpen ? "" : "done"}">
          <div style="flex:1;">
            <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
              <span class="task-tag">${escapeHtml(t.tag || "现场搭把手")}</span>
              <span style="font-size:12.5px;font-weight:600;color:var(--moss-dark);">
                ${escapeHtml(t.stallIcon || "🏮")} ${escapeHtml(t.stallName)}
              </span>
            </div>
            <div class="task-title">${escapeHtml(t.title)}</div>
            <div class="task-perk">🎁 线下回馈：${escapeHtml(t.perk || "摊主当面致谢")}</div>
          </div>
          <div>
            ${
              isOpen
                ? `<button type="button" class="gold accept-task-btn" data-task-id="${escapeHtml(t.id)}">
                    接受任务 · +${t.reward}🌾
                  </button>`
                : `<span class="node-pill">✓ ${escapeHtml(t.acceptedBy || "已接")} 已领 +${t.reward}🌾</span>`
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
    userName: state.userName,
  });
  if (!res?.ok) return;
  if (res.alreadyAccepted) {
    showToast("该互助任务刚刚已被其他伙伴接下啦");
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

  // 在地图上触发从该摊位飞向顶栏米袋的金色稻米动画
  mapRenderer?.triggerRiceFlight(res.task.stallId, {
    reverse: true,
    count: Math.min(6, reward + 1),
    label: `🤝 互助达成 +${reward}🌾`,
  });
  showToast(`🎉 已接受「${res.task.stallName}」互助任务！稻米 +${reward} 粒已入袋`);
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
    document.getElementById("newTaskFormBox").style.display = "none";
    closeOverlay("taskOverlay");
    if (res.broadcast) {
      enqueueTaskBroadcast(res.broadcast);
    }
    mapRenderer?.addRipple(
      mapRenderer.width * 0.5,
      mapRenderer.height * 0.45,
      "#d4943a"
    );
  }
}

// 独立扫码入驻立牌（支持携带指定空展位号，如 ?mode=onboard&booth=A02）
function openQrStandeeModal(boothId = "") {
  const cleanBooth = typeof boothId === "string" ? boothId : "";
  state.preferredBoothId = cleanBooth;
  const onboardUrl = cleanBooth
    ? `${window.location.origin}/?mode=onboard&booth=${encodeURIComponent(cleanBooth)}`
    : `${window.location.origin}/?mode=onboard`;
  document.getElementById("onboardDirectUrl").textContent = onboardUrl;
  const canvas = document.getElementById("onboardQrCanvas");
  drawQRToCanvas(canvas, onboardUrl, {
    pixelSize: 240,
    margin: 3,
    darkColor: "#1f3126",
    lightColor: "#ffffff",
  });
  openOverlay("qrStandeeOverlay");
}

function downloadStandeeImage() {
  const onboardUrl = `${window.location.origin}/?mode=onboard`;
  const out = document.createElement("canvas");
  out.width = 720;
  out.height = 960;
  const ctx = out.getContext("2d");

  ctx.fillStyle = "#f5f2ea";
  ctx.fillRect(0, 0, 720, 960);
  ctx.strokeStyle = "#4b6e58";
  ctx.lineWidth = 6;
  ctx.strokeRect(28, 28, 664, 904);
  ctx.strokeStyle = "#c98f36";
  ctx.lineWidth = 2;
  ctx.strokeRect(40, 40, 640, 880);

  ctx.fillStyle = "#2f4b3a";
  ctx.font = 'bold 42px "Songti SC", serif';
  ctx.textAlign = "center";
  ctx.fillText("乡集志 · 摊主极速入驻", 360, 128);

  ctx.fillStyle = "#647569";
  ctx.font = "22px sans-serif";
  ctx.fillText("大理乡建市集活地图 · 扫码 10 秒点亮你的风物灯笼", 360, 176);

  const qrTemp = document.createElement("canvas");
  drawQRToCanvas(qrTemp, onboardUrl, {
    pixelSize: 440,
    margin: 3,
    darkColor: "#1f3126",
    lightColor: "#ffffff",
  });
  ctx.drawImage(qrTemp, 140, 230, 440, 440);

  ctx.fillStyle = "#2f4b3a";
  ctx.font = "bold 24px sans-serif";
  ctx.fillText("微信 / 手机相机扫码直达入驻表单", 360, 738);

  ctx.fillStyle = "#8a5a14";
  ctx.font = "19px sans-serif";
  ctx.fillText("支持绑定个人 xjdao.net 收款密钥 · 稻米 100% 直达摊主钱包", 360, 782);

  ctx.fillStyle = "#647569";
  ctx.font = "15px monospace";
  ctx.fillText(onboardUrl, 360, 845);

  const a = document.createElement("a");
  a.download = "乡集志-摊主扫码入驻立牌.png";
  a.href = out.toDataURL("image/png");
  a.click();
}

// 摊主扫码直达入驻表单 + 确定性宣纸风物海报
function openOnboardModal(standaloneScanMode = false, presetBooth = "") {
  const targetBooth = presetBooth || state.preferredBoothId || "";
  document.getElementById("returnUrlHint").textContent = `${window.location.origin}/rice/return`;
  document.getElementById("onboardModePill").textContent = standaloneScanMode
    ? `📱 扫码极速入驻表单${targetBooth ? `（已锁定展位 ${targetBooth}）` : ""} · 填完即刻同步大屏`
    : "供给端 · 10秒极速出摊";

  // 填充空闲标准展位下拉框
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

  if (standaloneScanMode) {
    document.body.classList.add("scan-onboard-mode");
  }
  openOverlay("onboardOverlay");
}

function exitOnboardModal() {
  const wasScanMode = document.body.classList.contains("scan-onboard-mode");
  document.body.classList.remove("scan-onboard-mode");
  closeOverlay("onboardOverlay");
  if (wasScanMode) {
    window.history.replaceState({}, "", "/");
    setTimeout(() => {
      mapRenderer?.resize();
      renderAll();
    }, 30);
  }
}

async function handleSubmitStall() {
  const name = document.getElementById("fName").value.trim();
  const boothId = document.getElementById("fBoothId").value.trim();
  const ownerName = document.getElementById("fOwner").value.trim() || state.userName;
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
    paymentKey,
    firstTaskTitle,
  });

  if (!res?.ok || !res.stall) return;

  drawStallPoster(res.stall);
  showToast(`🎉 「${res.stall.name}」已上架活地图并生成专属风物海报！`);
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
  box.style.display = "block";

  const W = 720;
  const H = 1000;
  canvas.width = W;
  canvas.height = H;

  // 宣纸温润底色 + 细腻暗纹
  ctx.fillStyle = "#f6f3ea";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(75, 110, 88, 0.04)";
  for (let y = 0; y < H; y += 24) {
    for (let x = (y % 48 === 0 ? 0 : 12); x < W; x += 24) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // 宋锦双线边框
  ctx.strokeStyle = "#3a5946";
  ctx.lineWidth = 5;
  ctx.strokeRect(28, 28, W - 56, H - 56);
  ctx.strokeStyle = "#c98f36";
  ctx.lineWidth = 1.8;
  ctx.strokeRect(40, 40, W - 80, H - 80);

  // 顶部刊头与篆刻红章
  ctx.fillStyle = "#2f4b3a";
  ctx.font = 'bold 22px "Songti SC", serif';
  ctx.fillText("乡集志 · 大理苍洱乡建市集风物档案", 68, 96);

  // 右上角红泥篆刻章
  ctx.fillStyle = "#b54434";
  ctx.fillRect(W - 142, 66, 74, 74);
  ctx.strokeStyle = "#fff6f0";
  ctx.lineWidth = 2;
  ctx.strokeRect(W - 136, 72, 62, 62);
  ctx.fillStyle = "#fff8f2";
  ctx.font = 'bold 20px "Songti SC", serif';
  ctx.fillText("乡建", W - 125, 100);
  ctx.fillText("共创", W - 125, 124);

  // 来源公社胶囊
  ctx.fillStyle = "#e3ece4";
  ctx.fillRect(68, 126, 440, 42);
  ctx.fillStyle = "#2f4b3a";
  ctx.font = "600 19px sans-serif";
  ctx.fillText(`${stall.node} · ${stall.distance}`, 84, 154);

  // 摊位主标题
  ctx.fillStyle = "#1f3126";
  ctx.font = 'bold 48px "Songti SC", serif';
  ctx.fillText(`${stall.icon || "🏮"} ${stall.name}`, 68, 246);

  // 金色分隔线与主理人信息
  ctx.fillStyle = "#c98f36";
  ctx.fillRect(68, 274, 150, 5);
  ctx.fillStyle = "#647569";
  ctx.font = "19px sans-serif";
  ctx.fillText(
    `展位号：${stall.boothId || "A01"}  |  主理人：${stall.ownerName || "乡建伙伴"}  |  品类：${stall.category}`,
    68,
    314
  );

  // 风物故事自动优雅折行
  ctx.fillStyle = "#293d31";
  ctx.font = '26px "Songti SC", serif';
  const lines = wrapCanvasLines(ctx, stall.story, W - 136);
  let ty = 382;
  lines.slice(0, 7).forEach((ln) => {
    ctx.fillText(ln, 68, ty);
    ty += 44;
  });

  // 底部扫码直达卡片区
  ctx.fillStyle = "#2f4b3a";
  ctx.fillRect(68, 720, W - 136, 206);

  const stallUrl = `${window.location.origin}/?stall=${encodeURIComponent(stall.id)}`;
  const qrCanvas = document.createElement("canvas");
  drawQRToCanvas(qrCanvas, stallUrl, {
    pixelSize: 152,
    margin: 2,
    darkColor: "#1f3126",
    lightColor: "#ffffff",
  });
  ctx.drawImage(qrCanvas, W - 240, 747, 152, 152);

  ctx.fillStyle = "#fdfaf2";
  ctx.font = 'bold 25px "Songti SC", serif';
  ctx.fillText("扫码进入《乡集志》点亮本摊", 94, 778);
  ctx.fillStyle = "#f2d399";
  ctx.font = "17.5px sans-serif";
  ctx.fillText("🌾 送 1 粒稻米温热风灯 · 接任务结识摊主", 94, 822);
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.font = "15px sans-serif";
  ctx.fillText(
    stall.walletMode === "vendor_direct"
      ? "✓ 已直连摊主个人 xjdao 钱包，散集后长期连接"
      : "让每一次线下市集偶遇，生长为去中心化长期互助",
    94,
    864
  );
}

// 纯文字「分享到乡建 DAO 社区动态」弹窗
function openShareModal(stallId = null) {
  state.sharingStallId = stallId;
  const stall = stallId ? state.stalls.find((s) => s.id === stallId) : null;
  const input = document.getElementById("shareTextInput");
  const linkedBox = document.getElementById("shareLinkedStallBox");

  if (stall) {
    input.value = `在大理《乡集志》市集偶遇了来自「${stall.node}」的【${stall.name}】${stall.icon}！${stall.story.slice(0, 68)} 欢迎大家用稻米点亮支持～ #乡建DAO #苍洱市集`;
    linkedBox.style.display = "block";
    linkedBox.innerHTML = `
      <div class="ledger-item-top"><span>关联摊位卡片：${escapeHtml(stall.icon)} ${escapeHtml(stall.name)}</span><span>${escapeHtml(stall.node)}</span></div>
      <div class="ledger-item-sub">${escapeHtml(window.location.origin)}/?stall=${escapeHtml(stall.id)}</div>
    `;
  } else {
    input.value = `正在大理逛《乡集志》乡建市集！五湖四海的合作社与新农人聚在苍山洱海间，做互助任务还能领稻米点亮摊头风灯 🌾 #乡建DAO`;
    linkedBox.style.display = "none";
  }

  document.getElementById("shareCharCount").textContent = `${[...input.value].length} / 300`;
  openOverlay("shareOverlay");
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

  const res = await postStateAction({
    action: "share_post",
    author: state.userName,
    stallId: stall?.id || null,
    stallName: stall?.name || "",
    text,
  });

  if (res?.ok) {
    closeOverlay("shareOverlay");
    showToast("📢 动态文字已提交！（正式版接入 xjdao OAuth 后将同步直发社区动态流）");
  }
}

// 缘分盲盒聚光灯漫游 + 签文弹窗
function handleBlindBox() {
  const list = getFilteredStalls();
  if (!list.length) {
    showToast("当前分类没有可抽取的摊位，先切回「全部风物」试试");
    return;
  }
  showToast("🎲 聚光灯正在苍洱市集间寻访今日有缘摊主…");
  mapRenderer?.runBlindBoxSpotlight((picked) => {
    const quote = FORTUNE_QUOTES[Math.floor(Math.random() * FORTUNE_QUOTES.length)];
    const box = document.getElementById("fortuneCardBox");
    box.innerHTML = `
      <div class="fortune-stamp">苍洱赶集 · 上上缘签</div>
      <h3 style="font-family:var(--serif);font-size:24px;margin:6px 0;">
        ${escapeHtml(picked.icon || "🏮")} ${escapeHtml(picked.name)}
      </h3>
      <div class="meta" style="margin-bottom:12px;">${escapeHtml(picked.node)} · ${escapeHtml(picked.distance)}</div>
      <p style="font-family:var(--serif);font-size:15.5px;line-height:1.75;color:var(--ink);margin:12px 0;">
        「${escapeHtml(quote)}」
      </p>
      <div class="actions-row">
        <button type="button" id="closeFortuneOnlyBtn">收下签文</button>
        <button type="button" class="gold" id="goFortuneStallBtn">去逛逛这家摊位 →</button>
      </div>
    `;
    document.getElementById("closeFortuneOnlyBtn").onclick = () => closeOverlay("fortuneOverlay");
    document.getElementById("goFortuneStallBtn").onclick = () => {
      closeOverlay("fortuneOverlay");
      openStallDetail(picked.id);
    };
    openOverlay("fortuneOverlay");
  });
}

// 角色切换面板
function openRoleModal() {
  const container = document.getElementById("personaList");
  container.innerHTML = PERSONAS.map(
    (p) => `
    <div class="task-card" style="padding:10px 14px;cursor:pointer;" data-persona="${escapeHtml(p.name)}">
      <div>
        <div style="font-weight:600;">👤 ${escapeHtml(p.name)}</div>
        <div class="meta">${escapeHtml(p.tag)}</div>
      </div>
      <span class="node-pill">${state.userName === p.name ? "当前使用" : "切换"}</span>
    </div>
  `
  ).join("");

  container.querySelectorAll("[data-persona]").forEach((el) => {
    el.addEventListener("click", () => {
      state.userName = el.dataset.persona;
      saveUserLocal();
      updateHeaderWallet(false);
      closeOverlay("roleOverlay");
      showToast(`已切换体验身份为：${state.userName}`);
    });
  });

  openOverlay("roleOverlay");
}

function openOverlay(id) {
  document.getElementById(id)?.classList.add("open");
}

function closeOverlay(id) {
  document.getElementById(id)?.classList.remove("open");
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
  if (Array.isArray(data.boothSlots) && data.boothSlots.length) state.boothSlots = data.boothSlots;
  if (Array.isArray(data.stalls)) state.stalls = data.stalls;
  if (Array.isArray(data.tasks)) state.tasks = data.tasks;
  if (Array.isArray(data.flows)) state.flows = data.flows;
  if (data.pulses) state.pulses = data.pulses;

  if (Array.isArray(data.broadcasts) && data.broadcasts.length) {
    if (isInitial) {
      // 首次进入页面：记录历史广播，仅将最新一条在 1.2 秒后轻柔弹出一次，展示约 3 秒自动淡出效果
      data.broadcasts.slice(1).forEach((b) => state.seenBroadcastIds.add(b.id));
      const latest = data.broadcasts[0];
      setTimeout(() => enqueueTaskBroadcast(latest), 1100);
    } else {
      // 轮询发现其他手机新发布的互助任务：主界面立即弹出 3 秒广播！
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
      // 先将刚自己生成的广播标记或交由调用方触发，避免重复入队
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
  // 点击背景蒙层关闭
  document.querySelectorAll(".overlay").forEach((ov) => {
    ov.addEventListener("click", (e) => {
      if (e.target === ov) ov.classList.remove("open");
    });
  });
  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.close === "onboardOverlay") {
        exitOnboardModal();
      } else {
        closeOverlay(btn.dataset.close);
      }
    });
  });

  document.getElementById("userRoleBtn").onclick = openRoleModal;
  document.getElementById("saveCustomRoleBtn").onclick = () => {
    const v = document.getElementById("customRoleInput").value.trim();
    if (!v) return;
    state.userName = v.slice(0, 20);
    saveUserLocal();
    updateHeaderWallet(false);
    closeOverlay("roleOverlay");
    showToast(`已切换身份为：${state.userName}`);
  };

  document.getElementById("openTasksBtn").onclick = openTaskModal;
  document.getElementById("toggleNewTaskFormBtn").onclick = () => {
    const box = document.getElementById("newTaskFormBox");
    box.style.display = box.style.display === "none" ? "block" : "none";
  };
  document.getElementById("submitNewTaskBtn").onclick = handleCreateTask;

  // 点击顶栏唯一的「+ 摊主入驻」按钮 → 弹出入驻二维码，扫码后进入表单页
  document.getElementById("openOnboardBtn").onclick = () => openQrStandeeModal("");
  document.getElementById("downloadStandeeBtn").onclick = downloadStandeeImage;
  document.getElementById("jumpToOnboardBtn").onclick = () => {
    closeOverlay("qrStandeeOverlay");
    openOnboardModal(false, state.preferredBoothId);
  };

  document.getElementById("submitStallBtn").onclick = handleSubmitStall;
  document.getElementById("downloadPosterBtn").onclick = () => {
    const canvas = document.getElementById("posterCanvas");
    const a = document.createElement("a");
    a.download = "乡集志-风物海报.png";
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
    mapRenderer?.triggerRiceFlight(targetId, { label: "🏮 硬件脉冲已触发" });
    showToast(`⚡ 已向「${targetId}」发送实体摊头灯笼亮灯脉冲！`);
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

  // 双尺度视图切换（苍洱市集现场 ↔ 全国乡建溯源）
  document.getElementById("viewModeSwitch").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    document.querySelectorAll("#viewModeSwitch .seg-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.viewMode = btn.dataset.mode;
    renderAll();
  });

  // 互助流转脉络开关
  document.getElementById("toggleFlowsBtn").onclick = (e) => {
    state.showFlows = !state.showFlows;
    e.currentTarget.classList.toggle("active", state.showFlows);
    renderAll();
  };

  // 时间余温衰减滑块（联动昼夜光影）
  document.getElementById("decaySlider").addEventListener("input", (e) => {
    state.simDays = Number(e.target.value);
    document.getElementById("decayLabel").textContent =
      state.simDays === 0 ? "今天" : `${state.simDays} 天后`;
    renderAll();
  });
}

async function init() {
  const qs = new URLSearchParams(window.location.search);
  const classic = qs.get("view") === "market" || qs.get("mode") === "onboard";
  guide.hidden = classic;
  document.querySelector(".app").hidden = !classic;
  for (const pin of guidePins) pin.onclick = () => openStallDetail(pin.dataset.stall);
  if (classic) {
    mapRenderer = new CangErMapRenderer({
      canvas: document.getElementById("mapCanvasSurface"),
      pinsContainer: document.getElementById("pinsLayer"),
      onSelectStall: (stallId) => openStallDetail(stallId),
      onSelectEmptyBooth: (boothId) => openQrStandeeModal(boothId),
      calcHeat: calcEffectiveHeat,
    });
  }

  bindGlobalUI();
  updateHeaderWallet(false);

  // 1. 检测 xjdao.net 测试站环境状态
  try {
    const r = await fetch("/api/config");
    const cfg = await r.json();
    state.riceConfig = cfg;
    const badge = document.getElementById("envBadge");
    if (cfg.configured) {
      badge.textContent = "🟢 已连 xjdao.net 测试站";
      badge.classList.add("live");
    } else {
      badge.textContent = "🟡 测试站待配密钥（支持摊主独立绑码）";
    }
  } catch {}

  // 2. 拉取初始共享状态
  await fetchServerState(true);

  // 3. 解析 URL 直达路由：扫码入驻专码 (?mode=onboard)、扫码直达摊位 (?stall=...)、稻米支付回调 (?rice_status=...)
  const mode = qs.get("mode");
  const boothParam = qs.get("booth") || "";
  const targetStall = qs.get("stall");
  const riceStatus = qs.get("rice_status");
  const litStall = qs.get("lit_stall");
  const txId = qs.get("tx_id");
  const walletMode = qs.get("wallet_mode");

  if (mode === "onboard") {
    openOnboardModal(true, boothParam);
  } else if (targetStall) {
    openStallDetail(targetStall);
  }

  if (riceStatus === "succeeded" && litStall) {
    const s = state.stalls.find((x) => x.id === litStall);
    setTimeout(() => {
      mapRenderer?.triggerRiceFlight(litStall, {
        count: 6,
        label: "🌾 xjdao 支付成功！",
      });
      if (s) openStallDetail(litStall);
      const destMsg =
        walletMode === "vendor_direct" ? "稻米已直达摊主个人钱包" : "测试站核验通过";
      showToast(
        `🌾 支付成功！已点亮「${s?.name || litStall}」（${destMsg}${txId ? ` · 交易号 ${txId.slice(0, 8)}…` : ""}）`
      );
    }, 350);
    window.history.replaceState({}, "", "/");
  } else if (riceStatus && riceStatus !== "succeeded") {
    showToast(`xjdao.net 支付回跳状态：${riceStatus}`);
    window.history.replaceState({}, "", "/");
  }

  // 4. 每 3.2 秒轻量同步多端状态（台下手机扫码入驻或发新任务，大屏自动亮灯并弹出 3 秒广播）
  setInterval(() => {
    if (!document.hidden) fetchServerState(false);
  }, 3200);
}

init();
