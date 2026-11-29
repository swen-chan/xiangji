# 乡集志 · 大理乡建市集活地图（黑客松升级版）

> **以图记乡，以米连人** —— 面向乡建 DAO 与去中心化线下互助社区经济的苍洱田野活舆图。

## 核心亮点

1. **会呼吸的苍洱田野活舆图（Canvas + SVG 多层渲染）**
   - 苍山十九峰等高线与飘动玉带云、茶马古道脉络、洱海实时微风波纹与浮光跃金。
   - **昼夜余温衰减场**：拖动 `今天 → 15 天后` 滑块，地图从白昼暖阳渐变为散集后的苍洱暮色；无人问津的摊位渐暗冷却，持续有互助和稻米点亮的摊位如田野风灯呼吸常明。
   - **双尺度空间形变**：一键切换「🗺️ 苍洱市集现场」与「🌏 全国乡建溯源」，平滑呈现山西蒲韩（1,820km）、安徽南塘（1,960km）、普洱景迈山（520km）跨越山海汇聚大理的迁徙流光。
   - **投米入灯粒子涟漪 & 缘分盲盒聚光灯漫游**。
2. **去中心化市集互助任务 & 3 秒自动淡出广播**
   - 主界面点击「🤝 互助任务」即可揭榜搭把手，点击「接受任务」即刻动画增加稻米并点亮摊际互助流转弧线。
   - 任何摊位新发布互助任务时，主界面顶部自动弹出任务胶囊提示，停留约 **3 秒后平滑淡去**。
3. **独立「扫码极速入驻」专码 & 直达摊主本人钱包**
   - 顶栏点击「📱 摊主入驻码」即可展示/下载指向 `https://你的域名/?mode=onboard` 的专属二维码立牌，手机扫码直达全屏极速入驻表单。
   - 摊主入驻时可填入自己在测试站 `https://xjdao.net` 注册的个人收款密钥（返回地址统一填 `https://你的域名/rice/return`），顾客点亮该摊位时 **稻米 100% 直达摊主个人钱包**，不进平台总池。
4. **纯本地确定性宣纸风物海报 + 纯文字分享社区动态组件 + ESP32 硬件灯笼脉冲联动**。

---

## 本地一键启动调试

无需安装任何第三方依赖（Node.js 18+ 即可）：

```bash
node dev.mjs
```

浏览器访问 `http://127.0.0.1:3000` 即可体验完整前后端功能。
- 独立扫码入驻直达地址：`http://127.0.0.1:3000/?mode=onboard`

---

## Vercel 部署与测试站（`xjdao.net`）联调步骤

1. 将代码推送到 GitHub 仓库，在 Vercel 导入并点击 **Deploy**（零依赖，约 5 秒完成）。
2. 登录乡建 DAO 测试站 `https://xjdao.net` →「我的 → 积分支付应用」→ 注册应用：
   - **HTTPS 返回地址**：`https://你的域名.vercel.app/rice/return`
3. 在 **Vercel → Project Settings → Environment Variables** 填入（可选兜底，摊主也可在扫码入驻时直接绑定各自密钥）：
   - `RICE_API_BASE_URL` = `https://xjdao.net`
   - `RICE_CHECKOUT_ORIGIN` = `https://xjdao.net`
   - `RICE_PAYMENT_KEY` = `你复制的测试站密钥`
   - `RICE_POINT_ID` = `卡片上的积分 ID`
4. **现场演示付款避坑提示**：
   - 测试站规则要求 **付款账号 ≠ 收款密钥所属账号**（不能自己付给自己），现场演示请用账号 A 生成摊主收款密钥，手机浏览器登录已有测试积分的账号 B 扫码付款。

## ESP32 硬件摊头灯笼接口（👉 详细接线与烧录代码见 [HARDWARE_HANDOFF.md](./HARDWARE_HANDOFF.md)）
- **硬件工程师交接专档**：请直接打开仓库根目录的 [`HARDWARE_HANDOFF.md`](./HARDWARE_HANDOFF.md)（内含接口说明、`curl` 自测命令及免证书直连 Vercel HTTPS 的 ESP32 Arduino / MicroPython 完整代码）。
- 硬件轮询（读后自动复位）：`GET /api/hardware-pulse?stall_id=stall-puhan`
- 前端数字孪生只读观察：`GET /api/hardware-pulse?stall_id=stall-puhan&peek=1`
- 手动测试触发亮灯：`POST /api/hardware-pulse?stall_id=stall-puhan`
