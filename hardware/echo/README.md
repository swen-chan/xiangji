# 乡集·回响：小蘑菇硬件 DEMO

当前固件 `echo-0.6.2`、USB 桥 `0.6.3`，面向幻尔 ESP32-S3 开发板 V1.1（16 MB Flash、OPI PSRAM）。现场使用 USB 串口连接电脑，由电脑访问 HTTPS 网站；电脑需要联网，开发板无需连接 Wi-Fi。

## 当前演示

- **线上 → 线下**：网页体验摊收到点赞后，电脑桥接消费 `online_like`，硬件语音提示「有人给我们点赞啦」。
- **线下 → 线上**：现场触发「我的喜欢」后，电脑桥接回传 `offline_like`，地图对应摊位增加热度并出现大火焰。
- **扫码支付 → 线上**：`xjdao.net` 确认支付成功并完成回跳核验后，网站直接增加对应摊位热度；桥接程序不会伪造支付成功事件。

当前对外联动不包含灯笼，也不把板载灯光效果作为交付或验收结果。热度不代表满意度、购买人数或独立访客数；「我的喜欢」、支付结果和任务结算是不同证据，不能相互替代。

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
| `thanks-like.m4a` | 线下「我的喜欢」本地反馈素材，不作为线上 → 线下联动验收 |
| `thanks-support.m4a` | 线上点赞语音提示素材 |

固件已经包含转换后的 16 kHz 单声道 PCM，正常编译不需要音频工具。更换录音时：

```powershell
py -3.11 -m pip install -r requirements-audio.txt
py -3.11 firmware/pack-user-voice.py
./build.ps1
```

转换做轻度降噪、响度对齐及削波校验，不更改录音台词。原始 PNG 与图像打包脚本也在本目录，重新打包图像需要 Windows PowerShell 和 System.Drawing；现有生成头文件可直接编译。

## 联调证据与边界

2026-11-30 已在本机实测：线下互动上传后地图热度增加，网页体验点赞后设备确认接收并完成语音提示；新增第 3 段录音完整播放（219264 PCM 字节）。USB 上传到服务器确认曾测得约 3.4–3.8 秒；不是零延迟。扫码支付由网站支付回跳单独核验，不以硬件回执代替支付结果。

桥接只在服务端确认后给出上传成功。现场 POST 使用 `event_id` 幂等处理；遇到超时或 5xx 时，桥接使用同一 ID 最多尝试 3 次，避免重复加热。尚未确认上传的事件仅驻留进程内存，不承诺断电或进程退出后的补传。线上 GET 会消费单槽待播报消息，多个快速点赞可能合并，设备断连时已被读取的消息也不能保证恢复。现场同步成功应看到 `[bridge_post] ... accepted=1 ... heat=...` 与板端 `[bridge_wave_ack] ... accepted=1`。

## 本地诊断

先停止桥接，再使用 115200 波特率串口发送一行命令：`status` 查看状态，`support-voice-test` 测试点赞语音，连续 `voice-test` 轮换录音。固件仍保留 `light-test`、`touch-cal` 等底层硬件诊断命令，但它们不属于当前联动，也不会写入线上热度。诊断结束重新启动桥接。
