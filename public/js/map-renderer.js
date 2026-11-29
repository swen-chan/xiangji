// 乡集 · 双尺度活舆图渲染引擎（HTML5 Canvas 2D + DOM 展位层实时同步）
// 1. 市集展位图（微观场地尺度）：两纵两横青石板主街 + 4×3 标准棉麻木棚展位格 (A01~C04) + 院落林木
// 2. 乡建溯源图（宏观地理尺度）：全国乡建公社跨越山海汇聚大理的迁徙流光弧线
// 3. 摊位自身余温光晕衰减、摊际互助流转脉络、投米入灯粒子涟漪与缘分盲盒聚光灯

import { ico, resolveStallIconName } from "./icons.js";

export const DEFAULT_BOOTH_SLOTS = [
  { boothId: "A01", x: 18.5, y: 22.0 },
  { boothId: "A02", x: 42.5, y: 22.0 },
  { boothId: "A03", x: 57.5, y: 22.0 },
  { boothId: "A04", x: 81.5, y: 22.0 },
  { boothId: "B01", x: 18.5, y: 49.0 },
  { boothId: "B02", x: 42.5, y: 49.0 },
  { boothId: "B03", x: 57.5, y: 49.0 },
  { boothId: "B04", x: 81.5, y: 49.0 },
  { boothId: "C01", x: 18.5, y: 75.5 },
  { boothId: "C02", x: 42.5, y: 75.5 },
  { boothId: "C03", x: 57.5, y: 75.5 },
  { boothId: "C04", x: 81.5, y: 75.5 },
];

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// 计算某摊位在「全国乡建溯源视图」中的归一化坐标 (0~100%)
export function getOriginCoords(stall, index = 0) {
  const km = Math.max(2, Number(stall.distanceKm) || 80);
  const normR = clamp(Math.log10(km + 2) / Math.log10(2400), 0.24, 0.94);
  const angleDeg =
    typeof stall.originAngle === "number" ? stall.originAngle : -140 + index * 58;
  const rad = (angleDeg * Math.PI) / 180;
  const rx = 38 * normR;
  const ry = 34 * normR;
  return {
    x: clamp(50 + Math.cos(rad) * rx, 13, 87),
    y: clamp(51 + Math.sin(rad) * ry, 17, 83),
  };
}

export class CangErMapRenderer {
  constructor({ canvas, pinsContainer, onSelectStall, onSelectEmptyBooth, calcHeat }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.pinsContainer = pinsContainer;
    this.onSelectStall = onSelectStall;
    this.onSelectEmptyBooth = onSelectEmptyBooth;
    this.calcHeat = calcHeat;

    this.width = 960;
    this.height = 540;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.boothSlots = DEFAULT_BOOTH_SLOTS;
    this.allStalls = [];
    this.stalls = [];
    this.flows = [];
    this.pulses = {};
    this.selectedId = null;

    this.mode = "local"; // "local" | "origin"
    this.morphT = 0; // 0 -> 市集展位平面图, 1 -> 全国乡建溯源图
    this.simDays = 0;
    this.showFlows = true;

    this.pointer = { x: 0.5, y: 0.5, targetX: 0.5, targetY: 0.5 };
    this.pinElements = new Map();
    this.emptySlotElements = new Map();

    // 纸面轻柔漂浮的麦芒微粒
    this.ambientParticles = Array.from({ length: 24 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.45) * 0.0002,
      vy: -(0.00014 + Math.random() * 0.00026),
      size: 1.2 + Math.random() * 1.6,
      phase: i * 0.7,
    }));

    this.flights = [];
    this.ripples = [];
    this.floatingTexts = [];
    this.spotlight = null;

    this._bindEvents();
    this.resize();
    this._startLoop();
  }

  _bindEvents() {
    const parent = this.canvas.parentElement;
    window.addEventListener("resize", () => this.resize());
    parent.addEventListener("pointermove", (e) => {
      const rect = parent.getBoundingClientRect();
      this.pointer.targetX = clamp((e.clientX - rect.left) / rect.width, 0, 1);
      this.pointer.targetY = clamp((e.clientY - rect.top) / rect.height, 0, 1);
    });
    parent.addEventListener("pointerleave", () => {
      this.pointer.targetX = 0.5;
      this.pointer.targetY = 0.5;
    });
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.width = Math.max(320, Math.round(rect.width));
    this.height = Math.max(400, Math.round(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  setState({ boothSlots, allStalls, stalls, flows, pulses, selectedId, simDays, mode, showFlows }) {
    if (Array.isArray(boothSlots) && boothSlots.length) this.boothSlots = boothSlots;
    if (Array.isArray(allStalls)) this.allStalls = allStalls;
    if (Array.isArray(stalls)) this.stalls = stalls;
    if (Array.isArray(flows)) this.flows = flows;
    if (pulses) this.pulses = pulses;
    if (selectedId !== undefined) this.selectedId = selectedId;
    if (typeof simDays === "number") this.simDays = simDays;
    if (mode) this.mode = mode;
    if (typeof showFlows === "boolean") this.showFlows = showFlows;
    this._syncDomPins();
  }

  _getParallaxOffset() {
    const factor = 1 - this.morphT * 0.6;
    return {
      dx: (this.pointer.x - 0.5) * -6 * factor,
      dy: (this.pointer.y - 0.5) * -4 * factor,
    };
  }

  getStallScreenPos(stall, index = 0) {
    const orig = getOriginCoords(stall, index);
    const px = lerp(stall.x, orig.x, this.morphT);
    const py = lerp(stall.y, orig.y, this.morphT);
    const { dx, dy } = this._getParallaxOffset();
    return {
      x: (px / 100) * this.width + dx,
      y: (py / 100) * this.height + dy,
      pctX: px,
      pctY: py,
    };
  }

  _syncDomPins() {
    const activeIds = new Set(this.stalls.map((s) => s.id));
    for (const [id, el] of this.pinElements.entries()) {
      if (!activeIds.has(id)) {
        el.remove();
        this.pinElements.delete(id);
      }
    }

    this.stalls.forEach((s, idx) => {
      let el = this.pinElements.get(s.id);
      if (!el) {
        el = document.createElement("button");
        el.type = "button";
        el.className = "stall-pin";
        el.innerHTML = `
          <div class="lantern">
            <span class="lantern-icon"></span>
            <span class="heat-flame" data-heat="">
              <span class="heat-flame-scale">
                <svg viewBox="0 0 24 28" aria-hidden="true">
                  <path class="flame-outer" d="M12.6 1.8C13.2 6.2 19.8 9.3 19.8 16.4C19.8 21.4 16.2 25.4 11.8 25.4C7.2 25.4 4.2 21.6 4.2 17.1C4.2 13.5 6.3 10.6 7.8 8.9C7.5 11.1 8.6 12.4 9.7 12.6C8.8 9.2 10.3 4.8 12.6 1.8Z"/>
                  <path class="flame-inner" d="M12.1 11.4C13.2 13.7 15.6 15.2 15.6 18.5C15.6 21.1 13.9 23.1 11.8 23.1C9.7 23.1 8.2 21.3 8.2 19.0C8.2 16.8 9.9 14.7 12.1 11.4Z"/>
                </svg>
              </span>
            </span>
            <span class="wallet-dot" title="已直连摊主个人 xjdao 钱包"></span>
          </div>
          <div class="stall-label">
            <span class="stall-name-txt"></span>
            <span class="stall-sub-txt"></span>
          </div>
        `;
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          this.onSelectStall?.(s.id);
        });
        this.pinsContainer.appendChild(el);
        this.pinElements.set(s.id, el);
      }

      const eff = this.calcHeat(s);
      const isHot = eff >= 6.5;
      const isFading = eff < 3.2;
      const isSelected = this.selectedId === s.id;
      const hwActive = Boolean(this.pulses?.[s.id]?.active);

      el.className = [
        "stall-pin",
        isHot ? "hot" : isFading ? "fading" : "warm",
        isSelected ? "selected" : "",
        hwActive ? "hw-lit" : "",
      ]
        .filter(Boolean)
        .join(" ");

      el.setAttribute("aria-label", `${s.boothId ? `${s.boothId} 展位 · ` : ""}${s.name}`);

      const lantern = el.querySelector(".lantern");
      lantern.style.boxShadow = isHot
        ? `0 6px 18px rgba(180, 120, 32, 0.24)`
        : `0 4px 10px rgba(24, 38, 29, 0.1)`;

      // 默认只以火苗大小区分冷热；鼠标移到火苗上时悬浮显示具体热度值（如 7.5、3.6）
      const flameScale = clamp(0.54 + eff * 0.056, 0.54, 1.36);
      const flameEl = el.querySelector(".heat-flame");
      const flameScaleEl = el.querySelector(".heat-flame-scale");
      if (flameEl) {
        flameEl.dataset.heat = eff.toFixed(1);
      }
      if (flameScaleEl) {
        flameScaleEl.style.transform = `scale(${flameScale.toFixed(2)})`;
      }

      el.style.opacity = clamp(0.45 + eff / 10, 0.45, 1).toFixed(2);

      const iconWrap = el.querySelector(".lantern-icon");
      const iconName = resolveStallIconName(s);
      if (iconWrap && iconWrap.dataset.ico !== iconName) {
        iconWrap.dataset.ico = iconName;
        iconWrap.innerHTML = ico(iconName);
      }

      el.querySelector(".wallet-dot").style.display =
        s.walletMode === "vendor_direct" ? "block" : "none";
      el.querySelector(".stall-name-txt").textContent = s.name;
      el.querySelector(".stall-sub-txt").textContent =
        this.morphT > 0.55 ? s.originLabel || s.node : "";

      const pos = this.getStallScreenPos(s, idx);
      el.style.left = `${pos.x.toFixed(1)}px`;
      el.style.top = `${pos.y.toFixed(1)}px`;
    });

    // 同步未入驻的空闲固定展位交互热区（点击空展位直接弹出该展位的扫码入驻码）
    const occupiedBooths = new Set(
      (this.allStalls.length ? this.allStalls : this.stalls)
        .map((s) => s.boothId)
        .filter(Boolean)
    );
    const vacantSlots = this.boothSlots.filter((b) => !occupiedBooths.has(b.boothId));
    const vacantIds = new Set(vacantSlots.map((b) => b.boothId));

    for (const [bId, el] of this.emptySlotElements.entries()) {
      if (!vacantIds.has(bId)) {
        el.remove();
        this.emptySlotElements.delete(bId);
      }
    }

    vacantSlots.forEach((slot) => {
      let el = this.emptySlotElements.get(slot.boothId);
      if (!el) {
        el = document.createElement("button");
        el.type = "button";
        el.className = "empty-booth-pin";
        el.innerHTML = `
          <span class="empty-booth-code">${slot.boothId}</span>
          <span class="empty-booth-txt">+ 虚位待入驻</span>
        `;
        el.title = `点击生成 ${slot.boothId} 展位专属入驻二维码`;
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          this.onSelectEmptyBooth?.(slot.boothId);
        });
        this.pinsContainer.appendChild(el);
        this.emptySlotElements.set(slot.boothId, el);
      }
    });
  }

  triggerRiceFlight(stallId, options = {}) {
    const idx = this.stalls.findIndex((s) => s.id === stallId);
    if (idx === -1) return;
    const stall = this.stalls[idx];
    const target = this.getStallScreenPos(stall, idx);

    const reverse = Boolean(options.reverse);
    const bagAnchor = { x: this.width * 0.78, y: 18 };
    const userAnchor = { x: this.width * 0.5, y: this.height - 24 };

    const start = reverse ? target : options.fromTop ? bagAnchor : userAnchor;
    const end = reverse ? bagAnchor : target;
    const ctrlX = (start.x + end.x) / 2 + (Math.random() - 0.5) * 100;
    const ctrlY = Math.min(start.y, end.y) - 85 - Math.random() * 35;

    const count = Math.min(6, Math.max(3, Number(options.count) || 4));
    for (let i = 0; i < count; i++) {
      this.flights.push({
        sx: start.x + (Math.random() - 0.5) * 14,
        sy: start.y + (Math.random() - 0.5) * 10,
        cx: ctrlX + (Math.random() - 0.5) * 30,
        cy: ctrlY + (Math.random() - 0.5) * 24,
        ex: end.x,
        ey: end.y,
        t: -i * 0.08,
        speed: 0.022 + Math.random() * 0.006,
        trail: [],
        onArrive:
          i === 0
            ? () => {
                this.addRipple(target.x, target.y, options.color || "#d89c3e");
                if (options.label) {
                  this.floatingTexts.push({
                    x: target.x,
                    y: target.y - 28,
                    text: options.label,
                    alpha: 1,
                    vy: -0.7,
                  });
                }
              }
            : null,
      });
    }
  }

  addRipple(x, y, color = "#d89c3e") {
    for (let k = 0; k < 2; k++) {
      this.ripples.push({
        x,
        y,
        r: 12 + k * 8,
        maxR: 74 + k * 26,
        alpha: 0.85 - k * 0.2,
        color,
      });
    }
  }

  runBlindBoxSpotlight(onPicked) {
    if (!this.stalls.length) return;
    const winnerIdx = Math.floor(Math.random() * this.stalls.length);
    const sequence = [];
    const hops = Math.min(7, Math.max(5, this.stalls.length + 1));
    for (let i = 0; i < hops - 1; i++) {
      sequence.push((winnerIdx + i + 1) % this.stalls.length);
    }
    sequence.push(winnerIdx);

    const firstPos = this.getStallScreenPos(this.stalls[sequence[0]], sequence[0]);
    this.spotlight = {
      x: firstPos.x,
      y: firstPos.y,
      targetX: firstPos.x,
      targetY: firstPos.y,
      radius: 70,
    };

    let step = 0;
    const advance = () => {
      const sIdx = sequence[step];
      const stall = this.stalls[sIdx];
      const pos = this.getStallScreenPos(stall, sIdx);
      if (this.spotlight) {
        this.spotlight.targetX = pos.x;
        this.spotlight.targetY = pos.y;
      }
      this.addRipple(pos.x, pos.y, "#e3b35a");

      step++;
      if (step < sequence.length) {
        setTimeout(advance, 210 + step * 55);
      } else {
        setTimeout(() => {
          this.addRipple(pos.x, pos.y, "#c98b2d");
          this.floatingTexts.push({
            x: pos.x,
            y: pos.y - 34,
            text: "今日有缘展位",
            alpha: 1,
            vy: -0.5,
          });
          setTimeout(() => {
            this.spotlight = null;
            onPicked?.(stall);
          }, 450);
        }, 340);
      }
    };
    advance();
  }

  _startLoop() {
    const tick = (ts) => {
      this._renderFrame(ts * 0.001);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  _renderFrame(time) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    const targetMorph = this.mode === "origin" ? 1 : 0;
    this.morphT = lerp(this.morphT, targetMorph, 0.09);
    if (Math.abs(this.morphT - targetMorph) < 0.002) this.morphT = targetMorph;

    this.pointer.x = lerp(this.pointer.x, this.pointer.targetX, 0.08);
    this.pointer.y = lerp(this.pointer.y, this.pointer.targetY, 0.08);

    const { dx, dy } = this._getParallaxOffset();

    // 更新已入驻摊位 DOM 位置
    this.stalls.forEach((s, idx) => {
      const el = this.pinElements.get(s.id);
      if (!el) return;
      const pos = this.getStallScreenPos(s, idx);
      el.style.left = `${pos.x.toFixed(1)}px`;
      el.style.top = `${pos.y.toFixed(1)}px`;
      const sub = el.querySelector(".stall-sub-txt");
      if (sub) sub.textContent = this.morphT > 0.55 ? s.originLabel || s.node : "";
    });

    // 更新空闲展位热区位置（切换到全国溯源视图时平滑隐藏）
    for (const [bId, el] of this.emptySlotElements.entries()) {
      const slot = this.boothSlots.find((b) => b.boothId === bId);
      if (!slot) continue;
      el.style.left = `${((slot.x / 100) * w + dx).toFixed(1)}px`;
      el.style.top = `${((slot.y / 100) * h + dy).toFixed(1)}px`;
      const vis = clamp(1 - this.morphT * 2.2, 0, 1);
      el.style.opacity = vis.toFixed(2);
      el.style.pointerEvents = vis > 0.5 ? "auto" : "none";
    }

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 温润宣纸院落底色
    ctx.fillStyle = "#e8efe3";
    ctx.fillRect(0, 0, w, h);

    // 1A. 集市展位平面图（两纵两横步道 + 4×3 标准展位格）
    if (this.morphT < 0.99) {
      ctx.save();
      ctx.globalAlpha = 1 - this.morphT;
      this._drawMarketFairground(ctx, w, h, time, dx, dy);
      ctx.restore();
    }

    // 1B. 全国乡建节点溯源图
    if (this.morphT > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.morphT;
      ctx.fillStyle = "#f4f2e8";
      ctx.fillRect(0, 0, w, h);
      this._drawOriginNetwork(ctx, w, h, time);
      ctx.restore();
    }

    // 2. 摊际互助流转脉络
    if (this.showFlows) {
      this._drawMutualAidFlows(ctx, time);
    }

    // 3. 摊位自身余温暖晕 + 麦芒微粒
    this._drawLanternHalosAndParticles(ctx, w, h, time);

    // 4. 投米飞行轨迹与涟漪
    this._drawRipplesAndFlights(ctx);

    // 5. 缘分盲盒聚光灯
    if (this.spotlight) {
      this.spotlight.x = lerp(this.spotlight.x, this.spotlight.targetX, 0.22);
      this.spotlight.y = lerp(this.spotlight.y, this.spotlight.targetY, 0.22);
      const maskGrad = ctx.createRadialGradient(
        this.spotlight.x,
        this.spotlight.y,
        18,
        this.spotlight.x,
        this.spotlight.y,
        this.spotlight.radius * 1.65
      );
      maskGrad.addColorStop(0, "rgba(255, 244, 210, 0)");
      maskGrad.addColorStop(0.55, "rgba(255, 224, 150, 0.08)");
      maskGrad.addColorStop(1, "rgba(18, 28, 23, 0.42)");
      ctx.fillStyle = maskGrad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = "rgba(227, 179, 90, 0.88)";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(this.spotlight.x, this.spotlight.y, 46, time * 1.5, time * 1.5 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  _drawMarketFairground(ctx, w, h, time, dx, dy) {
    const padX = Math.max(14, w * 0.036);
    const padTop = 18;
    const padBot = w < 680 ? 98 : 52;
    const courtX = padX + dx * 0.6;
    const courtY = padTop + dy * 0.6;
    const courtW = w - padX * 2;
    const courtH = h - padTop - padBot;

    // 集市主院落地面（温润夯土宣纸色）
    ctx.fillStyle = "#f7f4ea";
    roundRectPath(ctx, courtX, courtY, courtW, courtH, 16);
    ctx.fill();
    ctx.strokeStyle = "#c9c5b4";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // 内嵌木栈围栏细线
    ctx.strokeStyle = "rgba(125, 145, 126, 0.25)";
    ctx.lineWidth = 1;
    ctx.setLineDash([8, 5]);
    roundRectPath(ctx, courtX + 6, courtY + 6, courtW - 12, courtH - 12, 12);
    ctx.stroke();
    ctx.setLineDash([]);

    // ====== 两纵两横青石板主干步道 ======
    const vRoad1X = w * 0.305 + dx;
    const vRoad2X = w * 0.695 + dx;
    const hRoad1Y = h * 0.355 + dy;
    const hRoad2Y = h * 0.625 + dy;
    const vRoadW = Math.max(44, w * 0.062);
    const hRoadH = Math.max(36, h * 0.078);

    ctx.fillStyle = "#e7e2d2";
    ctx.fillRect(courtX + 2, hRoad1Y - hRoadH / 2, courtW - 4, hRoadH);
    ctx.fillRect(courtX + 2, hRoad2Y - hRoadH / 2, courtW - 4, hRoadH);
    ctx.fillRect(vRoad1X - vRoadW / 2, courtY + 2, vRoadW, courtH - 4);
    ctx.fillRect(vRoad2X - vRoadW / 2, courtY + 2, vRoadW, courtH - 4);

    // 中轴窄步道
    const midAisleX = w * 0.5 + dx;
    ctx.fillStyle = "#ede9db";
    ctx.fillRect(midAisleX - 9, courtY + 2, 18, courtH - 4);

    // 步道青石板路缘边线与石砖缝肌理
    ctx.strokeStyle = "rgba(166, 160, 140, 0.48)";
    ctx.lineWidth = 1;
    for (const ry of [hRoad1Y, hRoad2Y]) {
      ctx.beginPath();
      ctx.moveTo(courtX + 6, ry - hRoadH / 2);
      ctx.lineTo(courtX + courtW - 6, ry - hRoadH / 2);
      ctx.moveTo(courtX + 6, ry + hRoadH / 2);
      ctx.lineTo(courtX + courtW - 6, ry + hRoadH / 2);
      ctx.stroke();

      ctx.save();
      ctx.strokeStyle = "rgba(138, 134, 116, 0.3)";
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(courtX + 18, ry);
      ctx.lineTo(courtX + courtW - 18, ry);
      ctx.stroke();
      ctx.restore();
    }

    for (const rx of [vRoad1X, vRoad2X]) {
      ctx.beginPath();
      ctx.moveTo(rx - vRoadW / 2, courtY + 6);
      ctx.lineTo(rx - vRoadW / 2, courtY + courtH - 6);
      ctx.moveTo(rx + vRoadW / 2, courtY + 6);
      ctx.lineTo(rx + vRoadW / 2, courtY + courtH - 6);
      ctx.stroke();

      ctx.save();
      ctx.strokeStyle = "rgba(138, 134, 116, 0.3)";
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(rx, courtY + 20);
      ctx.lineTo(rx, courtY + courtH - 20);
      ctx.stroke();
      ctx.restore();
    }

    // 四个十字街口圆石灯柱节点
    const intersections = [
      [vRoad1X, hRoad1Y],
      [vRoad2X, hRoad1Y],
      [vRoad1X, hRoad2Y],
      [vRoad2X, hRoad2Y],
    ];
    intersections.forEach(([ix, iy], k) => {
      ctx.fillStyle = "#dfd9c5";
      ctx.beginPath();
      ctx.arc(ix, iy, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#c2bba4";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const sway = 0.8 + 0.2 * Math.sin(time * 2.2 + k);
      ctx.fillStyle = `rgba(212, 158, 66, ${(0.35 * sway).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(ix, iy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#b8822e";
      ctx.beginPath();
      ctx.arc(ix, iy, 2.6, 0, Math.PI * 2);
      ctx.fill();
    });

    // 街巷名字题刻（宋体石刻感，无杂乱 Emoji）
    ctx.fillStyle = "rgba(73, 91, 78, 0.82)";
    ctx.font = '600 11.5px "Noto Serif SC", "Songti SC", serif';
    ctx.textAlign = "center";
    ctx.fillText("耕 读 北 街", midAisleX, hRoad1Y + 4);
    ctx.fillText("百 工 南 街", midAisleX, hRoad2Y + 4);

    ctx.save();
    ctx.translate(vRoad1X, h * 0.12 + dy);
    ctx.fillText("苍麓西巷", 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(vRoad2X, h * 0.12 + dy);
    ctx.fillText("洱风东巷", 0, 0);
    ctx.restore();

    // 北门牌坊匾额与南坪共创席标识（纯几何纹饰 + 宋体题字）
    ctx.fillStyle = "#355441";
    roundRectPath(ctx, midAisleX - 64, courtY - 9, 128, 22, 11);
    ctx.fill();
    ctx.fillStyle = "#fdfaf2";
    ctx.font = '600 11.5px "Noto Serif SC", "Songti SC", serif';
    ctx.fillText("乡集北门 · 入口", midAisleX, courtY + 6);

    if (w >= 680) {
      ctx.fillStyle = "#e1eadf";
      roundRectPath(ctx, midAisleX - 72, courtY + courtH - 13, 144, 22, 11);
      ctx.fill();
      ctx.strokeStyle = "#b7c8b6";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = "#263f30";
      ctx.fillText("南坪 · 乡建共创席", midAisleX, courtY + courtH + 2);
    }
    ctx.textAlign = "start";

    // 院角林木树冠几何投影
    const trees = [
      [courtX + 18, courtY + 20, 13],
      [courtX + courtW - 18, courtY + 22, 14],
      [courtX + 20, courtY + courtH - 20, 14],
      [courtX + courtW - 20, courtY + courtH - 20, 13],
      [vRoad1X - vRoadW * 0.72, courtY + 14, 10],
      [vRoad2X + vRoadW * 0.72, courtY + 14, 10],
    ];
    trees.forEach(([tx, ty, tr], idx) => {
      const breeze = Math.sin(time * 1.2 + idx) * 1.2;
      ctx.fillStyle = "rgba(116, 152, 122, 0.42)";
      ctx.beginPath();
      ctx.arc(tx + breeze, ty + 2, tr, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(91, 128, 99, 0.52)";
      ctx.beginPath();
      ctx.arc(tx - 2 + breeze, ty - 1, tr * 0.72, 0, Math.PI * 2);
      ctx.fill();
    });

    // ====== 4列 × 3排 固定博览展位底座与棉麻遮阳顶檐 ======
    const stallByBooth = new Map();
    (this.allStalls.length ? this.allStalls : this.stalls).forEach((s) => {
      if (s.boothId) stallByBooth.set(s.boothId, s);
    });

    const bw = Math.min(132, w * 0.122);
    const bh = Math.min(82, h * 0.146);

    this.boothSlots.forEach((slot) => {
      const cx = (slot.x / 100) * w + dx;
      const cy = (slot.y / 100) * h + dy;
      const bx = cx - bw / 2;
      const by = cy - bh / 2;
      const occupant = stallByBooth.get(slot.boothId);

      if (occupant) {
        const eff = this.calcHeat(occupant);
        const isHot = eff >= 6.5;
        const isFading = eff < 3.2;

        ctx.fillStyle = "rgba(34, 51, 41, 0.06)";
        roundRectPath(ctx, bx + 2, by + 4, bw, bh, 11);
        ctx.fill();

        ctx.fillStyle = isFading ? "#f1efe8" : "#fffdf7";
        roundRectPath(ctx, bx, by, bw, bh, 11);
        ctx.fill();
        ctx.strokeStyle = isHot ? "#d8a448" : isFading ? "#cccac0" : "#b9c7bc";
        ctx.lineWidth = isHot ? 1.8 : 1.3;
        ctx.stroke();

        const awningH = 14;
        const catColor = isFading
          ? "#a9b1aa"
          : occupant.category === "美食饮品"
          ? "#c48432"
          : occupant.category === "手作器物"
          ? "#537483"
          : "#4d725b";

        ctx.save();
        roundRectPath(ctx, bx, by, bw, awningH + 6, 10);
        ctx.clip();
        ctx.fillStyle = catColor;
        ctx.fillRect(bx, by, bw, awningH);

        ctx.fillStyle = "rgba(255, 252, 244, 0.24)";
        for (let sx = bx + 8; sx < bx + bw; sx += 14) {
          ctx.fillRect(sx, by, 6, awningH);
        }
        ctx.restore();

        ctx.fillStyle = "rgba(255, 253, 248, 0.94)";
        roundRectPath(ctx, bx + 5, by + 3, 30, 13, 4);
        ctx.fill();
        ctx.fillStyle = "#263f30";
        ctx.font = "bold 9.5px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillText(slot.boothId, bx + 8, by + 12.5);
      } else {
        ctx.fillStyle = "rgba(236, 233, 220, 0.55)";
        roundRectPath(ctx, bx, by, bw, bh, 11);
        ctx.fill();
        ctx.strokeStyle = "rgba(145, 155, 143, 0.62)";
        ctx.lineWidth = 1.3;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });
  }

  _drawOriginNetwork(ctx, w, h, time) {
    const cx = w * 0.5;
    const cy = h * 0.51;
    const rings = [
      { r: 0.25, label: "50 km · 大理苍洱在地圈" },
      { r: 0.56, label: "500 km · 滇西南山野圈" },
      { r: 0.88, label: "2,000 km · 全国乡建公社共聚圈" },
    ];

    rings.forEach((ring) => {
      const rx = w * 0.42 * ring.r;
      const ry = h * 0.41 * ring.r;
      ctx.strokeStyle = "rgba(73, 99, 82, 0.22)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "rgba(73, 91, 78, 0.76)";
      ctx.font = "11px -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(ring.label, cx, cy + ry - 6);
      ctx.textAlign = "start";
    });

    this.stalls.forEach((s, idx) => {
      const pos = this.getStallScreenPos(s, idx);
      const midX = (pos.x + cx) / 2 + (pos.y - cy) * 0.16;
      const midY = (pos.y + cy) / 2 - Math.abs(pos.x - cx) * 0.14;

      ctx.strokeStyle = "rgba(185, 128, 42, 0.46)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.quadraticCurveTo(midX, midY, cx, cy);
      ctx.stroke();

      const p = (time * 0.28 + idx * 0.19) % 1;
      const gx = (1 - p) * (1 - p) * pos.x + 2 * (1 - p) * p * midX + p * p * cx;
      const gy = (1 - p) * (1 - p) * pos.y + 2 * (1 - p) * p * midY + p * p * cy;
      ctx.fillStyle = "#dc9f3c";
      ctx.beginPath();
      ctx.arc(gx, gy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    });

    const pulseR = 16 + Math.sin(time * 2.4) * 4;
    ctx.fillStyle = "rgba(212, 163, 89, 0.24)";
    ctx.beginPath();
    ctx.arc(cx, cy, pulseR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#355441";
    ctx.beginPath();
    ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#1d2d23";
    ctx.font = '700 13px "Noto Serif SC", "Songti SC", serif';
    ctx.textAlign = "center";
    ctx.fillText("大理乡集 · 汇聚中心", cx, cy + 25);
    ctx.textAlign = "start";
  }

  _drawMutualAidFlows(ctx, time) {
    const posMap = new Map();
    const heatMap = new Map();
    this.stalls.forEach((s, idx) => {
      posMap.set(s.id, this.getStallScreenPos(s, idx));
      heatMap.set(s.id, this.calcHeat(s));
    });

    const pairLinks = this.flows.filter((f) => f.fromStallId && f.toStallId);
    pairLinks.slice(0, 8).forEach((flow, idx) => {
      const a = posMap.get(flow.fromStallId);
      const b = posMap.get(flow.toStallId);
      if (!a || !b || flow.fromStallId === flow.toStallId) return;

      const avgHeat = ((heatMap.get(flow.fromStallId) || 5) + (heatMap.get(flow.toStallId) || 5)) / 2;
      const lineAlpha = clamp(0.18 + avgHeat * 0.04, 0.18, 0.58);

      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2 - 28;

      ctx.save();
      ctx.strokeStyle = `rgba(185, 128, 42, ${lineAlpha.toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 6]);
      ctx.lineDashOffset = -time * 18;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(mx, my, b.x, b.y);
      ctx.stroke();
      ctx.restore();

      if (avgHeat >= 3.5) {
        const t = (time * 0.32 + idx * 0.31) % 1;
        const bx = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * mx + t * t * b.x;
        const by = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * my + t * t * b.y;
        ctx.fillStyle = "#cf912e";
        ctx.beginPath();
        ctx.arc(bx, by, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  _drawLanternHalosAndParticles(ctx, w, h, time) {
    this.stalls.forEach((s, idx) => {
      const eff = this.calcHeat(s);
      if (eff < 4.2) return;
      const pos = this.getStallScreenPos(s, idx);
      const breathe = 0.88 + 0.12 * Math.sin(time * 2.2 + idx * 1.3);
      const r = clamp(eff * 4.2, 24, 68) * breathe;
      const alpha = clamp((eff - 3.5) * 0.04, 0.06, 0.34);
      const grad = ctx.createRadialGradient(pos.x, pos.y, 4, pos.x, pos.y, r);
      grad.addColorStop(0, `rgba(224, 162, 56, ${alpha.toFixed(2)})`);
      grad.addColorStop(1, "rgba(224, 162, 56, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.fill();

      if (eff >= 6.5) {
        for (let k = 0; k < 3; k++) {
          const p = (time * 0.45 + k * 0.33 + idx * 0.21) % 1;
          const sx = pos.x + Math.sin(time * 2 + k * 2.1 + idx) * (16 + k * 5);
          const sy = pos.y + 10 - p * 42;
          const sAlpha = (1 - p) * 0.52;
          ctx.fillStyle = `rgba(208, 144, 38, ${sAlpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, 2.0 - p * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });

    this.ambientParticles.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;
      if (p.y < 0.04) {
        p.y = 0.92;
        p.x = Math.random();
      }
      if (p.x < 0) p.x = 1;
      if (p.x > 1) p.x = 0;

      const glow = 0.4 + 0.6 * Math.sin(time * 2 + p.phase);
      const alpha = 0.2 * glow;
      ctx.fillStyle = `rgba(202, 148, 58, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, p.size, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  _drawRipplesAndFlights(ctx) {
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += 1.9;
      rp.alpha *= 0.955;
      if (rp.r >= rp.maxR || rp.alpha < 0.03) {
        this.ripples.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = rp.color;
      ctx.globalAlpha = rp.alpha;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    for (let i = this.flights.length - 1; i >= 0; i--) {
      const fl = this.flights[i];
      fl.t += fl.speed;
      if (fl.t < 0) continue;
      if (fl.t >= 1) {
        fl.onArrive?.();
        this.flights.splice(i, 1);
        continue;
      }
      const u = 1 - fl.t;
      const x = u * u * fl.sx + 2 * u * fl.t * fl.cx + fl.t * fl.t * fl.ex;
      const y = u * u * fl.sy + 2 * u * fl.t * fl.cy + fl.t * fl.t * fl.ey;
      fl.trail.push({ x, y });
      if (fl.trail.length > 9) fl.trail.shift();

      for (let k = 0; k < fl.trail.length; k++) {
        const pt = fl.trail[k];
        const ratio = (k + 1) / fl.trail.length;
        ctx.fillStyle = `rgba(224, 172, 82, ${(ratio * 0.7).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.5 + ratio * 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#fff8e6";
      ctx.beginPath();
      ctx.ellipse(x, y, 4.5, 2.6, -0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y += ft.vy;
      ft.alpha -= 0.016;
      if (ft.alpha <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = ft.alpha;
      ctx.font = '600 13.5px "Noto Serif SC", "PingFang SC", sans-serif';
      ctx.fillStyle = "#8a5612";
      ctx.strokeStyle = "rgba(255,253,248,0.94)";
      ctx.lineWidth = 3;
      ctx.textAlign = "center";
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }
}
