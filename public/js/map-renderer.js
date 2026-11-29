// 乡集 · 苍洱活舆图渲染引擎（HTML5 Canvas 2D + DOM 摊位风灯层实时同步）
// 1. 苍山洱海山川地貌：苍山十九峰等高线、飘动玉带云、茶马古道溪径与洱海烟波
// 2. 摊位火苗热度缩放、投米入灯粒子涟漪与缘分盲盒聚光灯

import { ico, resolveStallIconName } from "./icons.js";

export const DEFAULT_BOOTH_SLOTS = [
  { boothId: "A02", x: 36.0, y: 22.0 },
  { boothId: "A03", x: 68.0, y: 21.0 },
  { boothId: "A01", x: 24.0, y: 37.0 },
  { boothId: "B02", x: 50.0, y: 34.0 },
  { boothId: "A04", x: 52.0, y: 20.0 },
  { boothId: "B01", x: 21.0, y: 56.0 },
  { boothId: "B03", x: 42.0, y: 50.0 },
  { boothId: "B04", x: 65.0, y: 47.0 },
  { boothId: "C01", x: 31.0, y: 74.0 },
  { boothId: "C03", x: 55.0, y: 69.0 },
  { boothId: "C02", x: 78.0, y: 66.0 },
  { boothId: "C04", x: 76.0, y: 80.0 },
];

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export class CangErMapRenderer {
  constructor({ canvas, pinsContainer, onSelectStall, calcHeat }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.pinsContainer = pinsContainer;
    this.onSelectStall = onSelectStall;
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
    if (typeof ResizeObserver !== "undefined" && parent) {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(parent);
    }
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

  setState({ boothSlots, allStalls, stalls, flows, pulses, selectedId }) {
    if (Array.isArray(boothSlots) && boothSlots.length) this.boothSlots = boothSlots;
    if (Array.isArray(allStalls)) this.allStalls = allStalls;
    if (Array.isArray(stalls)) this.stalls = stalls;
    if (Array.isArray(flows)) this.flows = flows;
    if (pulses) this.pulses = pulses;
    if (selectedId !== undefined) this.selectedId = selectedId;
    this._syncDomPins();
  }

  _getParallaxOffset() {
    return {
      dx: (this.pointer.x - 0.5) * -6,
      dy: (this.pointer.y - 0.5) * -4,
    };
  }

  getStallScreenPos(stall) {
    const px = Number(stall.x) || 50;
    const py = Number(stall.y) || 50;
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

      // 摊位图标：优先显示直观的商品实拍近景缩略图（thumb），回退摊位 photo 或矢量纹章
      const iconWrap = el.querySelector(".lantern-icon");
      const thumbSrc = s.thumb || s.photo || "";
      const photoKey = thumbSrc ? `photo:${thumbSrc.length}:${thumbSrc.slice(-24)}` : `ico:${resolveStallIconName(s)}`;
      if (iconWrap && iconWrap.dataset.key !== photoKey) {
        iconWrap.dataset.key = photoKey;
        lantern.classList.toggle("has-photo", Boolean(thumbSrc));
        if (thumbSrc) {
          iconWrap.innerHTML = "";
          const img = document.createElement("img");
          img.className = "lantern-photo";
          img.src = thumbSrc;
          img.alt = "";
          img.width = 70;
          img.height = 70;
          img.decoding = "async";
          iconWrap.appendChild(img);
        } else {
          iconWrap.innerHTML = ico(resolveStallIconName(s));
        }
      }

      el.querySelector(".wallet-dot").style.display =
        s.walletMode === "vendor_direct" ? "block" : "none";
      el.querySelector(".stall-name-txt").textContent = s.name;
      const subEl = el.querySelector(".stall-sub-txt");
      if (subEl) {
        const nodeParts = String(s.node || "").split("·");
        subEl.textContent = (nodeParts[1] || nodeParts[0] || "").trim();
      }

      const pos = this.getStallScreenPos(s);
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

    this.pointer.x = lerp(this.pointer.x, this.pointer.targetX, 0.08);
    this.pointer.y = lerp(this.pointer.y, this.pointer.targetY, 0.08);

    const { dx, dy } = this._getParallaxOffset();

    // 更新已入驻摊位 DOM 位置
    this.stalls.forEach((s) => {
      const el = this.pinElements.get(s.id);
      if (!el) return;
      const pos = this.getStallScreenPos(s);
      el.style.left = `${pos.x.toFixed(1)}px`;
      el.style.top = `${pos.y.toFixed(1)}px`;
    });

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 温润宣纸昼景底色
    ctx.fillStyle = "#f6f3ea";
    ctx.fillRect(0, 0, w, h);

    // 1. 苍山洱海山川田野舆图
    this._drawCangErTerrain(ctx, w, h, time, dx, dy);

    // 2. 纸面轻柔麦芒微粒
    this._drawLanternHalosAndParticles(ctx, w, h, time);

    // 3. 投米飞行轨迹与涟漪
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

    // 1. 真实方位（上北下南·左西右东）：东岸海东丘陵底色衬托洱海东缘
    ctx.save();
    const haidongGrad = ctx.createLinearGradient(w * 0.82, 0, w, 0);
    haidongGrad.addColorStop(0, "rgba(232, 224, 203, 0)");
    haidongGrad.addColorStop(1, "rgba(218, 212, 190, 0.52)");
    ctx.fillStyle = haidongGrad;
    ctx.fillRect(w * 0.8, 0, w * 0.22, h);

    // 海东浅丘等高线（东缘）
    ctx.strokeStyle = "rgba(154, 150, 128, 0.22)";
    ctx.lineWidth = 1.1;
    [0.91, 0.95].forEach((xr, idx) => {
      ctx.beginPath();
      for (let y = -16; y <= h + 16; y += 20) {
        const ny = y / h;
        const xOff = Math.sin(ny * Math.PI * 3.2 + idx * 1.1) * (w * 0.018);
        const px = w * xr + xOff + mx * 0.4;
        if (y === -16) ctx.moveTo(px, y);
        else ctx.lineTo(px, y);
      }
      ctx.stroke();
    });
    ctx.restore();

    // 2. 东侧（右侧）：真实耳形洱海（南北纵贯，北阔、中腰微收、南腹饱满）
    const erhaiOx = mx * 0.55;
    const erhaiOy = my * 0.55;
    const traceErhaiOutline = (expand = 0) => {
      const s = (rx, ry) => [w * rx + erhaiOx, h * ry + erhaiOy];
      // 从北端双廊湾顺时针勾勒真实“人耳”轮廓
      const [sx, sy] = s(0.69, 0.045 - expand * 0.015);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      // 东北上关—挖色弧线
      ctx.bezierCurveTo(
        w * (0.83 + expand * 0.02) + erhaiOx,
        h * 0.04 + erhaiOy,
        w * (0.91 + expand * 0.025) + erhaiOx,
        h * 0.14 + erhaiOy,
        w * (0.885 + expand * 0.02) + erhaiOx,
        h * 0.28 + erhaiOy
      );
      // 东岸双廊—挖色微收中腰
      ctx.bezierCurveTo(
        w * (0.86 + expand * 0.02) + erhaiOx,
        h * 0.39 + erhaiOy,
        w * (0.835 + expand * 0.02) + erhaiOx,
        h * 0.45 + erhaiOy,
        w * (0.88 + expand * 0.022) + erhaiOx,
        h * 0.56 + erhaiOy
      );
      // 东南海东—下关宽阔南耳垂
      ctx.bezierCurveTo(
        w * (0.94 + expand * 0.025) + erhaiOx,
        h * 0.72 + erhaiOy,
        w * (0.91 + expand * 0.02) + erhaiOx,
        h * 0.90 + erhaiOy,
        w * (0.79 + expand * 0.01) + erhaiOx,
        h * (0.955 + expand * 0.015) + erhaiOy
      );
      // 南端龙龛—下关湾折回西岸
      ctx.bezierCurveTo(
        w * 0.67 + erhaiOx,
        h * (0.96 + expand * 0.015) + erhaiOy,
        w * (0.58 - expand * 0.02) + erhaiOx,
        h * 0.87 + erhaiOy,
        w * (0.61 - expand * 0.02) + erhaiOx,
        h * 0.73 + erhaiOy
      );
      // 西岸龙龛—才村半岛弧湾
      ctx.bezierCurveTo(
        w * (0.64 - expand * 0.02) + erhaiOx,
        h * 0.61 + erhaiOy,
        w * (0.635 - expand * 0.02) + erhaiOx,
        h * 0.51 + erhaiOy,
        w * (0.585 - expand * 0.02) + erhaiOx,
        h * 0.40 + erhaiOy
      );
      // 磻溪湾—喜洲舌状岬角回北湾
      ctx.bezierCurveTo(
        w * (0.545 - expand * 0.02) + erhaiOx,
        h * 0.29 + erhaiOy,
        w * (0.57 - expand * 0.02) + erhaiOx,
        h * 0.10 + erhaiOy,
        sx,
        sy
      );
      ctx.closePath();
    };

    // 浅滩浅沙外晕
    traceErhaiOutline(0.55);
    ctx.fillStyle = "rgba(233, 236, 224, 0.85)";
    ctx.fill();

    // 洱海主水域渐变（青瓷蓝绿渐变）
    traceErhaiOutline(0);
    const lakeGrad = ctx.createLinearGradient(w * 0.56, h * 0.1, w * 0.91, h * 0.9);
    lakeGrad.addColorStop(0, "#c8dde2");
    lakeGrad.addColorStop(0.5, "#b3ced7");
    lakeGrad.addColorStop(1, "#9ebec9");
    ctx.fillStyle = lakeGrad;
    ctx.fill();

    // 湖岸细墨描边
    ctx.strokeStyle = "rgba(92, 128, 138, 0.45)";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // 洱海水深测绘内等深线 + 微光波纹（裁剪于湖域内）
    ctx.save();
    traceErhaiOutline(0);
    ctx.clip();

    ctx.strokeStyle = "rgba(255, 253, 246, 0.34)";
    ctx.lineWidth = 1;
    traceErhaiOutline(-0.65);
    ctx.stroke();

    // 南诏风情岛（北侧）与金梭岛（东南侧）
    [
      { ix: 0.775, iy: 0.23, rx: 10, ry: 7 },
      { ix: 0.825, iy: 0.73, rx: 13, ry: 8 },
    ].forEach((isl) => {
      const x = w * isl.ix + erhaiOx;
      const y = h * isl.iy + erhaiOy;
      ctx.fillStyle = "#c9d4ba";
      ctx.beginPath();
      ctx.ellipse(x, y, isl.rx, isl.ry, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(74, 102, 78, 0.45)";
      ctx.lineWidth = 1;
      ctx.stroke();
    });

    // 洱海湖面日光微澜
    for (let i = 0; i < 18; i++) {
      const rx = w * (0.61 + ((i * 37) % 27) * 0.01) + Math.sin(time * 0.7 + i) * 6 + erhaiOx;
      const ry = h * (0.12 + ((i * 53) % 78) * 0.01) + erhaiOy;
      const len = 10 + (i % 4) * 5 + Math.sin(time * 1.4 + i) * 3;
      const alpha = 0.24 + 0.16 * Math.sin(time * 1.6 + i * 0.9);
      ctx.strokeStyle =
        i % 4 === 0
          ? `rgba(247, 228, 178, ${alpha.toFixed(2)})`
          : `rgba(255, 255, 255, ${(alpha + 0.08).toFixed(2)})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(rx - len / 2, ry);
      ctx.lineTo(rx + len / 2, ry);
      ctx.stroke();
    }
    ctx.restore();

    // 3. 中部大理坝子：农田等高线与苍山十八溪（西山脚流向东洱海）
    const fields = [
      { cx: 0.35, cy: 0.23, rx: w * 0.11, ry: h * 0.12, rot: -0.06, fill: "rgba(218, 226, 200, 0.36)" },
      { cx: 0.36, cy: 0.50, rx: w * 0.13, ry: h * 0.14, rot: 0.05, fill: "rgba(232, 222, 192, 0.40)" },
      { cx: 0.39, cy: 0.78, rx: w * 0.13, ry: h * 0.11, rot: -0.08, fill: "rgba(214, 224, 198, 0.35)" },
    ];
    fields.forEach((f) => {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(w * f.cx + dx * 0.3, h * f.cy + dy * 0.3, f.rx, f.ry, f.rot, 0, Math.PI * 2);
      ctx.fillStyle = f.fill;
      ctx.fill();
      ctx.strokeStyle = "rgba(155, 162, 134, 0.18)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    });

    // 苍山十八溪：自西向东汇入洱海的清浅溪径
    ctx.save();
    ctx.strokeStyle = "rgba(136, 178, 186, 0.42)";
    ctx.lineWidth = 1.8;
    ctx.lineCap = "round";
    [0.18, 0.32, 0.48, 0.65, 0.82].forEach((ry, idx) => {
      const endX = idx === 2 ? 0.585 : idx === 1 ? 0.555 : 0.605;
      ctx.beginPath();
      ctx.moveTo(w * 0.16 + mx * 0.6, h * (ry - 0.02) + my * 0.5);
      ctx.bezierCurveTo(
        w * 0.32 + dx * 0.5,
        h * (ry + 0.02) + dy * 0.5,
        w * 0.46 + dx * 0.5,
        h * (ry - 0.015) + dy * 0.5,
        w * endX + erhaiOx,
        h * ry + erhaiOy
      );
      ctx.stroke();
    });

    // 环海西路景观廊道（贴洱海西岸南北蜿蜒的石板/绿道线）
    ctx.strokeStyle = "rgba(176, 166, 142, 0.56)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(w * 0.53 + dx * 0.45, h * 0.05 + dy * 0.45);
    ctx.bezierCurveTo(
      w * 0.515 + dx * 0.45,
      h * 0.28 + dy * 0.45,
      w * 0.57 + dx * 0.45,
      h * 0.54 + dy * 0.45,
      w * 0.54 + dx * 0.45,
      h * 0.88 + dy * 0.45
    );
    ctx.stroke();

    ctx.strokeStyle = "rgba(116, 110, 92, 0.34)";
    ctx.lineWidth = 1.1;
    ctx.setLineDash([6, 7]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 4. 西侧（左侧）：南北绵延的苍山十九峰山脉（自西向东四重青黛等高叠嶂）
    const mountainLayers = [
      {
        baseX: w * 0.215,
        amp: w * 0.022,
        freq: 5.5,
        phase: 0.7,
        fill: "rgba(198, 212, 195, 0.34)",
        stroke: "rgba(92, 122, 102, 0.16)",
        pxScale: 0.9,
      },
      {
        baseX: w * 0.168,
        amp: w * 0.025,
        freq: 4.8,
        phase: 1.9,
        fill: "rgba(168, 188, 171, 0.42)",
        stroke: "rgba(92, 122, 102, 0.22)",
        pxScale: 0.68,
      },
      {
        baseX: w * 0.12,
        amp: w * 0.028,
        freq: 4.2,
        phase: 3.1,
        fill: "rgba(138, 164, 146, 0.48)",
        stroke: "rgba(72, 102, 84, 0.26)",
        pxScale: 0.48,
      },
      {
        baseX: w * 0.072,
        amp: w * 0.024,
        freq: 3.6,
        phase: 0.3,
        fill: "rgba(110, 138, 120, 0.52)",
        stroke: "rgba(56, 86, 68, 0.28)",
        pxScale: 0.28,
      },
    ];

    mountainLayers.forEach((mt) => {
      const rxOff = mx * mt.pxScale;
      const ryOff = my * mt.pxScale;
      ctx.beginPath();
      ctx.moveTo(-24, -16);
      ctx.lineTo(-24, h + 16);
      for (let y = h + 16; y >= -16; y -= 16) {
        const ny = y / h;
        const ridge =
          Math.sin(ny * Math.PI * mt.freq + mt.phase) * mt.amp +
          Math.cos(ny * Math.PI * (mt.freq + 2.1) + mt.phase * 0.6) * (mt.amp * 0.44);
        ctx.lineTo(mt.baseX + ridge + rxOff, y + ryOff * 0.3);
      }
      ctx.closePath();
      ctx.fillStyle = mt.fill;
      ctx.fill();

      ctx.beginPath();
      for (let y = -16; y <= h + 16; y += 16) {
        const ny = y / h;
        const ridge =
          Math.sin(ny * Math.PI * mt.freq + mt.phase) * mt.amp +
          Math.cos(ny * Math.PI * (mt.freq + 2.1) + mt.phase * 0.6) * (mt.amp * 0.44);
        const x = mt.baseX + ridge + rxOff;
        if (y === -16) ctx.moveTo(x, y + ryOff * 0.3);
        else ctx.lineTo(x, y + ryOff * 0.3);
      }
      ctx.strokeStyle = mt.stroke;
      ctx.lineWidth = 1.15;
      ctx.stroke();
    });

    // 苍山腰飘动玉带云（纵向随山势轻拂）
    [
      { xRatio: 0.135, yRatio: 0.31, rx: 11, ry: h * 0.13, speed: 0.22 },
      { xRatio: 0.155, yRatio: 0.64, rx: 12, ry: h * 0.15, speed: 0.18 },
    ].forEach((c, idx) => {
      const driftY = Math.sin(time * c.speed + idx * 1.7) * 14;
      ctx.fillStyle = "rgba(253, 251, 244, 0.56)";
      ctx.beginPath();
      ctx.ellipse(w * c.xRatio + mx * 0.6, h * c.yRatio + driftY + my * 0.4, c.rx, c.ry, 0.04, 0, Math.PI * 2);
      ctx.fill();
    });

    // 坝子点景树冠（苍山脚与湖岸村落）
    const trees = [
      [0.21, 0.25, 9], [0.24, 0.45, 10], [0.23, 0.66, 9],
      [0.49, 0.19, 9], [0.51, 0.43, 8], [0.53, 0.61, 9],
      [0.48, 0.80, 10], [0.89, 0.25, 9], [0.91, 0.55, 8],
    ];
    trees.forEach(([tx, ty, tr], idx) => {
      const px = w * tx + dx * 0.45;
      const py = h * ty + dy * 0.45;
      ctx.fillStyle = idx % 2 === 0 ? "rgba(104, 134, 108, 0.30)" : "rgba(134, 156, 114, 0.28)";
      ctx.beginPath();
      ctx.arc(px, py, tr, 0, Math.PI * 2);
      ctx.fill();
    });

    // 5. 克制优雅的舆图地理注记（避开角落与摊位）
    ctx.save();
    ctx.fillStyle = "rgba(42, 66, 51, 0.58)";
    ctx.font = '600 13px "Noto Serif SC", "Songti SC", serif';
    ctx.textAlign = "center";
    if (w >= 460) {
      ["苍", "山", "十", "九", "峰"].forEach((ch, idx) => {
        ctx.fillText(ch, w * 0.045 + mx * 0.2, h * 0.38 + idx * 20);
      });
    } else {
      ctx.fillText("苍山", w * 0.08, h * 0.47);
    }

    ctx.fillStyle = "rgba(44, 82, 92, 0.62)";
    ctx.font = '600 14px "Noto Serif SC", "Songti SC", serif';
    ctx.fillText("洱  海", w * 0.775 + erhaiOx, h * 0.46 + erhaiOy);

    if (w >= 540) {
      ctx.fillStyle = "rgba(74, 92, 78, 0.55)";
      ctx.font = '500 11px "Noto Serif SC", "Songti SC", serif';
      ctx.fillText("喜洲坝子", w * 0.37, h * 0.12);
      ctx.fillText("大理古城 · 坝子", w * 0.33, h * 0.46);
    }
    ctx.restore();

    // 6. 左下角舆图指北针与比例尺（正北向上 N）
    this._drawCompassAndScale(ctx, w, h);
  }

  _drawCompassAndScale(ctx, w, h) {
    const compact = w < 540;
    const cx = compact ? 34 : 46;
    const cy = compact ? h - 38 : h - 46;
    const r = compact ? 16 : 20;

    ctx.save();
    // 宣纸半透罗盘底托
    ctx.fillStyle = "rgba(251, 249, 243, 0.88)";
    ctx.strokeStyle = "rgba(38, 63, 48, 0.36)";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 十字方位丝线
    ctx.strokeStyle = "rgba(38, 63, 48, 0.28)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.stroke();

    // 正北指向菱形半边（墨绿 + 琥珀）
    ctx.fillStyle = "#263f30";
    ctx.beginPath();
    ctx.moveTo(cx, cy - r + 2);
    ctx.lineTo(cx + 4.5, cy);
    ctx.lineTo(cx, cy - 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#9a6216";
    ctx.beginPath();
    ctx.moveTo(cx, cy - r + 2);
    ctx.lineTo(cx - 4.5, cy);
    ctx.lineTo(cx, cy - 2);
    ctx.closePath();
    ctx.fill();

    // 南端平衡针尖
    ctx.fillStyle = "rgba(38, 63, 48, 0.25)";
    ctx.beginPath();
    ctx.moveTo(cx, cy + r - 3);
    ctx.lineTo(cx + 3.5, cy);
    ctx.lineTo(cx - 3.5, cy);
    ctx.closePath();
    ctx.fill();

    // N 标识
    ctx.fillStyle = "#1d2d23";
    ctx.font = '700 10.5px ui-monospace, Menlo, monospace';
    ctx.textAlign = "center";
    ctx.fillText("N", cx, cy - r - 8);

    // 比例尺（紧挨指北针右侧）
    const sx = cx + r + 14;
    const sy = cy + 6;
    const sw = compact ? 44 : 58;
    ctx.strokeStyle = "rgba(38, 63, 48, 0.65)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 4);
    ctx.lineTo(sx, sy);
    ctx.lineTo(sx + sw, sy);
    ctx.lineTo(sx + sw, sy - 4);
    ctx.stroke();

    ctx.fillStyle = "rgba(38, 63, 48, 0.78)";
    ctx.font = '600 10px ui-monospace, Menlo, monospace';
    ctx.textAlign = "left";
    ctx.fillText("0", sx, sy - 7);
    ctx.textAlign = "right";
    ctx.fillText("5 km", sx + sw, sy - 7);

    ctx.restore();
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
