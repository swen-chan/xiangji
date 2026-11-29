// 全国地址检索与地理编码代理 API（GET /api/geocode?q=...）
// 优先级：1. 本地高频演示地标 & 官方 30 节点快速联想  2. 可选高德 AMAP_WEB_KEY  3. 零 Key ArcGIS World Geocoder（WGS-84 零偏移）

import { OFFICIAL_NODES } from "./_nodes.js";

// 内置精选高频地标兜底（确保路演弱网/演示案例 100% 秒出精确 WGS-84 坐标）
const CURATED_PLACES = [
  {
    name: "广东省深圳市南山区西丽荔枝林",
    address: "广东省深圳市南山区西丽街道荔枝林生态片区",
    city: "深圳市",
    region: "广东省",
    lat: 22.5878,
    lng: 113.9547,
  },
  {
    name: "广东省深圳市南山区西丽湖",
    address: "广东省深圳市南山区西丽街道西丽湖路",
    city: "深圳市",
    region: "广东省",
    lat: 22.5968,
    lng: 113.9612,
  },
  {
    name: "云南省大理市喜洲镇四方街",
    address: "云南省大理白族自治州大理市喜洲镇四方街",
    city: "大理市",
    region: "云南省",
    lat: 25.8548,
    lng: 100.1325,
  },
  {
    name: "云南省大理市大理古城人民路",
    address: "云南省大理白族自治州大理市大理古城人民路",
    city: "大理市",
    region: "云南省",
    lat: 25.6946,
    lng: 100.1618,
  },
];

// GCJ-02 → WGS-84 近似反解（仅当启用高德 AMAP_WEB_KEY 时将火星坐标转回标准 WGS-84 与底图精准对齐）
function gcj02ToWgs84(lng, lat) {
  const PI = Math.PI;
  const a = 6378245.0;
  const ee = 0.00669342162296594323;
  const transformLat = (x, y) => {
    let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
    ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
    ret += ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0;
    return ret;
  };
  const transformLng = (x, y) => {
    let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
    ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
    ret += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0;
    return ret;
  };
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180.0) / ((a / sqrtMagic) * Math.cos(radLat) * PI);
  return { lng: +(lng - dLng).toFixed(6), lat: +(lat - dLat).toFixed(6) };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const q = String(req.query?.q || "").trim().slice(0, 80);
  if (!q) {
    return res.status(200).json({ results: [] });
  }

  const results = [];
  const seen = new Set();
  const pushUnique = (item) => {
    if (!item || !Number.isFinite(item.lat) || !Number.isFinite(item.lng)) return;
    const key = `${item.name}|${item.lat.toFixed(3)},${item.lng.toFixed(3)}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push(item);
  };

  // 1. 优先匹配内置精选地标（如「广东省深圳市南山区西丽荔枝林」）与官方节点地址
  const lower = q.toLowerCase();
  for (const p of CURATED_PLACES) {
    const hay = `${p.name} ${p.address} ${p.city} ${p.region}`.toLowerCase();
    if (hay.includes(lower) || lower.includes(p.name.toLowerCase()) || (lower.includes("西丽") && p.name.includes("西丽"))) {
      pushUnique({ ...p, source: "curated" });
    }
  }
  for (const n of OFFICIAL_NODES) {
    const hay = `${n.name} ${n.shortName} ${n.province} ${n.city}`.toLowerCase();
    if (hay.includes(lower)) {
      pushUnique({
        name: n.name,
        address: `${n.province}${n.city}`,
        city: n.city,
        region: n.province,
        lat: n.lat,
        lng: n.lng,
        source: "node",
      });
    }
  }

  // 2. 若配置了高德 Web 服务 Key（AMAP_WEB_KEY），优先查高德全国 POI 联想
  const amapKey = (process.env.AMAP_WEB_KEY || "").trim();
  if (amapKey) {
    try {
      const url = `https://restapi.amap.com/v3/assistant/inputtips?key=${encodeURIComponent(amapKey)}&keywords=${encodeURIComponent(q)}&datatype=poi`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(4500) });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && Array.isArray(data?.tips)) {
        for (const tip of data.tips.slice(0, 6)) {
          if (typeof tip.location === "string" && tip.location.includes(",")) {
            const [gLng, gLat] = tip.location.split(",").map(Number);
            if (Number.isFinite(gLng) && Number.isFinite(gLat)) {
              const wgs = gcj02ToWgs84(gLng, gLat);
              pushUnique({
                name: String(tip.name || q),
                address: `${tip.district || ""}${typeof tip.address === "string" ? tip.address : ""}` || String(tip.name || q),
                city: String(tip.district || ""),
                region: "",
                lat: wgs.lat,
                lng: wgs.lng,
                source: "amap",
              });
            }
          }
        }
      }
    } catch {}
  }

  // 3. 零 Key 在线调用 ArcGIS World Geocoding Service（全国中文地址，标准 WGS-84）
  if (results.length < 5) {
    try {
      const arcUrl =
        `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates` +
        `?SingleLine=${encodeURIComponent(q)}&countryCode=CHN&outFields=Match_addr,Place_addr,City,Region&maxLocations=6&f=pjson`;
      const resp = await fetch(arcUrl, { signal: AbortSignal.timeout(5000) });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && Array.isArray(data?.candidates)) {
        for (const c of data.candidates) {
          const lat = Number(c?.location?.y);
          const lng = Number(c?.location?.x);
          if (Number.isFinite(lat) && Number.isFinite(lng) && c.score >= 55) {
            const addr = String(c.attributes?.Place_addr || c.address || q);
            pushUnique({
              name: String(c.address || q),
              address: addr,
              city: String(c.attributes?.City || ""),
              region: String(c.attributes?.Region || ""),
              lat: +lat.toFixed(6),
              lng: +lng.toFixed(6),
              source: "arcgis",
            });
          }
        }
      }
    } catch {}
  }

  return res.status(200).json({
    query: q,
    results: results.slice(0, 6),
  });
}
