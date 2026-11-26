import os
import sys
import json
import asyncio
import argparse

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8")

from gemini_webapi import GeminiClient

def load_transcription_skill():
    skill_paths = [
        os.path.join(os.path.dirname(__file__), "skills", "audio-transcribe-gender-srt-v2", "SKILL.md"),
        os.path.join(os.path.dirname(__file__), "skills", "transcribe-gender-SKILL.md"),
        r"D:\Dymey\audio-transcribe-gender-srt-v2\SKILL.md",
    ]
    for sp in skill_paths:
        if os.path.isfile(sp):
            try:
                with open(sp, "r", encoding="utf-8") as f:
                    return f.read().strip()
            except Exception:
                continue
    return ""

async def transcribe(video_path: str, output_path: str = None, gender_tag: bool = True, target_lang: str = None, extra_prompt: str = None, model: str = None, thinking_level: str = None):
    if not os.path.isfile(video_path):
        print(f"Error: File not found -> {video_path}")
        sys.exit(1)

    if not output_path:
        base, _ = os.path.splitext(video_path)
        output_path = f"{base}.srt"

    accounts_file = os.path.join(os.path.dirname(__file__), "accounts.json")
    with open(accounts_file, "r", encoding="utf-8") as f:
        accounts = json.load(f)

    if not accounts:
        print("Error: No accounts found in accounts.json")
        sys.exit(1)

    acc = accounts[0]
    psid = acc["cookies"]["__Secure-1PSID"]
    psidts = acc["cookies"]["__Secure-1PSIDTS"]

    print(f"[*] Initializing Gemini Web Session for {acc['email']}...", flush=True)
    client = GeminiClient(secure_1psid=psid, secure_1psidts=psidts)
    await client.init(auto_refresh=False)
    print("✔ Gemini Web Session authenticated successfully!", flush=True)

    skill_doc = load_transcription_skill()

    if gender_tag:
        prompt = (
            "You are an expert audio/video transcriber following the exact rules from the skill below:\n\n"
            f"--- TRANSCRIPTION SKILL: audio-transcribe-gender-srt-v2 ---\n{skill_doc}\n------------------------------------------------------------\n\n"
            "MANDATORY INSTRUCTIONS:\n"
            "1. Detect speaker vocal gender: Start EVERY subtitle text line with [Male] or [Female] followed by a single space and the spoken text (e.g. `[Male] Hello` or `[Female] 离婚协议` or `[Male] វីរ៉ា វែល`).\n"
            "2. Transcribe verbatim with tight millisecond timestamps (HH:MM:SS,mmm --> HH:MM:SS,mmm). Never summarize or skip lines.\n"
            "3. Split by speaker turn and natural breath pauses (1.5 to 4 seconds per block).\n"
            "4. Even when a single sentence spans multiple subtitle blocks, prepend [Male] or [Female] to every single block.\n"
        )
    else:
        prompt = (
            "Please transcribe the spoken audio in this media file accurately and verbatim.\n"
            "Format as standard SubRip Subtitle (.srt) syntax with sequential numbers and millisecond timestamps (HH:MM:SS,mmm --> HH:MM:SS,mmm).\n"
            "Never summarize or drop words.\n"
        )

    if target_lang:
        prompt += f"\nLanguage instruction: Transcribe and translate dialogue into {target_lang} (while keeping the [Male] / [Female] prefix on every block)."
    else:
        prompt += "\nLanguage instruction: Transcribe verbatim in the original spoken language of the audio track."

    if extra_prompt:
        prompt += f"\nAdditional guidance: {extra_prompt}"

    prompt += "\nSTRICT OUTPUT RULE: Return ONLY raw .srt content. Do NOT include markdown code blocks (```srt), explanations, or notes."

    # Parse thinking level from model alias or argument
    eff = (thinking_level or "").lower()
    if not eff and model:
        m_lower = model.lower()
        if "thinking-high" in m_lower or "reasoning-high" in m_lower:
            eff = "high"
        elif "thinking-medium" in m_lower or "reasoning-medium" in m_lower:
            eff = "medium"
        elif "thinking-low" in m_lower or "reasoning-low" in m_lower:
            eff = "low"

    extended_thinking = eff in ("high", "medium", "true", "1")

    gender_label = "Enabled ([Male]/[Female] tags)" if gender_tag else "Disabled"
    thinking_label = eff.upper() if eff else ("ON (Extended)" if extended_thinking else "OFF (Fast)")
    print(f"[*] Uploading file and transcribing with audio-transcribe-gender-srt-v2 (Gender Tags: {gender_label}, Thinking: {thinking_label}): {video_path}", flush=True)
    
    kwargs = {}
    if extended_thinking:
        kwargs["extended_thinking"] = True

    response = await client.generate_content(
        prompt=prompt,
        files=[video_path],
        temporary=True,
        **kwargs
    )

    # Auto-purge: guarantee zero trace remains in Gemini web history
    try:
        cid = getattr(response, "chat_id", None)
        if not cid and hasattr(response, "metadata") and response.metadata:
            cid = response.metadata[0]
        if cid:
            await client.delete_chat(cid)
    except Exception:
        pass

    content = response.text.strip()
    if content.startswith("```srt"):
        content = content[6:]
    elif content.startswith("```"):
        content = content[3:]
    if content.endswith("```"):
        content = content[:-3]
    content = content.strip()

    with open(output_path, "w", encoding="utf-8") as f:
        f.write(content)

    print(f"✔ Done. Saved to: {output_path}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Transcribe audio/video using Gemini Web Session AI with audio-transcribe-gender-srt-v2")
    parser.add_argument("file", nargs="?", default=r"D:\Dymey\Downloads\test\42000028038_ep01.mp4", help="Path to video or audio file")
    parser.add_argument("-o", "--output", help="Output .srt file path", default=None)
    parser.add_argument("-m", "--model", help="Gemini model alias (e.g. gemini-4-hydrogen-thinking-high)", default="gemini-4-hydrogen")
    parser.add_argument("-t", "--thinking", "--thinking-level", dest="thinking_level", choices=["fast", "low", "medium", "high"], default=None, help="Thinking / reasoning level")
    parser.add_argument("--gender", dest="gender", action="store_true", default=True, help="Include inline speaker gender tags [Male] / [Female] (default: enabled)")
    parser.add_argument("--no-gender", dest="gender", action="store_false", help="Disable inline speaker gender tags")
    parser.add_argument("-l", "--lang", "--language", dest="language", default=None, help="Target language translation (default: original spoken language)")
    parser.add_argument("-p", "--prompt", default=None, help="Additional prompt instructions")
    args = parser.parse_args()

    asyncio.run(transcribe(
        args.file,
        args.output,
        gender_tag=args.gender,
        target_lang=args.language,
        extra_prompt=args.prompt,
        model=args.model,
        thinking_level=args.thinking_level
    ))
