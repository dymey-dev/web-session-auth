សូមជួយបង្កើតគម្រោង Node.js ពេញលេញមួយសម្រាប់ធ្វើជា Local API Router & Load Balancer ឈ្មោះថា "DaPool PRO" ដែលដំណើរការលើ Localhost អាសយដ្ឋាន http://127.0.0.1:8765 ដូចទៅនឹងស្ថាបត្យកម្មក្នុងរូបភាព។

---

### ១. គោលបំណង និងស្ថាបត្យកម្មប្រព័ន្ធ (Core Purpose & Architecture)
- បង្កើត Local Reverse Proxy Gateway សម្រាប់ចែកចាយបន្ទុកការងារ (Transcribe & Subtitle Translation) ទៅកាន់គណនី Gemini Web Sessions ជាច្រើនដំណាលគ្នា ដើម្បីគេចផុតពី Rate Limit។
- Backend: ប្រើប្រាស់ Node.js (Express.js) រួមជាមួយ WebSockets (ws ឬ Socket.io) សម្រាប់បញ្ជូនទិន្នន័យស្ថានភាព Real-time ទៅកាន់ UI Visualizer។
- Frontend: Dashboard បែប Dark Theme បង្ហាញក្រាហ្វិក Node Network តាមពេលវេលាជាក់ស្ដែង (Orbital Visualizer)។

---

### ២. ការគ្រប់គ្រង Gemini Web Session & Authentication (Reverse Proxy Engine)
1. **រចនាសម្ព័ន្ធគណនី (`accounts.json`):**
   - ផ្ទុកព័ត៌មានគណនី Gemini ដោយប្រើប្រាស់ Web Session Cookies (រួមមាន `__Secure-1PSID` និង `__Secure-1PSIDTS`) ដោយមិនពឹងផ្អែកលើ Google AI Studio API Key ផ្លូវការឡើយ។
   - គំរូទម្រង់ទិន្នន័យ៖
     ```json
     [
       {
         "id": "acc_01",
         "email": "boo***@gmail.com",
         "type": "WEB",
         "status": "ready",
         "requestCount": 0,
         "cookies": {
           "__Secure-1PSID": "YOUR_COOKIE_HERE",
           "__Secure-1PSIDTS": "YOUR_COOKIE_HERE"
         }
       }
     ]
     ```
2. **Web Client Handler:**
   - សរសេរ Client Module (ឬប្រើបណ្ណាល័យ reverse-engineered ដូចជា `gemini-web-api` / custom fetch client) ដើម្បីបាញ់សំណើទៅកាន់ endpoint របស់ Gemini Web Chat ដោយផ្ទាល់ ជាមួយ Header និង Cookies ត្រឹមត្រូវ។
   - គ្រប់គ្រង Token Refresh ឬបញ្ជាក់សុពលភាព Session មុនពេលបញ្ជូនការងារ។

---

### ៣. OpenAI-Compatible API Layer (សម្រាប់ភ្ជាប់ជាមួយ Subtitle/Timeline Editor)
1. **Standard Endpoints:**
   - បង្កើត Endpoint `POST /v1/chat/completions` ដែលទទួល payload តាមទម្រង់ស្តង់ដារ OpenAI (messages: `[{role: "user", content: "..."}]`, model, stream, temperature)។
   - បង្កើត Endpoint `GET /v1/models` ដែលបញ្ជូនឈ្មោះម៉ូដែលត្រឡប់ទៅវិញ ដើម្បីឱ្យ Timeline/Video Editor អាចស្គាល់ប្រព័ន្ធជា OpenAI Provider ដោយស្វ័យប្រវត្តិ។
2. **Payload Parsing & Transformation:**
   - ទទួលយក prompt (អត្ថបទ ឬកង់សំឡេងដែលបាន transcribe) ពីកម្មវិធី Editor បម្លែងវាទៅជា Format ដែល Gemini Web ទទួលស្គាល់។
   - នៅពេល Gemini Web ឆ្លើយតបមកវិញ ត្រូវ Parse លទ្ធផលនោះមកជា JSON Response ទម្រង់ OpenAI Completion (`choices[0].message.content`) វិញ មុននឹងបញ្ជូនទៅ Timeline Editor។

---

### ៤. យន្តការ Load Balancing & Failover Handling
1. **ក្បួនជ្រើសរើស Node (Dispatch Modes):**
   - **Round robin:** បង្វិលវេនប្រើគណនីម្ដងមួយតាមលំដាប់លំដោយ។
   - **Least used:** ជ្រើសរើសគណនីណាដែលមាន `requestCount` តិចជាងគេយកមកដំណើរការ។
   - **Random:** ចៃដន្យគណនីណាដែលស្ថិតក្នុងស្ថានភាព `Ready`។
2. **Concurrency & Rate Limit Fallback (Error 429 Handling):**
   - ប្រសិនបើ Account ណាមួយជួបបញ្ហា Rate Limit (HTTP 429) ឬ Session Error ត្រូវប្តូរ Status គណនីនោះទៅជា `cooldown` ជាបណ្តោះអាសន្ន (ឧទាហរណ៍ ៦០ វិនាទី)។
   - បញ្ជូន Request ដដែលនោះទៅកាន់ Account ផ្សេងទៀតដែលមានស្ថានភាព `Ready` ជាបន្ទាន់ (Automatic Retry/Failover) ដោយមិនឱ្យប៉ះពាល់ដល់ដំណើរការរបស់កម្មវិធី Editor ឡើយ។

---

### ៥. ចំណុចប្រទាក់ Visualizer UI (Frontend)
1. **Header & Control Bar:**
   - ខាងឆ្វេងលើ៖ ស្លាក "DaPool PRO", បង្ហាញ Local IP `127.0.0.1:8765`, និងប៊ូតុងតេស្ត "Send a test request"[cite: 1]។
   - កណ្តាលលើ៖ ប៊ូតុងចុចប្តូរ Mode៖ `[Round robin]` `[Least used]` `[Random]`[cite: 1]។
   - ខាងក្រោមស្ដាំ៖ បង្ហាញចំនួនស្ថិតិ `XX ready`, `XX in total`[cite: 1]។
2. **Orbital Node Graph (HTML5 Canvas ឬ SVG):**
   - **Core Hub:** រង្វង់ស្នូលពណ៌លឿង/មាសនៅកណ្តាល បង្ហាញពាក្យ "Core" និងអក្សរស្ថានភាព "Every account is ready"[cite: 1]។
   - **Account Nodes:** រង្វង់ Node គណនីទាំងអស់តម្រៀបជារង្វង់ជុំវិញ Core ដោយមានខ្សែគន្លងកោង (Spiral curves) តភ្ជាប់ទៅកាន់ Core[cite: 1]។
   - **Node Details:** ឈ្មោះអ៊ីមែលកាត់ (ឧ. `boo***@***`), ស្លាក Badge `WEB`, ស្ថានភាព (`Ready` ពណ៌បៃតង, `Working` ពណ៌ខៀវ), និងលេខ Request Count[cite: 1]។
   - **Animation:** បង្ហាញចលនាពន្លឺរត់តាមខ្សែតភ្ជាប់ពី Core ទៅកាន់ Node នៅពេលសំណើកំពុងដំណើរការ។

---

### ៦. រចនាសម្ព័ន្ធឯកសារ និងការដំឡើង (Project Deliverables)
សូមរៀបចំកូដឱ្យមានរចនាសម្ព័ន្ធស្អាតបែងចែកដាច់ពីគ្នា៖
1. `server.js` - Express Server, OpenAI-compatible Endpoints, និង WebSocket Hub
2. `geminiClient.js` - Logic សម្រាប់ Call ទៅ Gemini Web ដោយប្រើ Session Cookies
3. `loadBalancer.js` - Logic គ្រប់គ្រង Round-Robin, Least-Used, និង Failover
4. `accounts.json` - ឯកសារផ្ទុក Cookie និងស្ថានភាពគណនី
5. `public/index.html`, `public/style.css`, `public/visualizer.js` - ផ្ទាំង Orbital UI និង Canvas Animation
6. `package.json` - បញ្ជីបណ្ណាល័យដែលត្រូវការ

សូមផ្ដល់កូដគំរូជាក់ស្ដែងដែលអាចដំណើរការបានភ្លាមៗ រួមជាមួយការណែនាំពីរបៀប Run មួយជំហានៗ។