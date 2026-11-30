# 乡集·回响：小蘑菇硬件 DEMO

当前固件 `echo-0.6.2`，面向幻尔 ESP32-S3 开发板 V1.1（16 MB Flash、OPI PSRAM）。现场使用 USB 串口连接电脑，由电脑访问 HTTPS 网站；电脑需要联网，开发板无需连接 Wi-Fi。

## 当前演示

- 手掌靠近感应区：本地爱心/灯光反馈，上传一次现场事件，地图增加热度并出现大火焰。感应是物体靠近检测，不是手势分类；必须离开后再次靠近，上传间隔至少 3 秒。
- 线上体验点赞：硬件收到支持，显示大爱心、亮灯并播放用户录制的感谢支持音频。
- 触摸蘑菇：按入土里、弹回、触摸音效；属于玩耍，不上传热度。
- 空闲约 120 秒：依次轮播 3 段用户招呼录音。互动优先，可中断闲时吆喝。

热度不代表满意度、购买人数、独立访客数或真实支付。当前完整验证的是体验点赞与现场热度；真实稻米支付和任务结算需单独验收。

## 运行已烧录的设备

在本目录安装串口依赖并运行：

```powershell
py -3.11 -m pip install -r requirements.txt
py -3.11 -u tools/online-bridge.py --port COM21
```

其他电脑将 `COM21` 换为实际串口。桥接运行期间关闭 Arduino 串口监视器及其他占用串口的程序。看到 `[bridge] ready=1` 表示设备已暂停旧 Wi-Fi 工作线程，`api_connected=1` 表示电脑已取得合法 API 响应；这两项不代替实体播放或地图变化的验收。

当前映射在 `tools/online-bridge.py` 顶部：

| 用途 | 值 |
| --- | --- |
| 线上演示摊位 | `stall-mx2l7wiz-9fn`（乡集·回响体验摊，云南大理） |
| 固件内部设备标识 | `stall-mushroom` |
| 网站 | `https://xiangjizhi.vercel.app` |

这两个标识不同是有意的：电脑做映射，HTTP 请求及回执验证使用线上摊位，USB 指令使用固件标识。不要把旧 `stall-mushroom` 的网络消息当成当前体验摊的消息。

保持桥接窗口运行。退出时设备进入未连接状态，不自动切回旧 Wi-Fi 摊位。固件历史 Wi-Fi 实现仍保留，重启后应重新启动桥接并等待 ready；不要同时运行两个消费端。

## 从源码编译

已验证 Arduino ESP32 core **2.0.17**。需要 Arduino CLI（命令行编译工具）及此版本板卡包；源码包含当前使用的 Adafruit、ArduinoJson 和 ES8311 驱动，保留各自许可。

```powershell
# 首次准备板卡包；下载位置可用 ARDUINO_DIRECTORIES_DATA 等环境变量配置。
arduino-cli core update-index --additional-urls https://espressif.github.io/arduino-esp32/package_esp32_index.json
arduino-cli core install esp32:esp32@2.0.17 --additional-urls https://espressif.github.io/arduino-esp32/package_esp32_index.json

# 只编译；默认不会烧录。
./build.ps1

# 明确需要更新板子时，先停止桥接，再编译并烧录。
./build.ps1 -Upload -Port COM21
```

CLI 不在 PATH 时用 `-ArduinoCli '实际路径/arduino-cli.exe'`；已有板卡包可用 `-ArduinoData '实际数据目录'`。脚本使用 16 MB Flash、`app3M_fat9M_16MB` 分区、OPI PSRAM 和 USB CDC。不要对其他型号直接套用引脚或清空整片 Flash。

当前已校准设备的颜色、音量和触摸设置存于 NVS（设备非易失性配置），正常烧录应用无需擦除。新板需要重新确认硬件及校准；本机校准值不是所有板子的通用值。

## 录音与画面

`assets/audio/` 保留用户授权纳入本项目的 5 段录音：

| 文件 | 用途 |
| --- | --- |
| `welcome-invite.m4a` | 闲时招呼 1 |
| `welcome-playful.m4a` | 闲时招呼 2 |
| `welcome-market.m4a` | 闲时招呼 3，本轮新增 |
| `thanks-like.m4a` | 现场互动感谢 |
| `thanks-support.m4a` | 线上支持感谢 |

固件已经包含转换后的 16 kHz 单声道 PCM，正常编译不需要音频工具。更换录音时：

```powershell
py -3.11 -m pip install -r requirements-audio.txt
py -3.11 firmware/pack-user-voice.py
./build.ps1
```

转换做轻度降噪、响度对齐及削波校验，不更改录音台词。原始 PNG 与图像打包脚本也在本目录，重新打包图像需要 Windows PowerShell 和 System.Drawing；现有生成头文件可直接编译。

## 联调证据与边界

2026-11-30 已在本机实测：现场感应上传后地图加热、网页体验点赞后设备确认接收并完成动画/灯光/录音、新增第 3 段录音完整播放（219264 PCM 字节）。用户已确认实体反馈正常。USB 上传到服务器确认曾测得约 3.4–3.8 秒；不是零延迟。

桥接只在服务端确认后给出上传成功。POST 无可靠服务端幂等能力，遇到超时不自动重发，避免重复加热；事件仅驻留内存，不承诺断网补传。线上 GET 会消费单槽待播报消息，多个快速点赞可能合并，设备断连时已被读取的消息也不能保证恢复。USB 指令重发使用同一 ID，收到匹配设备回执后才继续消费下一条。

## 本地诊断

先停止桥接，再使用 115200 波特率串口发送一行命令：`status` 查看状态，`light-test` 测试动画/灯，`support-voice-test` 测试感谢录音，连续 `voice-test` 轮换闲时录音，`touch-cal` 开始三点触摸校准，`hawking off` / `hawking on` 临时关闭/开启吆喝。自检不会自动写线上热度，不能当作线上联通证据。诊断结束重新启动桥接。
