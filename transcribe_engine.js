/**
 * QuackPool PRO - Auto-Chunking Audio/Video Transcription Engine
 * Uses Gemini Web Session with audio-transcribe-gender-srt-v2 & skills/SKILL.md
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const geminiClient = require('./geminiClient');
const loadBalancer = require('./loadBalancer');

function getMediaDuration(mediaPath) {
  const res = spawnSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    mediaPath
  ], { encoding: 'utf-8' });

  if (res.error || res.status !== 0) {
    return 0;
  }
  const sec = parseFloat(res.stdout.trim());
  return isNaN(sec) ? 0 : sec;
}

function extractAudioSegment(mediaPath, startSec, durationSec, outPath) {
  const args = ['-y'];
  if (startSec > 0) {
    args.push('-ss', startSec.toString());
  }
  if (durationSec > 0) {
    args.push('-t', durationSec.toString());
  }
  args.push('-i', mediaPath, '-vn', '-c:a', 'aac', '-b:a', '64k', '-ac', '1', outPath);

  const res = spawnSync('ffmpeg', args, { stdio: 'pipe' });
  if (res.status !== 0 || !fs.existsSync(outPath)) {
    throw new Error(`FFmpeg audio extraction failed: ${res.stderr ? res.stderr.toString() : 'Unknown error'}`);
  }
  return outPath;
}

function parseTime(tStr) {
  const [h, m, rest] = tStr.trim().split(':');
  const [s, ms] = rest.split(',');
  return parseInt(h) * 3600 + parseInt(m) * 60 + parseInt(s) + parseInt(ms) / 1000;
}

function formatTime(totalSec) {
  if (totalSec < 0) totalSec = 0;
  const h = Math.floor(totalSec / 3600).toString().padStart(2, '0');
  const m = Math.floor((totalSec % 3600) / 60).toString().padStart(2, '0');
  const s = Math.floor(totalSec % 60).toString().padStart(2, '0');
  const ms = Math.floor(Math.round((totalSec % 1) * 1000)).toString().padStart(3, '0');
  return `${h}:${m}:${s},${ms}`;
}

function shiftSrtTimestamps(srtText, offsetSeconds) {
  if (!offsetSeconds || offsetSeconds <= 0) return srtText;
  return srtText.replace(/(\d{2}:\d{2}:\d{2},\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2},\d{3})/g, (match, t1, t2) => {
    const newT1 = formatTime(parseTime(t1) + offsetSeconds);
    const newT2 = formatTime(parseTime(t2) + offsetSeconds);
    return `${newT1} --> ${newT2}`;
  });
}

function reindexSrt(fullSrtText) {
  const blocks = fullSrtText.trim().split(/\r?\n\r?\n+/);
  const out = [];
  let index = 1;
  for (const block of blocks) {
    const lines = block.trim().split(/\r?\n/);
    if (lines.length < 2) continue;
    let timeLine = '';
    let textLines = [];
    if (lines[0].includes('-->')) {
      timeLine = lines[0];
      textLines = lines.slice(1);
    } else if (lines.length >= 2 && lines[1].includes('-->')) {
      timeLine = lines[1];
      textLines = lines.slice(2);
    } else {
      continue;
    }
    const cleanText = textLines.filter(l => l.trim().length > 0).join('\n');
    if (!cleanText) continue;
    out.push(`${index}\n${timeLine}\n${cleanText}`);
    index++;
  }
  return out.join('\n\n');
}

function cleanSrtMarkdown(raw) {
  let s = (raw || '').trim();
  if (s.startsWith('```srt')) s = s.slice(6);
  else if (s.startsWith('```vtt')) s = s.slice(6);
  else if (s.startsWith('```')) s = s.slice(3);
  if (s.endsWith('```')) s = s.slice(0, -3);
  return s.trim();
}

function loadSkillDoc() {
  const paths = [
    path.join(__dirname, 'skills', 'transcribe-gender-SKILL.md'),
    path.join(__dirname, 'skills', 'audio-transcribe-gender-srt-v2', 'SKILL.md'),
  ];
  for (const p of paths) {
    if (fs.existsSync(p)) {
      return fs.readFileSync(p, 'utf-8').trim();
    }
  }
  return '';
}

function buildTranscriptionPrompt(genderTag = true, targetLang = null, extraPrompt = null) {
  const skillDoc = loadSkillDoc();
  let prompt = '';

  if (genderTag) {
    prompt += `You are an expert audio/video transcriber following the exact rules from the skill below:\n\n`;
    prompt += `--- TRANSCRIPTION SKILL: audio-transcribe-gender-srt-v2 ---\n${skillDoc}\n------------------------------------------------------------\n\n`;
    prompt += `MANDATORY INSTRUCTIONS:\n`;
    prompt += `1. Detect speaker vocal gender: Start EVERY subtitle text line with [Male] or [Female] followed by a single space and the spoken text (e.g. [Male] Hello or [Female] 离婚协议).\n`;
    prompt += `2. Transcribe verbatim with tight millisecond timestamps (HH:MM:SS,mmm --> HH:MM:SS,mmm). Never summarize or skip lines.\n`;
    prompt += `3. Split by speaker turn and natural breath pauses (1.5 to 4 seconds per block).\n`;
    prompt += `4. Even when a single sentence spans multiple subtitle blocks, prepend [Male] or [Female] to every single block.\n`;
  } else {
    prompt += `Please transcribe the spoken audio in this media file accurately and verbatim.\n`;
    prompt += `Format as standard SubRip Subtitle (.srt) syntax with sequential numbers and millisecond timestamps (HH:MM:SS,mmm --> HH:MM:SS,mmm).\n`;
  }

  if (targetLang) {
    prompt += `\nLanguage instruction: Transcribe and translate dialogue into ${targetLang} (while keeping the [Male] / [Female] prefix on every block).`;
  } else {
    prompt += `\nLanguage instruction: Transcribe verbatim in the original spoken language of the audio track.`;
  }

  if (extraPrompt) {
    prompt += `\nAdditional guidance: ${extraPrompt}`;
  }

  prompt += `\nSTRICT OUTPUT RULE: Return ONLY raw .srt content. Do NOT include markdown code blocks (\`\`\`srt), explanations, or notes.`;
  return prompt;
}

async function transcribeMediaFile(options = {}) {
  const {
    inputPath,
    outputPath,
    genderTag = true,
    targetLang = null,
    extraPrompt = null,
    model = 'gemini-4-hydrogen',
    thinkingLevel = null,
    chunkDurationSec = 300 // 5-minute chunk default
  } = options;

  if (!fs.existsSync(inputPath)) {
    throw new Error(`File not found: ${inputPath}`);
  }

  const durationSec = getMediaDuration(inputPath);
  const totalMin = (durationSec / 60).toFixed(1);

  console.log(`[*] Target media: ${inputPath}`);
  console.log(`[*] Total duration: ${durationSec.toFixed(1)}s (~${totalMin} mins)`);

  const accounts = JSON.parse(fs.readFileSync(path.join(__dirname, 'accounts.json'), 'utf-8'));
  if (!accounts || accounts.length === 0) {
    throw new Error('No accounts found in accounts.json');
  }
  const acc = accounts[0];

  const prompt = buildTranscriptionPrompt(genderTag, targetLang, extraPrompt);
  const tempDir = path.join(__dirname, 'temp_chunks');
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

  const chunkSegments = [];
  if (durationSec > chunkDurationSec + 30) {
    // Multi-chunk mode
    const numChunks = Math.ceil(durationSec / chunkDurationSec);
    console.log(`[*] Multi-chunk mode activated: Slicing into ${numChunks} chunks of ~${chunkDurationSec}s for reliable processing...`);

    for (let i = 0; i < numChunks; i++) {
      const start = i * chunkDurationSec;
      const dur = Math.min(chunkDurationSec, durationSec - start);
      chunkSegments.push({ index: i + 1, total: numChunks, start, dur });
    }
  } else {
    // Single chunk mode
    chunkSegments.push({ index: 1, total: 1, start: 0, dur: durationSec });
  }

  const crypto = require('crypto');
  const cacheKey = crypto.createHash('md5').update(inputPath + (targetLang || '')).digest('hex').slice(0, 10);
  const cacheFile = path.join(tempDir, `progress_${cacheKey}.json`);
  let cachedChunks = {};
  if (fs.existsSync(cacheFile)) {
    try {
      cachedChunks = JSON.parse(fs.readFileSync(cacheFile, 'utf-8'));
    } catch (e) {
      cachedChunks = {};
    }
  }

  const collectedSrtParts = [];

  for (const chunk of chunkSegments) {
    if (cachedChunks[chunk.index]) {
      console.log(`✔ [${chunk.index}/${chunk.total}] Restored previous segment (${formatTime(chunk.start)} --> ${formatTime(chunk.start + chunk.dur)}) from cache.`);
      collectedSrtParts.push(cachedChunks[chunk.index]);
      continue;
    }

    const chunkFile = path.join(tempDir, `chunk_${Date.now()}_${chunk.index}.m4a`);
    console.log(`[*] [${chunk.index}/${chunk.total}] Extracting segment ${formatTime(chunk.start)} --> ${formatTime(chunk.start + chunk.dur)}...`);

    extractAudioSegment(inputPath, chunk.start, chunk.dur, chunkFile);
    const chunkMb = (fs.statSync(chunkFile).size / (1024 * 1024)).toFixed(1);
    console.log(`[*] [${chunk.index}/${chunk.total}] Uploading segment (${chunkMb} MB) and transcribing with Gemini 4 Hydrogen...`);

    let rawResult = '';
    const maxRetries = 3;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const startTime = Date.now();
      try {
        rawResult = await geminiClient.sendMessage(acc, prompt, {
          filePath: chunkFile,
          model,
          thinking_level: thinkingLevel
        });

        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
        const cleanSrt = cleanSrtMarkdown(rawResult);

        // Strict verification: ensure it actually contains valid SRT timestamps
        if (!cleanSrt || !cleanSrt.includes('-->') || cleanSrt.includes('មិនអាចបើក') || cleanSrt.includes('Cannot open') || cleanSrt.includes('please upload') || cleanSrt.length < 20) {
          throw new Error(`Gemini returned an invalid response without valid timestamps: "${cleanSrt.slice(0, 100)}..."`);
        }

        const shiftedSrt = shiftSrtTimestamps(cleanSrt, chunk.start);
        collectedSrtParts.push(shiftedSrt);

        cachedChunks[chunk.index] = shiftedSrt;
        fs.writeFileSync(cacheFile, JSON.stringify(cachedChunks, null, 2), 'utf-8');

        console.log(`✔ [${chunk.index}/${chunk.total}] Completed in ${elapsed}s.`);
        break;
      } catch (err) {
        console.error(`[!] [${chunk.index}/${chunk.total}] Attempt ${attempt} failed: ${err.message}`);
        if (attempt < maxRetries) {
          const waitSec = attempt * 3;
          console.log(`[*] Waiting ${waitSec}s before retrying segment ${chunk.index}...`);
          await new Promise(r => setTimeout(r, waitSec * 1000));
        } else {
          if (fs.existsSync(chunkFile)) {
            try { fs.unlinkSync(chunkFile); } catch (e) {}
          }
          throw new Error(`Failed segment [${chunk.index}/${chunk.total}] after ${maxRetries} attempts: ${err.message}`);
        }
      }
    }

    if (fs.existsSync(chunkFile)) {
      try { fs.unlinkSync(chunkFile); } catch (e) {}
    }
  }

  // All completed, remove cache file
  if (fs.existsSync(cacheFile)) {
    try { fs.unlinkSync(cacheFile); } catch (e) {}
  }

  // Merge and reindex
  const fullCombinedSrt = reindexSrt(collectedSrtParts.join('\n\n'));

  // Save output
  let finalOut = outputPath;
  if (!finalOut) {
    const parsed = path.parse(inputPath);
    finalOut = path.join(parsed.dir, `${parsed.name}_transcribed.srt`);
  }

  fs.writeFileSync(finalOut, fullCombinedSrt, 'utf-8');
  console.log(`\n🎉 Success! Verbatim SRT with gender tags saved to:\n👉 ${finalOut}\n`);

  return finalOut;
}

// CLI Execution Support
if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.log('Usage: node transcribe_engine.js <mediaPath> [-o <out.srt>] [-l <lang>] [-t <thinking>]');
    process.exit(1);
  }

  let inputPath = args[0];
  let outputPath = null;
  let targetLang = null;
  let thinkingLevel = null;
  let genderTag = true;

  for (let i = 1; i < args.length; i++) {
    if (args[i] === '-o' || args[i] === '--output') {
      outputPath = args[++i];
    } else if (args[i] === '-l' || args[i] === '--lang' || args[i] === '--language') {
      targetLang = args[++i];
    } else if (args[i] === '-t' || args[i] === '--thinking') {
      thinkingLevel = args[++i];
    } else if (args[i] === '--no-gender') {
      genderTag = false;
    }
  }

  transcribeMediaFile({
    inputPath,
    outputPath,
    genderTag,
    targetLang,
    thinkingLevel
  }).catch(err => {
    console.error('[Engine Error]:', err.message);
    process.exit(1);
  });
}

module.exports = {
  transcribeMediaFile,
  getMediaDuration,
  shiftSrtTimestamps,
  reindexSrt
};
