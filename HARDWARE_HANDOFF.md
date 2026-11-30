# 《乡集》硬件双向联动交接文档

## 2026-11-30 现场 DEMO 当前入口

**当前对外联动不包含灯笼，也不把灯光效果作为交付或验收结果；只保留“线上点赞抵达现场”和“线下互动回到线上”两条数据流。下方协议保留旧事件名兼容说明，但所有示例统一使用当前公网域名。**

- 在线演示：<https://xiangjizhi.vercel.app/?stall=stall-mx2l7wiz-9fn>。
- 线上绑定 `stall-mx2l7wiz-9fn`（乡集·回响体验摊，云南大理）；固件内部设备 ID 仍为 `stall-mushroom`，由电脑桥接映射。
- 线下「我的喜欢」→ 电脑 POST `offline_like` → 对应地图摊位热度增加并出现大火焰提示。
- 线下扫码支付确认 1 稻米 → `xjdao.net` 支付回跳完成服务端核验 → 对应地图摊位热度进一步增加。`offline_rice` 仅供能够取得可信支付确认的外部桥接使用，当前 USB 桥不会伪造支付结果。
- 网页体验点赞 → 服务端 `online_like` → 电脑 GET 消费 → 硬件语音提示「有人给我们点赞啦」。线下热度事件不进入该播放通道。
- HTTP 路径为 `https://xiangjizhi.vercel.app/api/hardware-pulse?stall_id=stall-mx2l7wiz-9fn`；只读观察加 `&peek=1`，普通 GET 会消费消息，不要另开第二个轮询端。
- USB 桥接约每 2 秒轮询线上消息，现场事件优先上传；网页用只读 `/api/state?view=heat` 约每 3 秒更新热度。网络仍有延迟，不承诺即时同步。
- 固件、录音素材、桥接脚本和必要驱动均在 `hardware/echo/`；本轮验收只覆盖上述两条双向数据流。

收到本地反馈、收到服务器回执、网页显示变化和实体播放完成是不同证据。已实测单设备双向体验闭环；`xjdao.net` 测试支付由网站单独核验，不能用硬件回执替代。正式商业支付可靠性、结算和安全验收未纳入本轮范围。服务端按 `event_id` 幂等处理现场事件，桥接遇到超时会使用同一 ID 有界重试 3 次；尚未确认上传的事件只驻留桥接进程内存，不承诺断电或进程退出后的补传。单槽线上点赞消息也不保证密集事件逐条播报。

## API 协议与历史兼容

本文档面向现场硬件与互动装置开发者。当前联动不包含灯笼，也不以灯光作为联动结果，只有两条明确的数据流：

1. **线上 → 线下语音**：游客在网页点赞某个摊位后，摊位硬件拉取待播报内容并播放「有人给我们点赞啦」。
2. **线下 → 线上热度**：硬件只回传现场「我的喜欢」；扫码支付 1 稻米则由 `xjdao.net` 支付回跳完成服务端核验后直接更新热度。

线上公网地址：`https://xiangjizhi.vercel.app`。以下示例默认使用 `stall-puhan`，当前小蘑菇桥接绑定 `stall-mx2l7wiz-9fn`；实际接线时使用设备已登记的摊位 ID。

## 一、线上点赞触发线下语音

### 1. 硬件轮询待播报语音

```http
GET /api/hardware-pulse?stall_id=stall-puhan
```

设备从未收到播报时：

```json
{
  "stall_id": "stall-puhan",
  "trigger": false,
  "event": "idle",
  "speech": "",
  "count": 0,
  "lastTriggeredAt": null
}
```

有新点赞：

```json
{
  "stall_id": "stall-puhan",
  "trigger": true,
  "event": "online_like",
  "speech": "有人给我们点赞啦",
  "count": 3,
  "lastTriggeredAt": 1764380199000
}
```

当 `trigger` 为 `true` 时播放 `speech`。普通 GET 读取成功后会消费该消息，再次读取会得到 `trigger: false`，避免重复播报。`count` 单调增加，也可用作设备侧去重依据。

消息被消费后，`event`、`speech`、`count` 与 `lastTriggeredAt` 会继续保留，只有 `trigger` 变为 `false`；设备应只以 `trigger` 判断是否播放。

调试页面如需只读观察而不消费消息，可以增加 `peek=1`：

```http
GET /api/hardware-pulse?stall_id=stall-puhan&peek=1
```

### 2. 不经过网页，手动模拟线上点赞

```http
POST /api/hardware-pulse?stall_id=stall-puhan&event=online_like
Content-Type: application/json

{"speech":"有人给我们点赞啦"}
```

`event=like` 作为旧版兼容别名仍可使用。

## 二、线下互动同步线上热度

### 1. 现场「我的喜欢」

```http
POST /api/hardware-pulse?stall_id=stall-puhan&event=offline_like
```

响应示例：

```json
{
  "ok": true,
  "stallId": "stall-puhan",
  "event": "offline_like",
  "heat": 15,
  "boost": 1,
  "message": "线下「我的喜欢」已同步，线上摊位热度上升"
}
```

### 2. 模拟可信支付确认后的热度事件

下面的 `offline_rice` 是给已经取得可信支付确认的外部系统做协议联调用的模拟入口。它本身不校验支付凭证，直接调用不能证明真实付款成功；当前 USB 桥也不会发送该事件。

```http
POST /api/hardware-pulse?stall_id=stall-puhan&event=offline_rice
```

响应示例：

```json
{
  "ok": true,
  "stallId": "stall-puhan",
  "event": "offline_rice",
  "heat": 17.5,
  "boost": 2.5,
  "message": "线下扫码支付 1 稻米已同步，线上摊位热度上升"
}
```

旧版 demo 的 `event=wave` 或不带 `event` 的 POST 会按一次 `offline_like` 处理，便于旧设备平滑升级。新设备应显式发送 `offline_like`；只有能独立取得可信支付确认的系统才可发送 `offline_rice`。

## 三、历史默认摊位 ID（仅兼容参考）

| 展位 | 摊位名称 | `stall_id` |
| :--- | :--- | :--- |
| A01 | 帮帮乡味生活馆 | `stall-puhan` |
| A02 | 穆亩 MUMU 农场 | `stall-mumu` |
| A03 | 老种子交换驿站 | `stall-seed` |
| B01 | 喜洲古法红糖铺 | `stall-sugar` |
| B02 | 山野古树茶寮 | `stall-tea` |
| B03 | 乡建稻米兑换驿站 | `stall-rice-hub` |
| B04 | 苍山菌菇实验室 | `stall-mushroom` |
| C01 | 草木蓝染工坊 | `stall-dye` |
| C02 | 瓦猫柴烧土陶坊 | `stall-pottery` |
| C03 | 高黎贡小粒手冲车 | `stall-coffee` |

## 四、联调自测

```bash
# 1. 模拟网页给 A01 点赞，生成一条待播报语音
curl -X POST "https://xiangjizhi.vercel.app/api/hardware-pulse?stall_id=stall-puhan&event=online_like" \
  -H "Content-Type: application/json" \
  -d '{"speech":"有人给我们点赞啦"}'

# 2. 模拟硬件读取并消费语音，应看到 trigger=true 与 speech
curl "https://xiangjizhi.vercel.app/api/hardware-pulse?stall_id=stall-puhan"

# 3. 再次读取，应看到 trigger=false
curl "https://xiangjizhi.vercel.app/api/hardware-pulse?stall_id=stall-puhan"

# 4. 模拟现场「我的喜欢」，响应中的 heat 应上升
curl -X POST "https://xiangjizhi.vercel.app/api/hardware-pulse?stall_id=stall-puhan&event=offline_like"

# 5. 仅模拟“可信支付已确认”后的热度事件；不能作为付款成功证据
curl -X POST "https://xiangjizhi.vercel.app/api/hardware-pulse?stall_id=stall-puhan&event=offline_rice"
```

随后刷新网页或等待前端下一次状态轮询，对应摊位会显示新的热度。

## 五、ESP32 参考骨架

设备需要实现两个动作：周期拉取并播放语音，以及在现场「我的喜欢」发生时 POST `offline_like`。具体 TTS、音频模块或按钮接线由现场硬件方案决定；支付结果由网站服务端核验，不交给普通 ESP32 自行声明。

```cpp
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>

const char* WIFI_SSID = "现场热点";
const char* WIFI_PASS = "现场密码";
const char* BASE_URL = "https://xiangjizhi.vercel.app/api/hardware-pulse?stall_id=stall-puhan";

void announceSpeech(const String& body) {
  // 在此解析 speech 并交给实际 TTS / 音频模块。
  // 默认文案固定为「有人给我们点赞啦」，也可直接播放预置音频。
  Serial.println("[乡集] 收到线上点赞：有人给我们点赞啦");
}

void postOfflineEvent(const char* eventName) {
  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;
  String url = String(BASE_URL) + "&event=" + eventName;
  if (http.begin(client, url)) {
    http.addHeader("Content-Type", "application/json");
    int code = http.POST("{}");
    Serial.printf("[乡集] 回传 %s，HTTP %d\n", eventName, code);
    http.end();
  }
}

void pollOnlineLikes() {
  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;
  if (http.begin(client, BASE_URL)) {
    http.setTimeout(4000);
    int code = http.GET();
    if (code == 200) {
      String body = http.getString();
      if (body.indexOf("\"trigger\":true") >= 0) announceSpeech(body);
    }
    http.end();
  }
}

void setup() {
  Serial.begin(115200);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) delay(400);
}

void loop() {
  if (WiFi.status() == WL_CONNECTED) pollOnlineLikes();

  // 现场「我的喜欢」触发时调用：postOfflineEvent("offline_like");

  delay(1600);
}
```

## 六、联调注意事项

1. 建议硬件每 1.5–2 秒轮询一次，语音播报后以 `count` 去重。
2. 普通硬件不发送 `offline_rice`；该事件只供能独立取得可信支付确认的外部系统联调，不能仅凭扫码动作发送。
3. 每台设备固定绑定一个 `stall_id`，不要让用户输入任意摊位 ID。
4. ESP32 通常只支持 2.4GHz Wi‑Fi；使用手机热点时需开启兼容模式。
5. `client.setInsecure()` 仅适合黑客松现场联调；长期部署应校验证书或固定可信根证书。
