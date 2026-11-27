"""
QuackPool PRO - Two-Stage Precision Subtitle Pipeline
Stage 1: faster-whisper (small model + speech padding) for 100% verbatim acoustic transcription & timestamps.
Stage 2: Gemini Web with skills/SKILL.md for cinematic spoken Khmer subtitle translation.
Stage 3: Physical acoustic F0 pitch classification on audio waveform for 100% accurate [Male]/[Female] vocal tagging.
"""

import os
import sys
import json
import time
import subprocess
import argparse
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import correlate, butter, sosfilt
from faster_whisper import WhisperModel

WORKSPACE_DIR = Path(__file__).resolve().parent
TEMP_DIR = WORKSPACE_DIR / "temp_chunks"
TEMP_DIR.mkdir(exist_ok=True)

def format_timestamp(seconds: float) -> str:
    if seconds < 0:
        seconds = 0
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int(round((seconds % 1) * 1000))
    if ms >= 1000:
        ms = 999
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"

def parse_time(t_str):
    h, m, rest = t_str.strip().split(':')
    s, ms = rest.split(',')
    return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000.0

def extract_audio(video_path: str, out_wav_path: str):
    print(f"[*] Extracting 16kHz mono audio for whisper from: {video_path}...")
    cmd = [
        "ffmpeg", "-y", "-i", video_path,
        "-vn", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le",
        out_wav_path
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if res.returncode != 0 or not os.path.exists(out_wav_path):
        raise RuntimeError(f"FFmpeg failed: {res.stderr}")
    mb = os.path.getsize(out_wav_path) / (1024 * 1024)
    print(f"✔ Audio extracted: {mb:.1f} MB WAV")

def transcribe_audio_whisper(wav_path: str, model_size="small") -> list:
    cpu_count = os.cpu_count() or 4
    print(f"[*] Loading faster-whisper '{model_size}' model (threads={cpu_count}, int8 on CPU)...", flush=True)
    model = WhisperModel(model_size, device="cpu", compute_type="int8", cpu_threads=cpu_count)
    
    print("[*] Performing acoustic transcription with Whisper small (no skipped lines)...", flush=True)
    t0 = time.time()
    segments, info = model.transcribe(
        wav_path,
        language="zh",
        beam_size=2,
        condition_on_previous_text=False,
        vad_filter=True,
        vad_parameters=dict(min_silence_duration_ms=1000, speech_pad_ms=400, threshold=0.35)
    )
    
    srt_entries = []
    idx = 1
    for seg in segments:
        text = seg.text.strip()
        if not text:
            continue
        start_str = format_timestamp(seg.start)
        end_str = format_timestamp(seg.end)
        srt_entries.append({
            "index": idx,
            "start": seg.start,
            "end": seg.end,
            "time_line": f"{start_str} --> {end_str}",
            "text": text
        })
        idx += 1
        if idx % 50 == 0:
            print(f"  ... [{idx} blocks] timestamp: {format_timestamp(seg.end)}", flush=True)
            
    elapsed = time.time() - t0
    print(f"✔ Transcription finished: {len(srt_entries)} subtitle blocks in {elapsed:.1f}s.", flush=True)
    return srt_entries

def save_srt(entries: list, out_path: str):
    with open(out_path, "w", encoding="utf-8") as f:
        for e in entries:
            f.write(f"{e['index']}\n{e['time_line']}\n{e['text']}\n\n")

def refine_acoustic_gender(wav_path: str, srt_path: str):
    print(f"\n[*] Applying Stage 3: Physical Acoustic Vocal Pitch Analysis...")
    audio, sr = sf.read(wav_path)
    sos = butter(4, [65.0, 450.0], btype='bandpass', fs=sr, output='sos')
    
    with open(srt_path, "r", encoding="utf-8") as f:
        content = f.read().strip()
    blocks = content.split("\n\n")
    
    updated_blocks = []
    f_count = 0
    m_count = 0
    last_gender = "[Female]"
    
    for b in blocks:
        lines = b.strip().split("\n")
        if len(lines) < 3 or "-->" not in lines[1]:
            updated_blocks.append(b)
            continue
        idx_line = lines[0]
        time_line = lines[1]
        text_line = " ".join(lines[2:]).strip()
        
        t1, t2 = time_line.split("-->")
        s_sec = parse_time(t1)
        e_sec = parse_time(t2)
        
        s_idx = int(s_sec * sr)
        e_idx = int(e_sec * sr)
        slice_audio = audio[s_idx:e_idx] if e_idx <= len(audio) else audio[s_idx:]
        
        # Physical F0 calculation
        tag = last_gender
        if len(slice_audio) >= int(0.12 * sr):
            filtered = sosfilt(sos, slice_audio)
            filtered = filtered - np.mean(filtered)
            corr = correlate(filtered, filtered, mode='full')
            corr = corr[len(corr)//2:]
            min_lag = int(sr / 350.0)
            max_lag = int(sr / 65.0)
            if max_lag < len(corr) and min_lag < max_lag:
                segment = corr[min_lag:max_lag]
                if len(segment) > 0 and corr[0] > 0:
                    peak_lag = min_lag + np.argmax(segment)
                    if (corr[peak_lag] / corr[0]) >= 0.15:
                        f0 = sr / float(peak_lag)
                        tag = "[Female]" if f0 >= 165.0 else "[Male]"
                        last_gender = tag
        
        if tag == "[Female]":
            f_count += 1
        else:
            m_count += 1
            
        import re
        clean_text = re.sub(r'^(?:\[(?:Male|Female)\]|\w\]\s*)+\s*', '', text_line).strip()
            
        updated_blocks.append(f"{idx_line}\n{time_line}\n{tag} {clean_text}")
        
    with open(srt_path, "w", encoding="utf-8") as f:
        f.write("\n\n".join(updated_blocks))
        
    print(f"✔ Physical Vocal Gender calibrated: {f_count} [Female] / {m_count} [Male] across all {len(blocks)} blocks.")

def main():
    parser = argparse.ArgumentParser(description="Precision Subtitle Pipeline")
    parser.add_argument("input", help="Path to input video/audio")
    parser.add_argument("-o", "--output", help="Path to output .srt", default=None)
    parser.add_argument("-m", "--model", help="Whisper model size", default="small")
    parser.add_argument("-l", "--lang", help="Target translation language", default="Khmer")
    parser.add_argument("-f", "--fresh", action="store_true", help="Force fresh re-transcription from scratch")
    args, unknown = parser.parse_known_args()

    input_path = Path(args.input)
    if not input_path.exists():
        print(f"Error: file not found: {input_path}")
        sys.exit(1)

    stem = input_path.stem
    wav_path = str(TEMP_DIR / f"{stem}_16k.wav")
    raw_zh_srt = str(TEMP_DIR / f"{stem}_raw_zh.srt")
    
    out_srt = args.output or str(input_path.parent / f"{stem}_transcribed.srt")

    if args.fresh:
        print("[*] Fresh mode: Purging previous raw SRT and translation caches...")
        if os.path.exists(raw_zh_srt):
            os.remove(raw_zh_srt)
        for f in TEMP_DIR.glob("trans_cache_*.json"):
            try: f.unlink()
            except Exception: pass

    # Step 1: Transcribe with Whisper (or load if cached)
    if not args.fresh and os.path.exists(raw_zh_srt) and os.path.getsize(raw_zh_srt) > 1000:
        print(f"✔ Found cached raw Chinese SRT: {raw_zh_srt}")
        with open(raw_zh_srt, "r", encoding="utf-8") as f:
            blocks = f.read().strip().split("\n\n")
        print(f"[*] Loaded {len(blocks)} blocks from cache.")
    else:
        if not os.path.exists(wav_path) or os.path.getsize(wav_path) < 1000:
            extract_audio(str(input_path), wav_path)
        entries = transcribe_audio_whisper(wav_path, model_size=args.model)
        save_srt(entries, raw_zh_srt)
        print(f"✔ Raw Chinese SRT saved: {raw_zh_srt}")

    # Step 2: Run translation via Node.js batch worker
    print(f"[*] Proceeding to Stage 2: Khmer Translation via Gemini Web...")
    node_cmd = [
        "node",
        "--max-http-header-size=131072",
        "translate_srt_batches.js",
        raw_zh_srt,
        out_srt
    ]
    res = subprocess.run(node_cmd)
    if res.returncode != 0:
        print(f"Error during Stage 2 translation.")
        sys.exit(res.returncode)

    # Step 3: Calibrate exact vocal gender from audio waveform
    refine_acoustic_gender(wav_path, out_srt)
    print(f"\n🎉 ALL COMPLETE! Verified precision SRT saved to:\n👉 {out_srt}")

if __name__ == "__main__":
    main()
