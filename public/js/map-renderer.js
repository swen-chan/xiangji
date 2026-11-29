// 乡集 · 双尺度活舆图渲染引擎（HTML5 Canvas 2D + DOM 摊位风灯层实时同步）
// 1. 苍洱市集图（微观山海尺度）：苍山十九峰等高线、飘动玉带云、茶马古道溪径与洱海烟波
// 2. 乡建溯源图（宏观地理尺度）：全国乡建公社跨越山海汇聚大理的迁徙流光弧线
// 3. 摊位火苗热度缩放、摊际互助流转脉络、投米入灯粒子涟漪与缘分盲盒聚光灯

import { ico, resolveStallIconName } from "./icons.js";

export const DEFAULT_BOOTH_SLOTS = [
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

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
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
      lantern.style.boxShadow = "";
      el.style.opacity = "1";

      // 余温模拟只作用于右上角火苗：大小随热度缩放，悬停显示具体热度值（如 7.5、3.6）；摊位本体保持清晰不虚化
      const flameScale = clamp(0.42 + eff * 0.068, 0.42, 1.42);
      const flameEl = el.querySelector(".heat-flame");
      const flameScaleEl = el.querySelector(".heat-flame-scale");
      if (flameEl) {
        flameEl.dataset.heat = eff.toFixed(1);
      }
      if (flameScaleEl) {
        flameScaleEl.style.transform = `scale(${flameScale.toFixed(2)})`;
      }

      // 摊位图标：优先显示摊主上传的风物照片，缺省回退到统一线宽矢量纹章
      const iconWrap = el.querySelector(".lantern-icon");
      const photoKey = s.photo ? `photo:${s.photo.length}:${s.photo.slice(-24)}` : `ico:${resolveStallIconName(s)}`;
      if (iconWrap && iconWrap.dataset.key !== photoKey) {
        iconWrap.dataset.key = photoKey;
        lantern.classList.toggle("has-photo", Boolean(s.photo));
        if (s.photo) {
          iconWrap.innerHTML = "";
          const img = document.createElement("img");
          img.className = "lantern-photo";
          img.src = s.photo;
          img.alt = "";
          img.width = 50;
          img.height = 50;
          img.decoding = "async";
          iconWrap.appendChild(img);
        } else {
          iconWrap.innerHTML = ico(resolveStallIconName(s));
        }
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

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 温润宣纸昼景底色（不随余温滑块变暗）
    ctx.fillStyle = "#f6f3ea";
    ctx.fillRect(0, 0, w, h);

    // 1A. 苍山洱海山川田野舆图
    if (this.morphT < 0.99) {
      ctx.save();
      ctx.globalAlpha = 1 - this.morphT;
      this._drawCangErTerrain(ctx, w, h, time, dx, dy);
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

  _drawCangErTerrain(ctx, w, h, time, dx, dy) {
    const mx = dx * 0.45;
    const my = dy * 0.35;

    // 1. 苍山十九峰三重远山轮廓（顶部约 28%，淡青黛叠加宣纸质感）
    const ridges = [
      {
        baseY: h * 0.145,
        amp: h * 0.045,
        freq: 2.2,
        phase: 0.4,
        fill: "rgba(155, 178, 161, 0.44)",
        stroke: "rgba(92, 122, 102, 0.24)",
        pxScale: 0.4,
      },
      {
        baseY: h * 0.195,
        amp: h * 0.036,
        freq: 2.7,
        phase: 1.5,
        fill: "rgba(176, 196, 179, 0.36)",
        stroke: "rgba(92, 122, 102, 0.2)",
        pxScale: 0.65,
      },
      {
        baseY: h * 0.245,
        amp: h * 0.026,
        freq: 3.1,
        phase: 2.6,
        fill: "rgba(198, 214, 199, 0.3)",
        stroke: "rgba(92, 122, 102, 0.16)",
        pxScale: 0.9,
      },
    ];

    ridges.forEach((rg) => {
      const rxOff = mx * rg.pxScale;
      const ryOff = my * rg.pxScale;
      ctx.beginPath();
      ctx.moveTo(-24, 0);
      ctx.lineTo(w + 24, 0);
      for (let x = w + 24; x >= -24; x -= 18) {
        const nx = x / w;
        const crest =
          Math.sin(nx * Math.PI * rg.freq + rg.phase) * rg.amp +
          Math.cos(nx * Math.PI * (rg.freq + 1.4) + rg.phase * 0.7) * (rg.amp * 0.42);
        ctx.lineTo(x, rg.baseY + crest + ryOff);
      }
      ctx.closePath();
      ctx.fillStyle = rg.fill;
      ctx.fill();

      ctx.beginPath();
      for (let x = -24; x <= w + 24; x += 18) {
        const nx = x / w;
        const crest =
          Math.sin(nx * Math.PI * rg.freq + rg.phase) * rg.amp +
          Math.cos(nx * Math.PI * (rg.freq + 1.4) + rg.phase * 0.7) * (rg.amp * 0.42);
        const y = rg.baseY + crest + ryOff;
        if (x === -24) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = rg.stroke;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    });

    // 2. 飘动玉带云
    const clouds = [
      { xRatio: 0.26, yRatio: 0.14, rx: w * 0.19, ry: 12, speed: 0.25 },
      { xRatio: 0.62, yRatio: 0.175, rx: w * 0.22, ry: 13, speed: 0.2 },
      { xRatio: 0.45, yRatio: 0.11, rx: w * 0.14, ry: 9, speed: 0.3 },
    ];
    clouds.forEach((c, idx) => {
      const drift = Math.sin(time * c.speed + idx * 1.9) * 18;
      const cx = w * c.xRatio + drift + mx * 0.7;
      const cy = h * c.yRatio + my * 0.5;
      ctx.fillStyle = "rgba(253, 251, 244, 0.56)";
      ctx.beginPath();
      ctx.ellipse(cx, cy, c.rx, c.ry, -0.02, 0, Math.PI * 2);
      ctx.fill();
    });

    // 3. 茶马古道与苍山溪径（横贯田野的蜿蜒石径 + 南北漫行小径）
    ctx.save();
    ctx.lineCap = "round";

    // 主茶马古道弧线
    ctx.strokeStyle = "rgba(182, 174, 152, 0.52)";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(w * 0.08 + dx * 0.6, h * 0.62 + dy * 0.6);
    ctx.bezierCurveTo(
      w * 0.32 + dx * 0.7,
      h * 0.54 + dy * 0.7,
      w * 0.62 + dx * 0.7,
      h * 0.58 + dy * 0.7,
      w * 0.88 + dx * 0.6,
      h * 0.54 + dy * 0.6
    );
    ctx.stroke();

    ctx.strokeStyle = "rgba(132, 126, 108, 0.36)";
    ctx.lineWidth = 1.2;
    ctx.setLineDash([7, 8]);
    ctx.beginPath();
    ctx.moveTo(w * 0.08 + dx * 0.6, h * 0.62 + dy * 0.6);
    ctx.bezierCurveTo(
      w * 0.32 + dx * 0.7,
      h * 0.54 + dy * 0.7,
      w * 0.62 + dx * 0.7,
      h * 0.58 + dy * 0.7,
      w * 0.88 + dx * 0.6,
      h * 0.54 + dy * 0.6
    );
    ctx.stroke();
    ctx.setLineDash([]);

    // 山脚流向洱海的婉约田野溪径
    const trails = [
      [
        [0.49, 0.25],
        [0.45, 0.48],
        [0.48, 0.65],
        [0.51, 0.83],
      ],
      [
        [0.74, 0.28],
        [0.72, 0.47],
        [0.67, 0.64],
        [0.63, 0.82],
      ],
      [
        [0.24, 0.32],
        [0.29, 0.52],
        [0.34, 0.68],
        [0.35, 0.83],
      ],
    ];
    ctx.strokeStyle = "rgba(176, 170, 148, 0.42)";
    ctx.lineWidth = 4.5;
    trails.forEach((pts) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0] * w + dx * 0.65, pts[0][1] * h + dy * 0.65);
      ctx.bezierCurveTo(
        pts[1][0] * w + dx * 0.7,
        pts[1][1] * h + dy * 0.7,
        pts[2][0] * w + dx * 0.7,
        pts[2][1] * h + dy * 0.7,
        pts[3][0] * w + dx * 0.65,
        pts[3][1] * h + dy * 0.65
      );
      ctx.stroke();
    });
    ctx.restore();

    // 4. 洱海烟波（底部约 18%，温润青蓝浅湾与轻柔日光微澜）
    const waterTopY = h * 0.82 + dy * 0.35;
    const waterGrad = ctx.createLinearGradient(0, waterTopY, 0, h);
    waterGrad.addColorStop(0, "#c7dae0");
    waterGrad.addColorStop(1, "#b6cbd3");

    ctx.beginPath();
    ctx.moveTo(-20, h + 10);
    for (let x = -20; x <= w + 20; x += 22) {
      const wave =
        Math.sin(x * 0.012 + time * 0.9) * 4.5 +
        Math.cos(x * 0.021 - time * 0.55) * 2.5;
      ctx.lineTo(x, waterTopY + wave);
    }
    ctx.lineTo(w + 20, h + 10);
    ctx.closePath();
    ctx.fillStyle = waterGrad;
    ctx.fill();

    // 柔和岸线浅沙晕边
    ctx.beginPath();
    for (let x = -20; x <= w + 20; x += 22) {
      const wave =
        Math.sin(x * 0.012 + time * 0.9) * 4.5 +
        Math.cos(x * 0.021 - time * 0.55) * 2.5;
      const y = waterTopY + wave;
      if (x === -20) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "rgba(253, 250, 240, 0.72)";
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // 湖面轻柔微风碎金波纹
    for (let i = 0; i < 16; i++) {
      const rx = ((i * 97 + Math.sin(time * 0.8 + i) * 14) % Math.max(240, w - 60)) + 30;
      const ry = waterTopY + 14 + ((i * 23) % Math.max(26, h - waterTopY - 22));
      const len = 14 + (i % 4) * 7 + Math.sin(time * 1.6 + i) * 4;
      const alpha = 0.25 + 0.18 * Math.sin(time * 1.8 + i * 0.9);
      ctx.strokeStyle =
        i % 3 === 0
          ? `rgba(246, 224, 166, ${alpha.toFixed(2)})`
          : `rgba(255, 255, 255, ${(alpha + 0.08).toFixed(2)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(rx - len / 2, ry);
      ctx.lineTo(rx + len / 2, ry);
      ctx.stroke();
    }

    // 5. 雅致宋体山海题刻（无系统 Emoji，避让底部控件区）
    ctx.fillStyle = "rgba(53, 84, 65, 0.72)";
    ctx.font = '600 12px "Noto Serif SC", "Songti SC", serif';
    ctx.textAlign = "left";
    ctx.fillText("苍山十九峰 · 西北", 20 + mx * 0.4, 26 + my * 0.4);

    if (w >= 540) {
      ctx.fillStyle = "rgba(42, 74, 84, 0.76)";
      ctx.textAlign = "right";
      ctx.fillText("洱海烟波 · 东南", w - 24 + dx * 0.3, h - 62);
    }
    ctx.textAlign = "start";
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
      const lineAlpha = 0.42;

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
    // 余温不再以摊位光晕表现（只由火苗大小呈现），这里仅保留纸面漂浮麦芒微粒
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
