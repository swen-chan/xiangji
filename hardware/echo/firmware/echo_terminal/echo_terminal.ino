#include <Arduino.h>
#include <WiFi.h>
#include <Preferences.h>
#include <sys/time.h>
#include "EchoCore.h"
#include "HiwonderBoard.h"
#include "MushroomUI.h"
#include "EchoNetwork.h"
#include "EchoAudio.h"
#include "TouchMapper.h"
#include "lib/json/ArduinoJson.h"

HiwonderBoard board;
MushroomUI ui;
EchoCore gate(3000);
EchoNetwork network;
EchoAudio audio;
TouchMapper touchMapper;
Preferences settings;
// Online integration uses the same mushroom stall as the screen character.
constexpr bool NETWORK_ENABLED = true;
constexpr char kOnsitePath[] = "/api/hardware-pulse?stall_id=stall-mushroom";
enum class Scene { idle, local, remote, lightTest };
Scene scene = Scene::idle;
uint32_t sceneAt = 0, localCount = 0, eventSequence = 0, uiFrames = 0;
uint16_t pendingRemote = 0;
bool pendingLocal = false;
uint32_t remoteReceived = 0, remoteStarted = 0, remoteFinished = 0;
uint32_t sceneFirstFrame = 0;
bool netReady = false, queueFull = false, lastEventSynced = false;
bool bridgeRequested = false, bridgeReady = false, bridgeConnected = false;
uint32_t bridgeHeartbeatAt = 0;
uint32_t bridgePauseGeneration = 0;
char lastBridgeRemoteId[80] = {};
bool nearState = false, rawLogging = false;
bool gateTestPassed = false;
bool uiReady = false, uiFaultShown = false;
bool colorDiagnostic = false, displayInverted = true, displayBgr = false;
bool hawkingEnabled = true;
bool touchReleased = false, previousTouch = false, characterCaptured = false;
bool touchDebug = false;
uint32_t lastTouchAt = 0;
uint32_t lastActivityAt = 0, lastHawkAt = 0;
constexpr uint32_t kHawkIntervalMs = 120000;

void setAmplifier(bool enabled) {
  if (!board.amplifier(enabled))
    Serial.printf("[audio] AMP command FAILED requested_on=%d; physical mute/output unknown\n", enabled);
}

void drawColorDiagnostic() {
  // Top uses direct fills. Bottom uses the same mutable-buffer bulk path as sprites.
  const uint16_t palette[] = {0x0000, 0xFFFF, 0xF800, 0x07E0, 0x001F, 0x8410, 0x19E6, 0x6266};
  board.tft.fillScreen(ST77XX_BLACK);
  uint16_t row[320];
  for (int i = 0; i < 8; ++i) {
    board.tft.fillRect(i * 40, 0, 40, 100, palette[i]);
    for (int x = i * 40; x < (i + 1) * 40; ++x) row[x] = palette[i];
  }
  for (int y = 140; y < 240; ++y) board.tft.drawRGBBitmap(0, y, row, 320, 1);
  Serial.printf("[color] inverted=%d bgr=%d; both rows expected black white red green blue gray forest soil\n", displayInverted, displayBgr);
}

void applyDisplayMode() {
  board.displayColorMode(displayInverted, displayBgr);
  if (colorDiagnostic) drawColorDiagnostic();
}
char bootId[33], lastEventId[80] = {};
String serialLine;

void showUiFault(const char *reason) {
  uiReady = false;
  if (uiFaultShown) return;
  uiFaultShown = true;
  Serial.printf("[ui] ERROR: %s; animation unavailable\n", reason);
  // No text and no framebuffer needed for this clearly distinct fault pattern.
  board.tft.fillScreen(ST77XX_BLACK);
  board.tft.fillRect(92, 76, 136, 88, ST77XX_RED);
  board.tft.fillRect(112, 110, 96, 20, ST77XX_YELLOW);
}

bool coreSelfTest() {
  bool ok = true;
  EchoCore g;

  // A hand already present at boot and a continuously held hand never count.
  ok &= !g.sampleProximity(true, 0);
  ok &= !g.sampleProximity(true, 1000);
  ok &= !g.sampleProximity(false, 1100);
  ok &= !g.sampleProximity(true, 1300);
  ok &= !g.sampleProximity(true, 1399); // 100 ms approach still required
  ok &= g.sampleProximity(true, 1400);
  ok &= !g.sampleProximity(true, 3000);

  // Two separate approaches produce events 900 ms apart (at 300 and 1200).
  g.reset();
  ok &= !g.sampleProximity(false, 0);
  ok &= !g.sampleProximity(true, 200);
  ok &= g.sampleProximity(true, 300);
  ok &= !g.sampleProximity(false, 350);
  ok &= !g.sampleProximity(true, 1100);
  ok &= g.sampleProximity(true, 1200);
  ok &= !g.sampleProximity(true, 2500);

  // Touch has the same 800 ms cooldown; a held touch cannot repeat.
  g.reset();
  ok &= !g.sampleTouch(false, 0);
  ok &= g.sampleTouch(true, 200);
  ok &= !g.sampleTouch(false, 250);
  ok &= g.sampleTouch(true, 1100); // second valid event 900 ms later
  ok &= !g.sampleTouch(true, 2500);

  // Starting during cooldown rejects the entire episode, even at expiry.
  g.reset();
  ok &= !g.sampleTouch(false, 0);
  ok &= g.sampleTouch(true, 200);
  ok &= !g.sampleTouch(false, 250);
  ok &= !g.sampleTouch(true, 999);
  ok &= !g.sampleTouch(true, 1000);
  ok &= !g.sampleTouch(true, 1600);
  ok &= !g.sampleTouch(false, 1700);
  ok &= !g.sampleTouch(true, 1899); // 199 ms release is insufficient
  ok &= !g.sampleTouch(true, 2000);
  ok &= !g.sampleTouch(false, 2100);
  ok &= g.sampleTouch(true, 2300);

  // Cooldown arithmetic crosses uint32_t wrap; a rejected hold stays rejected.
  g.reset();
  ok &= !g.sampleTouch(false, 0xFFFFFE00u);
  ok &= g.sampleTouch(true, 0xFFFFFF00u);
  ok &= !g.sampleTouch(false, 0xFFFFFF32u);
  ok &= !g.sampleTouch(true, 0x0000021Fu); // 799 ms after the event
  ok &= !g.sampleTouch(true, 0x00000220u); // 800 ms, but no new edge
  ok &= !g.sampleTouch(false, 0x00000240u);
  ok &= g.sampleTouch(true, 0x00000308u);
  g.reset();
  ok &= !g.sampleProximity(false, 0xFFFFFE00u);
  ok &= !g.sampleProximity(true, 0xFFFFFFD0u);
  ok &= !g.sampleProximity(true, 0x00000033u);
  ok &= g.sampleProximity(true, 0x00000034u); // 100 ms debounce across wrap

  // Either input claims the shared gate, cancelling the other's pending edge.
  g.reset();
  ok &= !g.sampleTouch(false, 0);
  ok &= !g.sampleProximity(false, 0);
  ok &= !g.sampleProximity(true, 200);
  ok &= g.sampleTouch(true, 250);
  ok &= !g.sampleProximity(true, 300);
  ok &= !g.sampleProximity(true, 1200);
  ok &= !g.sampleTouch(true, 1200);
  ok &= !g.sampleTouch(false, 1250);
  ok &= !g.sampleProximity(false, 1250);
  ok &= !g.sampleProximity(true, 1450);
  ok &= g.sampleProximity(true, 1550);
  ok &= !g.sampleTouch(true, 1550);
  ok &= !g.sampleTouch(true, 2500);

  // Missing samples cancel debounce and require a fresh observed release.
  g.reset();
  ok &= !g.sampleProximity(false, 0);
  ok &= !g.sampleProximity(true, 200);
  g.invalidateProximity();
  ok &= !g.sampleProximity(true, 400);
  ok &= !g.sampleProximity(true, 800);
  ok &= !g.sampleProximity(false, 900);
  ok &= !g.sampleProximity(true, 1100);
  ok &= g.sampleProximity(true, 1200);
  g.invalidateProximity();
  ok &= !g.sampleProximity(false, 1300);
  ok &= !g.sampleProximity(true, 1500); // invalidation must retain cooldown
  ok &= !g.sampleProximity(true, 2100);
  ok &= !g.sampleProximity(false, 2200);
  ok &= !g.sampleProximity(true, 2400);
  ok &= g.sampleProximity(true, 2500);
  // Online wave gate: 3 s cooldown, release required, no delayed held trigger.
  EchoCore onlineGate(3000);
  ok &= onlineGate.cooldownMs() == 3000;
  ok &= !onlineGate.sampleProximity(false, 0);
  ok &= !onlineGate.sampleProximity(true, 200);
  ok &= onlineGate.sampleProximity(true, 300);
  ok &= !onlineGate.sampleProximity(false, 400);
  ok &= !onlineGate.sampleProximity(true, 3200);
  ok &= !onlineGate.sampleProximity(true, 3400);
  ok &= !onlineGate.sampleProximity(false, 3500);
  ok &= !onlineGate.sampleProximity(true, 3700);
  ok &= onlineGate.sampleProximity(true, 3800);
  onlineGate.reset();
  ok &= onlineGate.cooldownMs() == 3000;
  return ok;
}

void reportStatus() {
  Serial.printf("[status] build=echo-0.6.2 local=%lu touch=%d touch_read=%d infrared=%d calibrated=%d wifi=%d server=%d heap=%u gate_test=%s near_on=%u far_off=%u stored_limits=%lu cooldown_ms=%lu ui_ready=%d ui_frames=%lu psram_total=%u psram_free=%u\n",
    (unsigned long)localCount, board.touchAvailable(), board.touchReadHealthy(),
    board.proximityAvailable(), board.proximityCalibrated(),
    WiFi.status() == WL_CONNECTED, netReady, ESP.getFreeHeap(), gateTestPassed ? "PASS" : "FAIL",
    board.proximityNearThreshold(), board.proximityFarThreshold(), (unsigned long)settings.getUInt("ps_limits", 0),
    (unsigned long)gate.cooldownMs(), uiReady && ui.ready(),
    (unsigned long)uiFrames, ESP.getPsramSize(), ESP.getFreePsram());
  Serial.printf("[status_extra] audio_ready=%d audio_busy=%d audio_volume=%u hawking=%d hawk_interval_ms=%lu display_inverted=%d display_bgr=%d color_test=%d\n",
    audio.ready(), audio.busy(), unsigned(audio.volume()), hawkingEnabled, (unsigned long)kHawkIntervalMs,
    displayInverted, displayBgr, colorDiagnostic);
  Serial.printf("[touch] mapped=%d calibrating=%d character_held=%d; toy play is NOT counted\n",
    touchMapper.ready(), touchMapper.active(), characterCaptured);
  Serial.printf("[integration] stall=stall-mushroom remote_received=%lu remote_started=%lu remote_finished=%lu pending_remote=%u pending_local=%d last_local_synced=%d queue_full=%d\n",
    (unsigned long)remoteReceived, (unsigned long)remoteStarted, (unsigned long)remoteFinished,
    unsigned(pendingRemote), pendingLocal, lastEventSynced, queueFull);
  Serial.printf("[transport] mode=%s bridge_ready=%d bridge_online=%d\n",
    bridgeRequested ? "usb" : "wifi", bridgeReady, bridgeConnected);
}

bool startScene(Scene next, uint32_t now) {
  if (!uiReady || !ui.canStartRemote()) return false;
  if (next == Scene::local && !audio.play(EchoAudio::Clip::thanks)) return false;
  if (next == Scene::remote && !audio.play(EchoAudio::Clip::rice)) return false;
  scene = next;
  sceneAt = now;
  sceneFirstFrame = uiFrames;
  lastActivityAt = now;
  if (next == Scene::local) ui.highFive(now);
  else if (next == Scene::remote || next == Scene::lightTest) ui.remote(now);
  return true;
}

void acceptLocal(const char *type, uint32_t now) {
  ++localCount;
  snprintf(lastEventId, sizeof(lastEventId), "%s-%lu", bootId, (unsigned long)++eventSequence);
  lastEventSynced = false;
  bool queued = bridgeRequested ? bridgeReady : (NETWORK_ENABLED && network.enqueue(lastEventId, type));
  queueFull = NETWORK_ENABLED && !queued;
  Serial.printf("[local] id=%s type=%s queued=%d synchronized=0 transport=%s\n", lastEventId, type, queued,
    bridgeRequested ? "usb" : "wifi");
  // Count/upload immediately; never interrupt a remote thank-you with another
  // foreground recording. Several local events may share one visual reply.
  pendingLocal = true;
  lastActivityAt = now;
}

// Commands are local USB only. Never echo network passwords or device tokens.
void handleCommand(const String &line) {
  if (line == "status") { reportStatus(); return; }
  if ((pendingRemote || scene == Scene::remote) && !line.startsWith("{")) {
    Serial.println("[command] remote thank-you is pending/playing; retry this diagnostic afterwards");
    return;
  }
  if (line == "touch-cal") {
    colorDiagnostic = false;
    audio.stop();
    if (characterCaptured) ui.releaseHead(millis());
    characterCaptured = false; touchReleased = false;
    gate.reset();
    touchMapper.start();
    return;
  }
  if (line == "touch-debug on") { touchDebug = true; return; }
  if (line == "touch-debug off") { touchDebug = false; return; }
  if (line == "like-test") {
    if (!colorDiagnostic && !touchMapper.active()) {
      Serial.println("[selftest] big-heart feedback only; NO event or count");
      startScene(Scene::local, millis());
    }
    return;
  }
  if (line == "color-test") {
    if (touchMapper.active()) { Serial.println("[color] finish touch calibration first"); return; }
    colorDiagnostic = true;
    audio.stop();
    drawColorDiagnostic(); return;
  }
  if (line == "color-end") {
    colorDiagnostic = false;
    gate.reset();
    lastActivityAt = millis();
    Serial.println("[color] diagnostic ended; choice not persisted unless color-save"); return;
  }
  if (line == "color-save") {
    const uint8_t mode = (displayInverted ? 1 : 0) | (displayBgr ? 2 : 0);
    const bool saved = settings.putUChar("display_mode", mode) == 1 && settings.getUChar("display_mode", 255) == mode;
    Serial.printf("[color] current mode persisted=%d\n", saved); return;
  }
  if (line == "voice-test") {
    Serial.println("[selftest] user-recorded welcome; NO online event");
    if (!colorDiagnostic && !touchMapper.active()) { const uint32_t at = millis(); if (audio.play(EchoAudio::Clip::welcome)) ui.hawk(at); lastHawkAt = at; }
    else Serial.println("[audio] leave color-test first");
    return;
  }
  if (line == "touch-sound-test") {
    Serial.println("[selftest] touch sound only; NO interaction or count");
    if (!colorDiagnostic && !touchMapper.active()) audio.play(EchoAudio::Clip::touchPop);
    return;
  }
  if (line == "support-voice-test") {
    Serial.println("[selftest] generic support recording only; NO rice gift or count");
    if (!colorDiagnostic && !touchMapper.active()) audio.play(EchoAudio::Clip::rice);
    return;
  }
  if (line == "hawking off") { hawkingEnabled = false; audio.stop(); return; }
  if (line == "hawking on") { hawkingEnabled = true; lastHawkAt = millis(); return; }
  if (line == "raw on") { rawLogging = true; Serial.println("[raw] enabled"); return; }
  if (line == "raw off") { rawLogging = false; return; }
  if (line == "light-test") {
    Serial.println("[selftest] screen/LED test, NOT a rice gift or interaction");
    startScene(Scene::lightTest, millis()); return;
  }
  StaticJsonDocument<768> doc;
  if (deserializeJson(doc, line)) { Serial.println("[command] invalid"); return; }
  if (doc["bridge_mode"].is<bool>()) {
    bridgeRequested = doc["bridge_mode"].as<bool>();
    bridgeReady = false; bridgeConnected = false; netReady = false;
    bridgeHeartbeatAt = millis();
    bridgePauseGeneration = network.requestPause(bridgeRequested);
    Serial.printf("[bridge] requested=%d; wait for worker pause acknowledgement\n", bridgeRequested);
  }
  if (bridgeRequested && bridgeReady && doc["bridge_connected"].is<bool>()) {
    bridgeConnected = doc["bridge_connected"].as<bool>();
    bridgeHeartbeatAt = millis(); netReady = bridgeConnected;
  }
  if (doc["bridge_remote"].is<const char*>()) {
    const char* id = doc["bridge_remote"];
    const char* stall = doc["stall_id"] | "";
    bool validId = id[0] && strlen(id) < sizeof(lastBridgeRemoteId);
    for (size_t i = 0; validId && id[i]; ++i)
      validId = isalnum(static_cast<unsigned char>(id[i])) || id[i] == '-' || id[i] == '_';
    if (bridgeReady && bridgeRequested && validId && !strcmp(stall, "stall-mushroom")) {
      const bool duplicate = !strcmp(id, lastBridgeRemoteId);
      if (duplicate || pendingRemote < 32) {
        if (!duplicate) {
          strcpy(lastBridgeRemoteId, id);
          ++pendingRemote; ++remoteReceived; lastActivityAt = millis();
          Serial.printf("[remote] server support via USB id=%s received=%lu pending=%u\n",
            id, (unsigned long)remoteReceived, unsigned(pendingRemote));
        }
        Serial.printf("[bridge_remote_ack] id=%s duplicate=%d\n", id, duplicate);
      } else Serial.println("[bridge_remote_rejected] reason=feedback_queue_full");
    } else Serial.println("[bridge_remote_rejected] reason=invalid_or_not_ready");
  }
  if (bridgeReady && bridgeRequested && doc["bridge_ack"].is<const char*>() && doc["ok"].is<bool>()) {
    const char* id = doc["bridge_ack"];
    const bool ok = doc["ok"].as<bool>();
    if (!strcmp(id, lastEventId)) lastEventSynced = ok;
    Serial.printf("[bridge_wave_ack] id=%s accepted=%d heat=%.2f; no automatic retry\n",
      id, ok, doc["heat"].as<float>());
  }
  // USB time provisioning is a fallback when a demo Wi-Fi blocks NTP. TLS
  // validation stays enabled; only an explicit real UTC time is accepted.
  if (doc["utc_seconds"].is<uint32_t>()) {
    const uint32_t utc = doc["utc_seconds"];
    if (utc >= 1704067200u && utc <= 4102444799u) {
      timeval tv{}; tv.tv_sec = utc;
      Serial.printf("[clock] USB UTC applied=%d\n", settimeofday(&tv, nullptr) == 0);
    }
  }
  if (doc["server_ip"].is<const char*>()) {
    Serial.printf("[network] temporary address override accepted=%d; hostname and certificate validation retained\n",
      network.setServerAddress(doc["server_ip"].as<const char*>()));
  }
  if (doc["volume"].is<unsigned>()) {
    const unsigned volume = doc["volume"];
    if (volume <= 100) {
      audio.setVolume(uint8_t(volume));
      const bool saved = settings.putUChar("audio_volume", uint8_t(volume)) == 1 &&
                         settings.getUChar("audio_volume", 255) == volume;
      Serial.printf("[audio] PCM amplitude_percent=%u persisted=%d\n", unsigned(audio.volume()), saved);
    } else Serial.println("[audio] volume must be 0..100");
  }
  if (doc["display_inverted"].is<bool>() && doc["display_bgr"].is<bool>()) {
    displayInverted = doc["display_inverted"];
    displayBgr = doc["display_bgr"];
    applyDisplayMode();
    Serial.printf("[color] applied inverted=%d bgr=%d; volatile trial\n", displayInverted, displayBgr);
  }
  if (doc["wifi_ssid"].is<const char*>() && doc["wifi_password"].is<const char*>()) {
    if (!NETWORK_ENABLED) { Serial.println("[wifi] disabled in offline test build"); return; }
    const char *ssid = doc["wifi_ssid"];
    const char *password = doc["wifi_password"];
    WiFi.persistent(true);
    WiFi.begin(ssid, password);
    Serial.println("[wifi] connection requested; credentials not echoed");
  }
  if (doc["near_on"].is<unsigned>() && doc["far_off"].is<unsigned>()) {
    unsigned on = doc["near_on"], off = doc["far_off"];
    if (on <= 1023 && off <= 1023 && board.setProximityThresholds(on, off)) {
      const uint32_t packed = (on << 16) | off;
      const bool saved = settings.putUInt("ps_limits", packed) == sizeof(packed) &&
                         settings.getUInt("ps_limits", 0) == packed;
      gate.invalidateProximity();
      Serial.printf("[infrared] near_on=%u far_off=%u persisted=%d; release required\n", on, off, saved);
    } else Serial.println("[infrared] invalid thresholds");
  }
}

void setup() {
  Serial.begin(115200);
  delay(900);
  Serial.println("[echo] starting 0.6.2; three idle recordings; online support + onsite heat; Wi-Fi with optional USB bridge");
  gateTestPassed = coreSelfTest();
  Serial.printf("[selftest] interaction gate=%s\n", gateTestPassed ? "PASS" : "FAIL");
  snprintf(bootId, sizeof(bootId), "%08lx%08lx%08lx%08lx", (unsigned long)esp_random(),
    (unsigned long)esp_random(), (unsigned long)esp_random(), (unsigned long)esp_random());
  settings.begin("xiangji-echo", false);
  const bool panelReady = board.begin();
  const uint8_t savedMode = settings.getUChar("display_mode", 1);
  displayInverted = savedMode & 1;
  displayBgr = savedMode & 2;
  applyDisplayMode();
  board.amplifier(false);
  touchMapper.begin(board.tft, settings);
  uiReady = panelReady && ui.begin(board.tft);
  if (uiReady) {
    const uint32_t now = millis();
    ui.emerge(now);
    if (ui.tick(now)) {
      ++uiFrames;
      Serial.println("[ui] framebuffer ready; first SPI frame submitted; visible display requires observation");
    } else showUiFault("first frame was not submitted");
  } else showUiFault(panelReady ? "framebuffer allocation failed" : "display backlight initialization failed");
  const uint8_t savedVolume = settings.getUChar("audio_volume", 55);
  if (!audio.begin(board.audioControlBus(), setAmplifier, savedVolume <= 100 ? savedVolume : 55))
    Serial.println("[audio] initialization FAILED; screen and interaction continue");
  lastActivityAt = lastHawkAt = millis();
  uint32_t packed = settings.getUInt("ps_limits", 0);
  unsigned on = packed >> 16, off = packed & 0xFFFF;
  if (on > off) board.setProximityThresholds(on, off);
  if (NETWORK_ENABLED && !network.begin("https://xiangjizhi.vercel.app", kOnsitePath, ""))
    Serial.println("[network] task creation FAILED");
  reportStatus();
}

void loop() {
  uint32_t now = millis();
  int16_t rawX = -1, rawY = -1;
  const bool touchPressed = board.readTouchRawPoint(rawX, rawY);
  const bool touchHealthy = board.touchReadHealthy();
  const bool calibrating = touchMapper.active();
  if (calibrating) {
    touchMapper.sample(touchPressed, rawX, rawY, touchHealthy);
    if (!touchMapper.active()) {
      lastActivityAt = lastTouchAt = now;
      touchReleased = false; previousTouch = touchPressed;
      Serial.println("[touch] calibration ended; mushroom display resumes");
    }
  } else if (!colorDiagnostic && touchHealthy) {
    if (!touchPressed) touchReleased = true;
    if (touchPressed) lastActivityAt = lastTouchAt = now;
    if (touchReleased && touchPressed && !previousTouch) {
      int16_t screenX = -1, screenY = -1;
      const bool mapped = touchMapper.map(rawX, rawY, screenX, screenY);
      if (!pendingRemote && scene != Scene::remote && mapped && ui.characterHit(screenX, screenY, now)) {
        characterCaptured = ui.pressHead(now);
        if (characterCaptured) {
          const bool soundQueued = audio.play(EchoAudio::Clip::touchPop);
          Serial.printf("[character] pressed x=%d y=%d sound_queued=%d; counted=0\n", screenX, screenY, soundQueued);
        }
      }
      if (touchDebug) Serial.printf("[touch_point] raw=(%d,%d) mapped=%d screen=(%d,%d) character=%d\n",
        rawX, rawY, mapped, screenX, screenY, characterCaptured);
    }
    if (!touchPressed && previousTouch && characterCaptured) {
      ui.releaseHead(now); characterCaptured = false;
      Serial.println("[character] released; counted=0");
    }
    previousTouch = touchPressed;
  }
  bool nearSample = nearState;
  bool localProximity = false;
  // Finger play and calibration must not become accidental proximity likes.
  // A new observed release is required after either form of touch activity.
  const bool allowProximity = !calibrating && !colorDiagnostic && touchHealthy &&
                              !touchPressed && uint32_t(now - lastTouchAt) >= 250;
  if (allowProximity && board.readProximity(nearSample)) {
    nearState = nearSample;
    localProximity = gate.sampleProximity(nearState, now);
  } else gate.invalidateProximity();
  if (localProximity) acceptLocal("proximity", now);

  EchoNetwork::Notice notice;
  while (network.poll(notice)) {
    switch (notice.type) {
      case EchoNetwork::NoticeType::connected:
        if (!bridgeRequested) netReady = true;
        Serial.printf("[network] connected http=%d; stall=stall-mushroom\n", notice.httpStatus); break;
      case EchoNetwork::NoticeType::disconnected:
        if (!bridgeRequested) netReady = false;
        Serial.printf("[network] disconnected error=%u http=%d retry_ms=%lu\n",
          unsigned(notice.error), notice.httpStatus, (unsigned long)notice.retryInMs); break;
      case EchoNetwork::NoticeType::paused:
        if (bridgeRequested && notice.pauseGeneration == bridgePauseGeneration && network.paused()) {
          bridgeReady = true;
          Serial.println("[bridge] ready=1; Wi-Fi polling paused; USB bridge may now consume");
        }
        break;
      case EchoNetwork::NoticeType::onsite_ok:
        if (!strcmp(notice.eventId, lastEventId)) lastEventSynced = true;
        Serial.printf("[server_ack] id=%s accepted=1 has_heat=%d heat=%.2f; not an independent visitor count\n",
          notice.eventId, notice.hasHeat, notice.heat);
        break;
      case EchoNetwork::NoticeType::remote:
        ++remoteReceived;
        if (pendingRemote < 32) ++pendingRemote;
        else Serial.println("[remote] feedback backlog full; support merged into pending feedback");
        lastActivityAt = now;
        Serial.printf("[remote] server support pulse http=%d count=%lu received=%lu pending=%u; not an onsite wave\n",
          notice.httpStatus, (unsigned long)notice.remoteCount, (unsigned long)remoteReceived, unsigned(pendingRemote));
        break;
      case EchoNetwork::NoticeType::onsite_failed:
        Serial.printf("[upload] unconfirmed id=%s error=%u http=%d retry_ms=%lu\n", notice.eventId,
          unsigned(notice.error), notice.httpStatus, (unsigned long)notice.retryInMs);
        break;
      case EchoNetwork::NoticeType::onsite_uncertain:
        Serial.printf("[upload] outcome_unknown id=%s error=%u http=%d; no automatic retry without server idempotency\n",
          notice.eventId, unsigned(notice.error), notice.httpStatus);
        break;
      default: break;
    }
  }
  if (bridgeRequested && bridgeConnected && uint32_t(now - bridgeHeartbeatAt) > 15000) {
    bridgeConnected = false; netReady = false;
    Serial.println("[bridge] heartbeat expired; online status is unconfirmed");
  }
  uint32_t elapsed = now - sceneAt;
  if (scene != Scene::idle && elapsed >= ((scene == Scene::local) ? MushroomUI::kLikeDurationMs : 3000u) &&
      !audio.busy() && !ui.remoteActive() && !ui.highFiveActive()) {
    if (scene == Scene::remote) {
      ++remoteFinished;
      Serial.printf("[remote_feedback] finished=%lu submitted_frames=%lu audio_idle=1; visible/audible confirmation is physical\n",
        (unsigned long)remoteFinished, (unsigned long)(uiFrames - sceneFirstFrame));
    }
    scene = Scene::idle;
    sceneAt = now; // The UI completes its own transition; do not restart it.
  }
  if (scene == Scene::idle && !colorDiagnostic && !touchMapper.active() &&
      ui.canStartRemote() && audio.ready() && !audio.busy()) {
    if (pendingRemote && startScene(Scene::remote, now)) {
      --pendingRemote; ++remoteStarted;
      Serial.printf("[remote_feedback] started=%lu animation=rice LED=remote voice=thanks-support queued=1\n",
        (unsigned long)remoteStarted);
    } else if (!pendingRemote && pendingLocal && startScene(Scene::local, now)) {
      pendingLocal = false;
    }
  }
  elapsed = now - sceneAt;
  bool remote = scene == Scene::remote || scene == Scene::lightTest;
  // A fresh approach creates a visible new pulse even during the previous scene.
  board.digitalLED(scene == Scene::local && elapsed >= 45 && elapsed < 750,
                   remote && (elapsed % 900 < 650));

  unsigned serialBudget = 128;
  while (Serial.available() && serialBudget--) {
    char c = Serial.read();
    if (c == '\n') { handleCommand(serialLine); serialLine = ""; }
    else if (c != '\r') {
      if (serialLine.length() < 768) serialLine += c;
      else { serialLine = ""; Serial.println("[command] too long"); }
    }
  }
  static uint32_t lastRawAt = 0;
  if (rawLogging && now - lastRawAt >= 200) {
    lastRawAt = now;
    uint16_t raw;
    if (board.readProximityRaw(raw)) Serial.printf("[raw] %u\n", raw);
    else Serial.println("[raw] unavailable");
  }
  audio.tick();
  now = millis(); // Commands above may have updated the idle timestamps.
  if (uiReady && !colorDiagnostic && !touchMapper.active() && hawkingEnabled && scene == Scene::idle &&
      !pendingRemote && !pendingLocal && ui.idle() &&
      !nearState && !touchPressed && !audio.busy() &&
      now - lastActivityAt >= kHawkIntervalMs && now - lastHawkAt >= kHawkIntervalMs) {
    lastHawkAt = now;
    if (audio.play(EchoAudio::Clip::welcome)) ui.hawk(now);
  }
  if (uiReady && !colorDiagnostic && !touchMapper.active()) {
    if (!ui.ready()) showUiFault("renderer lost its framebuffer");
    else if (ui.tick(millis())) ++uiFrames;
  }
  delay(15);
}
