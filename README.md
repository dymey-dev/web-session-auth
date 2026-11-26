# QuackPool PRO — Local API Gateway & Load Balancer

**QuackPool PRO** គឺជា Local Reverse Proxy Gateway និង Multi-Session Load Balancer សម្រាប់បង្វែរ និងចែកចាយបន្ទុកការងារ (ជាពិសេស **Video Transcription** និង **Cinematic Subtitle Translation**) ទៅកាន់គណនី **Google Gemini Web Sessions** ជាច្រើនដំណាលគ្នា ដើម្បីគេចផុតពីបញ្ហា Rate Limit (HTTP 429) ដោយមិនចាំបាច់មាន Paid API Key ឡើយ។

ប្រព័ន្ធដំណើរការលើ Localhost អាសយដ្ឋាន `http://127.0.0.1:8765` និងផ្តល់នូវ OpenAI-compatible API Layer (`/v1`) សម្រាប់ភ្ជាប់ទៅកាន់ Video / Subtitle Editor, CLI Scripts, និង Third-party AI Apps គ្រប់ប្រភេទ។

---

## 🌟 លក្ខណៈពិសេសចម្បង (Key Features)

1. **Zero-Trace Incognito Mode (No History on Browser)**:
   - បញ្ជូនសំណើតាមរយៈ Gemini Web RPC ដោយប្រើប្រាស់ទម្រង់ **Temporary Chat** (`innerReq[45] = 1`)។
   - **Auto-Purge Deletion**: បាញ់បញ្ជា RPC `GzXR5e` (`DELETE_CONVERSATION`) ដោយស្វ័យប្រវត្តិក្នុ្ងងផ្ទៃក្រោយភ្លាមៗ ធានាដាច់ខាត **មិនបន្សល់ទុកប្រវត្តិ Chat ឬ Video Upload លើ Browser Gemini ឡើយ**។

2. **Full Gemini 4 & Thinking Level Support (Hydrogen, Argon, Carbon)**:
   - គាំទ្រស៊េរីម៉ូដែល **Gemini 4 Hydrogen** ជាមួយកម្រិត Thinking Level ចំនួន ៣ (Low, Medium, High)៖
     - `gemini-4-hydrogen` (Fast / Standard)
     - `gemini-4-hydrogen-thinking-low` (Thinking: Low)
     - `gemini-4-hydrogen-thinking-medium` (Thinking: Medium)
     - `gemini-4-hydrogen-thinking-high` (Thinking: High)
   - គាំទ្រម៉ូដែល Frontier: `gemini-4-argon` (Pro/Advanced), `gemini-4-carbon`, និង `gemini-2.5-flash`។
   - គាំទ្រស្តង់ដារ OpenAI `reasoning_effort: "low" | "medium" | "high"` ដោយស្វ័យប្រវត្តិ។

3. **OpenAI-Compatible Video & Audio Transcription (`POST /v1/audio/transcriptions`)**:
   - បំប្លែងសំឡេងក្នុងវីដេអូ/អូឌីយ៉ូទៅជា Subtitles (`.srt`, `.vtt`, `text`, `json`) ដោយផ្ទាល់តាមរយៈ Gemini Web AI។
   - ភ្ជាប់មកជាមួយជំនាញ **[audio-transcribe-gender-srt-v2](skills/audio-transcribe-gender-srt-v2/SKILL.md)**៖ ចាប់សម្លេងភេទអ្នកនិយាយ (`[Male]` / `[Female]`) ដាក់ពីមុខរាល់បន្ទាត់ Subtitle ដោយស្វ័យប្រវត្តិ។
   - កាត់ចំណុចដកដង្ហើម និងការប្តូរវេនអ្នកនិយាយ (១.៥ ទៅ ៤ វិនាទីក្នុងមួយប្រអប់) យ៉ាងច្បាស់លាស់ និងរក្សា Timestamp កម្រិត Millisecond។
   - មិនចាំបាច់ប្រើប្រាស់ Local Whisper ឬកម្លាំង GPU ឡើយ (ដំណើរការលឿនប្រហែល ២០-៣០ វិនាទីសម្រាប់វីដេអូ ១ ភាគពេញ)។

4. **Cinematic Subtitle Translation Engine (`POST /v1/translations`)**:
   - ភ្ជាប់ជាមួយប្រព័ន្ធជំនាញ [skills/SKILL.md](skills/SKILL.md) សម្រាប់បកប្រែ Subtitle ភាពយន្តទៅជាភាសាខ្មែរយ៉ាងរលូន (Spoken Naturalism)។
   - រក្សាពេលវេលា និង Timestamp (`00:00:01,000 --> 00:00:03,500`) ត្រឹមត្រូវកម្រិត Millisecond ១០០%។
   - បន្ស៊ីសព្វនាម (ឯង/យើង, បង/អូន, លោក/អ្នក) តាមបរិបទរឿង និងកត់ត្រាសំឡេងឈ្មោះតួអង្គជាអក្សរខ្មែរយ៉ាងត្រឹមត្រូវ។

5. **Multi-Strategy Load Balancing & Auto-Failover**:
   - **Round-robin**, **Least-used**, និង **Random** algorithms។
   - នៅពេលគណនីណាមួយជួប Rate Limit (HTTP 429) វានឹងត្រូវដាក់ឱ្យសម្រាក (Cooldown 60s) ហើយប្រព័ន្ធនឹង Failover ផ្ទេរសំណើនោះទៅគណនីបន្ទាប់ដោយស្វ័យប្រវត្តិ។

6. **Solar System Canvas Visualizer (UI Dashboard)**:
   - Interface បែប Refactoring UI ស្អាត និងទំនើបជាមួយ Solar System Canvas Render Loop (60 FPS)។
   - Real-time WebSockets បង្ហាញចលនារត់នៃ Request តាមពេលវេលាជាក់ស្តែង។

---

## 📂 រចនាសម្ព័ន្ធគម្រោង (Project Structure)

```text
Web-session-auth/
├── accounts.example.json  # គំរូទម្រង់កំណត់រចនាសម្ព័ន្ធគណនី (Template)
├── accounts.json          # (Ignore ក្នុង Git) ផ្ទុក Cookies ពិតប្រាកដ (__Secure-1PSID, __Secure-1PSIDTS)
├── geminiClient.js        # Reverse-Engineered Gemini Web RPC Client (128KB Header, Incognito Flag)
├── gemini_transcribe.py   # Standalone Python Transcriber Tool (with audio-transcribe-gender-srt-v2)
├── loadBalancer.js        # Multi-Strategy Load Balancing, Failover & WebSocket Dispatcher
├── server.js              # Express API Server, Multer Upload, OpenAI API & Translations
├── package.json           # Dependencies (express, ws, cors, undici, multer)
├── skills/
│   ├── audio-transcribe-gender-srt-v2/
│   │   └── SKILL.md       # Precision-timed .srt with inline speaker gender tags ([Male] / [Female])
│   └── SKILL.md           # Khmer Movie Subtitle Translator Specification
├── public/
│   ├── index.html         # Solar System HUD Dashboard & Modal
│   ├── style.css          # Clean Slate Dark Styling (Refactoring UI)
│   └── visualizer.js      # Solar System Canvas Orbital Simulator
└── README.md              # ឯកសារណែនាំការដំឡើង និងការប្រើប្រាស់
```

---

## 🚀 របៀបដំឡើង និងដំណើរការ (Quick Start)

### ១. ដំឡើង Dependencies
បើក Terminal ក្នុង Folder គម្រោង រួចវាយ៖
```bash
npm install
pip install gemini_webapi openai
```

### ២. កំណត់ Session Cookies (`accounts.json`)
ចម្លងឯកសារគំរូ៖
```bash
cp accounts.example.json accounts.json
```
បើក Browser ចូល [gemini.google.com](https://gemini.google.com) រួចចុច `F12` -> ផ្ទាំង **Application** -> **Cookies** -> `https://gemini.google.com`៖
ចម្លងតម្លៃ៖
- `__Secure-1PSID`
- `__Secure-1PSIDTS`

ដាក់ចូលក្នុង `accounts.json`៖
```json
[
  {
    "id": "acc_01",
    "email": "myaccount@gmail.com",
    "type": "WEB",
    "status": "ready",
    "requestCount": 0,
    "cookies": {
      "__Secure-1PSID": "g.a000xxxx...",
      "__Secure-1PSIDTS": "sidts-xxxx..."
    }
  }
]
```

### ៣. ដំណើរការ QuackPool PRO
```bash
npm start
```
Server នឹងចាប់ផ្តើមដំណើរការលើ **`http://127.0.0.1:8765`**។
បើក Browser ចូលមើល Dashboard Visualizer បាននៅ `http://127.0.0.1:8765`។

---

## 🔌 ការប្រើប្រាស់ API Endpoints (API Usage Guide)

Base URL សម្រាប់គ្រប់ Client គឺ៖
👉 **`http://127.0.0.1:8765/v1`**

---

### ១. Chat Completions (`POST /v1/chat/completions`)

ដំណើរការស្របតាមស្តង់ដារ OpenAI (គាំទ្រទាំង Standard JSON និង SSE Streaming)។

#### ឧទាហរណ៍ជាមួយ Python (Official `openai` SDK):
```python
from openai import OpenAI

client = OpenAI(
    base_url="http://127.0.0.1:8765/v1",
    api_key="quackpool-pro"
)

# Gemini 4 Hydrogen with High Thinking Depth
response = client.chat.completions.create(
    model="gemini-4-hydrogen-thinking-high",
    messages=[
        {"role": "user", "content": "Explain step-by-step how to optimize database indices."}
    ]
)
print(response.choices[0].message.content)

# Gemini 4 Hydrogen with Standard reasoning_effort
response2 = client.chat.completions.create(
    model="gemini-4-hydrogen",
    reasoning_effort="medium",
    messages=[{"role": "user", "content": "Translate this phrase."}]
)
print(response2.choices[0].message.content)
```

#### ឧទាហរណ៍ជាមួយ cURL:
```bash
curl -X POST http://127.0.0.1:8765/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gemini-4-hydrogen-thinking-high",
    "messages": [{"role": "user", "content": "Hello QuackPool!"}]
  }'
```

---

### ២. Audio & Video Transcriptions (`POST /v1/audio/transcriptions`)

បំប្លែងវីដេអូ ឬសម្លេងទៅជា Subtitles (`.srt`, `.vtt`, ឬ text) ដោយផ្ទាល់តាមរយៈ Gemini Web AI ភ្ជាប់ជាមួយការចាប់ភេទអ្នកនិយាយ (`[Male]` / `[Female]`) តាមជំនាញ [skills/audio-transcribe-gender-srt-v2/SKILL.md](skills/audio-transcribe-gender-srt-v2/SKILL.md)។

#### ប៉ារ៉ាម៉ែត្រ (Parameters):
- `file_path`: ទីតាំង File វីដេអូ/សម្លេងលើម៉ាស៊ីន (ឬ Upload តាមរយៈ multipart `file`)
- `gender_tags`: `true` (លំនាំដើម) ដើម្បីដាក់ស្លាកភេទអ្នកនិយាយ `[Male]` / `[Female]`
- `model`: ម៉ូដែល Gemini (ឧ. `gemini-4-hydrogen`, `gemini-4-hydrogen-thinking-high`, `gemini-4-argon`)
- `thinking_level` / `reasoning_effort`: កម្រិតគិត (`"fast"`, `"low"`, `"medium"`, `"high"`)
- `language`: បញ្ជាក់ភាសាដែលចង់ឱ្យបកប្រែផ្ទាល់ (លំនាំដើម: រក្សាភាសានិយាយដើម)
- `response_format`: `"srt"`, `"vtt"`, `"text"`, ឬ `"json"`

#### ជម្រើស A៖ ផ្ញើ File Path ក្នុងម៉ាស៊ីន (JSON) ជាមួយ Thinking Level High
```bash
curl -X POST http://127.0.0.1:8765/v1/audio/transcriptions \
  -H "Content-Type: application/json" \
  -d '{
    "file_path": "D:\\Dymey\\Downloads\\test\\42000028038_ep01.mp4",
    "model": "gemini-4-hydrogen-thinking-high",
    "gender_tags": true,
    "response_format": "srt"
  }'
```

#### ជម្រើស B៖ Upload ឯកសារផ្ទាល់ (Multipart Form-Data)
```bash
curl -X POST http://127.0.0.1:8765/v1/audio/transcriptions \
  -F "file=@D:/Dymey/Downloads/test/42000028038_ep01.mp4" \
  -F "model=gemini-4-hydrogen" \
  -F "thinking_level=medium" \
  -F "gender_tags=true" \
  -F "response_format=srt"
```

#### ប្រើតាម CLI Direct Script:
```bash
# Fast Mode
python gemini_transcribe.py "D:\Dymey\Downloads\test\42000028038_ep01.mp4"

# High Thinking Depth
python gemini_transcribe.py "D:\Dymey\Downloads\test\42000028038_ep01.mp4" -t high
```

#### គំរូលទ្ធផល Subtitle ដែលទទួលបាន (Example SRT Output):
```srt
1
00:00:00,150 --> 00:00:01,850
[Male] 苏晚，你还要我等多久？

2
00:00:01,950 --> 00:00:03,450
[Female] 离婚协议我都打印好了，今晚必须签。

3
00:00:03,800 --> 00:00:05,940
[Female] 我才刚从医院出来。
```

---

### ៣. Cinematic Subtitle Translation (`POST /v1/translations`)

បកប្រែឯកសារ Subtitle (.srt / .vtt) ទៅជាភាសាខ្មែរ ដោយអនុវត្តតាមគោលការណ៍ក្នុង [skills/SKILL.md](skills/SKILL.md) យ៉ាងជាក់លាក់។

#### ប៉ារ៉ាម៉ែត្រ (Parameters):
- `file_path`: ទីតាំង File `.srt` លើម៉ាស៊ីន (ឬ Upload តាមរយៈ multipart `file` ឬ `content`)
- `target_lang`: ភាសាគោលដៅ (លំនាំដើម: `"Khmer"`)
- `tone`: បរិបទសាច់រឿង (ឧ. `"dramatic emotional film dialogue"`, `"romantic couple"`, `"action"`)
- `model`: ម៉ូដែល Gemini (លំនាំដើម: `"gemini-4-hydrogen"`)
- `thinking_level` / `reasoning_effort`: `"low"`, `"medium"`, `"high"` សម្រាប់សម្រិតសម្រាំងពាក្យបកប្រែ
- `response_format`: `"srt"`, `"vtt"`, `"text"`, ឬ `"json"`
- `save_to_file`: ដាក់ `$true` ឬ `true` ដើម្បី Save ចេញជាឯកសារ `<ឈ្មោះដើម>_km.srt` ដោយស្វ័យប្រវត្តិ

#### ឧទាហរណ៍ជាមួយ PowerShell:
```powershell
$body = @{
    file_path = "D:\Dymey\Downloads\test\42000028038_ep01.srt"
    target_lang = "Khmer"
    tone = "dramatic emotional series"
    model = "gemini-4-hydrogen-thinking-high"
    response_format = "srt"
    save_to_file = $true
} | ConvertTo-Json

Invoke-RestMethod -Uri "http://127.0.0.1:8765/v1/translations" -Method Post -Body $body -ContentType "application/json"
```

#### ឧទាហរណ៍ជាមួយ cURL:
```bash
curl -X POST http://127.0.0.1:8765/v1/translations \
  -H "Content-Type: application/json" \
  -d '{
    "file_path": "D:\\Dymey\\Downloads\\test\\42000028038_ep01.srt",
    "target_lang": "Khmer",
    "model": "gemini-4-hydrogen",
    "thinking_level": "high",
    "save_to_file": true
  }'
```
    "file_path": "D:\\Dymey\\Downloads\\test\\42000028038_ep01.srt",
    "target_lang": "Khmer",
    "tone": "romantic couple",
    "save_to_file": true
  }'
```

---

### ៤. Model Discovery (`GET /v1/models`)

```bash
curl http://127.0.0.1:8765/v1/models
```
បញ្ជីម៉ូដែល៖ `gemini-3.8-flash`, `gemini-3.8-pro`, `gemini-3.5-flash`, `gemini-3.5-pro`, `gemini-3.5-flash-thinking`, `gemini-3.5-ultra`, `gemini-2.5-flash`, `gpt-4o`...

---

## 🛠️ Standalone Python Transcribe Tool

ក្រៅពីដំណើរការតាម API អ្នកក៏អាចប្រើប្រាស់ Command-Line Tool ផ្ទាល់បានយ៉ាងលឿនជាមួយ Skill `audio-transcribe-gender-srt-v2`៖

```bash
# Transcribe វីដេអូ ឬអូឌីយ៉ូទៅជា SRT ជាមួយ Gender Tags [Male] / [Female] (Default)
python gemini_transcribe.py "D:\path\to\video.mp4"

# មិនដាក់ Gender Tags (Plain Subtitle)
python gemini_transcribe.py "D:\path\to\video.mp4" --no-gender

# បកប្រែជាភាសាខ្មែរភ្លាមៗពេល Transcribe
python gemini_transcribe.py "D:\path\to\video.mp4" -l "Khmer"

# កំណត់ឈ្មោះ Output ដោយខ្លួនឯង
python gemini_transcribe.py "D:\path\to\video.mp4" -o "D:\path\to\output.srt"
```
Tool នេះដំណើរការ Incognito មិនបង្កើត Chat History លើ Browser ឡើយ។

---

## 🎬 របៀបភ្ជាប់ជាមួយ Subtitle & Video Editing Software

កម្មវិធីដូចជា **Subtitle Edit**, **Buzz**, **OpenWebUI**, **LibreChat**, **CapCut plugins** ឬ **Python Automation Scripts** អាចកំណត់ដូចខាងក្រោម៖

- **API Base URL**: `http://127.0.0.1:8765/v1`
- **API Key**: `quackpool-local` (ឬពាក្យអ្វីក៏បាន)
- **Model Name**: `gemini-3.8-flash` ឬ `gemini-3.5-flash`

---

## ⚙️ Operational Management Endpoints

| Endpoint | Method | Description |
|---|---|---|
| `/api/status` | `GET` | មើលស្ថិតិប្រព័ន្ធ (Active Mode, Total Requests, Accounts Status) |
| `/api/mode` | `POST` | ប្តូរ Strategy (`round-robin`, `least-used`, `random`) |
| `/api/accounts` | `GET` | បង្ហាញបញ្ជីគណនីទាំងអស់ |
| `/api/accounts` | `POST` | បន្ថែមគណនីថ្មី |
| `/api/accounts/:id` | `DELETE` | លុបគណនីចេញពី Load Balancer |
| `/api/accounts/:id/reset` | `POST` | Reset ស្ថានភាពគណនីត្រឡប់មក `ready` វិញ |
| `/api/test` | `POST` | ផ្ញើសំណើតេស្តសាកល្បងភ្លាមៗ |
