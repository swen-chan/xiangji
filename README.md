# 乡集 (xiangji) · 大理乡建市集活地图

> **以图记乡，以米连人** —— 面向乡建DAO与去中心化线下互助社区经济的大理市集活地图。

2026-11-30 DEMO：<https://xiangjizhi.vercel.app/?stall=stall-mx2l7wiz-9fn>。本轮新增现场热度大火焰、盲盒选择动效及小蘑菇硬件源码/录音。提交与验收边界见 [SUBMISSION.md](./SUBMISSION.md)，硬件运行见 [hardware/echo/README.md](./hardware/echo/README.md)。

《乡集》把一次线下大集中的摊位、风物、互助与交易关系带到线上：游客可以在正北向的大理区域底图上逛摊，摊主可以扫码入驻，乡建伙伴可以用稻米下单、发布社区动态，并让线上与现场互动双向同步。

## 当前项目数据

- **10 个默认摊位**，使用 A01—C03 现场展位编号叠加在正北向大理底图上；另保留 2 个空闲入驻展位。摊位图标表达活动展位层，并非导航坐标。
- **22 件在售风物**，覆盖生态农产、美食饮品与手作器物。
- 默认内容包含真实摊位或商品照片、来源乡建节点、商品规格、稻米价格、摊主故事与互助任务。

## 核心能力

1. **真实大理底图上的市集活地图**
   - 使用大理区域真实底图提供方位参照，不再以手绘地形代替地图；底图裁切与摊位覆盖层共用同一坐标投影。
   - 在底图上叠加摊位、互助路线、热度火苗、稻米粒子和缘分盲盒等现有互动效果。
   - 摊位热度会随着线上点赞、稻米支持和现场互动实时变化。

2. **摊位浏览、风物下单与收件信息管理**
   - 游客可以查看摊位故事和在售风物，选择数量后使用稻米下单。
   - 「设置 → 收件信息管理」支持保存多个收件人、手机号和地址，新增、编辑、删除并设置默认项。
   - 下单时可以直接选择已保存的收件信息并自动填入，也可以为本次订单临时修改；旧版保存的上一次收件信息会自动兼容。

3. **扫码入驻与摊主个人钱包**
   - 「摊主入驻」生成公网 HTTPS 二维码，手机扫码进入独立表单（`/?mode=onboard`）。
   - 摊主可以录入风物、商品、照片、来源节点与第一条互助任务，并生成带摊位二维码的风物海报。
   - 摊主可绑定个人 `https://xjdao.net` 收款密钥；顾客的稻米订单由该摊主钱包直接收取。未绑定时才使用部署环境配置的兜底收款应用。

4. **双数字身份与乡建社区分享**
   - 支持乡建DAO OAuth 2.0 + PKCE 登录，并在授权后直接发布社区动态。
   - 支持 Semi OAuth 2.0 + PKCE 登录；当前线上部署已完成 Semi 配置。
   - OAuth token 与支付密钥仅保存在服务端，不在浏览器响应中暴露。

5. **双向现场联动（小蘑菇与热度）**
   - **线上 → 线下**：游客体验点赞后，小蘑菇显示大爱心、亮灯并播放用户录制的感谢支持语音。
   - **线下 → 线上**：手掌靠近感应区后，硬件通过 USB 与电脑上传现场事件，摊位增加热度并出现大火焰；线下不发送稻米，也不表示评分或客流。
   - 触摸蘑菇会按入土里、弹回并播放音效；空闲轮播 3 段招呼录音。真实支付与任务结算另行验收。

6. **原生 Web 与轻量部署**
   - 原生 HTML、CSS、ES Modules、Canvas 2D 与 Vercel Node.js Serverless。
   - 使用原生 `<dialog>`、Popover、Container Queries 等平台能力；运行时零 npm 依赖。
   - 配置 Upstash Redis 后，摊位、互助任务、订单状态与硬件消息可跨 Serverless 实例同步。

## 本地启动

需要 Node.js 18+，无需安装第三方运行时依赖：

```bash
node dev.mjs
```

浏览器访问 `http://127.0.0.1:3000`。

- 摊主入驻表单：`http://127.0.0.1:3000/?mode=onboard`
- 供现场手机扫描的二维码始终使用 `PUBLIC_SITE_URL` 指定的公网 HTTPS 地址，不使用本地地址。

## Vercel 与测试站配置

1. 将仓库导入 Vercel。
2. 在 `https://xjdao.net` 的「我的 → 积分支付应用」登记应用，返回地址填写：
   - `https://你的公网域名/rice/return`
3. 参考 [`.env.example`](./.env.example) 配置 Rice、乡建DAO OAuth、Semi OAuth、Cookie 加密种子和 Upstash Redis。
4. 现场付款测试必须使用不同账号分别作为收款方与付款方，测试站不允许自己付款给自己。

本轮已验证演示地址为 `https://xiangjizhi.vercel.app`。代码中的历史默认域名可通过 `PUBLIC_SITE_URL` 覆盖。

## 硬件联动接口

完整协议、自测命令和 ESP32 示例见 [`HARDWARE_HANDOFF.md`](./HARDWARE_HANDOFF.md)。

- 获取并消费待播报语音：`GET /api/hardware-pulse?stall_id=stall-puhan`
- 只读查看待播报状态：`GET /api/hardware-pulse?stall_id=stall-puhan&peek=1`
- 模拟线上点赞语音：`POST /api/hardware-pulse?stall_id=stall-puhan&event=online_like`
- 回传线下「我的喜欢」：`POST /api/hardware-pulse?stall_id=stall-puhan&event=offline_like`
- 回传线下扫码支付 1 稻米：`POST /api/hardware-pulse?stall_id=stall-puhan&event=offline_rice`

## 主要目录

```text
public/                 原生 Web 前端、地图渲染与图片资源
api/                    Vercel Serverless API
api/_store.js           默认摊位、商品与共享状态
api/payment-create.js   Rice 支付意图创建
api/rice-return.js      支付回跳查单与幂等交付
api/hardware-pulse.js   线上语音与线下热度双向接口
hardware/echo/         小蘑菇固件、USB 桥接、用户录音与图像源素材
HARDWARE_HANDOFF.md     现场硬件联调协议
```
