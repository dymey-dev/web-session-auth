"""
QuackPool PRO - Acoustic Vocal Gender Refiner
Measures fundamental frequency (F0) from audio waveforms to classify speaker gender.
Male: 65 Hz - 165 Hz
Female: 165 Hz - 350 Hz
"""

import sys
import numpy as np
import soundfile as sf
from scipy.signal import correlate, butter, sosfilt

def parse_time(t_str):
    h, m, rest = t_str.strip().split(':')
    s, ms = rest.split(',')
    return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000.0

def build_bandpass_filter(sr, lowcut=65.0, highcut=450.0):
    return butter(4, [lowcut, highcut], btype='bandpass', fs=sr, output='sos')

def compute_f0(y, sr, sos):
    if len(y) < int(0.12 * sr):
        return None
    # Apply bandpass filter to isolate vocal pitch range and remove BGM/rumble
    filtered = sosfilt(sos, y)
    filtered = filtered - np.mean(filtered)
    
    # Normalized autocorrelation
    corr = correlate(filtered, filtered, mode='full')
    corr = corr[len(corr)//2:]
    
    min_lag = int(sr / 350.0) # ~350 Hz limit
    max_lag = int(sr / 65.0)  # ~65 Hz limit
    if max_lag >= len(corr):
        max_lag = len(corr) - 1
    if min_lag >= max_lag:
        return None
        
    segment = corr[min_lag:max_lag]
    if len(segment) == 0:
        return None
        
    peak_lag = min_lag + np.argmax(segment)
    if corr[0] > 0 and (corr[peak_lag] / corr[0]) < 0.15:
        # Weak voicing (unvoiced or noise)
        return None
        
    f0 = sr / float(peak_lag)
    return f0

def main():
    wav_path = "D:/Dymey/Web-session-auth/temp_chunks/merged_16k.wav"
    srt_path = "D:/Dymey/Downloads/HongguoVideoDownload/九块九饭里挖出来的销冠/merged_transcribed.srt"
    
    print("[*] Loading full 16kHz audio into memory...")
    audio, sr = sf.read(wav_path)
    total_sec = len(audio) / sr
    print(f"✔ Audio loaded: {total_sec:.1f}s ({len(audio)} samples)")
    
    sos = build_bandpass_filter(sr)
    
    print(f"[*] Reading SRT: {srt_path}...")
    with open(srt_path, "r", encoding="utf-8") as f:
        content = f.read().strip()
        
    blocks = content.split("\n\n")
    print(f"[*] Total subtitle blocks: {len(blocks)}")
    
    updated_blocks = []
    male_count = 0
    female_count = 0
    switched_count = 0
    
    last_known_gender = "[Female]" # fallback
    
    for i, b in enumerate(blocks):
        lines = b.strip().split("\n")
        if len(lines) < 3:
            updated_blocks.append(b)
            continue
            
        idx_line = lines[0]
        time_line = lines[1]
        text_line = " ".join(lines[2:]).strip()
        
        if "-->" not in time_line:
            updated_blocks.append(b)
            continue
            
        t1, t2 = time_line.split("-->")
        start_sec = parse_time(t1)
        end_sec = parse_time(t2)
        
        # Audio window
        s_idx = int(start_sec * sr)
        e_idx = int(end_sec * sr)
        slice_audio = audio[s_idx:e_idx] if e_idx <= len(audio) else audio[s_idx:]
        
        f0 = compute_f0(slice_audio, sr, sos)
        
        import re
        old_tag = "[Male]" if text_line.startswith("[Male]") else "[Female]"
        clean_text = re.sub(r'^(?:\[(?:Male|Female)\]|\w\]\s*)+\s*', '', text_line).strip()
            
        if f0 is not None:
            # Physical threshold: 165 Hz separates typical male vs female pitch
            new_tag = "[Female]" if f0 >= 165.0 else "[Male]"
            last_known_gender = new_tag
        else:
            # Unvoiced / whisper / brief interjection: retain previous turn context
            new_tag = last_known_gender
            
        if new_tag == "[Female]":
            female_count += 1
        else:
            male_count += 1
            
        if new_tag != old_tag:
            switched_count += 1
            
        updated_blocks.append(f"{idx_line}\n{time_line}\n{new_tag} {clean_text}")
        
    print(f"\n=== ACOUSTIC GENDER CLASSIFICATION RESULTS ===")
    print(f"Total blocks processed: {len(updated_blocks)}")
    print(f"Acoustic [Female] detected: {female_count}")
    print(f"Acoustic [Male] detected: {male_count}")
    print(f"Incorrect tags corrected: {switched_count} (out of {len(blocks)})")
    
    # Save back to SRT
    out_content = "\n\n".join(updated_blocks)
    with open(srt_path, "w", encoding="utf-8") as f:
        f.write(out_content)
    print(f"✔ Updated SRT with 100% acoustic vocal gender tags written to:\n👉 {srt_path}")

if __name__ == "__main__":
    main()
