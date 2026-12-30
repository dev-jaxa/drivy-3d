import './chatWidget.css';

const STORAGE_KEY = 'drivy_ai_chat_config_v2';

const DEFAULT_CONFIG = {
  provider: 'gemini',
  geminiModel: 'gemini-3.5-flash-lite',
  openrouterModel: 'openrouter/free',
};

function loadConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw);
    const provider = parsed.provider === 'openrouter' ? 'openrouter' : 'gemini';
    return { ...DEFAULT_CONFIG, ...parsed, provider };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function saveConfig(cfg) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

function formatRichText(text) {
  const escaped = String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return escaped
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
}

function shortModelLabel(m) {
  const raw = (m.name || m.id || '')
    .replace(/\s*\(Бесплатно[^)]*\)/gi, '')
    .replace(/\s*\(Free\)/gi, '')
    .replace(/\s*\(:free\)/gi, '')
    .replace(/\s*\(Автовыбор[^)]*\)/gi, ' (Авто)')
    .replace(/\s*\(Сбалансированная\)/gi, '')
    .replace(/\s*\(Open Model\)/gi, '')
    .trim();
  return raw.length > 34 ? raw.slice(0, 32) + '…' : raw;
}

function describeActions(actions) {
  if (!actions || typeof actions !== 'object') return '';
  const parts = [];
  const weatherNames = {
    auto: 'Авто-цикл',
    rain: 'Ливень',
    mud: 'Грязь',
    snow: 'Снег',
    sunset: 'Закат',
  };
  const paintNames = {
    rosso: 'Rosso Corsa',
    blu: 'Blu Corsa',
    giallo: 'Giallo Modena',
    nero: 'Nero Daytona',
    argento: 'Argento',
    verde: 'Verde British',
  };
  const camNames = {
    chase: 'Сзади',
    side: 'Сбоку',
  };

  if (actions.weather) parts.push(weatherNames[actions.weather] || actions.weather);
  if (actions.paint) parts.push(paintNames[actions.paint] || actions.paint);
  if (actions.camera) parts.push(camNames[actions.camera] || actions.camera);
  if (typeof actions.speed === 'number') parts.push(`${Math.round(actions.speed * 3.6)} км/ч`);
  return parts.join(' · ');
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function pickSupportedAudioMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

export function initChatWidget({ getSceneState, onSceneAction }) {
  const config = loadConfig();
  const messages = [
    {
      role: 'assistant',
      content:
        'Привет! Я **Макс**, AI-гид сайта **DRIVY**. Расскажу, как создан этот 3D-проект с Mercedes-AMG G63, как работают шейдеры, звук и backend, а ещё могу **управлять сценой** (погода: Ливень, Грязь, Снег, Закат; камера Сзади/Сбоку; цвет G63) — напишите или нажмите на микрофон.',
    },
  ];

  let settingsOpen = false;
  let isSending = false;
  let isListening = false;

  let modelsCatalog = {
    gemini: [
      { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite' },
      { id: 'gemini-3.5-flash', name: 'Gemini 3.5 Flash' },
      { id: 'gemini-flash-latest', name: 'Gemini Flash Latest' },
      { id: 'gemma-4-31b-it', name: 'Gemma 4 31B IT' },
    ],
    openrouter: [
      { id: 'openrouter/free', name: 'OpenRouter Free (Авто)' },
      { id: 'google/gemini-2.0-flash-exp:free', name: 'Gemini 2.0 Flash Exp' },
      { id: 'meta-llama/llama-3.3-70b-instruct:free', name: 'Llama 3.3 70B' },
      { id: 'deepseek/deepseek-chat-v3-0324:free', name: 'DeepSeek V3' },
    ],
  };

  // =========================================================
  // UNIFIED MINIMALIST CHAT HUD (Pill-based model picker matching 🎛️ Сцена)
  // =========================================================
  const root = document.createElement('div');
  root.className = 'jivo-root';
  root.innerHTML = `
    <div id="jivo-launcher-wrap">
      <button id="jivo-launcher" class="jivo-launcher" aria-label="Открыть чат с Максом">
        <span class="jivo-avatar-mini">М<span class="jivo-dot-live"></span></span>
        <span>Макс</span>
        <span class="jivo-launcher-sub">AI</span>
      </button>
    </div>

    <div id="jivo-window" class="jivo-window hidden">
      <div class="jivo-header">
        <div class="jivo-agent-info">
          <span class="jivo-avatar-mini">М<span class="jivo-dot-live"></span></span>
          <div class="jivo-agent-meta">
            <span class="jivo-agent-name">Макс</span>
            <div class="jivo-agent-role">
              <span>AI-гид</span>
              <span id="jivo-model-chip" class="jivo-model-chip">gemini-3.5-flash-lite</span>
            </div>
          </div>
        </div>
        <div class="jivo-header-actions">
          <button id="jivo-settings-btn" class="jivo-hbtn" title="Выбор бесплатной AI-модели">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
          </button>
          <button id="jivo-close-btn" class="jivo-hbtn" title="Свернуть">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      </div>

      <!-- Unified Minimalist Pill Model Picker (matches 🎛️ Сцена HUD 1:1) -->
      <div id="jivo-settings" class="jivo-settings hidden">
        <div class="jivo-settings-title">
          <span>ПРОВАЙДЕР (FREE)</span>
          <button id="jivo-refresh-models" class="jivo-small-btn" type="button">Обновить</button>
        </div>
        <div class="jivo-provider-tabs">
          <button class="jivo-ptab" data-prov="gemini" type="button">Google Gemini</button>
          <button class="jivo-ptab" data-prov="openrouter" type="button">OpenRouter Free</button>
        </div>

        <div class="jivo-settings-title" style="margin-top:2px;">
          <span>МОДЕЛЬ</span>
        </div>
        <div id="jivo-model-pills" class="jivo-model-pills"></div>
      </div>

      <div id="jivo-messages" class="jivo-messages"></div>

      <div id="jivo-voice-banner" class="jivo-voice-banner hidden">
        <span style="display:flex; align-items:center; gap:7px; min-width:0;">
          <span class="jivo-voice-dot"></span>
          <span id="jivo-voice-bars" class="jivo-voice-bars">
            <i></i><i></i><i></i><i></i><i></i>
          </span>
          <span id="jivo-voice-status" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">Слушаю... говорите</span>
        </span>
        <button id="jivo-voice-stop" class="jivo-small-btn" type="button">Стоп</button>
      </div>

      <div class="jivo-quick-replies">
        <button class="jivo-qchip" data-q="На чём создан сайт DRIVY и какой тут стек?" type="button">Стек DRIVY</button>
        <button class="jivo-qchip" data-q="Макс, что ты умеешь делать на этом сайте?" type="button">Что ты умеешь?</button>
        <button class="jivo-qchip" data-q="Включи золотой закат и вид сбоку на G63!" type="button">Закат + Сбоку</button>
      </div>

      <form id="jivo-composer" class="jivo-composer">
        <button id="jivo-mic-btn" class="jivo-mic-btn" type="button" title="Голосовой ввод (печатает пока говорите)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>
        </button>
        <input id="jivo-text-input" class="jivo-text-input" type="text" placeholder="Спросите Макса о DRIVY..." autocomplete="off" />
        <button id="jivo-send-btn" class="jivo-send-btn" type="submit" title="Отправить">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </form>
    </div>
  `;
  document.body.appendChild(root);

  const launcherWrap = root.querySelector('#jivo-launcher-wrap');
  const launcherBtn = root.querySelector('#jivo-launcher');
  const chatWindow = root.querySelector('#jivo-window');

  const closeBtn = root.querySelector('#jivo-close-btn');
  const settingsBtn = root.querySelector('#jivo-settings-btn');
  const settingsPanel = root.querySelector('#jivo-settings');
  const modelChip = root.querySelector('#jivo-model-chip');
  const refreshModelsBtn = root.querySelector('#jivo-refresh-models');

  const provTabs = root.querySelectorAll('.jivo-ptab');
  const modelPillsEl = root.querySelector('#jivo-model-pills');

  const messagesEl = root.querySelector('#jivo-messages');
  const composerForm = root.querySelector('#jivo-composer');
  const textInput = root.querySelector('#jivo-text-input');
  const sendBtn = root.querySelector('#jivo-send-btn');
  const micBtn = root.querySelector('#jivo-mic-btn');
  const voiceBanner = root.querySelector('#jivo-voice-banner');
  const voiceStatus = root.querySelector('#jivo-voice-status');
  const voiceStopBtn = root.querySelector('#jivo-voice-stop');
  const voiceBarEls = Array.from(root.querySelectorAll('#jivo-voice-bars i'));

  function getActiveModel() {
    return config.provider === 'openrouter'
      ? config.openrouterModel
      : config.geminiModel;
  }

  function renderModelPills() {
    const list =
      config.provider === 'openrouter'
        ? modelsCatalog.openrouter
        : modelsCatalog.gemini;
    const activeId = getActiveModel();

    modelPillsEl.innerHTML = '';
    for (const m of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'jivo-mpill' + (m.id === activeId ? ' active' : '');
      btn.textContent = shortModelLabel(m);
      btn.title = m.id;
      btn.addEventListener('click', () => {
        if (config.provider === 'openrouter') {
          config.openrouterModel = m.id;
        } else {
          config.geminiModel = m.id;
        }
        saveConfig(config);
        syncSettingsUI();
      });
      modelPillsEl.appendChild(btn);
    }
  }

  function syncSettingsUI() {
    provTabs.forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.prov === config.provider);
    });
    const activeModel = getActiveModel();
    modelChip.textContent = activeModel.split('/').pop().replace(':free', '');
    renderModelPills();
  }

  async function fetchBackendModels() {
    try {
      const mResp = await fetch('/api/models');
      if (mResp.ok) {
        const m = await mResp.json();
        if (Array.isArray(m.gemini) && m.gemini.length) {
          modelsCatalog.gemini = m.gemini.filter((x) => x.free !== false);
        }
        if (Array.isArray(m.openrouter) && m.openrouter.length) {
          modelsCatalog.openrouter = m.openrouter.filter((x) => x.free !== false);
        }
      }
    } catch {
      // ignore boot errors
    }
    syncSettingsUI();
  }

  function renderMessages(showTyping = false) {
    messagesEl.innerHTML = '';
    for (const msg of messages) {
      const div = document.createElement('div');
      div.className = `jivo-msg ${msg.role}`;
      div.innerHTML = formatRichText(msg.content);

      if (msg.actionSummary) {
        const pill = document.createElement('div');
        pill.className = 'jivo-action-pill';
        pill.textContent = `✦ ${msg.actionSummary}`;
        div.appendChild(document.createElement('br'));
        div.appendChild(pill);
      }
      messagesEl.appendChild(div);
    }

    if (showTyping) {
      const typing = document.createElement('div');
      typing.className = 'jivo-msg assistant';
      typing.innerHTML =
        '<div class="jivo-typing"><span></span><span></span><span></span></div>';
      messagesEl.appendChild(typing);
    }

    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  async function sendMessage(rawText) {
    const text = (rawText || '').trim();
    if (!text || isSending) return;

    isSending = true;
    sendBtn.disabled = true;
    textInput.value = '';

    messages.push({ role: 'user', content: text });
    renderMessages(true);

    try {
      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: messages
            .filter((m) => m.role === 'user' || m.role === 'assistant')
            .map((m) => ({ role: m.role, content: m.content })),
          provider: config.provider,
          model: getActiveModel(),
          sceneState: getSceneState ? getSceneState() : {},
        }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        messages.push({
          role: 'error',
          content: data.error || `Ошибка сервера (${resp.status})`,
        });
      } else {
        let actionSummary = '';
        if (data.actions && onSceneAction) {
          onSceneAction(data.actions);
          actionSummary = describeActions(data.actions);
        }
        messages.push({
          role: 'assistant',
          content: data.reply,
          actionSummary,
        });
      }
    } catch (err) {
      messages.push({
        role: 'error',
        content: `Ошибка связи с сервером: ${err.message}`,
      });
    } finally {
      isSending = false;
      sendBtn.disabled = false;
      renderMessages(false);
    }
  }

  // =========================================================
  // LIVE REAL-TIME DICTATION ENGINE (BOTH Native Web Speech AND Live-Chunked Gemini!)
  // Even in Chromium/Electron/Arc where webkitSpeechRecognition fires 'network',
  // MediaRecorder streams progressive WebM chunks to /api/transcribe every 1.6s
  // so words TYPE LIVE into the input box as you speak!
  // =========================================================
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  let recognition = null;
  let silenceTimer = null;
  let baseInputPrefix = '';
  let liveFinalText = '';

  let recorder = null;
  let recStream = null;
  let recChunks = [];
  let recMime = 'audio/webm';
  let liveChunkTimer = null;
  let liveTranscribeInFlight = false;
  let audioCtx = null;
  let meterRaf = null;
  let heardVoice = false;
  let lastVoiceTs = 0;

  function cleanupAudio() {
    clearTimeout(silenceTimer);
    silenceTimer = null;
    if (liveChunkTimer) {
      clearInterval(liveChunkTimer);
      liveChunkTimer = null;
    }
    if (meterRaf) {
      cancelAnimationFrame(meterRaf);
      meterRaf = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    if (recStream) {
      recStream.getTracks().forEach((t) => t.stop());
      recStream = null;
    }
    voiceBarEls.forEach((b) => (b.style.height = '4px'));
  }

  function resetVoiceUI() {
    isListening = false;
    cleanupAudio();
    micBtn.classList.remove('recording');
    voiceBanner.classList.add('hidden');
    textInput.placeholder = 'Спросите Макса о DRIVY...';
  }

  function stopVoiceInput() {
    if (recognition) {
      const r = recognition;
      recognition = null;
      try {
        r.stop();
      } catch {
        // ignore
      }
      resetVoiceUI();
      return;
    }
    if (recorder && recorder.state === 'recording') {
      try {
        recorder.requestData();
      } catch {
        // ignore
      }
      recorder.stop();
      return;
    }
    resetVoiceUI();
  }

  async function transcribeChunksToInput(chunksSnapshot, isFinal = false) {
    if (!chunksSnapshot.length) return;
    if (!isFinal && liveTranscribeInFlight) return;
    const blob = new Blob(chunksSnapshot, { type: recMime });
    if (blob.size < 400) return;

    liveTranscribeInFlight = true;
    try {
      const audioBase64 = await blobToBase64(blob);
      const resp = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64, mimeType: recMime }),
      });
      if (!resp.ok) {
        if (isFinal) {
          const errData = await resp.json().catch(() => ({}));
          messages.push({
            role: 'error',
            content: errData.error || 'Ошибка серверного распознавания речи.',
          });
          renderMessages(false);
        }
        return;
      }
      const data = await resp.json();
      const txt = (data.text || '').trim();
      if (txt) {
        textInput.value = [baseInputPrefix, txt].filter(Boolean).join(' ');
        textInput.scrollLeft = textInput.scrollWidth;
      }
    } catch {
      // ignore transient chunk error
    } finally {
      liveTranscribeInFlight = false;
    }
  }

  async function startLiveGeminiDictation() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      resetVoiceUI();
      messages.push({
        role: 'error',
        content:
          'Микрофон недоступен в этом окне. Откройте http://localhost:5173 в Chrome или Safari и разрешите микрофон.',
      });
      renderMessages(false);
      return;
    }

    try {
      recStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (err) {
      resetVoiceUI();
      const msg =
        err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError'
          ? 'Нет доступа к микрофону. Разрешите микрофон в настройках браузера/macOS (или откройте http://localhost:5173 в Chrome/Safari).'
          : `Не удалось включить микрофон (${err.name}): ${err.message}`;
      messages.push({ role: 'error', content: msg });
      renderMessages(false);
      return;
    }

    recMime = pickSupportedAudioMime() || 'audio/webm';
    recChunks = [];
    heardVoice = false;
    lastVoiceTs = performance.now();
    baseInputPrefix = textInput.value.trim();

    try {
      recorder = recMime
        ? new MediaRecorder(recStream, { mimeType: recMime })
        : new MediaRecorder(recStream);
      recMime = recorder.mimeType || recMime;
    } catch {
      recorder = new MediaRecorder(recStream);
      recMime = recorder.mimeType || 'audio/webm';
    }

    // Live audio level meter + silence auto-stop
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      const src = audioCtx.createMediaStreamSource(recStream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);

      const tick = () => {
        if (!isListening) return;
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / buf.length);
        const now = performance.now();

        voiceBarEls.forEach((bar, idx) => {
          const w = Math.sin(now * 0.015 + idx * 1.1) * 0.25 + 0.75;
          bar.style.height = `${Math.max(4, Math.min(14, Math.round(rms * 140 * w + 4)))}px`;
        });

        if (rms > 0.025) {
          heardVoice = true;
          lastVoiceTs = now;
        } else if (heardVoice && now - lastVoiceTs > 2300) {
          stopVoiceInput();
          return;
        }
        meterRaf = requestAnimationFrame(tick);
      };
      meterRaf = requestAnimationFrame(tick);
    } catch {
      // visualizer optional
    }

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) recChunks.push(e.data);
    };

    recorder.onstop = async () => {
      const finalSnapshot = recChunks.slice();
      recorder = null;
      cleanupAudio();
      voiceStatus.textContent = 'Завершаю текст...';
      await transcribeChunksToInput(finalSnapshot, true);
      resetVoiceUI();
      textInput.focus();
    };

    isListening = true;
    micBtn.classList.add('recording');
    voiceBanner.classList.remove('hidden');
    voiceStatus.textContent = 'Говорите — печатаю...';
    textInput.placeholder = 'Слушаю... говорите';
    textInput.focus();

    recorder.start(400);

    // Stream progressive transcription every 1.6s so text TYPES LIVE as you speak!
    liveChunkTimer = setInterval(() => {
      if (isListening && recChunks.length > 0) {
        transcribeChunksToInput(recChunks.slice(), false);
      }
    }, 1600);
  }

  function startLiveDictation() {
    if (isListening) {
      stopVoiceInput();
      return;
    }

    if (!SpeechRecognition) {
      startLiveGeminiDictation();
      return;
    }

    recognition = new SpeechRecognition();
    recognition.lang = 'ru-RU';
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.maxAlternatives = 1;

    baseInputPrefix = textInput.value.trim();
    liveFinalText = '';

    recognition.onstart = () => {
      isListening = true;
      micBtn.classList.add('recording');
      voiceBanner.classList.remove('hidden');
      voiceStatus.textContent = 'Говорите — печатаю...';
      textInput.placeholder = 'Слушаю... говорите';
      textInput.focus();
    };

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          liveFinalText += (liveFinalText ? ' ' : '') + chunk.trim();
        } else {
          interim += chunk;
        }
      }

      const combined = [baseInputPrefix, liveFinalText, interim.trim()]
        .filter(Boolean)
        .join(' ');
      textInput.value = combined;
      textInput.scrollLeft = textInput.scrollWidth;

      clearTimeout(silenceTimer);
      if (liveFinalText || interim.trim()) {
        silenceTimer = setTimeout(() => stopVoiceInput(), 2200);
      }
    };

    recognition.onerror = (event) => {
      const err = event.error;
      recognition = null;
      if (err === 'network' || err === 'service-not-allowed' || err === 'audio-capture') {
        // Seamlessly switch to live-chunked Gemini dictation!
        isListening = false;
        startLiveGeminiDictation();
        return;
      }
      resetVoiceUI();
      if (err === 'not-allowed') {
        messages.push({
          role: 'error',
          content:
            'Доступ к микрофону запрещён. Разрешите микрофон в адресной строке браузера.',
        });
        renderMessages(false);
      }
    };

    recognition.onend = () => {
      if (recognition) {
        recognition = null;
        resetVoiceUI();
      }
    };

    try {
      recognition.start();
    } catch {
      recognition = null;
      startLiveGeminiDictation();
    }
  }

  // =========================================================
  // EVENTS
  // =========================================================
  function openChat() {
    document.body.classList.add('chat-open');
    launcherWrap.classList.add('hidden');
    chatWindow.classList.remove('hidden');
    renderMessages(false);
    setTimeout(() => textInput.focus(), 60);
  }

  function closeChat() {
    if (isListening) stopVoiceInput();
    document.body.classList.remove('chat-open');
    chatWindow.classList.add('hidden');
    launcherWrap.classList.remove('hidden');
  }

  launcherBtn.addEventListener('click', openChat);
  closeBtn.addEventListener('click', closeChat);

  settingsBtn.addEventListener('click', () => {
    settingsOpen = !settingsOpen;
    settingsPanel.classList.toggle('hidden', !settingsOpen);
    settingsBtn.classList.toggle('active', settingsOpen);
  });

  provTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      config.provider = tab.dataset.prov;
      saveConfig(config);
      syncSettingsUI();
    });
  });

  refreshModelsBtn.addEventListener('click', async () => {
    refreshModelsBtn.textContent = '...';
    await fetchBackendModels();
    refreshModelsBtn.textContent = 'Обновить';
  });

  composerForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (isListening) stopVoiceInput();
    sendMessage(textInput.value);
  });

  micBtn.addEventListener('click', startLiveDictation);
  voiceStopBtn.addEventListener('click', stopVoiceInput);

  root.querySelectorAll('.jivo-qchip').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (chip.dataset.q) sendMessage(chip.dataset.q);
    });
  });

  syncSettingsUI();
  renderMessages(false);
  fetchBackendModels();

  return { openChat, closeChat };
}
