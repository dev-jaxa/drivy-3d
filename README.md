<p align="center">
  <img src="./assets/banner.svg" alt="DRIVY 3D Banner" width="100%" />
</p>

<p align="center">
  <a href="https://drivy-3d.vercel.app" target="_blank">
    <img src="https://img.shields.io/badge/LIVE_DEMO-0D1117?style=for-the-badge&logo=vercel&logoColor=38BDF8" alt="Live Demo" />
  </a>
  <a href="https://github.com/dev-jaxa/drivy-3d" target="_blank">
    <img src="https://img.shields.io/badge/GITHUB_REPO-0D1117?style=for-the-badge&logo=github&logoColor=818CF8" alt="GitHub Repo" />
  </a>
  <a href="https://drivy-3d.vercel.app/api/health" target="_blank">
    <img src="https://img.shields.io/badge/AI_API_STATUS-0D1117?style=for-the-badge&logo=express&logoColor=34D399" alt="AI API Status" />
  </a>
</p>

<p align="center">
  <img src="./assets/divider.svg" alt="divider" width="100%" />
</p>

### ❯ cat ~/about/drivy-3d.json

```json
{
  "name": "drivy-3d",
  "author": "@dev-jaxa",
  "description": "60 FPS interactive WebGL2 endless mountain highway featuring a grounded Mercedes-AMG G63, dynamic weather cycles, puddle reflections, ambient focus audio, and a live voice-enabled AI Guide (Max).",
  "vehicle": "Mercedes-AMG G63 (GLB + 4 spinning/steering wheels + per-wheel contact shadows)",
  "weather_modes": ["Night Rainstorm", "Wet Mud Track", "Snow Pass", "Golden Sunset", "Auto Cycle"],
  "cameras": ["Chase (Rear)", "Side Profile"],
  "ai_guide": {
    "name": "Max",
    "providers": ["Google AI Studio (Gemini Free)", "OpenRouter (:free models)"],
    "features": ["Live real-time voice dictation", "Direct 3D scene control via chat"]
  },
  "optimization": [
    "Zero-GC 11-chunk endless world streaming",
    "Combined single-pass Motion Blur + 35mm Film Grade",
    "Quarter-res adaptive Bloom & dynamic DPR scaling (60 FPS)"
  ],
  "deploy": "Vercel (Vite Frontend + Express Serverless API)"
}
```

<p align="center">
  <img src="./assets/divider.svg" alt="divider" width="100%" />
</p>

### ❯ ls ~/tech-stack/

**3D Graphics & Shaders**

<p>
  <img src="https://img.shields.io/badge/Three.js-0D1117?style=for-the-badge&logo=threedotjs&logoColor=38BDF8" alt="Three.js" />
  <img src="https://img.shields.io/badge/WebGL2-0D1117?style=for-the-badge&logo=webgl&logoColor=818CF8" alt="WebGL2" />
  <img src="https://img.shields.io/badge/GLSL_Shaders-0D1117?style=for-the-badge&logo=opengl&logoColor=34D399" alt="GLSL" />
  <img src="https://img.shields.io/badge/Vite_8-0D1117?style=for-the-badge&logo=vite&logoColor=38BDF8" alt="Vite" />
  <img src="https://img.shields.io/badge/Web_Audio_API-0D1117?style=for-the-badge&logo=audiomack&logoColor=818CF8" alt="Web Audio API" />
</p>

**Backend & AI Support Agent**

<p>
  <img src="https://img.shields.io/badge/Node.js-0D1117?style=for-the-badge&logo=nodedotjs&logoColor=34D399" alt="Node.js" />
  <img src="https://img.shields.io/badge/Express_5-0D1117?style=for-the-badge&logo=express&logoColor=38BDF8" alt="Express" />
  <img src="https://img.shields.io/badge/Google_Gemini-0D1117?style=for-the-badge&logo=googlegemini&logoColor=818CF8" alt="Google Gemini" />
  <img src="https://img.shields.io/badge/OpenRouter-0D1117?style=for-the-badge&logo=openai&logoColor=34D399" alt="OpenRouter" />
  <img src="https://img.shields.io/badge/Vercel_Serverless-0D1117?style=for-the-badge&logo=vercel&logoColor=38BDF8" alt="Vercel" />
</p>

<p align="center">
  <img src="./assets/divider.svg" alt="divider" width="100%" />
</p>

### ❯ ./run_local.sh

```bash
# 1. Clone repository
git clone https://github.com/dev-jaxa/drivy-3d.git
cd drivy-3d

# 2. Install dependencies
npm install

# 3. Configure free AI keys in .env
cp .env.example .env
# Add GEMINI_API_KEY and/or OPENROUTER_API_KEY inside .env

# 4. Run full-stack dev server (Vite :5173 + Express API :3001)
npm run dev
```

<p align="center">
  <a href="https://drivy-3d.vercel.app" target="_blank">
    <img src="./assets/footer.svg" alt="Launch DRIVY 3D Live Demo" width="100%" />
  </a>
</p>
