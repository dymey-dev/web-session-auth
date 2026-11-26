---
name: movie-subtitle-translator-km
description: Translate movie and video subtitles (.srt, .vtt) into natural, fluent, and context-aware Khmer. Use when the user requests subtitle translation to Khmer, asks to translate .srt or .vtt files, or wants dialogue localized for films, TV series, or video content in Khmer.
---
# Movie Subtitle Translator (Khmer)

A dedicated skill for translating subtitle files (.srt, .vtt, or raw dialogue) into natural, engaging, and culturally resonant Khmer suitable for cinema, TV shows, and video streaming.

## When to Use

- Translating SRT or VTT subtitle blocks into Khmer.
- Adapting dialogue and screen lines into natural, spoken Khmer expressions.
- Localizing humor, idioms, slang, tone (formal, casual, historical, dramatic) to match narrative context.

## Guidelines & Translation Principles

### 1. Preserve Subtitle Structure & Timestamps
- Strictly preserve subtitle indexing numbers and timestamp lines (e.g., `00:01:20,000 --> 00:01:23,500` for SRT, or `00:01:20.000 --> 00:01:23.500` for VTT).
- Never merge, split, or alter timestamp boundaries unless explicitly instructed by the user.

### 2. Contextual Tone & Pronouns (សព្វនាម និងកម្រិតភាសា)
Choose Khmer pronouns and honorifics based on characters' relationship and genre:
- **Intimate / Close Friends:** ឯង/យើង, ហែង/អញ (use cautiously depending on intensity/setting), or character names.
- **Romantic / Couple:** បង/អូន.
- **Formal / Professional:** លោក/អ្នក, ខ្ញុំ/លោកស្រី.
- **Royalty / Historical:** ទូលព្រះបង្គំ, ព្រះករុណា, លោកម្ចាស់, etc.
- **Family / Relatives:** ពូ, មីង, បង, ប្អូន, ម៉ាក់, ប៉ា, យាយ, តា.

### 3. Spoken Naturalism (ភាសានិយាយរលូន)
- Avoid rigid, literal, word-for-word translation. Prioritize how real Khmer speakers communicate when watching a movie.
- Adapt idioms, sarcasm, wordplay, and cultural references so Khmer viewers intuitively understand the emotion and intent.
- Keep subtitle length concise to ensure readability within the timestamp window (reading speed).

### 4. Handling Names and Technical Terms
- Transliterate character names and real-world places phonetically into Khmer script (e.g., "John" -> "ចន", "New York" -> "ញូវយ៉ក").
- Maintain consistency for recurring character names, factions, and universe-specific jargon across all subtitle blocks.

## Output Format

Return the translated subtitles in the exact format requested (standard `.srt` or `.vtt` code block), preserving sequence numbers and timestamps.

Example:
```srt
1
00:00:10,500 --> 00:00:13,200
យើងគ្មានពេលច្រើនទៀតទេ ប្រញាប់ឡើង!

2
00:00:14,000 --> 00:00:16,800
ចាំបន្តិច ខ្ញុំកំពុងរកសោ!
```
