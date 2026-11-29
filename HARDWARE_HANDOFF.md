# 《乡集志》硬件开发板联调交接文档（给硬件工程师）

你好！前端与 Vercel 云端接口已经全部就绪。本文档包含你起床后独立完成 **实体摊头灯笼 / 开发板（ESP32 等）** 联调所需的全部接口、自测方法与可直接烧录的示例代码，无需等待前端同学在线即可独立调通。

---

## 一、 核心联动机制（30 秒看懂）

当现场观众在《乡集志》网页上完成以下任一动作时，云端会为对应摊位点亮一次硬件脉冲信号：
1. 在 `xjdao.net` 收银台完成真实稻米支付回跳核验成功；
2. 在未绑密钥的摊位点击「送 1 粒稻米点亮摊位」（演示模式点亮）；
3. 直接点击网页地图左下角硬件状态栏里的 **「⚡ 试亮灯」** 按钮（专为硬件联调留的快捷开关！）。

**硬件侧只需做一件事**：每隔 **1.5 ~ 2 秒** 轮询一次下方的 `GET` 接口。当读到 `"trigger": true` 时，控制实体 LED 灯带/灯笼执行亮灯或呼吸灯动效即可。

> **防重复亮灯机制**：服务端采用 **「读后即焚（自动复位）」** 设计——你的硬件板子一旦读到一次 `"trigger": true`，服务端会立即自动把 `trigger` 重置回 `false`，你无需再发回执请求！
> *(注：网页前端自带的数字孪生指示灯使用的是 `?peek=1` 只读观察模式，**绝对不会抢走或消耗掉你硬件板子的 `trigger` 信号**，请放心同时打开网页联调。)*

---

## 二、 接口规范与摊位 ID 对照表

线上公网部署域名已就绪：**`https://xiangjizhi.vercel.app`**（本地跑 `node dev.mjs` 调试则为 `http://局域网IP:3000`）。

### 1. 硬件轮询接口（ESP32 调用此接口）
```http
GET https://xiangjizhi.vercel.app/api/hardware-pulse?stall_id=stall-puhan
```
- **注意**：硬件调用时 **不要** 带 `peek=1` 参数。
- **平时空闲响应（HTTP 200）**：
  ```json
  {
    "stall_id": "stall-puhan",
    "trigger": false,
    "count": 2,
    "lastLitAt": 1764380123456
  }
  ```
- **有人点亮摊位时的响应（HTTP 200）**：
  ```json
  {
    "stall_id": "stall-puhan",
    "trigger": true,
    "count": 3,
    "lastLitAt": 1764380199000
  }
  ```
  - **判断逻辑建议**：只要满足 `trigger == true`（或者对比发现 `count` 比上一次记录的值变大了），就触发实体灯亮起！

### 2. 手动触发测试接口（无需走支付流程，随时自测）
```http
POST https://xiangjizhi.vercel.app/api/hardware-pulse?stall_id=stall-puhan
```
返回：
```json
{ "ok": true, "stallId": "stall-puhan", "message": "Pulse triggered" }
```

### 3. 内置固定展位与 `stall_id` 对照表

路演主设备建议优先绑定 **`stall-puhan`（A01 展位）** 或 **`stall-tea`（B02 中央展位）**：

| 展位号 | 摊位名称 | `stall_id` 参数值 | 备注 |
| :--- | :--- | :--- | :--- |
| **A01** | 🌾 蒲韩风物小摊 | `stall-puhan` | **默认主联调摊位**（未选摊位直接点网页「⚡ 试亮灯」默认触发它） |
| **B02** | 🍵 山野古树茶寮 | `stall-tea` | 集市正中央展位 |
| **A03** | 🌱 老种子交换驿站 | `stall-seed` | 北街农产展位 |
| **B04** | 🍄 苍山菌菇实验室 | `stall-mushroom` | 东侧农产展位 |
| **C01** | 🧵 草木蓝染工坊 | `stall-dye` | 南街手作展位 |
| **C03** | ☕ 高黎贡小粒手冲车 | `stall-coffee` | 南街咖啡展位 |

---

## 三、 上电前先用电脑终端 10 秒自测

打开终端，把下面域名换成线上 Vercel 域名跑一下，确认云端收发完全正常：

```bash
# 1. 模拟有人点亮 A01 摊位（触发脉冲）
curl -X POST "https://xiangjizhi.vercel.app/api/hardware-pulse?stall_id=stall-puhan"

# 2. 模拟 ESP32 第 1 次轮询读取（此时应看到 "trigger": true）
curl "https://xiangjizhi.vercel.app/api/hardware-pulse?stall_id=stall-puhan"

# 3. 模拟 ESP32 第 2 次轮询读取（此时应自动复位为 "trigger": false）
curl "https://xiangjizhi.vercel.app/api/hardware-pulse?stall_id=stall-puhan"
```

或者更简单：**直接打开线上网页 → 点击地图左下角的「⚡ 试亮灯」按钮**，你的开发板在 2 秒内就会收到 `"trigger": true`！

---

## 四、 ESP32 参考代码（直接改 WiFi 与域名即可烧录）

### 方案 A：Arduino C++（ESP32 标准开发板）

> 已内置 `client.setInsecure()` 跳过繁琐的 HTTPS 根证书校验，可直接请求 Vercel 的 `https://` 地址。

```cpp
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>

// ====== 修改以下 3 项配置 ======
const char* WIFI_SSID     = "你的现场热点名称";
const char* WIFI_PASS     = "你的现场热点密码";
const char* PULSE_API_URL = "https://xiangjizhi.vercel.app/api/hardware-pulse?stall_id=stall-puhan";

// 灯笼引脚（ESP32 板载蓝灯通常为 GPIO 2，外接继电器/LED 灯带请按实际接线修改）
const int LANTERN_PIN = 2;

int lastCount = -1;
unsigned long lanternOffAt = 0;

void triggerLanternEffect() {
  Serial.println("🏮 [乡集志] 收到点亮信号！点亮实体摊头灯笼...");
  digitalWrite(LANTERN_PIN, HIGH);
  // 保持常亮 6 秒（你也可以在这里改成 PWM 暖光呼吸灯或驱动 WS2812 灯带）
  lanternOffAt = millis() + 6000;
}

void setup() {
  Serial.begin(115200);
  pinMode(LANTERN_PIN, OUTPUT);
  digitalWrite(LANTERN_PIN, LOW);

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("正在连接 WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(400);
    Serial.print(".");
  }
  Serial.println("\nWiFi 已连接！IP: " + WiFi.localIP().toString());
}

void loop() {
  // 到时间自动熄灭（或恢复低亮度待机微光）
  if (lanternOffAt > 0 && millis() > lanternOffAt) {
    digitalWrite(LANTERN_PIN, LOW);
    lanternOffAt = 0;
    Serial.println("🏮 灯笼恢复待机状态");
  }

  if (WiFi.status() == WL_CONNECTED) {
    WiFiClientSecure client;
    client.setInsecure(); // 免配根证书直接访问 Vercel HTTPS

    HTTPClient http;
    if (http.begin(client, PULSE_API_URL)) {
      http.setTimeout(4000);
      int code = http.GET();
      if (code == 200) {
        String body = http.getString();
        // 轻量解析，无需安装第三方 ArduinoJson 库也能跑
        bool isTrigger = body.indexOf("\"trigger\":true") >= 0;
        if (isTrigger) {
          triggerLanternEffect();
        }
      } else {
        Serial.printf("轮询返回状态码: %d\n", code);
      }
      http.end();
    }
  } else {
    WiFi.reconnect();
  }

  // 建议保持 1.5 ~ 2 秒轮询一次：响应快，且能让 Vercel 云函数保持热启动状态不丢内存
  delay(1600);
}
```

### 方案 B：MicroPython（ESP32 / Pico W）

```python
import network, urequests, time
from machine import Pin

WIFI_SSID = "你的现场热点名称"
WIFI_PASS = "你的现场热点密码"
API_URL   = "https://xiangjizhi.vercel.app/api/hardware-pulse?stall_id=stall-puhan"

led = Pin(2, Pin.OUT)

wlan = network.WLAN(network.STA_IF)
wlan.active(True)
wlan.connect(WIFI_SSID, WIFI_PASS)
while not wlan.isconnected():
    time.sleep(0.4)
print("WiFi connected:", wlan.ifconfig())

while True:
    try:
        r = urequests.get(API_URL)
        data = r.json()
        r.close()
        if data.get("trigger"):
            print("🏮 收到点亮脉冲！count =", data.get("count"))
            led.value(1)
            time.sleep(5)
            led.value(0)
    except Exception as e:
        print("Poll error:", e)
    time.sleep(1.6)
```

---

## 五、 现场联调排查小贴士

1. **推荐轮询间隔 `1.5s ~ 2s`**：Vercel 免费版 Serverless 函数在有持续轮询请求时会保持实例常驻（Warm），不会因为冷启动清空内存脉冲状态。
2. **手机热点频段**：ESP32 仅支持 **2.4GHz Wi-Fi**（若用 iPhone 开热点，请打开「最大兼容性」开关）。
3. **如何配合路演**：路演时建议把开发板绑在 `stall-puhan`（A01 蒲韩风物小摊）。台上无论是演示真实 `xjdao.net` 扫码付稻米给 A01，还是点左下角「⚡ 试亮灯」，开发板都会在 1~2 秒内同步亮起！
