import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { BUSINESS_INFO, buildSystemPrompt, runDemoAgent } from './knowledgeBase.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// =========================================================
// CURATED FREE MODELS CATALOG (Google AI Studio + OpenRouter)
// =========================================================
const GEMINI_MODELS = [
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash-Lite (Бесплатно • Рекомендуется)',
    free: true,
  },
  {
    id: 'gemini-3.5-flash',
    name: 'Gemini 3.5 Flash (Сбалансированная)',
    free: true,
  },
  {
    id: 'gemini-flash-latest',
    name: 'Gemini Flash Latest',
    free: true,
  },
  {
    id: 'gemini-flash-lite-latest',
    name: 'Gemini Flash-Lite Latest',
    free: true,
  },
  {
    id: 'gemma-4-31b-it',
    name: 'Gemma 4 31B IT (Open Model)',
    free: true,
  },
  {
    id: 'gemma-4-26b-a4b-it',
    name: 'Gemma 4 26B A4B IT',
    free: true,
  },
];

const DEFAULT_OPENROUTER_FREE_MODELS = [
  {
    id: 'openrouter/free',
    name: 'OpenRouter Free Router (Автовыбор лучшей бесплатной)',
    free: true,
  },
  {
    id: 'google/gemini-2.0-flash-exp:free',
    name: 'Google Gemini 2.0 Flash Exp (:free)',
    free: true,
  },
  {
    id: 'meta-llama/llama-3.3-70b-instruct:free',
    name: 'Meta Llama 3.3 70B Instruct (:free)',
    free: true,
  },
  {
    id: 'deepseek/deepseek-chat-v3-0324:free',
    name: 'DeepSeek V3 0324 (:free)',
    free: true,
  },
  {
    id: 'qwen/qwen-2.5-72b-instruct:free',
    name: 'Qwen 2.5 72B Instruct (:free)',
    free: true,
  },
  {
    id: 'mistralai/mistral-small-3.1-24b-instruct:free',
    name: 'Mistral Small 3.1 24B (:free)',
    free: true,
  },
];

let cachedOpenRouterModels = null;
let openRouterCacheTime = 0;

async function fetchLiveOpenRouterFreeModels() {
  const now = Date.now();
  if (cachedOpenRouterModels && now - openRouterCacheTime < 10 * 60 * 1000) {
    return cachedOpenRouterModels;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const resp = await fetch('https://openrouter.ai/api/v1/models', {
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const json = await resp.json();
    const liveFree = (json.data || [])
      .filter(
        (m) =>
          m.id?.endsWith(':free') ||
          (Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0)
      )
      .slice(0, 35)
      .map((m) => ({
        id: m.id,
        name: `${m.name || m.id} (Free)`,
        free: true,
      }));

    if (liveFree.length > 0) {
      const dedup = [
        DEFAULT_OPENROUTER_FREE_MODELS[0],
        ...liveFree.filter((m) => m.id !== 'openrouter/free'),
      ];
      cachedOpenRouterModels = dedup;
      openRouterCacheTime = now;
      return dedup;
    }
  } catch {
    // Fall back silently to curated list if offline
  }

  return DEFAULT_OPENROUTER_FREE_MODELS;
}

function parseActionBlock(text) {
  if (!text) return { reply: '', actions: null };
  const regex = /\[\[ACTION:(\{[\s\S]*?\})\]\]/;
  const match = text.match(regex);
  if (!match) {
    return { reply: text.trim(), actions: null };
  }
  let actions = null;
  try {
    actions = JSON.parse(match[1]);
  } catch {
    actions = null;
  }
  const cleanReply = text.replace(regex, '').trim();
  return { reply: cleanReply, actions };
}

// =========================================================
// PROVIDER CALLS
// =========================================================
async function callGoogleAIStudio({ apiKey, model, systemPrompt, messages }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content || '') }],
    }));

  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: {
        temperature: 0.25,
        maxOutputTokens: 1200,
      },
    }),
  });

  const data = await resp.json();
  if (!resp.ok) {
    const errMsg = data?.error?.message || `Google AI Studio HTTP ${resp.status}`;
    throw new Error(errMsg);
  }

  const rawText =
    data?.candidates?.[0]?.content?.parts
      ?.filter((p) => !p.thought)
      .map((p) => p.text)
      .join('') || 'Извините, не удалось сформировать ответ.';

  return {
    rawText,
    usage: data?.usageMetadata || null,
  };
}

async function callOpenRouter({ apiKey, model, systemPrompt, messages }) {
  const url = 'https://openrouter.ai/api/v1/chat/completions';

  const formattedMessages = [
    { role: 'system', content: systemPrompt },
    ...messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({ role: m.role, content: String(m.content || '') })),
  ];

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'HTTP-Referer': 'http://localhost:5173',
      'X-Title': 'APEX DRIVE AI Support Agent',
    },
    body: JSON.stringify({
      model,
      messages: formattedMessages,
      temperature: 0.25,
      max_tokens: 1500,
    }),
  });

  const data = await resp.json();
  if (!resp.ok) {
    const errMsg = data?.error?.message || `OpenRouter HTTP ${resp.status}`;
    throw new Error(errMsg);
  }

  const rawText =
    data?.choices?.[0]?.message?.content ||
    'Извините, модель вернула пустой ответ.';

  return {
    rawText,
    usage: data?.usage || null,
  };
}

// Universal Server-Side Voice Transcription via Gemini Multimodal Audio (works in ALL browsers!)
async function transcribeAudioWithGemini({ apiKey, audioBase64, mimeType }) {
  const cleanMime = String(mimeType || 'audio/webm').split(';')[0].trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text:
                'Точно расшифруй русскую или английскую речь из этого аудио. Верни ТОЛЬКО распознанный текст без пояснений и кавычек. Если на записи тишина или нет слов, верни строго: __SILENT__',
            },
            {
              inlineData: {
                mimeType: cleanMime,
                data: audioBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.0,
        maxOutputTokens: 256,
      },
    }),
  });

  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error?.message || `Gemini Transcribe HTTP ${resp.status}`);
  }

  const text = (
    data?.candidates?.[0]?.content?.parts
      ?.filter((p) => !p.thought)
      .map((p) => p.text)
      .join('') || ''
  ).trim();

  if (!text || text.includes('__SILENT__') || /^[\d:\s.,-]+$/.test(text)) {
    return '';
  }
  return text;
}

// =========================================================
// API ROUTES
// =========================================================
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    business: BUSINESS_INFO,
    envKeysConfigured: {
      gemini: Boolean(process.env.GEMINI_API_KEY),
      openrouter: Boolean(process.env.OPENROUTER_API_KEY),
    },
    voiceBackendReady: Boolean(process.env.GEMINI_API_KEY),
  });
});

app.get('/api/models', async (_req, res) => {
  const openrouterModels = await fetchLiveOpenRouterFreeModels();
  res.json({
    gemini: GEMINI_MODELS,
    openrouter: openrouterModels,
  });
});

app.post('/api/transcribe', async (req, res) => {
  try {
    const { audioBase64, mimeType = 'audio/webm' } = req.body || {};
    if (!audioBase64) {
      return res.status(400).json({ error: 'Пустой аудио-фрагмент.' });
    }
    const effectiveKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!effectiveKey) {
      return res.status(500).json({
        error: 'Серверный ключ распознавания речи не настроен.',
      });
    }
    const text = await transcribeAudioWithGemini({
      apiKey: effectiveKey,
      audioBase64,
      mimeType,
    });
    return res.json({ text });
  } catch (err) {
    console.error('[/api/transcribe error]', err.message);
    return res.status(502).json({ error: `Ошибка распознавания речи: ${err.message}` });
  }
});

app.post('/api/chat', async (req, res) => {
  try {
    const {
      messages = [],
      provider = 'gemini',
      model = 'gemini-3.5-flash-lite',
      sceneState = {},
    } = req.body || {};

    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'Список сообщений пуст.' });
    }

    const systemPrompt = buildSystemPrompt(sceneState);

    if (provider === 'openrouter') {
      const effectiveKey = (process.env.OPENROUTER_API_KEY || '').trim();
      if (!effectiveKey) {
        return res.status(500).json({ error: 'Ключ OpenRouter не настроен на сервере.' });
      }
      const { rawText, usage } = await callOpenRouter({
        apiKey: effectiveKey,
        model: model || 'openrouter/free',
        systemPrompt,
        messages: messages.slice(-14),
      });
      const parsed = parseActionBlock(rawText);
      return res.json({
        reply: parsed.reply,
        actions: parsed.actions,
        providerUsed: 'openrouter',
        modelUsed: model,
        usage,
      });
    }

    // Default: Google AI Studio (Gemini free tier)
    const effectiveKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!effectiveKey) {
      return res.status(500).json({ error: 'Ключ Google AI Studio не настроен на сервере.' });
    }
    const { rawText, usage } = await callGoogleAIStudio({
      apiKey: effectiveKey,
      model: model || 'gemini-3.5-flash-lite',
      systemPrompt,
      messages: messages.slice(-14),
    });
    const parsed = parseActionBlock(rawText);
    return res.json({
      reply: parsed.reply,
      actions: parsed.actions,
      providerUsed: 'gemini',
      modelUsed: model,
      usage,
    });
  } catch (err) {
    console.error('[/api/chat error]', err.message);
    return res.status(502).json({
      error: `Ошибка AI-провайдера: ${err.message}`,
    });
  }
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`[DRIVY Backend] AI Support Agent API listening on http://localhost:${PORT}`);
  });
}

export default app;
