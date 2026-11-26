/**
 * QuackPool PRO - Server Entrypoint
 * Express HTTP + WebSocket Server (OpenAI-compatible endpoints at 127.0.0.1:8765)
 */

const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { WebSocketServer } = require('ws');
const LoadBalancer = require('./loadBalancer');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const uploadDir = path.join(os.tmpdir(), 'quackpool_uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}
const upload = multer({ dest: uploadDir });

const PORT = 8765;
const HOST = '127.0.0.1';

const loadBalancer = new LoadBalancer();

// Middleware
app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Helper to broadcast WS messages
function broadcast(data) {
  const payload = JSON.stringify(data);
  for (const client of wss.clients) {
    if (client.readyState === 1) { // OPEN
      client.send(payload);
    }
  }
}

// Forward LoadBalancer events to all connected UI clients
loadBalancer.on('account_updated', payload => {
  broadcast({ type: 'account_updated', ...payload });
});

loadBalancer.on('account_deleted', payload => {
  broadcast({ type: 'account_deleted', ...payload });
});

loadBalancer.on('mode_changed', payload => {
  broadcast({ type: 'mode_changed', ...payload });
});

loadBalancer.on('request_dispatched', payload => {
  broadcast({ type: 'request_dispatched', ...payload });
});

loadBalancer.on('request_completed', payload => {
  broadcast({ type: 'request_completed', ...payload });
});

loadBalancer.on('request_failover', payload => {
  broadcast({ type: 'request_failover', ...payload });
});

// WebSocket Connection Handling
wss.on('connection', ws => {
  // Send initial state on connection
  ws.send(JSON.stringify({
    type: 'init',
    mode: loadBalancer.getMode(),
    stats: loadBalancer.getStats(),
    accounts: loadBalancer.getAccounts()
  }));

  ws.on('message', async msg => {
    try {
      const data = JSON.parse(msg.toString());
      if (data.action === 'set_mode') {
        loadBalancer.setMode(data.mode);
      } else if (data.action === 'send_test') {
        const testPrompt = data.prompt || 'Translate subtitle timeline: 00:00:01,000 --> 00:00:04,500 "Hello world" to Khmer.';
        try {
          const result = await loadBalancer.executeRequest(testPrompt);
          ws.send(JSON.stringify({ type: 'test_result', success: true, result }));
        } catch (err) {
          ws.send(JSON.stringify({ type: 'test_result', success: false, error: err.message }));
        }
      }
    } catch (err) {
      console.error('[WS] Error processing message:', err.message);
    }
  });
});

// ==========================================
// OpenAI-Compatible API Layer (/v1)
// ==========================================

let accountDiscoveredModels = [];
let lastModelSyncInfo = { status: 'idle', timestamp: null, error: null };

async function syncAccountModels() {
  try {
    const accountsPath = path.join(__dirname, 'accounts.json');
    if (!fs.existsSync(accountsPath)) {
      return { success: false, error: 'accounts.json not found' };
    }
    const accounts = JSON.parse(fs.readFileSync(accountsPath, 'utf-8'));
    if (!accounts || accounts.length === 0) {
      return { success: false, error: 'No accounts in accounts.json' };
    }

    const acc = accounts[0];
    const cookieHeader = Object.entries(acc.cookies || {}).map(([k, v]) => `${k}=${v}`).join('; ');

    const res = await fetch('https://gemini.google.com/app', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Cookie': cookieHeader
      }
    });

    if (res.status === 302 || res.status === 301) {
      const loc = res.headers.get('location') || '';
      if (loc.includes('accounts.google.com')) {
        lastModelSyncInfo = { status: 'UNAUTHENTICATED', authenticated: false, timestamp: Date.now(), account: acc.email, error: 'Session expired' };
        return { success: false, error: 'Session expired or unauthenticated' };
      }
    }

    const html = await res.text();
    const snlm0e = (html.match(/"SNlM0e":"([^"]+)"/) || [])[1];
    const isAuthenticated = !!snlm0e;

    // Discover all active model identifiers embedded in Google's live configuration payload
    const matches = html.match(/gemini-[0-9][a-zA-Z0-9_.-]*/gi) || [];
    const discoveredIds = [...new Set(matches.map(m => m.toLowerCase().replace(/[^a-z0-9.-]/g, '')))].filter(id => id.length > 8);

    accountDiscoveredModels = discoveredIds.map(id => ({
      id,
      model_id: id,
      display_name: id.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
      description: `Google Gemini Web model discovered from session (${acc.email})`,
      advanced_only: id.includes('pro') || id.includes('ultra') || id.includes('argon')
    }));

    lastModelSyncInfo = {
      status: isAuthenticated ? 'AVAILABLE' : 'UNAUTHENTICATED',
      authenticated: isAuthenticated,
      timestamp: Date.now(),
      account: acc.email,
      discoveredCount: accountDiscoveredModels.length,
      snlm0ePreview: snlm0e ? snlm0e.slice(0, 10) + '...' : null,
      error: null
    };

    return {
      success: true,
      account: acc.email,
      authenticated: isAuthenticated,
      status: lastModelSyncInfo.status,
      count: accountDiscoveredModels.length,
      models: accountDiscoveredModels
    };
  } catch (err) {
    lastModelSyncInfo = { status: 'error', timestamp: Date.now(), error: err.message };
    return { success: false, error: err.message };
  }
}

// Initial sync in background
syncAccountModels().catch(() => {});

// GET /v1/models - Model discovery endpoint
app.get('/v1/models', (req, res) => {
  const baseModels = [
    {
      id: 'gemini-4-hydrogen',
      object: 'model',
      created: 1732600000,
      owned_by: 'google-gemini-web',
      display_name: 'Gemini 4 Hydrogen (Fast)',
      description: 'Next-generation Gemini 4 flagship model with ultra-fast latency and high-capacity processing.'
    },
    {
      id: 'gemini-4-hydrogen-thinking-low',
      object: 'model',
      created: 1732600000,
      owned_by: 'google-gemini-web',
      display_name: 'Gemini 4 Hydrogen (Thinking: Low)',
      description: 'Gemini 4 Hydrogen with light reasoning budget for concise step-by-step thinking.'
    },
    {
      id: 'gemini-4-hydrogen-thinking-medium',
      object: 'model',
      created: 1732600000,
      owned_by: 'google-gemini-web',
      display_name: 'Gemini 4 Hydrogen (Thinking: Medium)',
      description: 'Gemini 4 Hydrogen with balanced reasoning depth for coding, translation, and structured tasks.'
    },
    {
      id: 'gemini-4-hydrogen-thinking-high',
      object: 'model',
      created: 1732600000,
      owned_by: 'google-gemini-web',
      display_name: 'Gemini 4 Hydrogen (Thinking: High)',
      description: 'Gemini 4 Hydrogen with maximum reasoning budget for deep analysis and complex problem solving.'
    },
    {
      id: 'gemini-4-argon',
      object: 'model',
      created: 1732600000,
      owned_by: 'google-gemini-web',
      display_name: 'Gemini 4 Argon (Pro / Advanced)',
      description: 'Heavyweight Google Gemini 4 frontier model designed for complex multi-turn reasoning and math.'
    },
    {
      id: 'gemini-4-carbon',
      object: 'model',
      created: 1732600000,
      owned_by: 'google-gemini-web',
      display_name: 'Gemini 4 Carbon (Foundation)',
      description: 'Foundation Gemini 4 model balanced for speed, reasoning, and context window efficiency.'
    },
    {
      id: 'gemini-2.5-flash',
      object: 'model',
      created: 1716000000,
      owned_by: 'google-gemini-web',
      display_name: 'Gemini 2.5 Flash',
      description: 'Stable production tier with low latency and reliable multi-lingual support.'
    },
    {
      id: 'gemini-3-flash-preview',
      object: 'model',
      created: 1728000000,
      owned_by: 'google-gemini-web',
      display_name: 'Gemini 3 Flash Preview',
      description: 'Generation 3 Flash preview checkpoint.'
    },
    {
      id: 'gemini-3-pro-image',
      object: 'model',
      created: 1728000000,
      owned_by: 'google-gemini-web',
      display_name: 'Gemini 3 Pro Image (Multimodal)',
      description: 'Generation 3 Pro model specialized in high-resolution visual processing and reasoning.'
    },
    {
      id: 'gemini-auto',
      object: 'model',
      created: 1732600000,
      owned_by: 'google-gemini-web',
      display_name: 'Gemini Auto',
      description: 'Automatically chooses the most appropriate model and thinking budget based on your prompt.'
    }
  ];

  const seen = new Set(baseModels.map(m => m.id));

  // Append dynamically discovered account models
  for (const m of accountDiscoveredModels) {
    if (!seen.has(m.id)) {
      baseModels.push({
        id: m.id,
        object: 'model',
        created: Math.floor(Date.now() / 1000),
        owned_by: 'google-account-live',
        display_name: m.display_name,
        description: m.description,
        advanced_only: m.advanced_only
      });
      seen.add(m.id);
    }
  }

  res.json({
    object: 'list',
    data: baseModels,
    quackpool: {
      accountDiscoveredCount: accountDiscoveredModels.length,
      accountSyncInfo: lastModelSyncInfo
    }
  });
});

// POST /api/models/sync - Live trigger to query models directly from Gemini Web account
app.post('/api/models/sync', async (req, res) => {
  const result = await syncAccountModels();
  res.json(result);
});

// GET /api/models/account - View raw models discovered directly from the account
app.get('/api/models/account', (req, res) => {
  res.json({
    syncInfo: lastModelSyncInfo,
    models: accountDiscoveredModels
  });
});

// POST /v1/chat/completions - Standard OpenAI chat completions
app.post('/v1/chat/completions', async (req, res) => {
  try {
    const {
      messages = [],
      model = 'gemini-4-hydrogen',
      stream = false,
      temperature = 0.7,
      reasoning_effort,
      thinking_level
    } = req.body;

    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({
        error: {
          message: 'Missing or invalid "messages" array in request body.',
          type: 'invalid_request_error',
          code: 'invalid_messages'
        }
      });
    }

    // Convert messages to coherent prompt
    let formattedPrompt = '';
    for (const msg of messages) {
      const role = (msg.role || 'user').toUpperCase();
      const content = typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content);
      formattedPrompt += `[${role}]: ${content}\n\n`;
    }
    formattedPrompt += `[ASSISTANT]:`;

    const startTime = Date.now();
    const result = await loadBalancer.executeRequest(formattedPrompt, {
      model,
      temperature,
      reasoning_effort,
      thinking_level
    });

    const completionId = `chatcmpl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const created = Math.floor(startTime / 1000);

    const estPromptTokens = Math.max(1, Math.ceil(formattedPrompt.length / 4));
    const estCompletionTokens = Math.max(1, Math.ceil(result.text.length / 4));

    if (stream) {
      // SSE Streaming Mode
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');

      // Send initial role chunk
      const roleChunk = {
        id: completionId,
        object: 'chat.completion.chunk',
        created,
        model,
        choices: [{ index: 0, delta: { role: 'assistant' }, finish_reason: null }]
      };
      res.write(`data: ${JSON.stringify(roleChunk)}\n\n`);

      // Stream words or sentence fragments
      const words = result.text.split(/(?<=\s+)/);
      for (const word of words) {
        const chunk = {
          id: completionId,
          object: 'chat.completion.chunk',
          created,
          model,
          choices: [{ index: 0, delta: { content: word }, finish_reason: null }]
        };
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
        await new Promise(r => setTimeout(r, 20));
      }

      // Finish chunk
      const stopChunk = {
        id: completionId,
        object: 'chat.completion.chunk',
        created,
        model,
        choices: [{ index: 0, delta: {}, finish_reason: 'stop' }]
      };
      res.write(`data: ${JSON.stringify(stopChunk)}\n\n`);
      res.write('data: [DONE]\n\n');
      return res.end();
    }

    // Non-Streaming Response
    return res.json({
      id: completionId,
      object: 'chat.completion',
      created,
      model,
      choices: [
        {
          index: 0,
          message: {
            role: 'assistant',
            content: result.text
          },
          finish_reason: 'stop'
        }
      ],
      usage: {
        prompt_tokens: estPromptTokens,
        completion_tokens: estCompletionTokens,
        total_tokens: estPromptTokens + estCompletionTokens
      },
      quackpool: {
        routedAccount: result.accountId,
        latencyMs: result.latency,
        dispatchMode: loadBalancer.getMode()
      }
    });

  } catch (err) {
    console.error('[API] /v1/chat/completions error:', err.message);
    return res.status(500).json({
      error: {
        message: err.message,
        type: 'api_error',
        code: 'load_balancer_error'
      }
    });
  }
});

// POST /v1/audio/transcriptions - OpenAI-compatible audio/video transcription endpoint
// Enhanced with audio-transcribe-gender-srt-v2 skill ([Male]/[Female] tags, millisecond timing)
app.post('/v1/audio/transcriptions', upload.single('file'), async (req, res) => {
  let targetFile = null;
  let isTemp = false;

  try {
    const {
      response_format = 'json',
      file_path,
      gender_tags = true,
      language,
      prompt,
      model = 'gemini-4-hydrogen',
      thinking_level,
      reasoning_effort
    } = req.body;

    if (req.file) {
      targetFile = req.file.path;
      isTemp = true;
    } else if (file_path && fs.existsSync(file_path)) {
      targetFile = file_path;
    } else {
      return res.status(400).json({
        error: {
          message: 'No media file provided. Send "file" via multipart/form-data or "file_path" in JSON.',
          type: 'invalid_request_error'
        }
      });
    }

    const scriptPath = path.join(__dirname, 'gemini_transcribe.py');
    const tempOut = path.join(uploadDir, `out_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.srt`);

    const pythonBin = process.platform === 'win32' ? 'python' : 'python3';
    const pyArgs = [scriptPath, targetFile, '-o', tempOut];

    if (model) {
      pyArgs.push('-m', model);
    }

    const eff = (thinking_level || reasoning_effort || '').toLowerCase();
    if (eff) {
      pyArgs.push('-t', eff);
    }

    if (gender_tags === false || gender_tags === 'false' || gender_tags === 'no') {
      pyArgs.push('--no-gender');
    } else {
      pyArgs.push('--gender');
    }

    if (language) {
      pyArgs.push('-l', language);
    }
    if (prompt) {
      pyArgs.push('-p', prompt);
    }

    const py = spawn(pythonBin, pyArgs);

    let stderr = '';
    py.stderr.on('data', d => { stderr += d.toString(); });

    py.on('close', code => {
      // Clean temp upload if created
      if (isTemp && targetFile && fs.existsSync(targetFile)) {
        try { fs.unlinkSync(targetFile); } catch (e) {}
      }

      if (code !== 0 || !fs.existsSync(tempOut)) {
        console.error('[API] Transcription failed:', stderr);
        return res.status(500).json({
          error: {
            message: `Transcription engine failed with code ${code}: ${stderr || 'Unknown error'}`,
            type: 'transcription_error'
          }
        });
      }

      const srtContent = fs.readFileSync(tempOut, 'utf-8').trim();
      try { fs.unlinkSync(tempOut); } catch (e) {}

      if (response_format === 'srt' || response_format === 'vtt') {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.send(srtContent);
      } else if (response_format === 'text') {
        const plainText = srtContent.replace(/\d+\r?\n\d\d:\d\d:\d\d,\d+ --> \d\d:\d\d:\d\d,\d+\r?\n/g, '').replace(/\r?\n+/g, ' ').trim();
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.send(plainText);
      }

      // Default JSON format
      return res.json({ text: srtContent });
    });

  } catch (err) {
    if (isTemp && targetFile && fs.existsSync(targetFile)) {
      try { fs.unlinkSync(targetFile); } catch (e) {}
    }
    return res.status(500).json({
      error: { message: err.message, type: 'api_error' }
    });
  }
});

// Helper to load translation skill rules dynamically
const skillFilePath = path.join(__dirname, 'skills', 'SKILL.md');
function getTranslationSkillRules() {
  if (fs.existsSync(skillFilePath)) {
    return fs.readFileSync(skillFilePath, 'utf-8');
  }
  return '';
}

// POST /v1/translations & /v1/subtitles/translations & /api/translate
// Movie & Video Subtitle Translation localized with skills/SKILL.md
async function handleTranslation(req, res) {
  let isTemp = false;
  let targetFile = null;

  try {
    const {
      content,
      file_path,
      target_lang = 'Khmer',
      tone = 'dramatic natural spoken dialogue',
      model = 'gemini-4-hydrogen',
      thinking_level,
      reasoning_effort,
      response_format = 'srt',
      save_to_file = false
    } = req.body;

    let subtitleText = '';
    let sourcePath = '';

    if (req.file) {
      targetFile = req.file.path;
      isTemp = true;
      subtitleText = fs.readFileSync(targetFile, 'utf-8');
      sourcePath = req.file.originalname || '';
    } else if (file_path && fs.existsSync(file_path)) {
      subtitleText = fs.readFileSync(file_path, 'utf-8');
      sourcePath = file_path;
    } else if (content && typeof content === 'string') {
      subtitleText = content;
    } else {
      return res.status(400).json({
        error: {
          message: 'Missing subtitle text. Provide "content", "file_path", or upload a "file".',
          type: 'invalid_request_error'
        }
      });
    }

    const skillRules = getTranslationSkillRules();

    let systemPrompt = `You are an elite cinematic subtitle localization translator specializing in Khmer.\n`;
    systemPrompt += `You must follow the exact translation guidelines, pronoun choices, tone, and timestamp rules below:\n\n`;
    systemPrompt += `--- TRANSLATION SPECIFICATION (skills/SKILL.md) ---\n`;
    systemPrompt += `${skillRules}\n`;
    systemPrompt += `---------------------------------------------------\n\n`;
    systemPrompt += `Target Language: ${target_lang}\n`;
    if (tone) {
      systemPrompt += `Contextual Tone: ${tone}\n`;
    }
    systemPrompt += `MANDATORY OUTPUT RULES:\n`;
    systemPrompt += `1. Strictly preserve all subtitle index numbers and timestamp lines (e.g. 00:00:01,000 --> 00:00:03,500).\n`;
    systemPrompt += `2. Translate dialogue into natural, fluent, spoken Khmer as specified in the skill guide.\n`;
    systemPrompt += `3. Return ONLY the translated subtitle blocks. Do NOT wrap in markdown code blocks like \`\`\`srt. Do NOT include greetings, preamble, or notes.\n\n`;
    systemPrompt += `Subtitle content to translate:\n\n${subtitleText}`;

    const startTime = Date.now();
    const result = await loadBalancer.executeRequest(systemPrompt, {
      model,
      reasoning_effort,
      thinking_level
    });

    // Clean any accidental markdown wrap
    let translated = result.text.trim();
    if (translated.startsWith('```srt')) translated = translated.slice(6);
    else if (translated.startsWith('```vtt')) translated = translated.slice(6);
    else if (translated.startsWith('```')) translated = translated.slice(3);
    if (translated.endsWith('```')) translated = translated.slice(0, -3);
    translated = translated.trim();

    // Optionally write to output file
    let savedPath = null;
    if (save_to_file) {
      if (typeof save_to_file === 'string' && save_to_file.length > 3) {
        savedPath = save_to_file;
      } else if (sourcePath) {
        const parsed = path.parse(sourcePath);
        savedPath = path.join(parsed.dir, `${parsed.name}_km${parsed.ext || '.srt'}`);
      }
      if (savedPath) {
        fs.writeFileSync(savedPath, translated, 'utf-8');
      }
    }

    if (isTemp && targetFile && fs.existsSync(targetFile)) {
      try { fs.unlinkSync(targetFile); } catch (e) {}
    }

    if (response_format === 'srt' || response_format === 'vtt' || response_format === 'text') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      if (savedPath) {
        res.setHeader('X-Saved-File', savedPath);
      }
      return res.send(translated);
    }

    return res.json({
      translated,
      model,
      target_lang,
      saved_path: savedPath,
      quackpool: {
        routedAccount: result.accountId,
        latencyMs: result.latency,
        dispatchMode: loadBalancer.getMode()
      }
    });

  } catch (err) {
    if (isTemp && targetFile && fs.existsSync(targetFile)) {
      try { fs.unlinkSync(targetFile); } catch (e) {}
    }
    console.error('[API] /v1/translations error:', err.message);
    return res.status(500).json({
      error: {
        message: err.message,
        type: 'translation_error'
      }
    });
  }
}

app.post('/v1/translations', upload.single('file'), handleTranslation);
app.post('/v1/subtitles/translations', upload.single('file'), handleTranslation);
app.post('/api/translate', upload.single('file'), handleTranslation);

// ==========================================
// Operational & Management Endpoints (/api)
// ==========================================

app.get('/api/status', (req, res) => {
  res.json({
    mode: loadBalancer.getMode(),
    stats: loadBalancer.getStats(),
    accounts: loadBalancer.getAccounts()
  });
});

app.post('/api/mode', (req, res) => {
  try {
    const { mode } = req.body;
    const updated = loadBalancer.setMode(mode);
    res.json({ success: true, mode: updated });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/accounts', (req, res) => {
  res.json({ accounts: loadBalancer.getAccounts() });
});

app.post('/api/accounts', (req, res) => {
  try {
    const account = loadBalancer.addAccount(req.body);
    res.json({ success: true, account });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/accounts/:id/cookies', (req, res) => {
  try {
    const updated = loadBalancer.updateAccountCookies(req.params.id, req.body.cookies);
    res.json({ success: true, account: updated });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/accounts/:id/reset', (req, res) => {
  try {
    loadBalancer.resetAccountStatus(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/accounts/:id', (req, res) => {
  try {
    loadBalancer.deleteAccount(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/test', async (req, res) => {
  try {
    const prompt = req.body.prompt || 'Transcribe & Subtitle Translation Test: "Welcome to QuackPool PRO Load Balancer"';
    const model = req.body.model || 'gemini-3.8-flash';
    const result = await loadBalancer.executeRequest(prompt, { model });
    res.json({ success: true, result, model });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Start Server
server.listen(PORT, HOST, () => {
  console.log(`====================================================`);
  console.log(`  QuackPool PRO - Local API Router & Load Balancer`);
  console.log(`  Local Address: http://${HOST}:${PORT}`);
  console.log(`  Endpoints:`);
  console.log(`    - POST http://${HOST}:${PORT}/v1/chat/completions`);
  console.log(`    - GET  http://${HOST}:${PORT}/v1/models`);
  console.log(`    - POST http://${HOST}:${PORT}/v1/audio/transcriptions (audio-transcribe-gender-srt-v2)`);
  console.log(`    - POST http://${HOST}:${PORT}/v1/translations (skills/SKILL.md Subtitle Localization)`);
  console.log(`  Visualizer UI: http://${HOST}:${PORT}`);
  console.log(`====================================================`);
});
