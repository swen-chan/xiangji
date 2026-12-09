# 《乡集》(xiangji) Agent 开发与设计规范 (AGENTS.md)

本项目为 **《乡集》（`xiangji`）—— 全国乡建节点与在地商户的线上信息展览、风物导览与社区交流应用**（目标架构：`Node.js 22 + TypeScript + Hono + Drizzle ORM (PostgreSQL)` + 阿里云 OSS + 原生 HTML/CSS/ES Modules + 本地化 Leaflet 高德底图；公网子域名 `https://map.xjdao.xyz`，对接乡建 DAO 测试站 `https://xjdao.net` OAuth 与社区广场）。

---

## 全程工程开发铁律（Engineering Iron Laws）

- **严禁超前设计**：只实现当前阶段明确纳入范围的能力，不为假设的未来需求预造复杂抽象。
- **严禁过度工程**：保持最简直观的数据结构与调用链路。
- **严禁防御未出现的错误**：不编写多层猜测式环境变量回退或静默掩盖故障的内存降级兜底，配置缺失或异常应清晰快速暴露。
- **严禁向后兼容 & 严禁胶水代码**：废弃的旧实现（如旧内部商城、订单支付、硬件脉冲、模拟假商户、旧字段别名）必须直接整块修剪删除，严禁用胶水代码掩盖需要清理的旧路径。

---

## 产品叙事与业务边界（Mandatory Narrative & Scope）

1. **「节点 — 商户」叙事统一（去“集市/摊位”化）**：
   - 全站界面、文案、海报、数据字段命名与提示语，**一律采用「节点」「商户」「主理人」「线上展览与交流」体系**；**严禁**再使用“摊位”“摊主”“摆摊”“赶集”“市集目录”等旧集市表述。
2. **第三方店铺跳转（不做内部商城）**：
   - 应用内不做购物车、订单与支付结算；通过商户配置的外部平台链接或二维码（淘宝、微信小程序、微店、抖音等）引导访客跳转或扫码访问。
3. **社区广场分享回流**：
   - 分享动态至乡建 DAO 站点（`xjdao.net`）社区广场时，动态正文必须附带《乡集》对应商户或节点的公网 HTTPS 直达链接，支持从广场点击直接跳回《乡集》。
4. **无主观道德倾向的客观行为记录**：
   - 行为流水（`action_events`）必须保持价值中立，只追加客观事实事件，不附加主观道德标签，为后续可增可减的信用机制保留纯净事实源。

---

## 硬性前端与视觉规范（Mandatory UI Rule）

- **所有前端开发、UI 重构和样式修改，必须同时遵循 [`modern-web-guidance`](.agents/skills/modern-web-guidance/SKILL.md) 的现代原生 Web 标准（优先使用原生 `popover` / `<dialog>`、CSS Anchor Positioning、Container Queries、View Transitions 等，避免过时 hack 和重型 JS 替代方案）以及 [`impeccable`](.agents/skills/impeccable/SKILL.md) 的反 AI 味设计规范（禁止默认紫蓝渐变、模板化圆角卡片堆砌和无意义装饰）。**

### 执行细则

1. **先查后写（`modern-web-guidance`）**：
   - 在新增或重构任何 HTML 结构、CSS 布局/动效、弹层交互、表单或客户端 DOM 逻辑前，必须先按 `.agents/skills/modern-web-guidance/SKILL.md` 流程检索最新 Web 平台标准实践，严禁凭旧训练惯性手写过时的 `.overlay.open` 定位/遮罩或修改 `body` `overflow` 锁滚动等 hack。
2. **反 AI 味审美底线（`impeccable`）**：
   - 在进行任何 UI 调整前，必须遵循 `.agents/skills/impeccable/SKILL.md` 及 `.agents/skills/impeccable/reference/craft-floor.md` 的设计准则。
   - **严禁**：默认紫蓝/霓虹渐变、标题上方眉标胶囊（eyebrow/kicker pill）、系统 Emoji 充当 UI 图标体系、无节制的嵌套圆角卡片堆砌、冗余状态词堆砌、生硬后台术语暴露给普通访客、以及无叙事目的的纯炫技装饰。
   - **坚守本项目视觉语境**：东方田野宣纸质感、`Noto Serif SC` 宋体刊头与统一 1.75px 线宽矢量纹章、克制的草木苔绿与茶珀配色（对比度满足 WCAG AA ≥ 4.5:1）、清晰的节点—商户展览秩序感与留白呼吸感。
3. **角色、隐私与二维码安全边界**：
   - 普通访客浏览视图与商户主理人入驻/资料管理功能严格分离；未标记为“同意公开”的商户联系电话仅存后台，绝不暴露至公开接口。
   - 所有供手机扫描的展览名片二维码与分享深链必须统一使用公网 HTTPS 域名，禁止输出 `localhost` 或 `127.0.0.1`。

---

## 项目历史上下文与决策参考

- 黑客松演进背景、会后最新架构收敛决议及外部系统对接细则，均已归档在 [`docs/PROJECT_CONTEXT.md`](docs/PROJECT_CONTEXT.md)（决策参考档案，随项目演进同步更新）。
