// 乡集 · 全国 30 乡建节点与商户资产热力活地图引擎（Leaflet 1.9.4 + 高德 Retina 中文栅格瓦片 + Canvas 热力/粒子层）
// 三级平滑下钻：
//   1. national（全国热力总览）：同城多节点自动聚合（如北京 9 节点、福建 7 节点、粤港澳 3 节点），节点热度 = 旗下商户实时热度之和
//   2. cluster（同城多节点展开）：点击聚合气泡，地图平滑缩进至该城市/区域，展开显示每一个真实官方节点泡泡
//   3. node（单节点商户全景）：点击具体官方节点，地图缩进至该节点及下属商户覆盖区，展示全部商户实拍图钉（常态紧凑、悬停放大）

import { ico, resolveStallIconName } from "./icons.js";

const HARDWARE_DEMO_STALL_ID = "stall-mx2l7wiz-9fn";

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

// WGS-84 → GCJ-02 坐标对齐（匹配高德 Retina 中文栅格底图，数据库仍统一存标准 WGS-84）
function wgs84ToGcj02(lat, lng) {
  const numLat = Number(lat);
  const numLng = Number(lng);
  if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) return [30.6, 111.0];
  if (numLng < 72.004 || numLng > 137.8347 || numLat < 0.8293 || numLat > 55.8271) {
    return [numLat, numLng];
  }
  const PI = Math.PI;
  const a = 6378245.0;
  const ee = 0.00669342162296594323;
  const x = numLng - 105.0;
  const y = numLat - 35.0;
  let dLat =
    -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x)) +
    ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0 +
    ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0 +
    ((160.0 * Math.sin((y / 12.0) * PI) + 320.0 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0;
  let dLng =
    300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x)) +
    ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0 +
    ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0 +
    ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0;
  const radLat = (numLat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180.0) / ((a / sqrtMagic) * Math.cos(radLat) * PI);
  return [numLat + dLat, numLng + dLng];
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

export class NationalMapRenderer {
  constructor({
    mapContainer,
    canvas,
    onSelectStall,
    onViewChange,
    calcHeat,
  }) {
    this.mapContainer = mapContainer;
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onSelectStall = onSelectStall;
    this.onViewChange = onViewChange;
    this.calcHeat = calcHeat;

    this.width = 960;
    this.height = 600;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.nodes = [];
    this.allStalls = [];
    this.stalls = [];
    this.onlyFavs = false;
    this.pulses = {};
    this.selectedId = null;
    this.ownedMerchantId = "";

    // 三级视图状态机：national | cluster | node
    this.viewMode = "national";
    this.activeClusterId = null;
    this.activeNodeId = null;
    this._flyLockUntil = 0;

    this.flights = [];
    this.ripples = [];
    this.floatingTexts = [];
    this.heatGains = new Map();
    this.markersByKey = new Map();
    this._blindBox = null;
    this.motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

    this._initLeaflet();
    this._initFeedback();
    this._bindResize();
    this._startLoop();
  }

  _initLeaflet() {
    const L = window.L;
    if (!L || !this.mapContainer) return;

    const isMobile = window.innerWidth <= 680;
    this._lastMobile = isMobile;
    this.map = L.map(this.mapContainer, {
      center: isMobile ? [29.8, 111.5] : [30.6, 111.0],
      zoom: isMobile ? 3.5 : 5,
      minZoom: 3.5,
      maxZoom: 18,
      zoomSnap: 0.5,
      zoomDelta: 0.5,
      zoomControl: false,
      attributionControl: true,
      preferCanvas: true,
    });

    this.map.attributionControl.setPrefix("");

    // 高德 Retina 中文栅格底图（覆盖全国至街道级 z=3~18）
    L.tileLayer(
      "https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=2&style=8&x={x}&y={y}&z={z}",
      {
        subdomains: ["1", "2", "3", "4"],
        maxZoom: 18,
        maxNativeZoom: 18,
        attribution: "高德地图 · 乡建DAO",
      }
    ).addTo(this.map);

    this.markerLayer = L.layerGroup().addTo(this.map);
    this.markersByKey = new Map();
    this.map.on("dragstart", () => this.cancelBlindBox());
    this.mapContainer.addEventListener("wheel", () => this.cancelBlindBox(), { passive: true });
    this.mapContainer.addEventListener("pointerdown", () => this.cancelBlindBox(), { passive: true });

    // 用户手动缩放到极远视角时自动回归全国总览
    this.map.on("zoomend", () => {
      if (Date.now() < this._flyLockUntil) return;
      if (this.onlyFavs) return;
      const z = this.map.getZoom();
      if (this.viewMode === "node" && z <= 6.2) {
        const activeNode = this.nodes.find((n) => n.id === this.activeNodeId);
        if (activeNode?.clusterId && z > 5.1) {
          this.viewMode = "cluster";
          this.activeClusterId = activeNode.clusterId;
          this.activeNodeId = null;
        } else {
          this.viewMode = "national";
          this.activeClusterId = null;
          this.activeNodeId = null;
        }
        this._syncMarkers();
        this._emitViewChange();
      } else if (this.viewMode === "cluster" && z <= 5.0) {
        this.viewMode = "national";
        this.activeClusterId = null;
        this._syncMarkers();
        this._emitViewChange();
      }
    });
  }

  _bindResize() {
    const parent = this.canvas.parentElement;
    window.addEventListener("resize", () => this.resize());
    if (typeof ResizeObserver !== "undefined" && parent) {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(parent);
    }
    this.resize();
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.width = Math.max(320, Math.round(rect.width));
    this.height = Math.max(400, Math.round(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.map?.invalidateSize();
    const isMobile = this.width <= 680;
    if (this.map && this._lastMobile !== isMobile) {
      this._lastMobile = isMobile;
      if (this.viewMode === "national") {
        this._flyLockUntil = Date.now() + 500;
        this.map.setView(isMobile ? [29.8, 111.5] : [30.6, 111.0], isMobile ? 3.5 : 5, {
          animate: false,
        });
      }
    }
  }

  setState({ nodes, allStalls, stalls, pulses, selectedId, onlyFavs, ownedMerchantId }) {
    const filterChanged = onlyFavs !== undefined && Boolean(onlyFavs) !== this.onlyFavs;
    if (Array.isArray(nodes)) this.nodes = nodes;
    if (Array.isArray(allStalls)) this.allStalls = allStalls;
    if (Array.isArray(stalls)) this.stalls = stalls;
    if (pulses) this.pulses = pulses;
    if (selectedId !== undefined) this.selectedId = selectedId;
    if (onlyFavs !== undefined) this.onlyFavs = Boolean(onlyFavs);
    if (ownedMerchantId !== undefined) this.ownedMerchantId = ownedMerchantId || "";
    if (this._blindBox && (filterChanged || !this.stalls.some((stall) => stall.id === this._blindBox.picked.id))) {
      this.cancelBlindBox();
    }
    this._syncMarkers();
    this._emitViewChange();
  }

  getViewContext() {
    const activeNode = this.activeNodeId
      ? this.nodes.find((n) => n.id === this.activeNodeId) || null
      : null;
    const clusterNodes = this.activeClusterId
      ? this.nodes.filter((n) => n.clusterId === this.activeClusterId)
      : [];
    const clusterName = clusterNodes[0]?.clusterName || "";
    return {
      mode: this.onlyFavs ? "favorites" : this.viewMode,
      activeClusterId: this.activeClusterId,
      clusterName,
      clusterNodeCount: clusterNodes.length,
      activeNode,
      totalNodes: this.nodes.length,
      totalMerchants: this.allStalls.length,
    };
  }

  _emitViewChange() {
    this.onViewChange?.(this.getViewContext());
  }

  goNational() {
    if (!this.map) return;
    this.cancelBlindBox();
    this.viewMode = "national";
    this.activeClusterId = null;
    this.activeNodeId = null;
    this._flyLockUntil = Date.now() + 1400;
    const isMobile = this.width <= 680;
    this.map.flyTo(isMobile ? [29.8, 111.5] : [30.6, 111.0], isMobile ? 3.5 : 5, { duration: 0.9 });
    this._syncMarkers();
    this._emitViewChange();
  }

  enterCluster(clusterId) {
    if (!this.map || !clusterId) return;
    this.cancelBlindBox();
    const members = this.nodes.filter((n) => n.clusterId === clusterId);
    if (!members.length) return;
    if (members.length === 1) {
      this.enterNode(members[0].id);
      return;
    }

    this.viewMode = "cluster";
    this.activeClusterId = clusterId;
    this.activeNodeId = null;
    this._flyLockUntil = Date.now() + 1400;

    const L = window.L;
    const spread = this._spreadCloseNodes(members);
    const bounds = L.latLngBounds(spread.map((n) => wgs84ToGcj02(n.displayLat, n.displayLng)));
    this.map.flyToBounds(bounds.pad(0.28), {
      duration: 0.85,
      maxZoom: 10,
      paddingTopLeft: [64, 118],
      paddingBottomRight: [64, 72],
    });
    this._syncMarkers();
    this._emitViewChange();
  }

  enterNode(nodeId) {
    if (!this.map || !nodeId) return;
    this.cancelBlindBox();
    const node = this.nodes.find((n) => n.id === nodeId);
    if (!node) return;

    this.viewMode = "node";
    this.activeClusterId = node.clusterId || null;
    this.activeNodeId = node.id;
    this._flyLockUntil = Date.now() + 1500;

    const nodeStalls = this.stalls.filter((s) => s.nodeId === node.id);
    const L = window.L;
    const pts = [
      wgs84ToGcj02(node.lat, node.lng),
      ...nodeStalls.map((s) => wgs84ToGcj02(s.lat, s.lng)),
    ];
    const bounds = L.latLngBounds(pts);
    this.map.flyToBounds(bounds.pad(0.28), {
      duration: 0.95,
      maxZoom: 12.5,
      paddingTopLeft: [56, 112],
      paddingBottomRight: [56, 76],
    });
    this._syncMarkers();
    this._emitViewChange();
  }

  focusMerchant(stall, { openDetail = false, fromBlindBox = false } = {}) {
    if (!this.map || !stall) return;
    if (!fromBlindBox) this.cancelBlindBox();
    const node = this.nodes.find((n) => n.id === stall.nodeId);
    this.viewMode = "node";
    this.activeClusterId = node?.clusterId || null;
    this.activeNodeId = stall.nodeId || node?.id || null;
    this._flyLockUntil = Date.now() + 1500;

    if (this.motionPreference.matches) {
      this.map.setView(wgs84ToGcj02(stall.lat, stall.lng), 13, { animate: false });
    } else {
      this.map.flyTo(wgs84ToGcj02(stall.lat, stall.lng), 13, { duration: 0.85 });
    }
    this._syncMarkers();
    this._emitViewChange();

    setTimeout(() => {
      const pos = this.getStallScreenPos(stall);
      if (pos && !fromBlindBox) this.addRipple(pos.x, pos.y, "#c98b2d");
      if (openDetail) this.onSelectStall?.(stall.id);
    }, 850);
  }

  getStallScreenPos(stall) {
    if (!this.map || !stall || !Number.isFinite(Number(stall.lat))) {
      return { x: this.width * 0.5, y: this.height * 0.5 };
    }
    const pt = this.map.latLngToContainerPoint(wgs84ToGcj02(stall.lat, stall.lng));
    return { x: pt.x, y: pt.y };
  }

  _buildNationalClusters() {
    const clusterGroups = new Map();
    const standalones = [];

    for (const node of this.nodes) {
      if (node.clusterId) {
        if (!clusterGroups.has(node.clusterId)) {
          clusterGroups.set(node.clusterId, []);
        }
        clusterGroups.get(node.clusterId).push(node);
      } else {
        standalones.push(node);
      }
    }

    const clusters = [];
    for (const [clusterId, members] of clusterGroups.entries()) {
      if (members.length === 1) {
        standalones.push(members[0]);
        continue;
      }
      const avgLat = members.reduce((s, n) => s + n.lat, 0) / members.length;
      const avgLng = members.reduce((s, n) => s + n.lng, 0) / members.length;
      const totalHeat = +members.reduce((s, n) => s + (Number(n.totalHeat) || 0), 0).toFixed(1);
      const merchantCount = members.reduce((s, n) => s + (Number(n.merchantCount) || 0), 0);
      clusters.push({
        clusterId,
        name: members[0].clusterName || members[0].city,
        nodeCount: members.length,
        merchantCount,
        totalHeat,
        lat: avgLat,
        lng: avgLng,
        members,
      });
    }

    return { clusters, standalones };
  }

  // 椭圆防重叠散开算法：横向胶囊气泡更宽，按不同纵横间距分离，保证每个节点气泡清晰不遮挡
  _spreadCloseNodes(nodes, minLatGap = 0.145, minLngGap = 0.34) {
    const out = nodes.map((n) => ({ ...n, displayLat: n.lat, displayLng: n.lng }));
    for (let pass = 0; pass < 10; pass++) {
      for (let i = 0; i < out.length; i++) {
        for (let j = i + 1; j < out.length; j++) {
          const dy = (out[j].displayLat - out[i].displayLat) / minLatGap;
          const dx = (out[j].displayLng - out[i].displayLng) / minLngGap;
          const dist = Math.hypot(dx, dy);
          if (dist < 1) {
            const angle = dist > 0.001 ? Math.atan2(dy, dx) : (i * 2.1 + j * 1.15);
            const push = (1 - dist) * 0.56;
            out[j].displayLat += Math.sin(angle) * push * minLatGap;
            out[j].displayLng += Math.cos(angle) * push * minLngGap;
            out[i].displayLat -= Math.sin(angle) * push * minLatGap;
            out[i].displayLng -= Math.cos(angle) * push * minLngGap;
          }
        }
      }
    }
    return out;
  }

  _syncMarkers() {
    if (!this.map || !this.markerLayer) return;
    const L = window.L;
    this._wantedMarkerKeys = new Set();

    // 收藏筛选模式：直接在全球/全国视图上展示所有已收藏商户图钉
    if (this.onlyFavs) {
      this._renderMerchantMarkers(this.stalls);
      this._finishMarkerSync();
      return;
    }

    if (this.viewMode === "national") {
      const { clusters, standalones } = this._buildNationalClusters();
      // 对全国总览中地理位置较近的华南气泡做极轻防遮挡微调（广西/粤港澳/海南、川渝/黔/湘）
      const combined = [
        ...clusters.map((c) => ({ kind: "cluster", ref: c, lat: c.lat, lng: c.lng })),
        ...standalones.map((n) => ({ kind: "node", ref: n, lat: n.lat, lng: n.lng })),
      ];
      const spreadNational = this._spreadCloseNodes(combined, 1.85, 3.6);

      for (const entry of spreadNational) {
        if (entry.kind === "cluster") {
          const c = entry.ref;
          const hotTier = c.totalHeat >= 500 ? "tier-blaze" : c.totalHeat >= 220 ? "tier-hot" : "tier-warm";
          const icon = L.divIcon({
            className: "leaflet-custom-pin-wrap",
            iconSize: [0, 0],
            iconAnchor: [0, 0],
            html: `
              <button type="button" class="map-cluster-pin ${hotTier}" aria-label="${escapeHtml(c.name)} ${c.nodeCount}个官方节点，总热度 ${c.totalHeat}">
                <span class="cluster-badge-row">
                  <strong class="cluster-name">${escapeHtml(c.name)}</strong>
                  <span class="cluster-count tabular">${c.nodeCount} 节点</span>
                </span>
                <span class="cluster-heat-row tabular">
                  <span class="cluster-flame-dot" aria-hidden="true"></span>
                  <span>热度 ${c.totalHeat.toFixed(0)} · ${c.merchantCount} 商户</span>
                </span>
              </button>
            `,
          });
          this._upsertMarker(c.clusterId, wgs84ToGcj02(entry.displayLat, entry.displayLng), icon, 300,
            () => this.enterCluster(c.clusterId));
        } else {
          this._addNodeMarker(entry.ref, entry.displayLat, entry.displayLng, 220);
        }
      }
      this._finishMarkerSync();
      return;
    }

    if (this.viewMode === "cluster") {
      const members = this.nodes.filter((n) => n.clusterId === this.activeClusterId);
      const spread = this._spreadCloseNodes(members);
      for (const n of spread) {
        this._addNodeMarker(n, n.displayLat, n.displayLng, 300);
      }
      this._finishMarkerSync();
      return;
    }

    if (this.viewMode === "node") {
      const nodeStalls = this.stalls.filter((s) => s.nodeId === this.activeNodeId);
      this._renderMerchantMarkers(nodeStalls);
    }
    this._finishMarkerSync();
  }

  _upsertMarker(key, latLng, icon, zIndexOffset, onClick) {
    this._wantedMarkerKeys.add(key);
    let marker = this.markersByKey.get(key);
    if (!marker) {
      marker = window.L.marker(latLng, { icon, zIndexOffset }).addTo(this.markerLayer);
      marker._iconMarkup = icon.options.html;
      marker.on("click", (event) => {
        window.L.DomEvent.stopPropagation(event);
        this.cancelBlindBox();
        onClick();
      });
      marker.on("mouseover", () => marker.setZIndexOffset(2000));
      marker.on("mouseout", () => marker.setZIndexOffset(marker._baseZIndex));
      this.markersByKey.set(key, marker);
    } else {
      const current = marker.getLatLng();
      if (current.lat !== latLng[0] || current.lng !== latLng[1]) marker.setLatLng(latLng);
      // Keep the selected DOM surface stable throughout the draw. The fresh
      // snapshot is rendered once the sequence ends, so its bounce cannot restart.
      if (marker._iconMarkup !== icon.options.html && !this._blindBox) {
        marker.setIcon(icon);
        marker._iconMarkup = icon.options.html;
      }
    }
    marker._baseZIndex = zIndexOffset;
    marker.setZIndexOffset(this._blindBox?.key === key ? 2200 : zIndexOffset);
    const element = marker.getElement();
    if (element) {
      element.dataset.mapKey = key;
      element.classList.toggle("blindbox-landed", this._blindBox?.landed === key);
    }
    return marker;
  }

  _finishMarkerSync() {
    for (const [key, marker] of this.markersByKey) {
      if (!this._wantedMarkerKeys.has(key)) {
        this.markerLayer.removeLayer(marker);
        this.markersByKey.delete(key);
      }
    }
  }

  _addNodeMarker(node, lat, lng, zOffset = 220) {
    const L = window.L;
    const heat = Number(node.totalHeat) || 0;
    const tier = heat >= 115 ? "tier-blaze" : heat >= 80 ? "tier-hot" : heat > 0 ? "tier-warm" : "tier-empty";
    const logoHtml = node.logoUrl
      ? `<img class="node-pin-logo" src="${escapeHtml(node.logoUrl)}" alt="" width="24" height="24" loading="lazy" onerror="this.style.display='none'" />`
      : "";

    const icon = L.divIcon({
      className: "leaflet-custom-pin-wrap",
      iconSize: [0, 0],
      iconAnchor: [0, 0],
      html: `
        <button type="button" class="map-node-pin ${tier}" aria-label="${escapeHtml(node.name)}，${node.merchantCount}家商户，总热度 ${heat.toFixed(1)}">
          ${logoHtml}
          <span class="node-pin-copy">
            <strong class="node-pin-name">${escapeHtml(node.shortName || node.name)}</strong>
            <span class="node-pin-meta tabular">${node.merchantCount} 商户 · 热度 ${heat.toFixed(1)}</span>
          </span>
        </button>
      `,
    });

    this._upsertMarker(node.id, wgs84ToGcj02(lat, lng), icon, zOffset,
      () => this.enterNode(node.id));
  }

  _renderMerchantMarkers(merchants) {
    const L = window.L;
    for (const s of merchants) {
      if (!Number.isFinite(Number(s.lat)) || !Number.isFinite(Number(s.lng))) continue;
      const eff = this.calcHeat(s);
      const isHot = eff >= 10;
      const isFading = eff < 4.5;
      const isSelected = this.selectedId === s.id;
      const showHeatValue = isSelected || s.id === HARDWARE_DEMO_STALL_ID;
      const isOwned = Boolean(this.ownedMerchantId && this.ownedMerchantId === s.id);
      const voiceActive = Boolean(this.pulses?.[s.id]?.active);
      const flameScale = clamp(0.45 + eff * 0.055, 0.45, 1.38).toFixed(2);
      const thumbSrc = s.thumb || s.photo || "";
      const markerMedia = thumbSrc
        ? `<img class="stall-marker-photo" src="${escapeHtml(thumbSrc)}" alt="" width="44" height="44" decoding="async" />`
        : ico(resolveStallIconName(s));

      const cls = [
        "stall-pin",
        isHot ? "hot" : isFading ? "fading" : "warm",
        isSelected ? "selected" : "",
        showHeatValue ? "show-heat-value" : "",
        isOwned ? "is-owned" : "",
        voiceActive ? "voice-active" : "",
      ]
        .filter(Boolean)
        .join(" ");

      const icon = L.divIcon({
        className: "leaflet-custom-pin-wrap leaflet-stall-wrap",
        iconSize: [0, 0],
        iconAnchor: [0, 0],
        html: `
          <button type="button" class="${cls}" aria-label="${escapeHtml(s.name)}，热度 ${eff.toFixed(1)}">
            <div class="stall-marker ${thumbSrc ? "has-photo" : ""}">
              <span class="stall-marker-icon">${markerMedia}</span>
              <span class="heat-flame" aria-hidden="true">
                <span class="heat-flame-scale" style="transform:scale(${flameScale})">
                  <svg viewBox="0 0 24 28" aria-hidden="true">
                    <path class="flame-outer" d="M12.6 1.8C13.2 6.2 19.8 9.3 19.8 16.4C19.8 21.4 16.2 25.4 11.8 25.4C7.2 25.4 4.2 21.6 4.2 17.1C4.2 13.5 6.3 10.6 7.8 8.9C7.5 11.1 8.6 12.4 9.7 12.6C8.8 9.2 10.3 4.8 12.6 1.8Z"/>
                    <path class="flame-inner" d="M12.1 11.4C13.2 13.7 15.6 15.2 15.6 18.5C15.6 21.1 13.9 23.1 11.8 23.1C9.7 23.1 8.2 21.3 8.2 19.0C8.2 16.8 9.9 14.7 12.1 11.4Z"/>
                  </svg>
                </span>
                <span class="heat-flame-value tabular">${eff.toFixed(1)}</span>
              </span>
              ${isOwned ? `<span class="owned-dot" title="我的入驻商户"></span>` : ""}
              ${s.walletMode === "vendor_direct" ? `<span class="wallet-dot" title="已直连个人 xjdao 钱包"></span>` : ""}
            </div>
            <div class="stall-label">
              <span class="stall-name-txt">${escapeHtml(s.name)}</span>
              <span class="stall-sub-txt">${escapeHtml(s.address || s.nodeShort || s.node || "")}</span>
            </div>
          </button>
        `,
      });

      this._upsertMarker(s.id, wgs84ToGcj02(s.lat, s.lng), icon,
        isOwned ? 480 : isSelected ? 450 : 200, () => this.onSelectStall?.(s.id));
    }
  }

  triggerRiceFlight(stallId, options = {}) {
    const stall = this.allStalls.find((s) => s.id === stallId);
    if (!stall) return;
    const target = this.getStallScreenPos(stall);
    const reverse = Boolean(options.reverse);
    const bagAnchor = { x: this.width * 0.82, y: 24 };
    const userAnchor = { x: this.width * 0.5, y: this.height - 24 };
    const start = reverse ? target : options.fromTop ? bagAnchor : userAnchor;
    const end = reverse ? bagAnchor : target;
    const ctrlX = (start.x + end.x) / 2 + (Math.random() - 0.5) * 90;
    const ctrlY = Math.min(start.y, end.y) - 80 - Math.random() * 30;

    const count = Math.min(6, Math.max(3, Number(options.count) || 4));
    for (let i = 0; i < count; i++) {
      this.flights.push({
        sx: start.x + (Math.random() - 0.5) * 14,
        sy: start.y + (Math.random() - 0.5) * 10,
        cx: ctrlX + (Math.random() - 0.5) * 28,
        cy: ctrlY + (Math.random() - 0.5) * 22,
        ex: end.x,
        ey: end.y,
        t: -i * 0.08,
        speed: 0.024 + Math.random() * 0.006,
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
    if (this.motionPreference.matches) return;
    for (let k = 0; k < 2; k++) {
      this.ripples.push({
        x,
        y,
        r: 12 + k * 8,
        maxR: 72 + k * 24,
        alpha: 0.85 - k * 0.2,
        color,
      });
    }
  }

  _initFeedback() {
    this.feedbackLayer = document.createElement("div");
    this.feedbackLayer.className = "map-feedback-layer";
    this.feedbackLayer.setAttribute("aria-hidden", "true");
    this.canvas.parentElement.append(this.feedbackLayer);
    this.feedbackAnnouncement = document.createElement("p");
    this.feedbackAnnouncement.className = "map-feedback-announcement";
    this.feedbackAnnouncement.setAttribute("role", "status");
    this.feedbackAnnouncement.setAttribute("aria-live", "polite");
    this.canvas.parentElement.append(this.feedbackAnnouncement);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") this.cancelBlindBox();
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) return;
      this.cancelBlindBox();
      for (const entry of this.heatGains.values()) entry.element.remove();
      this.heatGains.clear();
    });
  }

  _visibleKeyForStall(stall) {
    if (this.markersByKey.has(stall.id)) return stall.id;
    if (this.onlyFavs || this.viewMode === "node") return null;
    if (this.markersByKey.has(stall.nodeId)) return stall.nodeId;
    const node = this.nodes.find((item) => item.id === stall.nodeId);
    return node?.clusterId && this.markersByKey.has(node.clusterId) ? node.clusterId : null;
  }

  _markerRect(key) {
    const marker = this.markersByKey.get(key);
    const button = marker?.getElement()?.querySelector("button");
    if (!button) return null;
    const rect = button.getBoundingClientRect();
    const stage = this.canvas.parentElement.getBoundingClientRect();
    return { x: rect.left - stage.left, y: rect.top - stage.top,
      width: rect.width, height: rect.height };
  }

  triggerHeatGain(stallId, { delta, heat } = {}) {
    if (document.hidden || !Number.isFinite(delta) || delta <= 0 || !Number.isFinite(heat)) return false;
    const stall = this.allStalls.find((item) => item.id === stallId);
    if (!stall) return false;
    const key = this._visibleKeyForStall(stall);
    const rect = key && this._markerRect(key);
    if (!rect || rect.x + rect.width < 0 || rect.x > this.width || rect.y + rect.height < 0 || rect.y > this.height) return false;
    let entry = this.heatGains.get(stallId);
    if (!entry) {
      // Three live annotations are enough even if a snapshot contains a busy market.
      if (this.heatGains.size >= 3) return false;
      const element = document.createElement("div");
      element.className = "map-heat-gain";
      element.dataset.stallId = stallId;
      element.innerHTML = `
        <div class="map-heat-gain-art">
          <svg class="map-heat-gain-flame" viewBox="0 0 24 28" aria-hidden="true">
            <path class="gain-flame-outer" d="M12.6 1.8C13.2 6.2 19.8 9.3 19.8 16.4C19.8 21.4 16.2 25.4 11.8 25.4C7.2 25.4 4.2 21.6 4.2 17.1C4.2 13.5 6.3 10.6 7.8 8.9C7.5 11.1 8.6 12.4 9.7 12.6C8.8 9.2 10.3 4.8 12.6 1.8Z"/>
            <path class="gain-flame-inner" d="M12.1 11.4C13.2 13.7 15.6 15.2 15.6 18.5C15.6 21.1 13.9 23.1 11.8 23.1C9.7 23.1 8.2 21.3 8.2 19.0C8.2 16.8 9.9 14.7 12.1 11.4Z"/>
          </svg>
          <strong class="map-heat-gain-number"></strong>
        </div>
        <div class="map-heat-gain-caption"><strong></strong><span></span></div>`;
      this.feedbackLayer.append(element);
      entry = { element, stall, delta: 0, key, until: 0 };
      this.heatGains.set(stallId, entry);
    }
    entry.delta = +(entry.delta + delta).toFixed(1);
    entry.key = key;
    entry.until = performance.now() + 2300;
    entry.element.querySelector(".map-heat-gain-number").textContent = `+${entry.delta}`;
    entry.element.querySelector(".map-heat-gain-caption strong").textContent = stall.name;
    entry.element.querySelector(".map-heat-gain-caption span").textContent = `现场回响 · 热度 ${heat.toFixed(1)}`;
    entry.element.classList.remove("is-leaving");
    this.feedbackAnnouncement.textContent = `${stall.name}收到现场回响，热度增加${delta.toFixed(1)}，当前${heat.toFixed(1)}`;
    this.addRipple(rect.x + rect.width / 2, rect.y + rect.height / 2, "#bd542d");
    this._positionFeedback();
    return true;
  }

  get isBlindBoxRunning() {
    return Boolean(this._blindBox);
  }

  cancelBlindBox() {
    const run = this._blindBox;
    if (!run) return;
    this._blindBox = null;
    run.controller.abort();
    this.map?.stop();
    run.frame.remove();
    run.caption.remove();
    if (run.landed) this.markersByKey.get(run.landed)?.getElement()?.classList.remove("blindbox-landed");
    this._syncMarkers();
    this.feedbackAnnouncement.textContent = "已停止抽取";
  }

  _waitForBlindBox(ms, run) {
    return new Promise((resolve) => {
      if (run.controller.signal.aborted) { resolve(false); return; }
      let timer;
      const finish = (result) => {
        clearTimeout(timer);
        run.controller.signal.removeEventListener("abort", abort);
        resolve(result);
      };
      const abort = () => finish(false);
      run.controller.signal.addEventListener("abort", abort, { once: true });
      timer = setTimeout(() => finish(true), ms);
    });
  }

  _flyBlindBox(run, picked) {
    return new Promise((resolve) => {
      let timer;
      let settled = false;
      const target = window.L.latLng(wgs84ToGcj02(picked.lat, picked.lng));
      // Zoom 13 下 1 像素约 0.00017°，Leaflet 像素吸附会产生正常微偏移；用距离阈值避免误判超时中止
      const atTarget = () =>
        Math.abs(this.map.getZoom() - 13) <= 0.6 &&
        this.map.getCenter().distanceTo(target) < 400;
      const finish = (force = false) => {
        if (settled) return;
        if (!run.controller.signal.aborted && !atTarget() && force !== true) return;
        settled = true;
        clearTimeout(timer);
        this.map.off("moveend", onMoveEnd);
        run.controller.signal.removeEventListener("abort", onAbort);
        resolve(!run.controller.signal.aborted);
      };
      const onMoveEnd = () => finish(true);
      const onAbort = () => finish(true);
      run.controller.signal.addEventListener("abort", onAbort, { once: true });
      this.map.on("moveend", onMoveEnd);
      timer = setTimeout(() => finish(true), this.motionPreference.matches ? 40 : 1200);
      this.focusMerchant(picked, { fromBlindBox: true });
      if (this.motionPreference.matches || atTarget()) finish(true);
    });
  }

  _flyToNodeForBlindBox(run, nodeId) {
    return new Promise((resolve) => {
      if (run.controller.signal.aborted) {
        resolve(false);
        return;
      }
      const node = this.nodes.find((n) => n.id === nodeId);
      if (!node) {
        resolve(false);
        return;
      }

      this.viewMode = "node";
      this.activeClusterId = node.clusterId || null;
      this.activeNodeId = node.id;
      this._flyLockUntil = Date.now() + 1800;

      const nodeStalls = this.stalls.filter(
        (s) => s.nodeId === node.id && Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lng))
      );
      const pts = [
        wgs84ToGcj02(node.lat, node.lng),
        ...nodeStalls.map((s) => wgs84ToGcj02(s.lat, s.lng)),
      ];
      const bounds = window.L.latLngBounds(pts);
      this._syncMarkers();
      this._emitViewChange();

      let timer;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.map.off("moveend", finish);
        run.controller.signal.removeEventListener("abort", finish);
        resolve(!run.controller.signal.aborted);
      };
      run.controller.signal.addEventListener("abort", finish, { once: true });
      this.map.on("moveend", finish);
      timer = setTimeout(finish, this.motionPreference.matches ? 40 : 1150);

      const opts = {
        duration: 0.72,
        maxZoom: 12.5,
        paddingTopLeft: [56, 118],
        paddingBottomRight: [56, 92],
        animate: !this.motionPreference.matches,
      };
      this.map.stop();
      if (this.motionPreference.matches) {
        this.map.fitBounds(bounds.pad(0.28), opts);
        finish();
      } else {
        this.map.flyToBounds(bounds.pad(0.28), opts);
      }
    });
  }

  async _runFrameHopSequence(run, keys, finalKey, delays) {
    if (this.motionPreference.matches || keys.length <= 1) return true;
    const shuffled = [...keys].sort(() => Math.random() - 0.5);
    let prev = null;
    for (let i = 0; i < delays.length; i++) {
      let nextKey = i === delays.length - 1 ? finalKey : shuffled[i % shuffled.length];
      if (i < delays.length - 1 && nextKey === prev && shuffled.length > 1) {
        nextKey = shuffled[(i + 1) % shuffled.length];
      }
      prev = nextKey;
      run.key = nextKey;
      this._positionFeedback();
      if (!await this._waitForBlindBox(delays[i], run)) return false;
    }
    return true;
  }

  _blindBoxVisibleKeys(pool) {
    return [...new Set(pool.map((stall) => this._visibleKeyForStall(stall)).filter(Boolean))]
      .filter((key) => {
        const rect = this._markerRect(key);
        return rect && rect.x + rect.width > 12 && rect.x < this.width - 12 &&
          rect.y + rect.height > 112 && rect.y < this.height - 60;
      });
  }

  _fitBlindBoxPool(run, pool) {
    const keys = [...new Set(pool.map((stall) => this._visibleKeyForStall(stall)).filter(Boolean))];
    const points = keys.map((key) => this.markersByKey.get(key)?.getLatLng()).filter(Boolean);
    if (points.length < 2) return Promise.resolve(!run.controller.signal.aborted);
    this._flyLockUntil = Date.now() + 1100;
    this.map.stop();
    const bounds = window.L.latLngBounds(points);
    const options = {
      paddingTopLeft: [this.width <= 540 ? 56 : 76, 170],
      paddingBottomRight: [this.width <= 540 ? 56 : 76, 150],
      maxZoom: 12.5,
      duration: 0.4,
      animate: !this.motionPreference.matches,
    };
    return new Promise((resolve) => {
      let timer;
      let completed = false;
      const finish = (success) => {
        if (completed) return;
        completed = true;
        clearTimeout(timer);
        this.map.off("moveend", arrived);
        run.controller.signal.removeEventListener("abort", aborted);
        resolve(success && !run.controller.signal.aborted);
      };
      const arrived = () => finish(true);
      const aborted = () => finish(false);
      this.map.on("moveend", arrived);
      run.controller.signal.addEventListener("abort", aborted, { once: true });
      timer = setTimeout(() => finish(true), 1000);
      if (this.motionPreference.matches) this.map.fitBounds(bounds, options);
      else this.map.flyToBounds(bounds, options);
      if (this._blindBoxVisibleKeys(pool).length === keys.length) finish(true);
    });
  }

  async runBlindBoxSpotlight(onPicked) {
    if (this._blindBox || !this.map || document.hidden) return null;
    const isInsideNode = !this.onlyFavs && this.viewMode === "node" && Boolean(this.activeNodeId);
    const isInsideCluster = !this.onlyFavs && this.viewMode === "cluster" && Boolean(this.activeClusterId);

    let pool = this.stalls.filter((stall) => Number.isFinite(Number(stall.lat)) && Number.isFinite(Number(stall.lng)));
    if (isInsideNode) {
      pool = pool.filter((stall) => stall.nodeId === this.activeNodeId);
    } else if (isInsideCluster) {
      const nodeIds = new Set(this.nodes.filter((node) => node.clusterId === this.activeClusterId).map((node) => node.id));
      pool = pool.filter((stall) => nodeIds.has(stall.nodeId));
    }
    if (!pool.length) {
      this.feedbackAnnouncement.textContent = "当前范围还没有可抽取的商户";
      return null;
    }

    const picked = pool[Math.floor(Math.random() * pool.length)];
    const targetNode = this.nodes.find((n) => n.id === picked.nodeId);
    const targetNodeLabel = targetNode?.shortName || targetNode?.name || picked.nodeShort || picked.node || "乡建节点";

    const frame = document.createElement("div");
    frame.className = "map-draw-frame";
    const caption = document.createElement("div");
    caption.className = "map-draw-caption";
    caption.textContent = isInsideNode
      ? `正在「${targetNodeLabel}」抽取有缘商户…`
      : "第 1 步 · 寻访有缘节点…";
    this.feedbackLayer.append(frame, caption);

    const run = { picked, frame, caption, key: null, landed: null, controller: new AbortController() };
    this._blindBox = run;
    this.feedbackAnnouncement.textContent = "正在抽取有缘商户，按 Escape 或操作地图可停止";

    try {
      if (!this.onlyFavs && !isInsideNode) {
        // ===== 两段式抽取（全国 / 城市集群视角）：先抽节点 → 飞入节点 → 再在节点内抽商户 =====
        let stage1Keys = this._blindBoxVisibleKeys(pool);
        if (pool.length > 1 && stage1Keys.length < 2) {
          if (!await this._fitBlindBoxPool(run, pool)) return null;
          stage1Keys = this._blindBoxVisibleKeys(pool);
        }
        const stage1FinalKey = this._visibleKeyForStall(picked);
        if (stage1Keys.length > 1 && stage1FinalKey) {
          const ok1 = await this._runFrameHopSequence(
            run,
            stage1Keys,
            stage1FinalKey,
            [85, 95, 110, 130, 165, 210]
          );
          if (!ok1) return null;
        }
        run.key = stage1FinalKey;
        run.caption.textContent = `锁定「${targetNodeLabel}」，进入抽取商户…`;
        this._positionFeedback();
        if (!await this._waitForBlindBox(this.motionPreference.matches ? 80 : 320, run)) return null;

        // 飞入该节点全景，展开节点内全部商户
        if (!await this._flyToNodeForBlindBox(run, picked.nodeId)) return null;
        if (!await this._waitForBlindBox(this.motionPreference.matches ? 40 : 180, run)) return null;

        // 第 2 步：在该节点内所有商户间做抽取动画
        const nodePool = this.stalls.filter(
          (s) => s.nodeId === picked.nodeId && Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lng))
        );
        run.caption.textContent = `第 2 步 · 在「${targetNodeLabel}」抽取有缘商户…`;
        let nodeKeys = this._blindBoxVisibleKeys(nodePool);
        if (!nodeKeys.includes(picked.id)) {
          nodeKeys = nodePool.map((s) => s.id).filter((id) => this.markersByKey.has(id));
        }
        if (nodeKeys.length > 1) {
          const ok2 = await this._runFrameHopSequence(
            run,
            nodeKeys,
            picked.id,
            [85, 90, 105, 120, 145, 180, 230, 300]
          );
          if (!ok2) return null;
        }
      } else {
        // ===== 单段式抽取（已在节点地图内 / 只看收藏模式）：直接筛选当前节点商户并抽取 =====
        let keys = this._blindBoxVisibleKeys(pool);
        if (pool.length > 1 && keys.length < 2) {
          run.caption.textContent = "展开当前节点商户…";
          if (!await this._fitBlindBoxPool(run, pool)) return null;
          keys = this._blindBoxVisibleKeys(pool);
        }
        if (!keys.includes(picked.id)) {
          keys = pool.map((s) => s.id).filter((id) => this.markersByKey.has(id));
        }
        run.caption.textContent = isInsideNode
          ? `正在「${targetNodeLabel}」抽取有缘商户…`
          : "正在收藏商户中抽取有缘一家…";
        if (keys.length > 1) {
          const ok = await this._runFrameHopSequence(
            run,
            keys,
            picked.id,
            [85, 95, 105, 120, 145, 180, 235, 310]
          );
          if (!ok) return null;
        }
      }

      // 居中锁定最终中签商户，播放落地弹跳并弹出签文/商户信息
      run.key = picked.id;
      run.caption.textContent = `今日有缘 · ${picked.name}`;
      this._positionFeedback();
      if (!await this._flyBlindBox(run, picked)) return null;
      if (!this.stalls.some((stall) => stall.id === picked.id)) return null;

      run.key = picked.id;
      run.landed = picked.id;
      run.frame.classList.add("is-landed");
      this.markersByKey.get(picked.id)?.getElement()?.classList.add("blindbox-landed");
      this.markersByKey.get(picked.id)?.setZIndexOffset(2400);
      const pos = this.getStallScreenPos(picked);
      if (pos) this.addRipple(pos.x, pos.y, "#c98b2d");
      run.caption.textContent = `今日有缘 · ${picked.name}`;
      this.feedbackAnnouncement.textContent = `抽中了${picked.name}`;
      this._positionFeedback();

      if (!await this._waitForBlindBox(this.motionPreference.matches ? 320 : 820, run)) return null;
      onPicked?.(this.allStalls.find((stall) => stall.id === picked.id) || picked);
      return picked;
    } finally {
      if (this._blindBox === run) {
        this._blindBox = null;
        frame.remove();
        caption.remove();
        this.markersByKey.get(picked.id)?.getElement()?.classList.remove("blindbox-landed");
        this._syncMarkers();
      }
    }
  }

  _positionFeedback() {
    const now = performance.now();
    for (const [id, entry] of this.heatGains) {
      if (now >= entry.until) {
        entry.element.remove();
        this.heatGains.delete(id);
        continue;
      }
      const key = this._visibleKeyForStall(entry.stall);
      const rect = key && this._markerRect(key);
      entry.element.hidden = !rect;
      if (!rect) continue;
      const x = clamp(rect.x + rect.width / 2, 108, this.width - 108);
      const y = clamp(rect.y - 208, 116, this.height - 260);
      entry.element.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      entry.element.classList.toggle("is-leaving", entry.until - now < 240);
    }
    const run = this._blindBox;
    if (!run) return;
    const rect = this._markerRect(run.key);
    run.frame.hidden = !rect;
    if (rect) {
      run.frame.style.width = `${Math.ceil(rect.width + 16)}px`;
      run.frame.style.height = `${Math.ceil(rect.height + 16)}px`;
      run.frame.style.transform = `translate(${(rect.x - 8).toFixed(1)}px,${(rect.y - 8).toFixed(1)}px)`;
    }
  }

  _startLoop() {
    const tick = (ts) => {
      if (!document.hidden) {
        this._renderOverlay(ts * 0.001);
        if (this.heatGains.size || this._blindBox) this._positionFeedback();
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  _renderOverlay(time) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (this.map) {
      this._drawHeatmapLayer(ctx, time);
      this._drawRipplesAndFlights(ctx);
      this._drawCompass(ctx, w, h);
    }

    ctx.restore();
  }

  // 实时全国节点 & 商户资产暖色热力光晕层（随缩放平滑自适应）
  _drawHeatmapLayer(ctx, time) {
    const z = this.map.getZoom();
    const pulse = this.motionPreference.matches ? 1 : 0.94 + 0.06 * Math.sin(time * 1.5);

    ctx.save();
    ctx.globalCompositeOperation = "multiply";

    if (this.viewMode === "national" && !this.onlyFavs) {
      const { clusters, standalones } = this._buildNationalClusters();
      const maxHeat = Math.max(
        180,
        ...clusters.map((c) => c.totalHeat),
        ...standalones.map((n) => n.totalHeat)
      );

      for (const c of clusters) {
        const pt = this.map.latLngToContainerPoint(wgs84ToGcj02(c.lat, c.lng));
        const ratio = clamp(c.totalHeat / maxHeat, 0.28, 1);
        const radius = (44 + ratio * 52) * pulse;
        this._drawHeatBlob(ctx, pt.x, pt.y, radius, 0.24 + ratio * 0.26);
      }

      for (const n of standalones) {
        if (!n.totalHeat) continue;
        const pt = this.map.latLngToContainerPoint(wgs84ToGcj02(n.lat, n.lng));
        const ratio = clamp(n.totalHeat / 160, 0.2, 0.85);
        const radius = (30 + ratio * 34) * pulse;
        this._drawHeatBlob(ctx, pt.x, pt.y, radius, 0.18 + ratio * 0.2);
      }
    } else if (this.viewMode === "cluster" && !this.onlyFavs) {
      const members = this.nodes.filter((n) => n.clusterId === this.activeClusterId);
      for (const n of members) {
        const pt = this.map.latLngToContainerPoint(wgs84ToGcj02(n.lat, n.lng));
        const ratio = clamp((n.totalHeat || 0) / 140, 0.22, 0.95);
        const radius = (36 + ratio * 36) * pulse;
        this._drawHeatBlob(ctx, pt.x, pt.y, radius, 0.16 + ratio * 0.18);
      }
    } else {
      // 单节点商户视图：柔和底层余温晕，避免盖住高清底图与实拍商户
      const fade = clamp(1 - (z - 11.5) * 0.15, 0.35, 0.85);
      const visible = this.onlyFavs
        ? this.stalls
        : this.stalls.filter((s) => s.nodeId === this.activeNodeId);
      for (const s of visible) {
        if (!Number.isFinite(Number(s.lat))) continue;
        const pt = this.map.latLngToContainerPoint(wgs84ToGcj02(s.lat, s.lng));
        const eff = this.calcHeat(s);
        const ratio = clamp(eff / 18, 0.2, 1);
        this._drawHeatBlob(ctx, pt.x, pt.y, 26 + ratio * 24, (0.12 + ratio * 0.16) * fade);
      }
    }

    ctx.restore();
  }

  _drawHeatBlob(ctx, x, y, r, alpha) {
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, `rgba(216, 86, 36, ${alpha.toFixed(3)})`);
    grad.addColorStop(0.45, `rgba(232, 146, 48, ${(alpha * 0.62).toFixed(3)})`);
    grad.addColorStop(0.8, `rgba(244, 200, 108, ${(alpha * 0.22).toFixed(3)})`);
    grad.addColorStop(1, "rgba(244, 200, 108, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawCompass(ctx, w, h) {
    const compact = w < 540;
    const cx = compact ? 30 : 40;
    const cy = compact ? h - 34 : h - 42;
    const r = compact ? 14 : 18;

    ctx.save();
    ctx.fillStyle = "rgba(251, 249, 243, 0.9)";
    ctx.strokeStyle = "rgba(38, 63, 48, 0.34)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#263f30";
    ctx.beginPath();
    ctx.moveTo(cx, cy - r + 2);
    ctx.lineTo(cx + 4, cy);
    ctx.lineTo(cx, cy - 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#9a6216";
    ctx.beginPath();
    ctx.moveTo(cx, cy - r + 2);
    ctx.lineTo(cx - 4, cy);
    ctx.lineTo(cx, cy - 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(38, 63, 48, 0.26)";
    ctx.beginPath();
    ctx.moveTo(cx, cy + r - 2);
    ctx.lineTo(cx + 3, cy);
    ctx.lineTo(cx - 3, cy);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#1d2d23";
    ctx.font = "700 9.5px ui-monospace, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.fillText("N", cx, cy - r - 6);
    ctx.restore();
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

export const CangErMapRenderer = NationalMapRenderer;
export const DEFAULT_BOOTH_SLOTS = [];
