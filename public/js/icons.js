// 统一 1.75px 线宽矢量图标辅助模块（配合 index.html 内置 SVG <symbol> 精灵表，拒绝系统 Emoji 贴纸感）

export function ico(name, extraClass = "") {
  const cls = extraClass ? `ico ${extraClass}` : "ico";
  return `<svg class="${cls}" aria-hidden="true"><use href="#ico-${name}"></use></svg>`;
}

// 根据摊位 ID 或风物品类匹配手绘感一致的矢量纹章图标名
export function resolveStallIconName(stallOrId, category = "") {
  const id = typeof stallOrId === "string" ? stallOrId : stallOrId?.id || "";
  const cat = typeof stallOrId === "object" ? stallOrId?.category || category : category;

  if (id.includes("puhan")) return "wheat";
  if (id.includes("seed")) return "sprout";
  if (id.includes("tea")) return "tea";
  if (id.includes("mushroom")) return "mushroom";
  if (id.includes("dye")) return "craft";
  if (id.includes("coffee")) return "coffee";

  if (cat === "美食饮品") return "tea";
  if (cat === "手作器物") return "craft";
  if (cat === "生态农产") return "wheat";
  return "lantern";
}
