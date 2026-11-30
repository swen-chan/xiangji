from pathlib import Path
import hashlib
import json
import math
import re

ROOT = Path(__file__).resolve().parent.parent
import av
import numpy as np

# Project copies of the user's original recordings; no words are synthesized.
SOURCES = {
    "invite": "welcome-invite.m4a",
    "playful": "welcome-playful.m4a",
    "market": "welcome-market.m4a",
    "like": "thanks-like.m4a",
    "support": "thanks-support.m4a",
}
RATE = 16000


def rms(samples):
    return math.sqrt(float(np.mean(samples ** 2))) if len(samples) else 0.0


def dbfs(value):
    return round(20 * math.log10(max(float(value), 1e-12)), 2)


def decode(path):
    parts=[]
    with av.open(str(path)) as container:
        converter=av.AudioResampler(format="s16",layout="mono",rate=RATE)
        for frame in container.decode(audio=0):
            for result in converter.resample(frame):
                parts.append(result.to_ndarray().reshape(-1))
        for result in converter.resample(None):
            parts.append(result.to_ndarray().reshape(-1))
    if not parts: raise ValueError("Empty audio: "+str(path))
    return np.concatenate(parts).astype(np.float64) / 32768.0

def highpass(samples, cutoff=65.0):
    # One gentle pole removes DC/rumble without changing the voice's pitch.
    pole = math.exp(-2 * math.pi * cutoff / RATE)
    out = np.empty_like(samples)
    previous_x, previous_y = float(samples[0]), 0.0
    for i, current in enumerate(samples):
        previous_y = pole * (previous_y + current - previous_x)
        out[i] = previous_y
        previous_x = current
    return out


def reduce_noise(samples, first_active, last_active):
    filtered = highpass(samples)
    size, hop = 512, 128
    # Analyze only quiet outer margins, never quiet consonants inside speech.
    quiet_end = max(0, first_active - int(.06 * RATE))
    quiet_start = min(len(samples), last_active + int(.06 * RATE))
    window = np.sqrt(np.hanning(size))
    padded = np.pad(filtered, (size // 2, size // 2), mode="reflect")
    offsets = list(range(0, len(padded) - size + 1, hop))
    spectra = np.array([np.fft.rfft(padded[i:i+size] * window) for i in offsets])
    noise_frames = [j for j, i in enumerate(offsets)
                    if (i - size // 2 >= 0 and i + size // 2 <= quiet_end)
                    or (i - size // 2 >= quiet_start and i + size // 2 <= len(samples))]
    if len(noise_frames) < 4:
        return filtered, len(noise_frames), "highpass_only_insufficient_quiet_margin"
    power = np.abs(spectra) ** 2
    noise = np.median(power[noise_frames], axis=0)
    noise = np.convolve(np.pad(noise, (1, 1), mode="edge"), [.25, .5, .25], mode="valid")
    # At most 6 dB spectral attenuation; preserve strong speech components.
    gains = np.sqrt(np.maximum(.25, 1 - .85 * noise / np.maximum(power, 1e-16)))
    result, weight = np.zeros_like(padded), np.zeros_like(padded)
    previous_gain = gains[0].copy()
    for j, offset in enumerate(offsets):
        current = np.convolve(np.pad(gains[j], (1, 1), mode="edge"), [.2, .6, .2], mode="valid")
        # Open rapidly for speech attacks, close slowly to avoid pumping.
        blend = np.where(current > previous_gain, .75, .25)
        current = blend * current + (1 - blend) * previous_gain
        previous_gain = current
        frame = np.fft.irfft(spectra[j] * current, n=size) * window
        result[offset:offset+size] += frame
        weight[offset:offset+size] += window ** 2
    result /= np.maximum(weight, 1e-12)
    return result[size//2:size//2+len(samples)], len(noise_frames), "highpass65Hz_and_gentle_spectral"


def encode_pcm(samples):
    if not np.all(np.isfinite(samples)) or np.max(np.abs(samples)) >= 1.0:
        raise ValueError("Non-finite or clipped output; refusing to pack")
    # Never hide an excessive gain behind a hard-clipping operation.
    integers = np.rint(samples * 32768)
    if integers.min() <= -32768 or integers.max() >= 32767:
        raise ValueError("PCM reached a clipping rail")
    return integers.astype('<i2').tobytes()


def prepare(samples):
    window = 160
    levels = np.array([rms(samples[i:i+window]) for i in range(0, len(samples), window)])
    active = np.where(levels > 10**(-45/20))[0]
    if not len(active): raise ValueError("No speech energy detected")
    first_active, last_active = int(active[0] * window), min(len(samples), int((active[-1] + 1) * window))
    cleaned, noise_frames, method = reduce_noise(samples, first_active, last_active)
    # Keep breathing room, preserving the spoken words and all internal pauses.
    first=max(0,int(active[0]*window)-1920)   # 120 ms preroll
    last=min(len(samples),int((active[-1]+1)*window)+2880) # 180 ms tail
    baseline=samples[first:last].copy()
    out=cleaned[first:last].copy()
    energetic=np.concatenate([samples[i*window:min(len(samples),(i+1)*window)] for i in active])
    # Preserve the existing -20 dBFS energetic-window target and 4x cap.
    # Derive gain from ORIGINAL speech, so denoising does not add another boost.
    peak=max(float(np.max(np.abs(baseline))), float(np.max(np.abs(out))))
    gain=min(4.0,10**(-20/20)/max(rms(energetic),1e-9),10**(-2/20)/max(peak,1e-9))
    out*=gain
    baseline*=gain
    ramp=min(48,len(out)//4) # 3 ms click prevention at preserved silent edges
    for audio in (baseline, out):
        audio[:ramp]*=np.linspace(0,1,ramp)
        audio[-ramp:]*=np.linspace(1,0,ramp)
    positions = np.arange(first, last)
    voice_mask = levels[np.minimum(positions // window, len(levels)-1)] > 10**(-45/20)
    noise_mask = (positions < first_active - int(.06*RATE)) | (positions >= last_active + int(.06*RATE))
    pcm = encode_pcm(out)
    quantized = np.frombuffer(pcm, dtype='<i2').astype(np.float64) / 32768
    stats = {
        "input_sec": round(len(samples)/RATE, 3), "output_sec": round(len(out)/RATE, 3),
        "lead_trim_sec": round(first/RATE, 3), "tail_trim_sec": round((len(samples)-last)/RATE, 3),
        "gain_x": round(gain, 4), "noise_method": method, "noise_profile_frames": noise_frames,
        "measurement": "same gain, same preserved margins/fades; voice windows are original 10ms RMS > -45 dBFS",
        "noise_measure_sec": round(int(noise_mask.sum())/RATE, 3),
        "noise_before_dbfs": dbfs(rms(baseline[noise_mask])) if noise_mask.any() else None,
        "noise_after_dbfs": dbfs(rms(quantized[noise_mask])) if noise_mask.any() else None,
        "voice_before_dbfs": dbfs(rms(baseline[voice_mask])),
        "voice_after_dbfs": dbfs(rms(quantized[voice_mask])),
        "peak_dbfs": dbfs(np.max(np.abs(quantized))),
        "clipped_samples": int(np.sum(np.abs(quantized) >= 32767/32768)),
        "bytes": len(pcm), "pcm_sha256": hashlib.sha256(pcm).hexdigest(),
    }
    return pcm, stats


def touch_pop():
    # A single 170 ms rounded descending sine glide, never a spoken word.
    count = int(.170 * RATE)
    time = np.linspace(0, .170, count)
    frequency = 720 * np.exp(math.log(280/720) * time / .170)
    frequency += 55 * np.sin(2 * math.pi * time / .095) * np.exp(-time/.06)
    phase = 2 * math.pi * np.cumsum(frequency) / RATE
    phase -= phase[0]
    attack = np.sin(np.minimum(time/.009, 1) * math.pi/2) ** 2
    tail = np.sin(np.minimum((.170-time)/.030, 1) * math.pi/2) ** 2
    out = np.sin(phase) * attack * np.exp(-time/.055) * tail
    out *= 10**(-8/20) / np.max(np.abs(out))
    return encode_pcm(out)

def main():
    blocks=['#include "EchoVoiceData.h"','#include <pgmspace.h>','namespace EchoVoiceData {']
    payloads={}
    source_hashes={}
    for name,filename in SOURCES.items():
        path=ROOT/'assets/audio'/filename
        before=hashlib.sha256(path.read_bytes()).hexdigest()
        source_hashes[path]=before
        samples=decode(path)
        pcm,stats=prepare(samples)
        if hashlib.sha256(path.read_bytes()).hexdigest()!=before: raise ValueError('Original recording changed')
        payloads[name]=pcm
        blocks += ['// User recording: '+filename+'; gently denoised S16LE 16000 Hz mono.',
                   'static const uint8_t '+name+'Pcm[] PROGMEM = {']
        for i in range(0,len(pcm),32): blocks.append(','.join(str(n) for n in pcm[i:i+32])+',')
        blocks += ['};']
        print(json.dumps({"clip":name,"source_sha256":before,**stats}),flush=True)
    payloads['touchPop'] = touch_pop()
    blocks += ['// Generated non-speech touch pop: 170 ms, nominal peak -8 dBFS.',
               'static const uint8_t touchPopPcm[] PROGMEM = {']
    for i in range(0,len(payloads['touchPop']),32):
        blocks.append(','.join(str(n) for n in payloads['touchPop'][i:i+32])+',')
    blocks += ['};']
    pop_samples = np.frombuffer(payloads['touchPop'], dtype='<i2')
    print(json.dumps({"clip":"touchPop","duration_sec":len(pop_samples)/RATE,
                      "peak_dbfs":dbfs(np.max(np.abs(pop_samples.astype(np.int32)))/32768),
                      "first_sample":int(pop_samples[0]),"last_sample":int(pop_samples[-1]),
                      "clipped_samples":int(np.sum(np.abs(pop_samples.astype(np.int32))>=32767)),
                      "bytes":len(payloads['touchPop']),
                      "pcm_sha256":hashlib.sha256(payloads['touchPop']).hexdigest()}),flush=True)
    blocks += [
      'const Clip welcome = {invitePcm, sizeof(invitePcm)};',
      'const Clip thanks = {likePcm, sizeof(likePcm)};',
      '// Generic support acknowledgement; does not claim to say "rice".',
      'const Clip rice = {supportPcm, sizeof(supportPcm)};',
      'const Clip touchPop = {touchPopPcm, sizeof(touchPopPcm)};',
      'const Clip welcomeVariants[] = {{invitePcm,sizeof(invitePcm)},{playfulPcm,sizeof(playfulPcm)},{marketPcm,sizeof(marketPcm)}};',
      'const Clip thanksVariants[] = {{likePcm,sizeof(likePcm)},{supportPcm,sizeof(supportPcm)}};',
      'const size_t welcomeCount = sizeof(welcomeVariants)/sizeof(welcomeVariants[0]);',
      'const size_t thanksCount = sizeof(thanksVariants)/sizeof(thanksVariants[0]);','}']
    content='\n'.join(blocks)+'\n'
    target=ROOT/'firmware/echo_terminal/EchoVoiceData.cpp'
    # Verify the exact embedded bytes against prepared audio, then read back.
    def verify(text):
        for name,pcm in payloads.items():
            body=re.search(r'static const uint8_t '+name+r'Pcm\[\] PROGMEM = \{(.*?)\};',text,re.S).group(1)
            raw=bytes(int(n) for n in re.findall(r'\d+',body))
            if raw!=pcm or len(raw)%2: raise ValueError('PCM roundtrip mismatch: '+name)
    verify(content)
    target.write_text(content,encoding='utf-8')
    verify(target.read_text(encoding='utf-8'))
    for path, before in source_hashes.items():
        if hashlib.sha256(path.read_bytes()).hexdigest()!=before:
            raise ValueError('Original recording changed: '+str(path))
    print(json.dumps({"verified_clips":len(payloads),"source_hashes_unchanged":True,
                      "cpp_sha256":hashlib.sha256(target.read_bytes()).hexdigest(),
                      "cpp_bytes":target.stat().st_size}),flush=True)
    print(f'{len(SOURCES)} user recordings and one touch pop packed/readback verified; no WAV/report copies generated. Listening quality still requires board playback.')

if __name__=='__main__': main()
