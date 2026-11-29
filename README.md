# 乡集 (xiangji) · 大理乡建市集活地图

> **以图记乡，以米连人** —— 面向乡建 DAO 与去中心化线下互助社区经济的大理市集活舆图。

## 核心亮点

1. **规整街巷与双尺度活舆图（Canvas 2D + 统一矢量纹章层）**
   - **市集展位图**：两纵两横青石板街巷（耕读北街、百工南街、苍麓西巷、洱风东巷）规整划分 `4 × 3` 共 12 个标准棉麻遮阳展位（`A01`–`C04`）；空闲展位支持点击直接生成该展位专属扫码入驻码。
   - **乡建溯源图**：一键切换至宏观尺度，平滑呈现山西蒲韩（1,820 km）、安徽南塘（1,960 km）、普洱景迈山（520 km）跨越山海汇聚大理的流光弧线。
   - **火苗余温衰减模拟**：拖动 `今天 → 15 天后` 滑块，宣纸暖昼底色保持清朗，摊位右上角火苗以图形尺寸直观呈现冷热变化（鼠标悬停火苗可查看精确热度值如 `9.8`、`3.9`）。
   - **投米入灯粒子涟漪 & 缘分盲盒聚光灯漫游**。
2. **去中心化市集互助任务 & 3 秒自动淡出广播**
   - 点击顶栏「互助任务」即可揭榜搭把手，点击「接受任务」即刻增加稻米并触发飞米入袋动画。
   - 任何摊位新发布互助任务时，主地图顶部自动弹出任务广播胶囊，停留约 **3 秒后平滑淡去**。
3. **单一「摊主入驻」扫码闭环 & 直达摊主个人钱包**
   - 顶栏点击「摊主入驻」弹出公网 HTTPS 二维码，摊主手机扫码即进入独立极速入驻表单页（`/?mode=onboard`）。
   - 摊主入驻时可绑定个人 `https://xjdao.net` 积分收款密钥（返回地址填 `/rice/return`），顾客送出的稻米 **100% 直达摊主个人钱包**，同时自动生成带可扫摊位码的宣纸风物海报。
4. **现代原生 Web 标准与反 AI 味刊物视觉**
   - 遵循 `modern-web-guidance`（原生 `<dialog>` + `showModal()`、`closedby="any"` 兼容回退、`@starting-style` + `allow-discrete` 顶层过渡、`overscroll-behavior: contain` 防穿透、Container Queries 与 View Transitions）与 `impeccable` 视觉规范（见 [`AGENTS.md`](./AGENTS.md)）。

---

## 本地一键启动调试

无需安装任何第三方运行时依赖（Node.js 18+ 即可）：

```bash
node dev.mjs
```

浏览器访问 `http://127.0.0.1:3000` 即可体验完整前后端功能。
- 手机扫码入驻表单直达预览：`http://127.0.0.1:3000/?mode=onboard`

---

## Vercel 部署与测试站（`xjdao.net`）联调步骤

1. 将代码推送到 GitHub 仓库（`swen-chan/xiangji`），在 Vercel 导入并点击 **Deploy**（零依赖，约 5 秒完成）。
2. 登录乡建 DAO 测试站 `https://xjdao.net` →「我的 → 积分支付应用」→ 注册应用：
   - **HTTPS 返回地址**：`https://你的Vercel域名/rice/return`（当前线上部署地址：`https://xiangjizhi.vercel.app/rice/return`）
3. 在 **Vercel → Project Settings → Environment Variables** 填入（可选兜底，摊主也可在扫码入驻时直接绑定各自密钥）：
   - `RICE_API_BASE_URL` = `https://xjdao.net`
   - `RICE_CHECKOUT_ORIGIN` = `https://xjdao.net`
   - `RICE_PAYMENT_KEY` = `你复制的测试站密钥`
   - `RICE_POINT_ID` = `卡片上的积分 ID`
   - `PUBLIC_SITE_URL` = `https://你的Vercel域名`（如修改了 Vercel 绑定域名可在此指定）
4. **现场演示付款避坑提示**：
   - 测试站规则要求 **付款账号 ≠ 收款密钥所属账号**（不能自己付给自己），现场演示请用账号 A 生成摊主收款密钥，手机浏览器登录已有测试积分的账号 B 扫码付款。

## ESP32 硬件摊头灯笼接口（详细接线与烧录代码见 [HARDWARE_HANDOFF.md](./HARDWARE_HANDOFF.md)）
- **硬件工程师交接专档**：请直接打开仓库根目录的 [`HARDWARE_HANDOFF.md`](./HARDWARE_HANDOFF.md)（内含接口说明、`curl` 自测命令及免证书直连 Vercel HTTPS 的 ESP32 Arduino / MicroPython 完整代码）。
- 硬件轮询（读后自动复位）：`GET /api/hardware-pulse?stall_id=stall-puhan`
- 前端数字孪生只读观察：`GET /api/hardware-pulse?stall_id=stall-puhan&peek=1`
- 手动测试触发亮灯：`POST /api/hardware-pulse?stall_id=stall-puhan`
