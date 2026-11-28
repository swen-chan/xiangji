# 乡集志（Vercel 一键部署版）

## 部署与密钥配置步骤
1. 将本项目推送到你的 GitHub 仓库。
2. 在 Vercel 中点击 **Add New Project** 导入该仓库，直接点击 **Deploy**（零依赖，约 5 秒完成）。
3. 部署完成后，复制你的 HTTPS 域名，例如 `https://xiangjizhi.vercel.app`。
4. 登录测试站 `https://xjdao.net` →「我的 → 积分支付应用」→ 注册应用：
   - 应用名称：`乡集志`
   - HTTPS 返回地址：`https://你的域名.vercel.app/rice/return`
5. 复制生成的密钥和积分 ID，回到 **Vercel → Project Settings → Environment Variables** 填入：
   - `RICE_API_BASE_URL` = `https://xjdao.net`
   - `RICE_CHECKOUT_ORIGIN` = `https://xjdao.net`
   - `RICE_PAYMENT_KEY` = `你复制的密钥`
   - `RICE_POINT_ID` = `卡片上的积分 ID`
6. 在 Vercel 中点击一次 **Redeploy** 使环境变量生效即可！

## 硬件开发板联调接口
- 轮询接口：`GET https://你的域名.vercel.app/api/hardware-pulse?stall_id=stall-puhan`
- 返回示例：`{"stall_id":"stall-puhan","trigger":true,"count":1,"lastLitAt":1764380000000}`
- 手动测试触发：`POST https://你的域名.vercel.app/api/hardware-pulse?stall_id=stall-puhan`
