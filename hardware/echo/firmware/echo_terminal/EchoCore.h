#ifndef XIANGJI_ECHO_CORE_H
#define XIANGJI_ECHO_CORE_H

#include <stdint.h>

// Pure interaction gate: a true result means one local interaction was accepted.
// It does NOT indicate that an event has been uploaded or saved by the server.
//
// Call both sample methods from the same loop/task, including while inactive.
// Pass the same current uint32_t millisecond clock to both calls. If inputs
// qualify in the same loop, the method called first wins the shared cooldown.
// This class is intentionally not safe for concurrent calls from separate tasks.
//
// After construction/reset, each input must first be observed released for
// 200 ms. An input already held at startup never generates an interaction.
// Every active episode consumes that input's release qualification, including
// episodes that begin during cooldown. Keeping a hand/button held until the
// cooldown ends cannot generate a delayed interaction.
class EchoCore {
 public:
  static constexpr uint32_t kCooldownMs = 800;
  static constexpr uint32_t kProximityStableMs = 100;
  static constexpr uint32_t kReleaseStableMs = 200;

  explicit EchoCore(uint32_t cooldownMs = kCooldownMs) : cooldownMs_(cooldownMs) {
    reset();
  }

  uint32_t cooldownMs() const { return cooldownMs_; }

  // Use only at boot or when deliberately starting a new interaction session.
  // Do not reset on Wi-Fi reconnect: that would erase the current cooldown.
  void reset() {
    proximity_ = InputState{};
    touch_ = InputState{};
    hasAccepted_ = false;
    lastAcceptedAt_ = 0;
  }

  bool sampleProximity(bool near, uint32_t now) {
    return sample(proximity_, near, now, kProximityStableMs);
  }

  // Missing sensor data cannot prove continuous proximity. Require a fresh
  // observed release before accepting another approach, retaining cooldown.
  void invalidateProximity() { proximity_ = InputState{}; }

  // Supply the physical pressed state, not a one-frame click notification.
  // A valid touch press is immediate; release must be stable before rearming.
  bool sampleTouch(bool pressed, uint32_t now) {
    return sample(touch_, pressed, now, 0);
  }

 private:
  struct InputState {
    bool initialized = false;
    bool active = false;
    bool armed = false;
    bool pending = false;
    uint32_t changedAt = 0;
  };

  uint32_t cooldownMs_;
  InputState proximity_;
  InputState touch_;
  bool hasAccepted_;
  uint32_t lastAcceptedAt_;

  // Unsigned subtraction remains correct across the millis() wraparound.
  // As with any uint32_t clock, sampling must not pause for a full clock cycle.
  static uint32_t elapsed(uint32_t now, uint32_t since) {
    return static_cast<uint32_t>(now - since);
  }

  bool ready(uint32_t now) const {
    return !hasAccepted_ || elapsed(now, lastAcceptedAt_) >= cooldownMs_;
  }

  bool sample(InputState& input, bool active, uint32_t now,
              uint32_t stableActiveMs) {
    if (!input.initialized) {
      input.initialized = true;
      input.active = active;
      input.changedAt = now;
      return false;
    }

    // Evaluate the previous released interval before processing a new edge.
    // A release observed at t=0 followed by an active sample at t=200 qualifies.
    if (!input.active &&
        elapsed(now, input.changedAt) >= kReleaseStableMs) {
      input.armed = true;
    }

    if (active != input.active) {
      input.active = active;
      input.changedAt = now;
      if (active) {
        // Capture cooldown eligibility at the beginning of this episode,
        // rather than accepting an already held input when cooldown expires.
        input.pending = input.armed && ready(now);
        input.armed = false;
      } else {
        input.pending = false;
      }
    }

    if (!active || !input.pending ||
        elapsed(now, input.changedAt) < stableActiveMs) {
      return false;
    }

    input.pending = false;
    if (!ready(now)) {
      return false;
    }

    hasAccepted_ = true;
    lastAcceptedAt_ = now;
    // Claim both inputs together. A second input already awaiting debounce
    // must not become a delayed second event after this interaction wins.
    proximity_.pending = false;
    touch_.pending = false;
    return true;
  }
};

#endif  // XIANGJI_ECHO_CORE_H
