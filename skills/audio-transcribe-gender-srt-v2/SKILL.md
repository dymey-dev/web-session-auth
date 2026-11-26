---
name: audio-transcribe-gender-srt-v2
description: Transcribe audio and video files directly into precision-timed .srt subtitles with inline speaker gender tags ([Male] / [Female]) and optional translation. Use whenever the user uploads an audio or video file and asks to transcribe, generate .srt subtitles, detect speaker gender, or export accurate, verbatim subtitles.
---
# Audio Transcribe, Gender Classify, and SRT Export

Transcribe spoken audio or video directly into exportable, verbatim `.srt` subtitle files with inline speaker gender classification (`[Male]` / `[Female]`) and tight millisecond timing.

## When to Use

- The user uploads an audio or video file and asks to transcribe dialogue into `.srt` subtitles.
- The user wants each subtitle line tagged with the detected speaker gender (`[Male]` or `[Female]`).
- The user asks for exportable `.srt` subtitles in the original spoken language, a translated language, or bilingual format.
- The user requests high-accuracy subtitle timing without skipped or paraphrased words.

## Workflow

Output the `.srt` subtitle block directly without generating a Markdown transcription or translation table.

1. **Detect Speaker Gender and Transcribe Verbatim**: Listen closely to the entire audio track to classify each speaker's vocal gender (`[Male]` or `[Female]`) and transcribe every spoken word, particle, and repetition accurately. Never summarize, paraphrase, or skip lines.
2. **Split by Speaker Turn and Clause Pauses**: Break dialogue at speaker changes and natural breath or clause pauses into short, readable subtitle segments (typically 1.5 to 4 seconds per block) so captions stay tightly synced on screen.
3. **Prefix Every Block with Gender Tag**: Begin the text line of each subtitle entry with `[Male]` or `[Female]` followed by a single space and the spoken text (for example, `[Male] 苏晚，你还要我等多久？`).
4. **Use Strict SRT Syntax**: Format every block inside a single ```srt code block using sequential index numbers starting at `1`, exact millisecond timestamps (`HH:MM:SS,mmm --> HH:MM:SS,mmm`), the gender-prefixed text line, and a single blank line between entries.
5. **Match Language Scope**: Default to the original spoken language unless the user explicitly asks for translation or bilingual lines (keeping the `[Male]` or `[Female]` prefix on each entry). Omit non-speech vocal cues unless requested.
6. **Include Save Instructions**: Briefly remind the user below the code block to save the text in a plain text editor with UTF-8 encoding and a `.srt` extension.

## Example SRT Format

```srt
1
00:00:00,150 --> 00:00:01,850
[Male] 苏晚，你还要我等多久？

2
00:00:01,950 --> 00:00:03,450
[Female] 离婚协议我都打印好了，
```

## Gotchas

- **Omitting Gender Tags on Split Turns**: Even when one speaker's sentence spans multiple consecutive subtitle blocks, include `[Male]` or `[Female]` at the start of every subtitle block so each entry stays self-contained.
- **Dropping Words in Fast Dialogue**: Rapid back-and-forth exchanges often cause words at turn boundaries to get clipped. Double-check transitions between speakers so every phrase is accounted for.
- **Overly Long Subtitle Blocks**: Grouping a long monologue into one `.srt` entry hurts readability and timing accuracy. Split multi-clause sentences at natural pauses.
- **Timestamp Format Errors**: Always use a comma (`,`) before milliseconds (`00:00:01,950`), never a period (`.`), as standard video players require comma-separated milliseconds in `.srt` files.
- **Encoding Corruption**: Non-Latin scripts (such as Chinese, Khmer, or Japanese) will display as garbled characters if not saved as UTF-8, so always mention UTF-8 encoding when providing `.srt` blocks.