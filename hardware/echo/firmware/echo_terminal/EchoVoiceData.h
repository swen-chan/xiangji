#pragma once
#include <stddef.h>
#include <stdint.h>
// Signed 16-bit little-endian, 16 kHz mono. User voices plus one generated touch pop.
namespace EchoVoiceData {
struct Clip { const uint8_t* data; size_t bytes; };
extern const Clip welcome, thanks, rice, touchPop;
extern const Clip welcomeVariants[], thanksVariants[];
extern const size_t welcomeCount, thanksCount;
}
