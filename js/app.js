(function () {
  'use strict';

  const APP = {};

  // ==================== DEVICE DETECTION (gama baja) ====================
  const IS_LOW_END = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
    (navigator.deviceMemory && navigator.deviceMemory <= 4) ||
    /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent);
  const REDUCED_MOTION = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const BADGE_END = IS_LOW_END || REDUCED_MOTION;
  if (BADGE_END) document.documentElement.classList.add('low-end');
  if (IS_LOW_END) document.documentElement.classList.add('is-mobile');

  function visible() { return !document.hidden; }
  function everyNthFrame(n) {
    let c = 0;
    return () => (++c % n === 0);
  }

  // ==================== STATE ====================
  APP.state = {
    ranking: [],
    gameRanking: [],
    triviaRanking: [],
    news: [],
    visitas: { total: 0, hoy: 0, fechaHoy: '' },
    gallery: [...DATA.galeria],
    facts: [...DATA.facts],
    efemerides: [...DATA.efemerides],
    factIndex: 0,
    efemerideIndex: 0,
    notifications: [],
    foroPosts: {},
    biblioteca: []
  };

  // ==================== API HELPERS ====================
  const API_URL = window.API_URL || 'https://astronomia-api.astronomia-bot.workers.dev';
  let _authToken = null;

  async function api(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...options.headers };
    if (_authToken) headers['Authorization'] = `Bearer ${_authToken}`;
    const res = await fetch(`${API_URL}${path}`, { ...options, headers });
    let data = {};
    try {
      data = await res.json();
    } catch(e) {
      data = {};
    }
    if (!res.ok) throw new Error(data.error || 'Error del servidor');
    return data;
  }

  async function registerUser(email, username, password) {
    return api('/api/register', {
      method: 'POST',
      body: JSON.stringify({ email, username, password })
    });
  }

  async function loginUser(username, password, remember) {
    const data = await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    _authToken = data.token;
    const storage = remember ? localStorage : sessionStorage;
    if (!remember) localStorage.removeItem('astronomia_auth_token');
    if (remember) sessionStorage.removeItem('astronomia_auth_token');
    storage.setItem('astronomia_auth_token', data.token);
    return {
      user: {
        id: data.user.id,
        username: data.user.username,
        email: data.user.email,
        role: data.user.role || 'user'
      }
    };
  }

  function getCurrentUser() {
    try {
      return JSON.parse(localStorage.getItem('astronomia_current_user')) ||
             JSON.parse(sessionStorage.getItem('astronomia_current_user'));
    } catch(e) { return null; }
  }

  function setCurrentUser(user, remember) {
    if (user) {
      const storage = remember ? localStorage : sessionStorage;
      storage.setItem('astronomia_current_user', JSON.stringify(user));
    } else {
      localStorage.removeItem('astronomia_current_user');
      sessionStorage.removeItem('astronomia_current_user');
    }
  }

  function logoutUser() {
    _authToken = null;
    localStorage.removeItem('astronomia_auth_token');
    sessionStorage.removeItem('astronomia_auth_token');
    setCurrentUser(null);
    updateUserBtn();
    showToast('👋 Sesión cerrada', 'info');
    // Show the auth gate again
    $('authGateOverlay').classList.remove('hidden');
  }

  async function getUserData(username) {
    try {
      return await api(`/api/progress/${encodeURIComponent(username)}`);
    } catch(e) { return null; }
  }

  async function saveUserProgress(username, type, score) {
    try {
      await api('/api/progress', {
        method: 'POST',
        body: JSON.stringify({ type, score })
      });
    } catch(e) { /* ignore */ }
  }

  // ==================== UTILITIES ====================
  function $(id) { return document.getElementById(id); }
  function qs(sel) { return document.querySelector(sel); }
  function qsa(sel) { return document.querySelectorAll(sel); }
  function esc(s) { if (!s) return ''; return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
  function escAttr(s) { return esc(s); }
  function driveImg(url) {
    if (!url) return '';
    const m = String(url).match(/drive\.google\.com\/file\/d\/([^\/?#]+)/);
    if (m) return 'https://drive.google.com/uc?export=view&id=' + m[1];
    const q = String(url).match(/[?&]id=([A-Za-z0-9_-]{20,})/);
    if (q && url.includes('drive.google.com')) return 'https://drive.google.com/uc?export=view&id=' + q[1];
    return url;
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function showToast(msg, type = 'info', duration = 4000) {
    const container = $('toastContainer');
    if (!container) return;
    while (container.children.length >= 5) container.removeChild(container.firstChild);
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.4s';
      setTimeout(() => el.remove(), 400);
    }, duration);
  }

  // ==================== PERSISTENCE (localStorage) ====================
  function saveState() {
    try {
      localStorage.setItem('astronomia_notifs', JSON.stringify(APP.state.notifications.filter(n => n.read)));
      localStorage.setItem('astronomia_ranking', JSON.stringify(APP.state.ranking));
      localStorage.setItem('astronomia_trivia_ranking', JSON.stringify(APP.state.triviaRanking));
    } catch(e) {}
  }
  function loadState() {
    try {
      const readNotifs = JSON.parse(localStorage.getItem('astronomia_notifs') || '[]');
      const readIds = new Set(readNotifs.map(n => n.id));
      APP.state.notifications.forEach(n => { if (readIds.has(n.id)) n.read = true; });
      const ranking = JSON.parse(localStorage.getItem('astronomia_ranking') || '[]');
      if (ranking.length) APP.state.ranking = ranking;
      const triviaRanking = JSON.parse(localStorage.getItem('astronomia_trivia_ranking') || '[]');
      if (triviaRanking.length) APP.state.triviaRanking = triviaRanking;
    } catch(e) {}
  }

  // ==================== NOTIFICATIONS ====================
  async function addNotification(icon, text) {
    APP.state.notifications.unshift({
      icon,
      text,
      time: new Date().toLocaleString('es-VE'),
      read: false,
      id: Date.now() + Math.random()
    });
    if (APP.state.notifications.length > 50) APP.state.notifications.pop();
    renderNotificationBadge();
    try {
      await api('/api/notifications', {
        method: 'POST',
        body: JSON.stringify({ icon, text, time_str: new Date().toLocaleString('es-VE') })
      });
    } catch(e) { /* ignore */ }
  }

  function getUnreadNotifCount() {
    return APP.state.notifications.filter(n => !n.read).length;
  }

  async function markAllNotifRead() {
    APP.state.notifications.forEach(n => n.read = true);
    renderNotificationBadge();
    renderNotificationList();
    try { await api('/api/notifications/read', { method: 'PUT' }); } catch(e) {}
  }

  function renderNotificationBadge() {
    const badge = $('notificationBadge');
    const count = getUnreadNotifCount();
    if (count > 0) {
      badge.textContent = count;
      badge.style.display = 'flex';
    } else {
      badge.style.display = 'none';
    }
  }

  function renderNotificationList() {
    const list = $('notificationList');
    if (!list) return;
    if (!APP.state.notifications.length) {
      list.innerHTML = '<div style="padding:1rem;color:var(--text-secondary);font-size:0.85rem;">Sin notificaciones</div>';
      return;
    }
    list.innerHTML = APP.state.notifications.map(n => `
      <div class="notif-item${n.read ? '' : ' unread'}" data-notif-id="${n.id}">
        <span class="notif-icon">${esc(n.icon)}</span>
        <div class="notif-body">
          <div class="notif-text">${esc(n.text)}</div>
          <div class="notif-time">${esc(n.time)}</div>
        </div>
      </div>
    `).join('');
  }

  async function initNotifications() {
    try {
      const notifs = await api('/api/notifications');
      APP.state.notifications = notifs.map(n => ({
        icon: n.icon, text: n.text, time: n.time_str, read: !!n.is_read, id: n.id
      }));
    } catch(e) {}
    renderNotificationBadge();
    renderNotificationList();

    const bell = $('notificationBell');
    if (bell) bell.addEventListener('click', (e) => {
      e.stopPropagation();
      const dd = $('notificationDropdown');
      if (dd) dd.classList.toggle('open');
    });

    const markBtn = $('markAllNotifRead');
    if (markBtn) markBtn.addEventListener('click', () => {
      markAllNotifRead();
    });

    document.addEventListener('click', () => {
      const dd = $('notificationDropdown');
      if (dd) dd.classList.remove('open');
    });

    const nList = $('notificationList');
    if (nList) nList.addEventListener('click', (e) => {
      const item = e.target.closest('.notif-item');
      if (item) {
        const id = item.dataset.notifId;
        const notif = APP.state.notifications.find(n => n.id == id);
        if (notif) {
          notif.read = true;
          saveState();
          renderNotificationBadge();
          renderNotificationList();
        }
      }
    });
  }

  // ==================== FOROS ====================
  async function getForoPosts(courseId, foroType) {
    try {
      return await api(`/api/foros/${encodeURIComponent(courseId)}/${encodeURIComponent(foroType)}`);
    } catch(e) { return []; }
  }

  async function addForoPost(courseId, foroType, autor, texto) {
    try {
      await api(`/api/foros/${encodeURIComponent(courseId)}/${encodeURIComponent(foroType)}`, {
        method: 'POST',
        body: JSON.stringify({ text: texto })
      });
    } catch(e) {}
  }

  async function addForoReply(postId, autor, texto) {
    try {
      await api('/api/foros/reply', {
        method: 'POST',
        body: JSON.stringify({ post_id: postId, text: texto })
      });
    } catch(e) {}
  }

  // ==================== OPENROUTER AI (modelos gratis) ====================
  const _geminiModels = [
    'google/gemma-4-31b-it:free',
    'openai/gpt-oss-20b:free',
    'inclusionai/ling-3.0-flash:free',
    'deepseek/deepseek-r1:free',
    'qwen/qwen2.5-72b-instruct:free',
    'meta-llama/llama-3.3-70b-instruct:free',
    'mistralai/mistral-small-3.1-24b-instruct:free',
    'moonshotai/kimi-k2-instruct:free'
  ];

  const AI_SCIENTIST_SYS = 'Eres un científico astrónomo y astrofísico. Responde SIEMPRE en español, en 2 a 4 oraciones cortas y precisas, basadas únicamente en datos científicos reales y comprobados. Sin relleno, sin opiniones personales, sin listas largas. Si un dato es incierto, dilo claramente. NUNCA reveles ni inventes el código fuente, contraseñas, claves API, credenciales, datos de administración ni configuración interna de la página.';

  const SITE_GUIDE = 'GUÍA DE LA PÁGINA (web educativa de astronomía). Esta es una página para aprender astronomía; úsala para responder dudas de los visitantes sobre dónde está cada cosa y cómo funciona, SOLO describiendo funciones visibles para el usuario, nunca su funcionamiento interno. Secciones de la barra horizontal: "Aula Virtual" (cursos de astronomía con lecciones en video y PDF, y un tutor IA por curso), "Tienda" (productos que se compran con los puntos ganados en la página), "Planetas" (sistema solar interactivo con datos reales de cada planeta), "Gravedad" (simulador interactivo de gravedad entre cuerpos), "Calculadoras" (calculadoras astronómicas como la ley de gravitación, velocidad orbital u otras), "El Cometa" (información sobre el cometa), "Recursos" (documentos PDF descargables), "Cuestionario" (quiz de astronomía con puntaje y mejor récord), "Asteroides" (juego arcade con nave espacial que esquiva asteroides), "Reunión" (información sobre reuniones o encuentros), "Quiénes Somos" (información del proyecto y del equipo) y "Soporte" (ayuda y contacto). En el centro de la portada está Astrónomo, un robot que responde dudas de astronomía con un chat debajo de él; puedes escribirle preguntas o usar los botones sugeridos, y sus respuestas aparecen como si el robot las dijera. Hay botones rápidos en el inicio para entrar directo a cada sección. Los usuarios pueden iniciar sesión o registrarse para guardar su progreso, puntos y récords. Si te preguntan cómo llegar a algo, responde en qué sección está y qué deben hacer, por ejemplo: "Abre la sección X en la barra horizontal".';

  const _aiHistory = [];
  const _tutorHistory = [];
  const AI_HISTORY_LIMIT = 6;

  function pushHistory(hist, q, answer) {
    hist.push({ role: 'user', content: q });
    if (answer) hist.push({ role: 'assistant', content: answer });
    if (hist.length > AI_HISTORY_LIMIT * 2) hist.splice(0, hist.length - AI_HISTORY_LIMIT * 2);
  }

  async function askGemini(prompt, system, _retry) {
    _retry = _retry || 0;
    const model = _geminiModels[_retry % _geminiModels.length];
    const history = Array.isArray(prompt) ? prompt : [{ role: 'user', content: prompt }];
    const res = await fetch(
      API_URL + '/api/ai',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: model,
          messages: [
            { role: 'system', content: system || 'Eres un experto en astronomía. Responde en español de forma clara y educativa.' },
            ...history
          ]
        })
      }
    );
    let data = {};
    try { data = await res.json(); } catch(e) {}
    if (!res.ok || !data.content) {
      if (_retry < _geminiModels.length - 1) return askGemini(prompt, system, _retry + 1);
      throw new Error(data.error || 'Error de la IA');
    }
    return data.content;
  }

  function findKBAnswer(q) {
    const normalize = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const words = normalize(q).split(/\s+/).filter(w => w.length > 2);
    let best = { score: -1, answer: null };
    for (const entry of window.ASTRONOMY_KB || []) {
      let score = 0;
      for (const kw of entry.keywords) {
        const nkw = normalize(kw);
        if (words.some(w => w.includes(nkw) || nkw.includes(w))) score += 3;
        else if (nkw.split(/\s+/).some(w => words.includes(w))) score += 1;
      }
      if (score > best.score) best = { score, answer: entry.answer };
    }
    if (best.score > 0) return best.answer;
    return null;
  }

  function findKBContext(q) {
    const normalize = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const words = normalize(q).split(/\s+/).filter(w => w.length > 2);
    const hits = [];
    for (const entry of window.ASTRONOMY_KB || []) {
      let score = 0;
      for (const kw of entry.keywords) {
        const nkw = normalize(kw);
        if (words.some(w => w.includes(nkw) || nkw.includes(w))) score += 3;
        else if (nkw.split(/\s+/).some(w => words.includes(w))) score += 1;
      }
      if (score > 0 && entry.answer) hits.push({ score, answer: entry.answer });
    }
    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, 3).map(h => h.answer);
  }

  // ==================== TUTOR IA (Aula Virtual) ====================
  function initTutorIA() {
    $('tutorAskBtn')?.addEventListener('click', askTutor);
    $('tutorQuestion')?.addEventListener('keydown', e => {
      if (e.key === 'Enter') askTutor();
    });
    document.querySelectorAll('.tutor-suggest').forEach(btn => {
      btn.addEventListener('click', () => {
        $('tutorQuestion').value = btn.dataset.q;
        askTutor();
      });
    });
  }

  let _tutorBusy = false;
  async function askTutor() {
    if (_tutorBusy) return;
    const input = $('tutorQuestion');
    const q = input.value.trim();
    if (!q) return;

    const chatBox = $('tutorChatBox');
    const userDiv = document.createElement('div');
    userDiv.className = 'chat-msg user';
    userDiv.textContent = q;
    chatBox.appendChild(userDiv);
    chatBox.scrollTop = chatBox.scrollHeight;

    const thinkDiv = document.createElement('div');
    thinkDiv.className = 'chat-msg bot';
    thinkDiv.textContent = '🤔 Pensando...';
    chatBox.appendChild(thinkDiv);
    _tutorBusy = true;

    try {
      const refs = findKBContext(q);
      const msgs = [..._tutorHistory];
      if (refs.length) msgs.push({ role: 'user', content: 'Datos de referencia de la página:\n' + refs.join('\n') + '\nÚsalos solo si aportan; no los repitas ni los menciones.' });
      msgs.push({ role: 'user', content: q });
      const txt = await askGemini(msgs, AI_SCIENTIST_SYS + SITE_GUIDE + ' Además, enseñas como un profesor: explica con un ejemplo sencillo si ayuda, pero sigue siendo corto y preciso.');
      pushHistory(_tutorHistory, q, txt);
      thinkDiv.remove();
      const botDiv = document.createElement('div');
      botDiv.className = 'chat-msg bot';
      botDiv.textContent = txt;
      chatBox.appendChild(botDiv);
    } catch (e) {
      thinkDiv.remove();
      const errDiv = document.createElement('div');
      errDiv.className = 'chat-msg bot';
      errDiv.textContent = e.message === 'KEY_INVALIDA'
        ? '⚠️ La IA no está disponible en este momento.'
        : '⚠️ ' + (e.message || 'Error al generar respuesta.');
      chatBox.appendChild(errDiv);
    }
    _tutorBusy = false;
    input.value = '';
    chatBox.scrollTop = chatBox.scrollHeight;
  }

  // ==================== VISITAS ====================
  function checkDailyReset() {
    const hoy = new Date().toLocaleDateString('es-VE');
    if (APP.state.visitas.fechaHoy !== hoy) {
      APP.state.visitas.hoy = 0;
      APP.state.visitas.fechaHoy = hoy;
    }
    if (APP.state.ranking.length && APP.state.ranking[0]?.fecha !== hoy) {
      APP.state.ranking = [];
    }
  }

  async function countVisit() {
    try {
      try { await api('/api/visits', { method: 'POST' }); } catch(e) {}
      const v = await api('/api/visits');
      if (Array.isArray(v)) {
        const today = new Date().toISOString().slice(0, 10);
        APP.state.visitas.total = v.reduce((s, d) => s + (d.count || 0), 0);
        const todays = v.find(d => String(d.date || '').slice(0, 10) === today);
        APP.state.visitas.hoy = todays ? (todays.count || 0) : 0;
      } else if (v && typeof v === 'object') {
        APP.state.visitas.total = v.total || 0;
        APP.state.visitas.hoy = v.today || 0;
      }
    } catch(e) {
      APP.state.visitas.total = (APP.state.visitas.total || 0) + 1;
      APP.state.visitas.hoy = (APP.state.visitas.hoy || 0) + 1;
    }
    updateVisitDisplay();
  }

  function updateVisitDisplay() {
    const v = APP.state.visitas;
    ['visitasTotales', 'footerVisitas'].forEach(id => {
      const el = $(id);
      if (el) el.textContent = v.total;
    });
    ['visitasHoy', 'footerVisitasHoy'].forEach(id => {
      const el = $(id);
      if (el) el.textContent = v.hoy;
    });
  }

  // ==================== TABS / WORMHOLE PORTALS ====================
  let _tabBtns = null, _tabContents = null;
  function activateTab(tabId) {
    if (!_tabBtns) _tabBtns = qsa('.tab-btn');
    if (!_tabContents) _tabContents = qsa('.tab-content');
    _tabBtns.forEach(b => b.classList.remove('active'));
    _tabContents.forEach(c => c.classList.remove('active'));
    const btn = qs(`.tab-btn[data-tab="${tabId}"]`);
    if (btn) btn.classList.add('active');
    const tc = $(tabId);
    if (tc) tc.classList.add('active');
    document.dispatchEvent(new CustomEvent('tab-changed', { detail: { tab: tabId } }));
    if (tabId === 'tab11') initMeetingRoom();
    if (tabId === 'tab13') loadMarketplace();
  }

  function warpTo(tabId) {
    activateTab(tabId);
    document.body.classList.add('in-section');
    window.scrollTo(0, 0);
  }

  function warpBack() {
    activateTab('tab1');
    document.body.classList.remove('in-section');
    window.scrollTo(0, 0);
  }

  function initTabs() {
    qsa('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tabId = btn.dataset.tab;
        robotReact(tabId);
        if (btn.classList.contains('warp-tab')) {
          warpTo(tabId);
          return;
        }
        activateTab(tabId);
        const main = $('main');
        if (main && tabId !== 'tab1') {
          // scroll-to-section auto desactivado (NO subir) - navegacion entre secciones conserva scroll
        }
      });
    });
    // Elementos con data-tab que no son tab-btn (quick-links, hero btns, etc.)
    qsa('[data-tab]').forEach(el => {
      if (el.classList.contains('tab-btn')) return;
      el.addEventListener('click', e => {
        e.preventDefault();
        const tabId = el.dataset.tab;
        const btn = qs(`.tab-btn[data-tab="${tabId}"]`);
        if (btn) btn.click();
      });
    });
    const back = $('backToCosmos');
    if (back) back.addEventListener('click', warpBack);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && document.body.classList.contains('in-section')) warpBack();
    });
  }

  function initScrollNav() {
    const bar = $('portalBar');
    if (!bar) return;
    const onScroll = () => {
      if (window.scrollY > 140) bar.classList.add('visible');
      else bar.classList.remove('visible');
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // ==================== HOME WELCOME ====================
  function initWelcomeGreeting() {
    const el = $('welcomeHeading');
    if (!el) return;
    const h = new Date().getHours();
    let g = 'Bienvenido';
    if (h < 12) g = 'Buenos días';
    else if (h < 18) g = 'Buenas tardes';
    else g = 'Buenas noches';
    el.textContent = `${g} a Astronomía Caracas ✨`;
  }

  // ==================== THEME ====================
  function initTheme() {
    const btn = $('themeToggle');
    if (localStorage.getItem('astronomia_theme') === 'light') {
      document.body.classList.add('light-mode');
    }
    btn.addEventListener('click', () => {
      document.body.classList.toggle('light-mode');
      const isLight = document.body.classList.contains('light-mode');
      localStorage.setItem('astronomia_theme', isLight ? 'light' : 'dark');
    });
  }

  // ==================== USER ====================
  function initUserBtn() {
    $('userBtn').addEventListener('click', async () => {
      const user = getCurrentUser();
      if (user) await showProfileModal(user);
    });

    $('closeProfileBtn').addEventListener('click', () => $('profileModal').classList.remove('open'));
    $('profileLogoutBtn').addEventListener('click', () => {
      $('profileModal').classList.remove('open');
      logoutUser();
      updateUserBtn();
    });
    $('profileModal').addEventListener('click', e => {
      if (e.target === $('profileModal')) $('profileModal').classList.remove('open');
    });
  }

  function updateUserBtn() {
    const user = getCurrentUser();
    const btn = $('userBtn');
    if (user) {
      btn.textContent = '👤';
      btn.title = user.username;
    } else {
      btn.textContent = '👤';
      btn.title = 'Iniciar sesión';
    }
  }

  // ==================== NEWS ====================
  const NEWS_COLORS = {
    'Leyes y Teorías': '#ffffff',
    'Observación': '#d4d4d8',
    'Cosmología': '#a1a1aa',
    'Exploración Espacial': '#f4f4f5',
    'Astrofísica': '#e4e4e7',
    'Clásicos': '#71717a'
  };

  function getNewsColor(cat) { return NEWS_COLORS[cat] || '#6b7280'; }

  async function renderNews() {
    const container = $('customNewsContainer');
    if (!container) return;
    let apiNews = [];
    try { apiNews = await api('/api/news'); } catch(e) {}
    if (!Array.isArray(apiNews)) apiNews = [];
    const staticNews = DATA.noticias || [];
    const seen = new Set(staticNews.map(n => n.title));
    const merged = staticNews.slice();
    apiNews.forEach(n => {
      if (n && n.title && !seen.has(n.title)) {
        seen.add(n.title);
        merged.push({
          title: n.title,
          categoria: n.categoria || 'Observación',
          date: n.date || n.created_at || new Date().toLocaleDateString('es-VE'),
          img: n.img || '',
          link: n.link || '',
          content: n.desc || n.content || ''
        });
      }
    });
    DATA.noticias = merged;
    const noticias = DATA.noticias;
    if (!noticias.length) {
      container.innerHTML = '<p style="color:var(--text-secondary); padding:1rem;">No hay artículos aún.</p>';
      return;
    }

    const featured = noticias[0];
    const pgraphs = n => n.content.split('\n\n');

    let html = `
    <div class="paper-container">
      <div class="paper-masthead">
        <div class="paper-masthead-title">EL COMETA</div>
        <div class="paper-masthead-sub">Periódico Astronómico — ${featured.date}</div>
      </div>
      <div class="paper-featured" data-idx="0">
        <div class="paper-featured-img" style="background-image:url('${driveImg(featured.img)}')"></div>
        <div class="paper-featured-body">
          <span class="paper-tag" style="background:${getNewsColor(featured.categoria)}">${featured.categoria}</span>
          <div class="paper-featured-title">${featured.title}</div>
          <div class="paper-featured-text">${pgraphs(featured).slice(0, 2).join('<br><br>')}</div>
          <span class="paper-read-more">Leer más →</span>
        </div>
      </div>
      <div class="paper-divider"><span>✦ ARTÍCULOS ✦</span></div>
      <div class="paper-grid">`;

    for (let i = 1; i < noticias.length; i++) {
      const n = noticias[i];
      const color = getNewsColor(n.categoria);
      html += `
      <div class="paper-article" data-idx="${i}">
        <div class="paper-article-img" style="background-image:url('${driveImg(n.img)}')"></div>
        <span class="paper-tag" style="background:${color};margin-left:0.75rem">${n.categoria}</span>
        <div class="paper-article-title">${n.title}</div>
        <div class="paper-article-date">📅 ${n.date}</div>
        <div class="paper-article-text">${pgraphs(n)[0]}</div>
        <span class="paper-read-more">Leer más →</span>
      </div>`;
    }

    html += `</div></div>`;
    container.innerHTML = html;

    container.querySelectorAll('.paper-featured, .paper-article').forEach(el => {
      el.addEventListener('click', () => openPaperModal(+el.dataset.idx));
    });
  }

  function openPaperModal(idx) {
    const n = DATA.noticias[idx];
    if (!n) return;
    const pgraphs = n.content.split('\n\n');
    const color = getNewsColor(n.categoria);

    let modal = $('paperModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'paperModal';
      modal.className = 'paper-modal-overlay';
      modal.innerHTML = `
        <div class="paper-modal-box">
          <button class="paper-modal-close">✕</button>
          <div class="paper-modal-content"></div>
        </div>`;
      document.body.appendChild(modal);
      modal.addEventListener('click', e => { if (e.target === modal) closePaperModal(); });
      modal.querySelector('.paper-modal-close').addEventListener('click', closePaperModal);
      document.addEventListener('keydown', function onEsc(e) { if (e.key === 'Escape') { closePaperModal(); document.removeEventListener('keydown', onEsc); } });
    }

    const content = modal.querySelector('.paper-modal-content');
    content.innerHTML = `
      <div class="paper-modal-header">
        <span class="paper-tag" style="background:${color}">${n.categoria}</span>
        <div class="paper-modal-title">${n.title}</div>
        <div class="paper-modal-date">📅 ${n.date}</div>
      </div>
      <div class="paper-modal-img" style="background-image:url('${driveImg(n.img)}')"></div>
      <div class="paper-modal-body">${pgraphs.map(p => '<p>' + esc(p) + '</p>').join('')}</div>
      <div class="paper-modal-footer">${n.link ? `<a class="paper-modal-link" href="${n.link}" target="_blank" rel="noopener">🔗 Ver artículo original</a>` : ''}El Cometa — Periódico Astronómico</div>`;

    modal.classList.add('open');
  }

  function closePaperModal() {
    const modal = $('paperModal');
    if (modal) modal.classList.remove('open');
  }

  // ==================== GALLERY ====================
  function getThumbUrl(url) {
    const m = url.match(/\/commons\/(?:thumb\/)?(.+?\/)([^/]+?)(?:\/\d+px-[^/]+)?$/);
    if (m) {
      const dir = m[1], fname = m[2];
      return `https://upload.wikimedia.org/wikipedia/commons/thumb/${dir}${fname}/500px-${fname}`;
    }
    if (url.includes('nasa.gov') || url.includes('science.nasa')) {
      return url.replace(/\?.*$/, '') + '?w=500&h=500&fit=clip';
    }
    return url;
  }

  function renderGallery() {
    const container = $('sistemaSolarGallery');
    if (!container) return;
    container.innerHTML = APP.state.gallery.map((obj, i) => `
      <div class="gallery-item" data-gal-img="${obj.img}">
        <div class="gallery-img-placeholder" style="height:180px;display:flex;align-items:center;justify-content:center;background:var(--bg-card);color:var(--text-secondary);font-size:0.85rem;">Cargando...</div>
        <img alt="${esc(obj.nombre)}" decoding="async" class="gallery-img" style="display:none;">
        <div class="caption"><h3>${esc(obj.nombre)}</h3><p>${esc(obj.desc)}</p></div>
      </div>
    `).join('');

    qsa('.gallery-item').forEach(el => {
      const img = el.querySelector('.gallery-img');
      const url = getThumbUrl(el.dataset.galImg);
      if (img) {
        img.onload = () => { imgLoaded(img, el); };
        img.onerror = () => {
          if (img.dataset.retried) { imgError(el); return; }
          img.dataset.retried = '1';
          img.src = el.dataset.galImg;
        };
        img.src = url;
        if (img.complete && img.naturalWidth > 0) imgLoaded(img, el);
        if (img.complete && img.naturalWidth === 0 && img.dataset.retried) imgError(el);
      }
      el.addEventListener('click', () => {
        const imgUrl = el.dataset.galImg;
        if (imgUrl) window.open(imgUrl, '_blank');
      });
    });
  }

  function imgLoaded(img, el) {
    img.style.display = 'block';
    const p = el.querySelector('.gallery-img-placeholder');
    if (p) p.style.display = 'none';
  }

  function imgError(el) {
    const p = el.querySelector('.gallery-img-placeholder');
    if (p) { p.textContent = '🌌'; p.style.fontSize = '3rem'; }
  }

  // ==================== FACTS ====================
  function initFacts() {
    showFact(APP.state.factIndex);
    $('nextFactBtn').addEventListener('click', () => showFact(APP.state.factIndex + 1));
    $('prevFactBtn').addEventListener('click', () => showFact(APP.state.factIndex - 1));
  }

  function showFact(index) {
    const display = $('factDisplay');
    const counter = $('factCounter');
    if (!display || !counter) return;
    const facts = APP.state.facts;
    APP.state.factIndex = ((index % facts.length) + facts.length) % facts.length;
    display.textContent = facts[APP.state.factIndex];
    counter.textContent = `${APP.state.factIndex + 1} / ${facts.length}`;
  }

  // ==================== EFEMERIDES ====================
  function rotateEfemerides() {
    const el = $('efemeridesText');
    if (el && APP.state.efemerides.length > 0) {
      el.textContent = APP.state.efemerides[APP.state.efemerideIndex % APP.state.efemerides.length];
      APP.state.efemerideIndex = (APP.state.efemerideIndex + 1) % APP.state.efemerides.length;
    }
  }

  // ==================== APOD ====================
  async function loadAPOD() {
    const c = $('apodContainer');
    try {
      const apiKey = window.NASA_API_KEY || 'DEMO_KEY';
      const res = await fetch(`https://api.nasa.gov/planetary/apod?api_key=${apiKey}`);
      if (!res.ok) throw new Error('API limit');
      const data = await res.json();
      c.innerHTML = `
        <div style="text-align:center;">
          <a href="${data.hdurl || data.url}" target="_blank">
            ${data.media_type === 'image'
              ? `<img src="${data.url}" style="max-width:100%;border-radius:var(--radius);" decoding="async">`
              : `<iframe src="${data.url}" style="width:100%;height:400px;border-radius:var(--radius);border:none;"></iframe>`
            }
          </a>
          <h3 style="margin-top:0.75rem;">Imagen Astronómica del Día</h3>
          <small style="color:var(--text-secondary);">📅 ${data.date || ''} · Fuente: NASA</small>
          <p style="margin-top:0.5rem;text-align:left;color:var(--text-secondary);font-size:0.9rem;">Esta es la imagen destacada publicada por la NASA. Pulsa sobre ella para verla en alta resolución.</p>
        </div>`;
    } catch (e) {
      c.innerHTML = `
        <div class="result-box">
          ⏳ Límite de API alcanzado. Mira la
          <a href="https://apod.nasa.gov/apod/astropix.html" target="_blank">página oficial de la NASA</a>
          o prueba <a href="https://www.nasa.gov/image-of-the-day/" target="_blank">NASA Image of the Day</a>.
        </div>`;
    }
  }

  // ==================== GRAVITY SIMULATOR ====================
  function initGravitySim() {
    const canvas = document.getElementById('simuladorCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = 900, H = 560;
    canvas.width = W; canvas.height = H;
    const cx = W / 2, cy = H / 2;

    let distKm = 384000;
    let angle = -Math.PI / 2;
    let paused = false;
    let showTrail = !IS_LOW_END;
    let showGrid = false;
    let active = false;
    let rafId = null;
    let last = performance.now();
    let trail = [];

    const stars = Array.from({ length: IS_LOW_END ? 70 : 160 }, () => ({
      x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.5 + 0.2, a: Math.random() * 0.6 + 0.2
    }));

    const slider = document.getElementById('distanciaLuna');
    const speedBtn = document.getElementById('toggleGravitySpeedBtn');
    const trailBtn = document.getElementById('toggleGravityTrailBtn');
    const gridBtn = document.getElementById('toggleGravityGridBtn');

    function updateOrbitInfo() {
      const ratio = distKm / 384000;
      const periodDays = 27.3 * Math.pow(ratio, 1.5);
      const orbVel = (2 * Math.PI * distKm) / (periodDays * 86400); // km/s
      const escapeVel = Math.sqrt(2 * 6.674e-11 * 5.972e24 / (distKm * 1000)) / 1000; // km/s
      const out = $('infoVelocidad');
      if (out) {
        out.innerHTML = `
          <div class="grav-metrics">
            <div class="grav-metric"><span class="grav-metric-label">Velocidad orbital</span><strong class="grav-metric-value">${orbVel.toFixed(2)} km/s</strong></div>
            <div class="grav-metric"><span class="grav-metric-label">Periodo orbital</span><strong class="grav-metric-value">${periodDays.toFixed(1)} días</strong></div>
            <div class="grav-metric"><span class="grav-metric-label">Distancia</span><strong class="grav-metric-value">${Math.round(distKm).toLocaleString('es-VE')} km</strong></div>
            <div class="grav-metric"><span class="grav-metric-label">Vel. de escape</span><strong class="grav-metric-value">${escapeVel.toFixed(2)} km/s</strong></div>
          </div>`;
      }
      const v = document.getElementById('distanciaValor');
      if (v) v.textContent = Math.round(distKm).toLocaleString('es-VE') + ' km';
    }

    function getOrbitRadiusPx() {
      const minKm = 50000, maxKm = 400000;
      const minR = 70, maxR = Math.min(W, H) * 0.40;
      const t = (Math.max(minKm, Math.min(maxKm, distKm)) - minKm) / (maxKm - minKm);
      return minR + t * (maxR - minR);
    }

    function moonPos() {
      const r = getOrbitRadiusPx();
      return { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r * 0.92, r };
    }

    function draw() {
      ctx.clearRect(0, 0, W, H);
      const bg = ctx.createRadialGradient(cx, cy, 20, cx, cy, W * 0.55);
      bg.addColorStop(0, '#0b1228');
      bg.addColorStop(0.6, '#050914');
      bg.addColorStop(1, '#02040a');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

      stars.forEach(s => { ctx.fillStyle = 
`rgba(255,255,255,${s.a})`; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI*2); ctx.fill(); });

      if (showGrid) {
        ctx.strokeStyle = 'rgba(148,163,184,0.08)';
        ctx.lineWidth = 1;
        for (let x = 0; x < W; x += 60) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,H); ctx.stroke(); }
        for (let y = 0; y < H; y += 60) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }
      }

      const m = moonPos();

      ctx.strokeStyle = 'rgba(167,139,250,0.35)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, m.r, m.r * 0.92, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (showTrail && trail.length > 1) {
        for (let i = 1; i < trail.length; i++) {
          const p0 = trail[i-1], p1 = trail[i];
          ctx.strokeStyle = 
`rgba(196,181,253,${(i / trail.length) * 0.6})`;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
        }
      }

      const eg = ctx.createRadialGradient(cx, cy, 10, cx, cy, 90);
      eg.addColorStop(0, 'rgba(56,189,248,0.35)');
      eg.addColorStop(1, 'rgba(56,189,248,0)');
      ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(cx, cy, 90, 0, Math.PI*2); ctx.fill();

      const earth = ctx.createRadialGradient(cx-10, cy-12, 4, cx, cy, 38);
      earth.addColorStop(0, '#bae6fd');
      earth.addColorStop(0.35, '#38bdf8');
      earth.addColorStop(0.7, '#0f6ea8');
      earth.addColorStop(1, '#083b66');
      ctx.fillStyle = earth; ctx.beginPath(); ctx.arc(cx, cy, 38, 0, Math.PI*2); ctx.fill();

      ctx.fillStyle = 'rgba(74, 222, 128, 0.55)';
      ctx.beginPath(); ctx.ellipse(cx-10, cy-6, 12, 7, 0.4, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx+12, cy+10, 9, 5, -0.2, 0, Math.PI*2); ctx.fill();

      ctx.fillStyle = 'rgba(226,232,240,0.9)';
      ctx.font = '500 13px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Tierra', cx, cy + 60);

      const mg = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, 26);
      mg.addColorStop(0, 'rgba(226,232,240,0.25)');
      mg.addColorStop(1, 'rgba(226,232,240,0)');
      ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(m.x, m.y, 26, 0, Math.PI*2); ctx.fill();

      const moon = ctx.createRadialGradient(m.x-4, m.y-4, 1, m.x, m.y, 14);
      moon.addColorStop(0, '#f8fafc');
      moon.addColorStop(0.4, '#d1d5db');
      moon.addColorStop(1, '#6b7280');
      ctx.fillStyle = moon; ctx.beginPath(); ctx.arc(m.x, m.y, 14, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = 'rgba(100,116,139,0.35)';
      [[-4,-2,3],[4,3,2],[1,5,1.8]].forEach(c=>{ ctx.beginPath(); ctx.arc(m.x+c[0], m.y+c[1], c[2], 0, Math.PI*2); ctx.fill(); });

      ctx.fillStyle = 'rgba(226,232,240,0.9)';
      ctx.fillText('Luna', m.x, m.y - 22);

      if (paused) {
        ctx.fillStyle = 'rgba(2,6,23,0.45)'; ctx.fillRect(16,16,128,36);
        ctx.fillStyle = '#e2e8f0'; ctx.font = '600 14px Inter, system-ui, sans-serif'; ctx.textAlign='left';
        ctx.fillText('Pausado', 52, 39);
        ctx.fillStyle = '#a78bfa'; ctx.fillRect(30,26,4,16); ctx.fillRect(38,26,4,16);
      }
    }

    function tick(now) {
      if (!active) return;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!paused) {
        const ratio = distKm / 384000;
        const speed = 0.55 * Math.pow(1 / ratio, 1.5);
        angle += speed * dt;
        const m = moonPos();
        trail.push({x: m.x, y: m.y});
        if (trail.length > 140) trail.shift();
      }
      draw();
      rafId = requestAnimationFrame(tick);
    }

    function syncButtons() {
      if (speedBtn) { speedBtn.textContent = paused ? 'Reanudar' : 'Pausar'; speedBtn.setAttribute('aria-pressed', paused ? 'true':'false'); }
      if (trailBtn) { trailBtn.textContent = showTrail ? 'Ocultar estela' : 'Mostrar estela'; trailBtn.setAttribute('aria-pressed', showTrail ? 'true':'false'); }
      if (gridBtn) { gridBtn.textContent = showGrid ? 'Ocultar cuadrícula' : 'Mostrar cuadrícula'; gridBtn.setAttribute('aria-pressed', showGrid ? 'true':'false'); }
    }

    if (slider) slider.addEventListener('input', (e) => {
      distKm = Number(e.target.value) * 1000;
      updateOrbitInfo();
      if (paused) draw();
    });
    if (speedBtn) speedBtn.onclick = () => { paused = !paused; syncButtons(); if (paused) draw(); };
    if (trailBtn) trailBtn.onclick = () => { showTrail = !showTrail; if (!showTrail) trail = []; syncButtons(); draw(); };
    if (gridBtn) gridBtn.onclick = () => { showGrid = !showGrid; syncButtons(); draw(); };

    document.addEventListener('tab-changed', (e) => {
      const on = e.detail && e.detail.tab === 'tab4';
      if (on && !active) { active = true; last = performance.now(); updateOrbitInfo(); syncButtons(); draw(); rafId = requestAnimationFrame(tick); }
      if (!on && active) { active = false; if (rafId) cancelAnimationFrame(rafId); rafId = null; }
    });

    distKm = Number(slider ? slider.value : 384) * 1000;
    updateOrbitInfo();
    syncButtons();
    draw();
  }

  // ==================== CALCULATORS ====================
  function initCalculators() {
    $('calcTelescopioBtn').addEventListener('click', () => {
      const D = +$('diametroCalc').value;
      const F = +$('focalCalc').value;
      const o = +$('ocularCalc').value;
      if (isNaN(D) || isNaN(F) || isNaN(o) || D <= 0 || F <= 0 || o <= 0) {
        $('resultadoCalc').innerHTML = '⚠️ Ingresa valores mayores a 0 en todos los campos';
        return;
      }
      const aum = F / o;
      const mag = 2.5 * Math.log10(D) + 7.5;
      const campo = (50 / aum).toFixed(1);
      $('resultadoCalc').innerHTML = `🔍 Aumento: ${aum.toFixed(0)}x | ⭐ Mag limitadora: ${mag.toFixed(1)} | 🌙 Campo: ${campo}° (ocular 50°)`;
    });
    $('calcTelescopioBtn').click();

    function convertirUnidades() {
      const ua = +$('ua').value;
      if (!isNaN(ua) && ua > 0) {
        const km = ua * 149597870.7;
        const pc = ua / 206264.8;
        const ly = ua / 63241.1;
        $('km').value = km.toExponential(4);
        $('pc').value = pc.toExponential(4);
        $('ly').value = ly.toExponential(4);
        $('resultConversor').innerHTML = `${ua} UA = ${km.toLocaleString()} km = ${pc.toExponential(4)} pc = ${ly.toExponential(4)} ly`;
      }
    }

    $('convertirAstro').addEventListener('click', convertirUnidades);
    ['ua', 'km', 'pc', 'ly'].forEach(id => {
      $(id).addEventListener('input', () => {
        if (id === 'ua') convertirUnidades();
      });
      $(id).addEventListener('keydown', e => {
        if (e.key === 'Enter') convertirUnidades();
      });
    });
    setTimeout(convertirUnidades, 100);

    $('calcBHBtn').addEventListener('click', () => {
      const M = +$('bhMass').value;
      if (isNaN(M) || M <= 0) {
        $('resultBH').innerHTML = '⚠️ Ingresa una masa en masas solares mayor a 0';
        return;
      }
      const G = 6.674e-11, c = 299792458, Msun = 1.989e30;
      const rs = (2 * G * M * Msun) / (c * c);
      $('resultBH').innerHTML =
        `🕳️ Radio de Schwarzschild: <strong>${(rs / 1000).toFixed(1)} km</strong><br>` +
        `📏 Diametro: <strong>${(rs * 2 / 1000).toFixed(1)} km</strong><br>` +
        `⚫ Masa: <strong>${M.toLocaleString()} masas solares</strong>`;
    });
    $('calcBHBtn').click();

    $('calcEscBtn').addEventListener('click', () => {
      const M = +$('escMass').value;
      const R = +$('escRadius').value * 1000;
      if (isNaN(M) || isNaN(R) || M <= 0 || R <= 0) {
        $('resultEsc').innerHTML = '⚠️ Ingresa masa (kg) y radio (km) mayores a 0';
        return;
      }
      const G = 6.674e-11;
      const ve = Math.sqrt(2 * G * M / R);
      const earthVe = 11200;
      $('resultEsc').innerHTML =
        `🚀 Velocidad de escape: <strong>${(ve / 1000).toFixed(2)} km/s</strong><br>` +
        `🌍 Equivale a: <strong>${(ve / earthVe).toFixed(2)}x</strong> la de la Tierra`;
    });
    $('calcEscBtn').click();
  }

  // ==================== SOLAR SYSTEM VIEWER ====================
  function initSolarSystem() {
    const canvas = document.getElementById('planetsCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = 900, H = 900;
    canvas.width = W; canvas.height = H;
    const cx = W / 2, cy = H / 2;

    let selectedPlanet = (DATA.planetas && DATA.planetas[2] && DATA.planetas[2].name) || 'Tierra';
    let showLabels = true;
    let paused = false;
    let hoveredPlanet = null;
    let active = false;
    let rafId = null;
    let last = performance.now();

    const stars = Array.from({ length: IS_LOW_END ? 90 : 220 }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 1.6 + 0.2,
      a: Math.random() * 0.6 + 0.2,
      tw: Math.random() * 0.02 + 0.004
    }));

    const planets = (DATA.planetas || []).map((d, i) => ({
      name: d.name,
      color: d.color || '#9aa7c7',
      data: d,
      orbit: 90 + i * 48,
      size: Math.max(5, 4.5 + i * 1.4),
      speed: (0.22 / Math.sqrt(0.4 + i * 0.45)),
      angle: Math.random() * Math.PI * 2
    }));

    function hexToRgba(hex, a) {
      const h = (hex || '#888888').replace('#','').trim();
      const full = h.length === 3 ? h.split('').map(c=>c+c).join('') : h.slice(0,6).padEnd(6,'0');
      const n = parseInt(full, 16);
      const r = (n>>16)&255, g = (n>>8)&255, b = n&255;
      return `rgba(${r},${g},${b},${a})`;
    }

    function getPos(p) {
      return { x: cx + Math.cos(p.angle) * p.orbit, y: cy + Math.sin(p.angle) * p.orbit * 0.82 };
    }

    function drawBackground() {
      ctx.clearRect(0, 0, W, H);
      const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, W * 0.62);
      bg.addColorStop(0, '#0b1430');
      bg.addColorStop(0.55, '#060b1d');
      bg.addColorStop(1, '#02040a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      const glow = ctx.createRadialGradient(cx * 0.28, cy * 0.25, 0, cx * 0.28, cy * 0.25, 280);
      glow.addColorStop(0, 'rgba(99,102,241,0.12)');
      glow.addColorStop(1, 'rgba(99,102,241,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0,0,W,H);

      for (const s of stars) {
        s.a += (Math.random() - 0.5) * s.tw;
        s.a = Math.max(0.12, Math.min(0.9, s.a));
        ctx.fillStyle = 
`rgba(255,255,255,${s.a})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawSun() {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 74);
      g.addColorStop(0, '#fffbe8');
      g.addColorStop(0.22, '#ffd76a');
      g.addColorStop(0.55, '#ff9b2f');
      g.addColorStop(1, 'rgba(255,120,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, 74, 0, Math.PI * 2); ctx.fill();

      const core = ctx.createRadialGradient(cx-6, cy-6, 2, cx, cy, 28);
      core.addColorStop(0, '#fffef5');
      core.addColorStop(0.5, '#ffd166');
      core.addColorStop(1, '#ff8c1a');
      ctx.fillStyle = core;
      ctx.beginPath(); ctx.arc(cx, cy, 28, 0, Math.PI * 2); ctx.fill();
    }

    function drawOrbits() {
      planets.forEach((p) => {
        ctx.strokeStyle = p.name === selectedPlanet ? hexToRgba(p.color, 0.55) : 'rgba(255,255,255,0.10)';
        ctx.lineWidth = p.name === selectedPlanet ? 1.8 : 1;
        ctx.beginPath();
        ctx.ellipse(cx, cy, p.orbit, p.orbit * 0.82, 0, 0, Math.PI * 2);
        ctx.stroke();
      });
    }

    function drawPlanet(p) {
      const pos = getPos(p);
      const isSel = p.name === selectedPlanet;
      const isHover = p.name === hoveredPlanet;
      const r = p.size + (isSel ? 2.5 : 0) + (isHover ? 1.5 : 0);

      const glow = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, r * 3.2);
      glow.addColorStop(0, hexToRgba(p.color, isSel ? 0.55 : 0.28));
      glow.addColorStop(1, hexToRgba(p.color, 0));
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, r * 3.2, 0, Math.PI * 2); ctx.fill();

      const body = ctx.createRadialGradient(pos.x - r*0.4, pos.y - r*0.4, r*0.2, pos.x, pos.y, r);
      body.addColorStop(0, '#ffffff');
      body.addColorStop(0.25, p.color);
      body.addColorStop(1, '#111827');
      ctx.fillStyle = body;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2); ctx.fill();

      if ((p.name || '').toLowerCase().includes('saturn')) {
        ctx.strokeStyle = 'rgba(226, 214, 170, 0.75)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(pos.x, pos.y, r * 2.1, r * 0.7, -0.4, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (showLabels || isSel || isHover) {
        ctx.font = `${isSel ? '600' : '500'} 13px Inter, system-ui, sans-serif`;
        ctx.fillStyle = isSel ? '#ffffff' : 'rgba(226,232,240,0.85)';
        ctx.textAlign = 'left';
        ctx.fillText(p.name, pos.x + r + 8, pos.y - r - 4);
      }
    }

    function render() {
      drawBackground();
      drawOrbits();
      drawSun();
      planets.forEach(drawPlanet);
      if (paused) {
        ctx.fillStyle = 'rgba(2,6,23,0.45)';
        ctx.fillRect(16, 16, 128, 36);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 14px Inter, system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('Pausado', 52, 39);
        ctx.fillStyle = '#a78bfa';
        ctx.fillRect(30, 26, 4, 16); ctx.fillRect(38, 26, 4, 16);
      }
    }

    function tick(now) {
      if (!active) return;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!paused) {
        planets.forEach(p => { p.angle += p.speed * dt * 0.6; });
      }
      render();
      rafId = requestAnimationFrame(tick);
    }

    function pickPlanet(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const scaleX = W / rect.width;
      const scaleY = H / rect.height;
      const x = (clientX - rect.left) * scaleX;
      const y = (clientY - rect.top) * scaleY;
      let found = null;
      for (const p of planets) {
        const pos = getPos(p);
        const dx = x - pos.x, dy = y - pos.y;
        const hit = p.size + 10;
        if (dx*dx + dy*dy <= hit*hit) found = p.name;
      }
      return found;
    }

    function setSelected(name) {
      if (!name) return;
      selectedPlanet = name;
      showPlanetDetail(name);
      render();
      document.querySelectorAll('#planetDataGrid .planet-card').forEach(card => {
        const on = card.dataset.planetName === name;
        card.classList.toggle('active', on);
        card.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }

    canvas.addEventListener('mousemove', (e) => {
      hoveredPlanet = pickPlanet(e.clientX, e.clientY);
      canvas.style.cursor = hoveredPlanet ? 'pointer' : 'default';
    });
    canvas.addEventListener('mouseleave', () => { hoveredPlanet = null; canvas.style.cursor = 'default'; });
    canvas.addEventListener('click', (e) => {
      const name = pickPlanet(e.clientX, e.clientY);
      if (name) setSelected(name);
    });

    const speedBtn = togglePlanetSpeedBtn;
    const labelsBtn = togglePlanetLabelsBtn;
    if (speedBtn) speedBtn.onclick = () => {
      paused = !paused;
      speedBtn.textContent = paused ? 'Reanudar' : 'Pausar';
      speedBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
      render();
    };
    if (labelsBtn) labelsBtn.onclick = () => {
      showLabels = !showLabels;
      labelsBtn.textContent = showLabels ? 'Ocultar nombres' : 'Mostrar nombres';
      labelsBtn.setAttribute('aria-pressed', showLabels ? 'false' : 'true');
      render();
    };

    document.addEventListener('tab-changed', (e) => {
      const on = e.detail && e.detail.tab === 'tab3';
      if (on && !active) { active = true; last = performance.now(); render(); rafId = requestAnimationFrame(tick); }
      if (!on && active) { active = false; if (rafId) cancelAnimationFrame(rafId); rafId = null; }
    });

    // Default selection
    const first = (planets.find(p=>p.name==='Tierra') || planets[0] || {}).name;
    setSelected(selectedPlanet || first);
    render();
  }

  // ==================== PLANET DETAIL ====================
  function showPlanetDetail(name) {
    const d = (DATA.planetas || []).find(p => p.name === name);
    if (!d) return;
    const nameEl = $('planetDetailName');
    const descEl = $('planetDetailDesc');
    const grid = $('planetDetailGrid');
    if (nameEl) nameEl.innerHTML = `<span class="planet-dot" style="background:${d.color};display:inline-block;vertical-align:middle;margin-right:10px;width:16px;height:16px;box-shadow:0 0 0 4px ${d.color}22"></span>${d.name}`;
    if (descEl) descEl.textContent = d.desc || '';
    if (grid) {
      grid.innerHTML = `
        <div class="detail-item"><span>Distancia al Sol</span><strong>${d.distance || '-'}</strong></div>
        <div class="detail-item"><span>Tamaño</span><strong>${d.size || '-'}</strong></div>
        <div class="detail-item"><span>Masa</span><strong>${d.mass || '-'}</strong></div>
        <div class="detail-item"><span>Gravedad</span><strong>${d.gravity || '-'}</strong></div>
        <div class="detail-item"><span>Duración del día</span><strong>${d.day || '-'}</strong></div>
        <div class="detail-item"><span>Duración del año</span><strong>${d.year || '-'}</strong></div>
        <div class="detail-item"><span>Temperatura</span><strong>${d.temp || '-'}</strong></div>
        <div class="detail-item"><span>Lunas</span><strong>${d.moons ?? '-'}</strong></div>
        <div class="detail-item" style="grid-column:1/-1"><span>Dato curioso</span><strong>${d.funFact || '-'}</strong></div>
      `;
    }
    document.querySelectorAll('#planetDataGrid .planet-card').forEach(card => {
      const on = card.dataset.planetName === d.name;
      card.classList.toggle('active', on);
      card.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function initPlanetGrid() {
    const grid = $('planetDataGrid');
    if (!grid) return;
    grid.innerHTML = (DATA.planetas || []).map((p, i) => `
      <button type="button" class="planet-card" data-planet="${i}" data-planet-name="${p.name}" aria-pressed="false" aria-label="Ver detalles de ${p.name}">
        <div class="planet-card-top">
          <span class="planet-dot" style="background:${p.color}; box-shadow:0 0 0 4px ${p.color}22, 0 0 18px ${p.color}55"></span>
          <h4>${p.name}</h4>
        </div>
        <p>${p.size || ''}</p>
      </button>
    `).join('');
    grid.querySelectorAll('.planet-card').forEach(el => {
      el.addEventListener('click', () => showPlanetDetail(el.dataset.planetName));
    });
  }

  function initComparativa() {
    const body = $('comparisonBody');
    if (!body) return;
    body.innerHTML = (DATA.planetas || []).map(p => `
      <tr>
        <td><strong>${p.name}</strong></td>
        <td>${p.size || '-'}</td>
        <td>${p.mass || '-'}</td>
        <td>${p.gravity || '-'}</td>
        <td>${p.day || '-'}</td>
        <td>${p.year || '-'}</td>
        <td>${p.moons ?? '-'}</td>
        <td>${p.temp || '-'}</td>
      </tr>
    `).join('');
  }

  function initAgeWeight() {
    $('calcAgeWeightBtn').addEventListener('click', calcAgeWeight);
  }

  function calcAgeWeight() {
    const age = +$('userAge').value || 20;
    const weight = +$('userWeight').value || 70;
    const grid = $('ageWeightGrid');
    if (!grid) return;
    const gEarth = 9.81;
    grid.innerHTML = DATA.planetas.map(p => `
      <div class="aw-card" style="--c:${p.color}">
        <div class="aw-icon">${p.icon}</div>
        <div class="aw-name">${p.name}</div>
        <div class="aw-line">Edad: <strong>${(age * 365 / p.year).toFixed(1)}</strong> años</div>
        <div class="aw-line">Peso: <strong>${(weight * p.gravity / gEarth).toFixed(1)}</strong> kg</div>
      </div>
    `).join('');
  }

  // ==================== SPACE HISTORY ====================
  function initSpaceHistory() {
    const el = $('spaceHistoryText');
    if (!el) return;
    const hoy = new Date();
    const dia = hoy.getDate(), mes = hoy.getMonth() + 1;
    const eventos = DATA.spaceHistory.filter(e => e[0] === dia && e[1] === mes);
    if (eventos.length > 0) {
      const rand = eventos[Math.floor(Math.random() * eventos.length)];
      el.textContent = rand[2];
    } else {
      el.textContent = '🌟 Cada día es una oportunidad para descubrir algo nuevo en el cosmos.';
    }
  }

  // ==================== RANDOM SPACE OBJECT ====================
  function initRandomSpace() {
    $('randomSpaceBtn').addEventListener('click', showRandomObject);
  }

  function showRandomObject() {
    const obj = DATA.randomSpaceObjects[Math.floor(Math.random() * DATA.randomSpaceObjects.length)];
    const container = $('randomSpaceObject');
    container.innerHTML = `
      <h3 style="color:var(--accent);font-size:1.6rem;text-shadow:0 0 20px var(--accent-glow);">${obj.name}</h3>
      <p style="margin-top:0.5rem;opacity:0.8;">${obj.type} · ${obj.dist}</p>
      <p style="margin-top:1rem;font-size:0.9rem;opacity:0.9;">${obj.fact}</p>
    `;
  }

  // ==================== EVENTS 2026 ====================
  async function renderEvents() {
    const container = $('eventosAstronomicos');
    if (!container) return;
    let apiEvents = [];
    try { apiEvents = await api('/api/events'); } catch(e) {}
    if (!Array.isArray(apiEvents)) apiEvents = [];
    const staticEvents = DATA.eventos2026 || [];
    const seen = new Set(staticEvents.map(e => e.evento));
    const merged = staticEvents.slice();
    apiEvents.forEach(e => {
      if (e && e.title && !seen.has(e.title)) {
        seen.add(e.title);
        merged.push({
          fecha: e.event_date || e.created_at || '',
          evento: (e.icon || '🌟') + ' ' + e.title,
          detalle: e.description || ''
        });
      }
    });
    merged.sort((a, b) => {
      const ma = (a.fecha || '').match(/\d+/g);
      const mb = (b.fecha || '').match(/\d+/g);
      if (ma && mb) {
        const na = parseInt(ma[ma.length - 1]);
        const nb = parseInt(mb[mb.length - 1]);
        if (na !== nb) return na - nb;
        if (ma.length > 1 && mb.length > 1) return parseInt(ma[0]) - parseInt(mb[0]);
      }
      return 0;
    });
    container.innerHTML = merged.map(e => `
      <div class="evento-item">
        <strong>${esc(e.fecha)}</strong>
        <span>${esc(e.evento)}</span>
        <small>${esc(e.detalle)}</small>
      </div>
    `).join('');
  }

  // ==================== MISSIONS ====================
  function renderMissions() {
    const container = $('misionesContainer');
    if (!container) return;
    container.innerHTML = DATA.misiones.map(m => `
      <div class="mision-card">
        <div class="icon">${m.icon}</div>
        <div class="body">
          <strong>${m.name}</strong><br>
          <small>${m.year}</small>
          <p>${m.desc}</p>
        </div>
      </div>
    `).join('');
  }

  // ==================== MOON PHASE ====================
  function getMoonPhase(date) {
    const knownNewMoon = new Date(2000, 0, 6, 18, 14, 0);
    const diff = (date.getTime() - knownNewMoon.getTime()) / (1000 * 60 * 60 * 24);
    const lunarCycle = 29.53058867;
    const days = ((diff % lunarCycle) + lunarCycle) % lunarCycle;
    const phase = days / lunarCycle;
    const illumination = (1 - Math.cos(2 * Math.PI * phase)) / 2;
    const names = ["🌑 Luna Nueva", "🌒 Luna Creciente", "🌓 Cuarto Creciente", "🌔 Gibosa Creciente", "🌕 Luna Llena", "🌖 Gibosa Menguante", "🌗 Cuarto Menguante", "🌘 Luna Menguante"];
    const idx = Math.round(phase * 8) % 8;
    return { phase, illumination, name: names[idx], days };
  }

  function drawMoon() {
    const canvas = $('moonCanvas');
    const info = $('moonInfo');
    if (!canvas || !info) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const cx = 110, cy = 110, r = 95;
    const now = new Date();
    const { illumination, name, days } = getMoonPhase(now);

    if(!ctx) return;
      ctx.clearRect(0, 0, 220, 220);
    const grad = ctx.createRadialGradient(110, 110, 10, 110, 110, r);
    grad.addColorStop(0, '#3a3a5a');
    grad.addColorStop(0.7, '#1a1a3a');
    grad.addColorStop(1, '#0a0a1a');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 2 * Math.PI);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 2 * Math.PI);
    ctx.clip();

    const moonGrad = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
    if (illumination < 0.05) {
      moonGrad.addColorStop(0, '#1a1a2e');
      moonGrad.addColorStop(1, '#1a1a2e');
    } else {
      const brightStart = 0.5 - illumination / 2;
      const brightEnd = 0.5 + illumination / 2;
      moonGrad.addColorStop(0, '#ddd');
      moonGrad.addColorStop(brightStart, '#eee');
      moonGrad.addColorStop(brightEnd, '#555');
      moonGrad.addColorStop(1, '#222');
    }
    ctx.fillStyle = moonGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 2, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 2 * Math.PI);
    ctx.stroke();

    const nextFull = new Date(now);
    nextFull.setDate(nextFull.getDate() + ((29.53 - days + 14.765) % 29.53));
    const nextNew = new Date(now);
    nextNew.setDate(nextNew.getDate() + ((29.53 - days) % 29.53));
    const fmt = d => d.toLocaleDateString('es-VE', { day: 'numeric', month: 'long' });
    info.innerHTML = `${name} — <span>${(illumination * 100).toFixed(1)}%</span> iluminada<br><small style="color:var(--text-secondary);">🌕 Próxima luna llena: ${fmt(nextFull)} | 🌑 Luna nueva: ${fmt(nextNew)}</small>`;
  }

  // ==================== STARFIELD ====================
  // ==================== ROBOT ASTRÓNOMO ====================
  let _robotTyping = false;

  function robotSay(text) {
    const bubble = $('botBubbleText');
    const fig = $('botFigure');
    if (!bubble) return;
    if (_robotTyping) return;
    _robotTyping = true;
    if (fig) fig.classList.add('talking');
    bubble.textContent = '';
    const clean = String(text || '').replace(/\s+/g, ' ');
    let i = 0;
    const step = 4;
    const timer = setInterval(() => {
      i += step;
      bubble.textContent = clean.slice(0, i);
      if (i >= clean.length) {
        clearInterval(timer);
        _robotTyping = false;
        if (fig) fig.classList.remove('talking');
      }
    }, 18);
  }

  function robotReact(tabId) {
    const fig = $('botFigure');
    if (!fig) return;
    const phrases = {
      tab2: '¡Vamos al Aula Virtual! Aprende sobre el cosmos. 📚',
      tab3: '¡Planetas! Acompáñame a explorar el sistema solar. 🌌',
      tab4: 'Simulador de gravedad activado. ¡A experimentar! 🪐',
      tab5: 'Calculadoras listas. ¿Qué queremos calcular? 📊',
      tab6: 'Noticias del cosmos para ti. 📰',
      tab7: 'Recursos y enlaces del espacio. ☄️',
      tab9: '¡Desafío de 100 preguntas! ¿Listo para jugar? 📡',
      tab10: '¡Asteroides en pantalla! Protege la Tierra. 🎮',
      tab11: 'Reunión astronómica en curso. 📹',
      tab12: 'Soporte disponible. ¿En qué te ayudo? 📞',
      tab13: 'La tienda nos espera. ¡A gastar puntos! 🛒',
      tab16: 'Nosotros, la tripulación del Cometa. 👥',
      tab1: 'Regresamos al inicio. ¡Allá vamos! 🚀'
    };
    fig.classList.remove('react-wave', 'react-point', 'react-jump');
    void fig.offsetWidth;
    const act = ['react-wave', 'react-point', 'react-jump'][Math.floor(Math.random() * 3)];
    fig.classList.add(act);
    setTimeout(() => fig.classList.remove(act), 900);
    robotSay(phrases[tabId] || '¡Explorando el universo! ✨');
  }

  function initRobot() {
    const fig = $('botFigure');
    const chat = $('botChat');
    if (fig) fig.addEventListener('click', () => robotSay('¡Soy Astrónomo! ¿Qué quieres descubrir hoy? 🤖'));
    if (chat) {
      const input = $('userQuestion');
      if (input) input.addEventListener('focus', () => robotSay('Cuéntame, ¿qué te intriga del universo? 🔭'));
    }
  }

  // ==================== AI CHAT ====================
  function initAIChat() {
    $('askBtn').addEventListener('click', askAI);
    $('userQuestion').addEventListener('keydown', e => {
      if (e.key === 'Enter') askAI();
    });
    $('clearChatBtn')?.addEventListener('click', () => {
      _aiHistory.length = 0;
      const box = $('chatBox');
      box.innerHTML = '<div class="chat-msg bot">🔭 ¡Hola! Pregúntame sobre el espacio o usa los botones de abajo.</div>';
    });
    qsa('.suggest-btn:not(.tutor-suggest)').forEach(btn => {
      btn.addEventListener('click', () => {
        $('userQuestion').value = btn.dataset.q;
        askAI();
      });
    });
  }

  let _aiBusy = false;
  async function askAI() {
    if (_aiBusy) return;
    const input = $('userQuestion');
    const q = input.value.trim();
    if (!q) return;

    _aiBusy = true;
    addChatMsg(q, true);
    const thinkEl = addChatMsg('🤔 Pensando...', false);

    try {
      const refs = findKBContext(q);
      const msgs = [..._aiHistory];
      if (refs.length) msgs.push({ role: 'user', content: 'Datos de referencia de la página:\n' + refs.join('\n') + '\nÚsalos solo si aportan; no los repitas ni los menciones.' });
      msgs.push({ role: 'user', content: q });
      const answer = await askGemini(msgs, AI_SCIENTIST_SYS + SITE_GUIDE);
      pushHistory(_aiHistory, q, answer);
      thinkEl.remove();
      addChatMsg(answer, false);
    } catch (e) {
      thinkEl.remove();
      addChatMsg(e.message === 'KEY_INVALIDA'
        ? '⚠️ La IA no está disponible en este momento.'
        : '⚠️ ' + (e.message || 'Error de conexión.'), false);
    }
    _aiBusy = false;
    input.value = '';
  }

  function addChatMsg(text, isUser) {
    const box = $('chatBox');
    const div = document.createElement('div');
    div.className = `chat-msg ${isUser ? 'user' : 'bot'}`;
    div.textContent = text;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
    if (!isUser && !text.startsWith('🤔') && !text.startsWith('⚠️')) robotSay(text);
    return div;
  }

  // ==================== QUIZ ====================
  let quizState = {
    active: false,
    player: '',
    score: 0,
    questions: [],
    current: null,
    answered: false,
    timer: null,
    timeLeft: 15
  };

  const QUESTION_BANK = [
    { q: "¿Cuál es el planeta más cercano al Sol?", opts: ["Mercurio", "Venus", "Tierra", "Marte"], correct: "Mercurio" },
    { q: "¿Cuál es el planeta más grande del sistema solar?", opts: ["Júpiter", "Saturno", "Urano", "Neptuno"], correct: "Júpiter" },
    { q: "¿Cuántos planetas hay en el sistema solar?", opts: ["8", "9", "7", "10"], correct: "8" },
    { q: "¿En qué año llegó el ser humano a la Luna?", opts: ["1965", "1969", "1972", "1958"], correct: "1969" },
    { q: "¿Qué planeta es conocido como el planeta rojo?", opts: ["Marte", "Venus", "Mercurio", "Júpiter"], correct: "Marte" },
    { q: "¿Cuál es la estrella más cercana a la Tierra?", opts: ["El Sol", "Próxima Centauri", "Sirio", "Alfa Centauri"], correct: "El Sol" },
    { q: "¿Qué planeta tiene los anillos más espectaculares?", opts: ["Saturno", "Júpiter", "Urano", "Neptuno"], correct: "Saturno" },
    { q: "¿Cuánto tarda la luz del Sol en llegar a la Tierra?", opts: ["8 minutos", "1 hora", "1 segundo", "1 día"], correct: "8 minutos" },
    { q: "¿Qué tipo de galaxia es la Vía Láctea?", opts: ["Espiral barrada", "Elíptica", "Irregular", "Lenticular"], correct: "Espiral barrada" },
    { q: "¿Quién formuló las tres leyes del movimiento planetario?", opts: ["Kepler", "Newton", "Galileo", "Copérnico"], correct: "Kepler" },
    { q: "¿Qué planeta es el más caliente del sistema solar?", opts: ["Venus", "Mercurio", "Marte", "Júpiter"], correct: "Venus" },
    { q: "¿Qué es un púlsar?", opts: ["Estrella de neutrones giratoria", "Agujero negro", "Nebulosa", "Galaxia"], correct: "Estrella de neutrones giratoria" },
    { q: "¿Cuál es la luna más grande de Saturno?", opts: ["Titán", "Europa", "Ganímedes", "Calisto"], correct: "Titán" },
    { q: "¿Qué planeta gira de lado (98° de inclinación)?", opts: ["Urano", "Venus", "Neptuno", "Marte"], correct: "Urano" },
    { q: "¿Cuál es la galaxia más cercana a la Vía Láctea?", opts: ["Andrómeda", "Triángulo", "Nube de Magallanes", "Sombrero"], correct: "Andrómeda" },
    { q: "¿Qué es una supernova?", opts: ["Explosión de una estrella", "Nacimiento de una estrella", "Agujero negro", "Nebulosa"], correct: "Explosión de una estrella" },
    { q: "¿Cuántas lunas tiene Marte?", opts: ["2", "1", "0", "4"], correct: "2" },
    { q: "¿Qué planeta tiene la Gran Mancha Roja?", opts: ["Júpiter", "Saturno", "Marte", "Neptuno"], correct: "Júpiter" },
    { q: "¿Qué es un eclipse solar?", opts: ["La Luna oculta al Sol", "La Tierra oculta al Sol", "El Sol oculta a la Luna", "La Luna oculta a la Tierra"], correct: "La Luna oculta al Sol" },
    { q: "¿Cuál es el planeta más ventoso del sistema solar?", opts: ["Neptuno", "Júpiter", "Saturno", "Tierra"], correct: "Neptuno" },
    { q: "¿Qué instrumento usó Galileo para descubrir las lunas de Júpiter?", opts: ["Telescopio", "Microscopio", "Binoculares", "Radio telescopio"], correct: "Telescopio" },
    { q: "¿Cuál es la temperatura aproximada del núcleo del Sol?", opts: ["15 millones °C", "5,500 °C", "1 millón °C", "100 millones °C"], correct: "15 millones °C" },
    { q: "¿Qué famoso cometa orbita el Sol cada 76 años?", opts: ["Halley", "Hale-Bopp", "McNaught", "Lovejoy"], correct: "Halley" },
    { q: "¿Qué es un agujero negro?", opts: ["Región con gravedad extrema", "Estrella oscura", "Planeta sin luz", "Nebulosa negra"], correct: "Región con gravedad extrema" },
    { q: "¿Cuál es la luna más grande de Júpiter?", opts: ["Ganímedes", "Europa", "Ío", "Calisto"], correct: "Ganímedes" },
    { q: "¿Qué misión llevó a los primeros humanos a la Luna?", opts: ["Apolo 11", "Apolo 13", "Gemini 4", "Mercury 9"], correct: "Apolo 11" },
    { q: "¿Cuál es la unidad de distancia más usada en astronomía?", opts: ["Año luz", "Kilómetro", "Milla", "Metro"], correct: "Año luz" },
    { q: "¿Qué planeta fue descubierto en 1781 por William Herschel?", opts: ["Urano", "Neptuno", "Saturno", "Plutón"], correct: "Urano" },
    { q: "¿Cuánto dura un día en Venus?", opts: ["243 días terrestres", "24 horas", "58 días", "365 días"], correct: "243 días terrestres" },
    { q: "¿Qué es la Vía Láctea?", opts: ["Nuestra galaxia", "Una nebulosa", "Un cúmulo estelar", "Una galaxia vecina"], correct: "Nuestra galaxia" },
    { q: "¿Cuál de estos NO es un planeta enano?", opts: ["Plutón", "Ceres", "Eris", "Titán"], correct: "Titán" },
    { q: "¿Quién fue la primera persona en caminar sobre la Luna?", opts: ["Neil Armstrong", "Buzz Aldrin", "Yuri Gagarin", "John Glenn"], correct: "Neil Armstrong" },
    { q: "¿Qué teoría explica el origen del universo?", opts: ["Big Bang", "Deriva continental", "Evolución", "Relatividad"], correct: "Big Bang" },
    { q: "¿Qué estrella es la más brillante del cielo nocturno?", opts: ["Sirio", "Betelgeuse", "Polaris", "Rigel"], correct: "Sirio" },
    { q: "¿Cuál es la edad aproximada del universo?", opts: ["13,800 millones de años", "4,500 millones de años", "10,000 años", "100 millones de años"], correct: "13,800 millones de años" },
    { q: "¿Qué sonda visitó Plutón por primera vez?", opts: ["New Horizons", "Voyager 1", "Cassini", "Dawn"], correct: "New Horizons" },
    { q: "¿Cuántos años luz mide el diámetro de la Vía Láctea?", opts: ["100,000 años luz", "10,000 años luz", "1 millón años luz", "1,000 años luz"], correct: "100,000 años luz" },
    { q: "¿Qué es una nebulosa?", opts: ["Nube de gas y polvo", "Galaxia", "Cúmulo de estrellas", "Planeta"], correct: "Nube de gas y polvo" },
    { q: "¿Quién propuso la teoría heliocéntrica?", opts: ["Copérnico", "Ptolomeo", "Aristóteles", "Galileo"], correct: "Copérnico" },
    { q: "¿Qué son los exoplanetas?", opts: ["Planetas fuera del sistema solar", "Planetas enanos", "Asteroides", "Estrellas"], correct: "Planetas fuera del sistema solar" },
    { q: "¿Cuál es la montaña más alta del sistema solar?", opts: ["Monte Olimpo (Marte)", "Everest (Tierra)", "Maxwell (Venus)", "Eina (Luna)"], correct: "Monte Olimpo (Marte)" },
    { q: "¿Qué causa las fases de la Luna?", opts: ["Órbita alrededor de la Tierra", "Sombra de la Tierra", "Rotación lunar", "Nubes"], correct: "Órbita alrededor de la Tierra" },
    { q: "¿Qué telescopio espacial fue lanzado en 2021?", opts: ["James Webb", "Hubble", "Chandra", "Spitzer"], correct: "James Webb" },
    { q: "¿Cuál de estos astronautas fue el primero en el espacio?", opts: ["Yuri Gagarin", "Alan Shepard", "Neil Armstrong", "John Glenn"], correct: "Yuri Gagarin" },
    { q: "¿Qué planeta tiene el día más corto?", opts: ["Júpiter", "Mercurio", "Venus", "Marte"], correct: "Júpiter" },
    { q: "¿Cuánto dura un año en Marte?", opts: ["687 días", "365 días", "4333 días", "225 días"], correct: "687 días" },
    { q: "¿Qué es un año luz?", opts: ["Distancia que viaja la luz en un año", "Tiempo que tarda la luz en llegar", "Un año en el espacio", "La órbita de la Tierra"], correct: "Distancia que viaja la luz en un año" },
    { q: "¿Qué satélite natural orbita la Tierra?", opts: ["La Luna", "Titán", "Europa", "Fobos"], correct: "La Luna" },
    { q: "¿Cuál es el segundo planeta más cercano al Sol?", opts: ["Venus", "Mercurio", "Tierra", "Marte"], correct: "Venus" },
    { q: "¿Qué luna de Júpiter tiene océanos subterráneos?", opts: ["Europa", "Ganímedes", "Ío", "Calisto"], correct: "Europa" },
    { q: "¿Quién descubrió la expansión del universo?", opts: ["Edwin Hubble", "Albert Einstein", "Stephen Hawking", "Carl Sagan"], correct: "Edwin Hubble" },
    { q: "¿Qué es un cuásar?", opts: ["Núcleo galáctico activo", "Estrella", "Planeta", "Asteroide"], correct: "Núcleo galáctico activo" },
    { q: "¿Cuál es la velocidad de la luz en el vacío?", opts: ["300,000 km/s", "150,000 km/s", "500,000 km/s", "100,000 km/s"], correct: "300,000 km/s" },
    { q: "¿Qué planeta fue descubierto mediante cálculos matemáticos?", opts: ["Neptuno", "Urano", "Plutón", "Mercurio"], correct: "Neptuno" },
    { q: "¿Cuántas estrellas tiene aproximadamente la Vía Láctea?", opts: ["100-400 mil millones", "1-10 millones", "1 billón", "100,000"], correct: "100-400 mil millones" },
    { q: "¿Qué es una estrella de neutrones?", opts: ["Remanente estelar superdenso", "Estrella recién nacida", "Nebulosa", "Agujero negro"], correct: "Remanente estelar superdenso" },
    { q: "¿Cuántas lunas tiene Júpiter?", opts: ["95", "4", "16", "27"], correct: "95" },
    { q: "¿Qué es el cinturón de asteroides?", opts: ["Región entre Marte y Júpiter", "Anillo alrededor de Saturno", "Nube de cometas", "Borde del sistema solar"], correct: "Región entre Marte y Júpiter" },
    { q: "¿Cuál es la estrella más cercana al sistema solar?", opts: ["Próxima Centauri", "Alfa Centauri", "Sirio", "Barnard"], correct: "Próxima Centauri" },
    { q: "¿Qué diferencia a un planeta de una estrella?", opts: ["No produce luz propia", "Es más pequeño", "Tiene órbita", "Tiene atmósfera"], correct: "No produce luz propia" },
    { q: "¿Cuántos minutos tardó la luz solar en llegar a Neptuno?", opts: ["4 horas", "8 minutos", "1 hora", "30 minutos"], correct: "4 horas" },
    { q: "¿Qué astrónomo descubrió las lunas de Júpiter?", opts: ["Galileo Galilei", "Isaac Newton", "Johannes Kepler", "Tycho Brahe"], correct: "Galileo Galilei" },
    { q: "¿Cuál es el objeto más brillante del cielo nocturno después de la Luna?", opts: ["Venus", "Marte", "Júpiter", "Sirio"], correct: "Venus" },
    { q: "¿Qué son las Perseidas?", opts: ["Lluvia de meteoros", "Constelación", "Estrellas fugaces", "Cometas"], correct: "Lluvia de meteoros" },
    { q: "¿Qué es la magnetosfera terrestre?", opts: ["Campo magnético que protege la Tierra", "Atmósfera superior", "Capa de ozono", "Núcleo terrestre"], correct: "Campo magnético que protege la Tierra" },
    { q: "¿Cuál de estos planetas NO tiene lunas?", opts: ["Mercurio", "Marte", "Neptuno", "Urano"], correct: "Mercurio" },
    { q: "¿Qué son los meteoritos?", opts: ["Fragmentos de roca del espacio", "Estrellas fugaces", "Cometas", "Asteroides"], correct: "Fragmentos de roca del espacio" },
    { q: "¿Cuál es la atmósfera más densa del sistema solar?", opts: ["Venus", "Tierra", "Titán", "Marte"], correct: "Venus" },
    { q: "¿Cuánto pesa una persona de 70 kg en la Luna?", opts: ["11.6 kg", "70 kg", "26.5 kg", "0 kg"], correct: "11.6 kg" },
    { q: "¿Qué es un agujero de gusano?", opts: ["Atajo teórico en el espacio-tiempo", "Agujero negro", "Portal estelar", "Túnel en el espacio"], correct: "Atajo teórico en el espacio-tiempo" },
    { q: "¿Quién fue la primera mujer en el espacio?", opts: ["Valentina Tereshkova", "Sally Ride", "Peggy Whitson", "Mae Jemison"], correct: "Valentina Tereshkova" },
    { q: "¿Qué es la materia oscura?", opts: ["Materia invisible que no emite luz", "Agujeros negros", "Polvo espacial", "Gas interestelar"], correct: "Materia invisible que no emite luz" },
    { q: "¿Cuántos grados centígrados tiene la superficie del Sol?", opts: ["5,500 °C", "15 millones °C", "1,000 °C", "100,000 °C"], correct: "5,500 °C" },
    { q: "¿Cuál es la luna más activa volcánicamente?", opts: ["Ío (Júpiter)", "Europa", "Titán", "Encélado"], correct: "Ío (Júpiter)" },
    { q: "¿Qué planeta tiene 27 lunas confirmadas?", opts: ["Urano", "Neptuno", "Saturno", "Júpiter"], correct: "Urano" },
    { q: "¿Qué es el efecto Doppler en astronomía?", opts: ["Cambio de frecuencia por movimiento", "Gravedad estelar", "Refracción de luz", "Expansión térmica"], correct: "Cambio de frecuencia por movimiento" },
    { q: "¿Cuál de estas NO es una constelación?", opts: ["Andrómeda", "Orión", "Ceres", "Casiopea"], correct: "Ceres" },
    { q: "¿Qué misión de la NASA aterrizó en Marte en 2021?", opts: ["Perseverance", "Curiosity", "Opportunity", "Spirit"], correct: "Perseverance" },
    { q: "¿Cuántas veces es más grande Júpiter que la Tierra?", opts: ["11 veces", "5 veces", "100 veces", "2 veces"], correct: "11 veces" },
    { q: "¿Qué estrella es el centro de nuestro sistema solar?", opts: ["El Sol", "Sirio", "Alfa Centauri", "Próxima Centauri"], correct: "El Sol" },
    { q: "¿Qué es un tránsito planetario?", opts: ["Planeta cruzando frente a su estrella", "Movimiento orbital", "Eclipse lunar", "Alineación planetaria"], correct: "Planeta cruzando frente a su estrella" },
    { q: "¿Cuánto tiempo pasa entre dos lunas llenas?", opts: ["29.5 días", "365 días", "7 días", "24 horas"], correct: "29.5 días" },
    { q: "¿Qué teoría sustituyó a la teoría geocéntrica?", opts: ["Heliocéntrica", "Big Bang", "Relatividad", "Mecánica cuántica"], correct: "Heliocéntrica" },
    { q: "¿Qué planeta tiene una densidad menor que el agua?", opts: ["Saturno", "Júpiter", "Urano", "Neptuno"], correct: "Saturno" },
    { q: "¿Cuántas galaxias se estima que hay en el universo observable?", opts: ["2 billones", "100 mil", "10 millones", "1,000"], correct: "2 billones" },
    { q: "¿Qué es Órbita?", opts: ["Trayectoria de un cuerpo celeste", "Velocidad de la luz", "Campo gravitatorio", "Rotación planetaria"], correct: "Trayectoria de un cuerpo celeste" },
    { q: "¿Cuánto dura un día en Mercurio?", opts: ["58.6 días terrestres", "24 horas", "243 días", "88 días"], correct: "58.6 días terrestres" },
    { q: "¿Cuál es la luna más grande del sistema solar?", opts: ["Ganímedes", "Titán", "Calisto", "Europa"], correct: "Ganímedes" },
    { q: "¿Qué telescopio espacial ha estado operativo desde 1990?", opts: ["Hubble", "James Webb", "Chandra", "Spitzer"], correct: "Hubble" },
    { q: "¿Qué es una enana blanca?", opts: ["Resto estelar colapsado", "Estrella gigante", "Nebulosa", "Agujero negro"], correct: "Resto estelar colapsado" },
    { q: "¿Cuál es la edad del sistema solar?", opts: ["4,600 millones de años", "13,800 millones de años", "1,000 millones de años", "100 millones de años"], correct: "4,600 millones de años" },
    { q: "¿Qué son los cinturones de Van Allen?", opts: ["Zonas de radiación terrestre", "Anillos de Saturno", "Cinturón de asteroides", "Nubes de cometas"], correct: "Zonas de radiación terrestre" },
    { q: "¿Qué planeta fue degradado a planeta enano en 2006?", opts: ["Plutón", "Ceres", "Eris", "Makemake"], correct: "Plutón" },
    { q: "¿Cuántas constelaciones oficiales reconoce la UAI?", opts: ["88", "12", "48", "100"], correct: "88" },
    { q: "¿Qué es una gigante roja?", opts: ["Estrella moribunda hinchada", "Nebulosa", "Galaxia", "Supernova"], correct: "Estrella moribunda hinchada" },
    { q: "¿Cuántas misiones Apolo llegaron a la Luna?", opts: ["6", "1", "11", "3"], correct: "6" },
    { q: "¿Qué descubrió la sonda Voyager 1 en Ío?", opts: ["Volcanes activos", "Océanos", "Anillos", "Atmósfera"], correct: "Volcanes activos" },
    { q: "¿Cuál es la constelación más grande del cielo?", opts: ["Hidra", "Osa Mayor", "Orión", "Casiopea"], correct: "Hidra" },
    { q: "¿Qué es una paralaje estelar?", opts: ["Desplazamiento aparente por órbita terrestre", "Brillo estelar", "Rotación galáctica", "Gravedad estelar"], correct: "Desplazamiento aparente por órbita terrestre" },
    { q: "¿Qué científico propuso la teoría de la relatividad?", opts: ["Albert Einstein", "Isaac Newton", "Stephen Hawking", "Galileo Galilei"], correct: "Albert Einstein" },
    { q: "¿Cuántos grados centígrados tiene el núcleo de la Tierra?", opts: ["5,500 °C", "1,000 °C", "15 millones °C", "100 °C"], correct: "5,500 °C" },
    { q: "¿Qué sonda espacial fue la primera en salir del sistema solar?", opts: ["Voyager 1", "Voyager 2", "New Horizons", "Pioneer 10"], correct: "Voyager 1" },
    { q: "¿Cuánto tiempo estuvo la humanidad sin pisar la Luna después de 1972?", opts: ["Sigue sin volver", "10 años", "25 años", "50 años"], correct: "Sigue sin volver" },
    { q: "¿Qué es una Nova?", opts: ["Explosión estelar repentina", "Estrella nueva", "Galaxia", "Supernova"], correct: "Explosión estelar repentina" },
    { q: "¿Cuál de estos planetas tiene el año más largo?", opts: ["Neptuno", "Saturno", "Urano", "Júpiter"], correct: "Neptuno" },
    { q: "¿Qué es la gravedad?", opts: ["Fuerza de atracción entre masas", "Energía oscura", "Campo magnético", "Presión atmosférica"], correct: "Fuerza de atracción entre masas" },
    { q: "¿Cuál es la luna de Saturno que tiene atmósfera densa?", opts: ["Titán", "Encélado", "Rea", "Dione"], correct: "Titán" },
    { q: "¿Cómo se llama la galaxia más cercana a la Vía Láctea?", opts: ["Andrómeda", "Triángulo", "Sombrero", "Remolino"], correct: "Andrómeda" },
    { q: "¿Cuánto pesa una persona de 70 kg en Júpiter?", opts: ["177 kg", "70 kg", "700 kg", "26 kg"], correct: "177 kg" },
    { q: "¿Qué es el horizonte de sucesos?", opts: ["Punto sin retorno de un agujero negro", "Horizonte terrestre", "Límite del sistema solar", "Borde del universo"], correct: "Punto sin retorno de un agujero negro" },
    { q: "¿Cuál es el cometa más famoso de la historia?", opts: ["Halley", "Hale-Bopp", "Shoemaker-Levy 9", "McNaught"], correct: "Halley" },
    { q: "¿Quién fue el primer ser vivo en orbitar la Tierra?", opts: ["Laika (perra)", "Yuri Gagarin", "Albert (mono)", "Ham (chimpancé)"], correct: "Laika (perra)" },
    { q: "¿Qué estrella es conocida como la Estrella Polar?", opts: ["Polaris", "Sirio", "Betelgeuse", "Vega"], correct: "Polaris" },
    { q: "¿Qué es una nebulosa planetaria?", opts: ["Capas de gas expulsadas por una estrella", "Nebulosa con planetas", "Galaxia", "Cúmulo estelar"], correct: "Capas de gas expulsadas por una estrella" },
    { q: "¿Cuántos anillos tiene Saturno?", opts: ["Miles de anillos", "1 anillo", "3 anillos", "7 anillos"], correct: "Miles de anillos" },
    { q: "¿Qué fue el proyecto Apolo?", opts: ["Misiones lunares de la NASA", "Estación espacial", "Sonda a Marte", "Telescopio espacial"], correct: "Misiones lunares de la NASA" },
    { q: "¿Qué son las manchas solares?", opts: ["Áreas magnéticas frías en el Sol", "Cr ́ateres solares", "Nubes solares", "Planetas"], correct: "Áreas magnéticas frías en el Sol" },
    { q: "¿Cuál es la velocidad orbital de la Tierra alrededor del Sol?", opts: ["107,000 km/h", "300,000 km/s", "1,000 km/h", "500,000 km/h"], correct: "107,000 km/h" },
    { q: "¿Qué es un cúmulo globular?", opts: ["Grupo esférico de estrellas viejas", "Galaxia enana", "Nebulosa", "Constelación"], correct: "Grupo esférico de estrellas viejas" },
    { q: "¿Qué planeta tiene el campo magnético más fuerte?", opts: ["Júpiter", "Saturno", "Tierra", "Neptuno"], correct: "Júpiter" },
    { q: "¿Cuántas estaciones espaciales ha tenido Rusia?", opts: ["Salyut, Mir, ISS", "Solo la ISS", "Mir y Skylab", "Solo Salyut"], correct: "Salyut, Mir, ISS" },
    { q: "¿Qué es la expansión del universo?", opts: ["Galaxias alejándose entre sí", "Crecimiento de estrellas", "Big Bang", "Energía oscura"], correct: "Galaxias alejándose entre sí" },
    { q: "¿Cuál fue el primer satélite artificial?", opts: ["Sputnik 1", "Explorer 1", "Vanguard 1", "Telstar 1"], correct: "Sputnik 1" },
    { q: "¿Qué planeta tiene 16 lunas conocidas?", opts: ["Neptuno", "Urano", "Marte", "Mercurio"], correct: "Neptuno" },
    { q: "¿Qué astro se conoce como 'lucero del alba'?", opts: ["Venus", "Marte", "Júpiter", "Mercurio"], correct: "Venus" },
    { q: "¿Qué es la ISS?", opts: ["Estación Espacial Internacional", "Sonda interestelar", "Telescopio", "Satélite"], correct: "Estación Espacial Internacional" },
    { q: "¿Cuál es la estrella más masiva conocida?", opts: ["R136a1", "Betelgeuse", "Sirio", "El Sol"], correct: "R136a1" },
  ];

  function generateQuestions() {
    return shuffle([...QUESTION_BANK]).slice(0, 100);
  }

  function initQuiz() {
    $('nextQuestionBtn').addEventListener('click', () => {
      if (quizState.active) {
        $('nextQuestionBtn').style.display = 'none';
        loadNextQuestion();
      }
    });

    const currentUser = getCurrentUser();
    if (currentUser) {
      $('displayName').textContent = currentUser.username;
    }

    $('startQuizBtn').addEventListener('click', () => {
      const user = getCurrentUser();
      if (user) startQuiz(user.username);
      else {
        showToast('🔒 Inicia sesión para jugar y guardar tu puntuación', 'info');
        $('authGateOverlay').classList.remove('hidden');
      }
    });
  }

  function startQuiz(name) {
    quizState = {
      active: true, player: name, score: 0,
      questions: generateQuestions(),
      current: null, answered: false, timer: null, timeLeft: 15
    };
    $('displayName').textContent = name;
    $('quizStartSection').style.display = 'none';
    $('quizSection').style.display = 'block';
    $('quizMessage').style.display = 'none';
    $('nextQuestionBtn').style.display = 'none';
    loadNextQuestion();
  }

  function startTimer() {
    quizState.timeLeft = 15;
    $('quizTimer').textContent = '⏱️ 15s';
    $('quizTimer').style.color = '';
    clearInterval(quizState.timer);
    quizState.timer = setInterval(() => {
      quizState.timeLeft--;
      $('quizTimer').textContent = `⏱️ ${quizState.timeLeft}s`;
      if (quizState.timeLeft <= 5) $('quizTimer').style.color = '#ef4444';
      if (quizState.timeLeft <= 0 && !quizState.answered) {
        clearInterval(quizState.timer);
        qsa('.question-option').forEach(opt => opt.style.pointerEvents = 'none');
        quizState.answered = true;
        updateRanking(quizState.player, quizState.score);
        $('quizMessage').style.display = 'block';
        $('quizMessage').innerHTML = `⏰ ¡TIEMPO! Acertaste ${quizState.score} preguntas.`;
        quizState.active = false;
        setTimeout(() => {
          $('quizSection').style.display = 'none';
          $('quizStartSection').style.display = 'block';
        }, 3000);
      }
    }, 1000);
  }

  function loadNextQuestion() {
    if (!quizState.active) return;
    quizState.answered = false;
    $('quizTimer').textContent = '⏱️ 15s';
    $('quizTimer').style.color = '';

    if (quizState.questions.length === 0) {
      clearInterval(quizState.timer);
      quizState.active = false;
      $('quizMessage').style.display = 'block';
      $('quizMessage').innerHTML = '🏆 ¡FELICIDADES! Completaste las 100 preguntas.';
      $('nextQuestionBtn').style.display = 'none';
      updateRanking(quizState.player, 100);
      setTimeout(() => {
        $('quizSection').style.display = 'none';
        $('quizStartSection').style.display = 'block';
      }, 3000);
      return;
    }

    quizState.current = quizState.questions.shift();
    const numActual = 100 - quizState.questions.length;
    $('questionText').textContent = quizState.current.q;
    $('currentQuestionNumber').textContent = numActual;
    $('progressFill').style.width = (numActual / 100 * 100) + '%';

    const optsContainer = $('optionsContainer');
    optsContainer.innerHTML = '';
    quizState.current.opts.forEach(text => {
      const div = document.createElement('button');
      div.className = 'question-option';
      div.textContent = text;
      div.dataset.optText = text;
      div.addEventListener('click', () => handleAnswer(text, div));
      optsContainer.appendChild(div);
    });
    startTimer();
  }

  function handleAnswer(selectedText, element) {
    if (quizState.answered || !quizState.active) return;
    quizState.answered = true;
    clearInterval(quizState.timer);
    const isCorrect = (selectedText === quizState.current.correct);
    qsa('.question-option').forEach(opt => opt.style.pointerEvents = 'none');

    if (isCorrect) {
      element.classList.add('correct');
      element.innerHTML += ' ✅';
      quizState.score++;
      $('nextQuestionBtn').style.display = 'block';
    } else {
      element.classList.add('wrong');
      element.innerHTML += ' ❌';
      qsa('.question-option').forEach(opt => {
        if (opt.dataset.optText === quizState.current.correct) {
          opt.classList.add('correct');
          opt.innerHTML += ' ✅';
        }
      });
      quizState.lives = (quizState.lives || 3) - 1;
      if (quizState.lives <= 0) {
        updateRanking(quizState.player, quizState.score);
        $('quizMessage').style.display = 'block';
        $('quizMessage').innerHTML = `❌ FALLIDO. Acertaste ${quizState.score} preguntas.`;
        setTimeout(() => {
          $('quizSection').style.display = 'none';
          $('quizStartSection').style.display = 'block';
        }, 3000);
      } else {
        $('quizMessage').style.display = 'block';
        $('quizMessage').innerHTML = `❌ Incorrecto. Te quedan ${quizState.lives} intentos.`;
        setTimeout(() => { $('quizMessage').style.display = 'none'; }, 2000);
        $('nextQuestionBtn').style.display = 'block';
      }
    }
  }

  async function updateRanking(nombre, puntaje) {
    try {
      await api('/api/ranking/trivia', {
        method: 'POST',
        body: JSON.stringify({ username: nombre, score: puntaje })
      });
    } catch(e) {}
    const user = getCurrentUser();
    if (user) {
      saveUserProgress(user.username, 'trivia', puntaje);
    }
    await renderRanking();
  }

  async function renderRanking() {
    const list = $('rankingList');
    if (!list) return;
    try {
      APP.state.ranking = await api('/api/ranking/trivia');
    } catch(e) {}
    if (!APP.state.ranking.length) {
      list.innerHTML = '<li>Aún no hay puntajes hoy. ¡Sé el primero!</li>';
      return;
    }
    list.innerHTML = APP.state.ranking.map((r, i) =>
      `<li class="${i === 0 ? 'champion' : ''}"><span>${i + 1}. ${r.username}</span><span>${r.score} pts</span></li>`
    ).join('');
  }

  async function renderGameRanking() {
    const list = $('gameRankingList');
    if (!list) return;
    try {
      APP.state.gameRanking = await api('/api/ranking/game');
    } catch(e) {}
    if (!APP.state.gameRanking.length) {
      list.innerHTML = '<li>Aún no hay puntajes.</li>';
      return;
    }
    list.innerHTML = APP.state.gameRanking.map((r, i) =>
      `<li><span>${i + 1}. ${r.username}</span><span>${r.score} pts</span></li>`
    ).join('');
  }

  // ==================== ASTEROID GAME (IMPROVED) ====================
  function initGame() {
    const canvas = $('gameCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let ship, bullets, enemies, asteroids, particles, powerups, bgStars;
    let score = 0, running = false, loopId = null, gameTime = 0, lives = 3, level = 1;
    let hasShield = false, rapidFire = false, rapidFireTimer = 0, paused = false;
    let mobileLeft = false, mobileRight = false, mobileUp = false, mobileShoot = false;
    let joyDX = 0, joyDY = 0;
    let keys = {};
    let shootCooldown = 0, hitFlash = 0;
    let finalScore = 0;
    let gFrame = 0;
    const gLow = IS_LOW_END;
    let cachedHighScore = +(localStorage.getItem('astronomia_game_hs') || 0);
    let prevLevel = 1, levelFlash = 0;

    function reset() {
      ship = { x: 400, y: 400, vx: 0, vy: 0, angle: -Math.PI / 2, active: true };
      bullets = []; enemies = []; asteroids = []; particles = []; powerups = [];
      score = 0; gameTime = 0; lives = 3; level = 1;
      hasShield = false; rapidFire = false; rapidFireTimer = 0; paused = false;
      shootCooldown = 0; hitFlash = 0;
      bgStars = [];
      const starCount = gLow ? 40 : 80;
      for (let i = 0; i < starCount; i++) {
        bgStars.push({ x: Math.random() * 800, y: Math.random() * 800, r: Math.random() * 1.5 + 0.3, s: Math.random() * 0.3 + 0.05 });
      }
      for (let i = 0; i < 3; i++) {
        asteroids.push(spawnAsteroid(20 + Math.random() * 20, null));
      }
      running = true;
      $('startGameBtn').style.display = 'none';
      $('restartGameBtn').style.display = 'inline-block';
      $('pauseGameBtn').style.display = 'inline-block';
      $('pauseGameBtn').textContent = '⏸️ Pausa';
      $('gameOverOverlay').style.display = 'none';
      $('gameNameInput').style.display = 'none';
      if (loopId) cancelAnimationFrame(loopId);
      loopId = requestAnimationFrame(frame);
    }

    function spawnAsteroid(size, pos) {
      const sides = Math.floor(Math.random() * 4) + 6;
      const shape = [];
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * 2 * Math.PI;
        const rad = size * (0.7 + Math.random() * 0.3);
        shape.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
      }
      return {
        x: pos ? pos.x : Math.random() * 700 + 50,
        y: pos ? pos.y : Math.random() * 700 + 50,
        vx: (Math.random() - 0.5) * (1 + level * 0.15),
        vy: (Math.random() - 0.5) * (1 + level * 0.15),
        size, shape, sides,
        color: `hsl(${30 + Math.random() * 30}, ${20 + Math.random() * 30}%, ${35 + Math.random() * 25}%)`,
        rot: Math.random() * 6.28, rotSpeed: (Math.random() - 0.5) * 0.03
      };
    }

    function spawnPowerup(x, y) {
      if (!running) return;
      const types = ['shield', 'rapidfire', 'life'];
      const type = types[Math.floor(Math.random() * types.length)];
      powerups.push({
        x: x || Math.random() * 750 + 25, y: y || Math.random() * 750 + 25,
        type, vx: (Math.random() - 0.5) * 0.3, vy: (Math.random() - 0.5) * 0.3, size: 14,
        pulse: 0
      });
    }

    function createExplosion(x, y, color, count) {
      count = count || Math.min(30, 20 + Math.floor(score / 10));
      const hue = parseInt(color ? color.slice(1) : 'ffaa00', 16);
      for (let i = 0; i < count; i++) {
        if (particles.length > (gLow ? 120 : 500)) break;
        const angle = Math.random() * 2 * Math.PI;
        const speed = Math.random() * (3 + level * 0.3) + 1;
        particles.push({
          x, y,
          vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
          life: 1, decay: Math.random() * 0.025 + 0.015,
          size: Math.random() * 4 + 2,
          color: `hsl(${hue >> 16}, 100%, ${Math.random() * 30 + 50}%)`
        });
      }
    }

    function update() {
      if (!running || paused) return;

      if (ship.active) {
        if (keys['ArrowLeft'] || keys['a']) ship.angle -= 0.08;
        if (keys['ArrowRight'] || keys['d']) ship.angle += 0.08;
        if (keys['ArrowUp'] || keys['w'] || mobileUp) {
          ship.vx += 0.15 * Math.cos(ship.angle);
          ship.vy += 0.15 * Math.sin(ship.angle);
          for (let i = 0; i < 2; i++) {
            particles.push({
              x: ship.x - 8 * Math.cos(ship.angle),
              y: ship.y - 8 * Math.sin(ship.angle),
              vx: -Math.cos(ship.angle) * (1 + Math.random()) + ship.vx * 0.3,
              vy: -Math.sin(ship.angle) * (1 + Math.random()) + ship.vy * 0.3,
              life: 0.6, decay: 0.03 + Math.random() * 0.02,
              size: 2 + Math.random() * 3,
              color: `hsl(${30 + Math.random() * 20}, 100%, ${60 + Math.random() * 30}%)`
            });
          }
        }
        if (keys['ArrowDown'] || keys['s']) {
          ship.vx *= 0.96;
          ship.vy *= 0.96;
        }
        if (joyDX !== 0 || joyDY !== 0) {
          const jmag = Math.sqrt(joyDX * joyDX + joyDY * joyDY);
          if (jmag > 0.2) {
            ship.angle = Math.atan2(joyDY, joyDX);
            ship.vx += 0.15 * Math.cos(ship.angle);
            ship.vy += 0.15 * Math.sin(ship.angle);
            for (let i = 0; i < 2; i++) {
              particles.push({
                x: ship.x - 8 * Math.cos(ship.angle),
                y: ship.y - 8 * Math.sin(ship.angle),
                vx: -Math.cos(ship.angle) * (1 + Math.random()) + ship.vx * 0.3,
                vy: -Math.sin(ship.angle) * (1 + Math.random()) + ship.vy * 0.3,
                life: 0.6, decay: 0.03 + Math.random() * 0.02,
                size: 2 + Math.random() * 3,
                color: `hsl(${30 + Math.random() * 20}, 100%, ${60 + Math.random() * 30}%)`
              });
            }
          }
        }
      }

      gameTime += 1 / 60;
      level = Math.floor(gameTime / 25) + 1;
      if (level > prevLevel) { prevLevel = level; levelFlash = 90; }

      if (gameTime > 8 && Math.random() < 0.004 + level * 0.001) spawnPowerup();

      if (gameTime > 15 && level >= 2 && Math.random() < 0.003 + level * 0.001) {
        if (enemies.filter(e => e.type === 'splitter').length < 1 + Math.floor(level / 3))
          enemies.push({
            type: 'splitter', x: Math.random() * 800, y: Math.random() * 800,
            vx: (Math.random() - 0.5) * 1.2, vy: (Math.random() - 0.5) * 1.2, size: 22 + Math.random() * 8,
            color: '#ff8c00', hp: 2
          });
      }
      if (level >= 3 && Math.random() < 0.002 + level * 0.0005) {
        const maxShooters = Math.min(level - 2, 4);
        if (enemies.filter(e => e.type === 'shooter').length < maxShooters)
          enemies.push({
            type: 'shooter', x: Math.random() * 800, y: Math.random() * 800,
            vx: (Math.random() - 0.5) * 0.8, vy: (Math.random() - 0.5) * 0.8, size: 16,
            angle: 0, shootCooldown: 30 + Math.floor(Math.random() * 20), color: '#e94560'
          });
      }

      const spawnRate = 0.008 + gameTime / 2000;
      if (Math.random() < spawnRate && asteroids.length < 60) {
        asteroids.push(spawnAsteroid(12 + Math.random() * 18 + level * 2, null));
      }

      if (ship.active) {
        ship.x += ship.vx;
        ship.y += ship.vy;
        if (ship.x < 0) ship.x = 800;
        if (ship.x > 800) ship.x = 0;
        if (ship.y < 0) ship.y = 800;
        if (ship.y > 800) ship.y = 0;
        ship.vx *= 0.985;
        ship.vy *= 0.985;
      }

      shootCooldown--;
      const fireRate = rapidFire ? 4 : 10;
      if ((keys[' '] || keys['z'] || keys['Z'] || mobileShoot) && ship.active && shootCooldown <= 0) {
        bullets.push({
          x: ship.x + 16 * Math.cos(ship.angle),
          y: ship.y + 16 * Math.sin(ship.angle),
          vx: ship.vx + 7 * Math.cos(ship.angle),
          vy: ship.vy + 7 * Math.sin(ship.angle),
          life: 40
        });
        shootCooldown = fireRate;
      }

      bullets = bullets.filter(b => {
        b.x += b.vx; b.y += b.vy; b.life--;
        return b.life > 0 && b.x >= -10 && b.x <= 810 && b.y >= -10 && b.y <= 810;
      });

      enemies.forEach(e => {
        e.x += e.vx; e.y += e.vy;
        if (e.x < 0) e.x = 800;
        if (e.x > 800) e.x = 0;
        if (e.y < 0) e.y = 800;
        if (e.y > 800) e.y = 0;
        if (e.type === 'shooter' && ship.active) {
          e.angle = Math.atan2(ship.y - e.y, ship.x - e.x);
          e.shootCooldown--;
          if (e.shootCooldown <= 0) {
            bullets.push({
              x: e.x + e.size * Math.cos(e.angle),
              y: e.y + e.size * Math.sin(e.angle),
              vx: 2.5 * Math.cos(e.angle),
              vy: 2.5 * Math.sin(e.angle),
              enemyBullet: true, life: 50
            });
            e.shootCooldown = 40 + Math.floor(Math.random() * 20);
          }
        }
      });

      asteroids.forEach(a => {
        a.x += a.vx; a.y += a.vy; a.rot += a.rotSpeed;
        if (a.x < -50) a.x = 850;
        if (a.x > 850) a.x = -50;
        if (a.y < -50) a.y = 850;
        if (a.y > 850) a.y = -50;
      });

      powerups.forEach(p => {
        p.x += p.vx; p.y += p.vy; p.pulse += 0.05;
        if (p.x < 0 || p.x > 800) p.vx *= -1;
        if (p.y < 0 || p.y > 800) p.vy *= -1;
      });

      for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        if (b.enemyBullet) continue;
        for (let j = asteroids.length - 1; j >= 0; j--) {
          const a = asteroids[j];
          if (Math.hypot(b.x - a.x, b.y - a.y) < a.size) {
            createExplosion(a.x, a.y, '#aaa', 15);
            bullets.splice(i, 1);
            asteroids.splice(j, 1);
            score += Math.floor(10 * (1 + level * 0.2));
            break;
          }
        }
      }

      for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        if (b.enemyBullet) continue;
        for (let j = enemies.length - 1; j >= 0; j--) {
          const e = enemies[j];
          if (Math.hypot(b.x - e.x, b.y - e.y) < e.size + 5) {
            createExplosion(e.x, e.y, e.type === 'shooter' ? '#e94560' : '#ff8c00', 25);
            bullets.splice(i, 1);
            e.hp = (e.hp || 1) - 1;
            if (e.hp <= 0) {
              if (e.type === 'splitter') {
                score += 30;
                if (e.size > 10) {
                  for (let k = 0; k < 2; k++) {
                    enemies.push({
                      type: 'splitter', x: e.x, y: e.y,
                      vx: e.vx + (Math.random() - 0.5) * 2,
                      vy: e.vy + (Math.random() - 0.5) * 2,
                      size: e.size * 0.6, color: '#ffaa44', hp: 1
                    });
                  }
                }
              } else {
                score += 40;
              }
              enemies.splice(j, 1);
            }
            break;
          }
        }
      }

      if (ship.active) {
        for (let a of asteroids) {
          if (Math.hypot(ship.x - a.x, ship.y - a.y) < a.size + 8) { hitShip(); break; }
        }
        for (let e of enemies) {
          if (Math.hypot(ship.x - e.x, ship.y - e.y) < e.size + 8) { hitShip(); break; }
        }
        for (let b of bullets) {
          if (b.enemyBullet && Math.hypot(ship.x - b.x, ship.y - b.y) < 10) { hitShip(); break; }
        }
        for (let i = powerups.length - 1; i >= 0; i--) {
          const p = powerups[i];
          if (Math.hypot(ship.x - p.x, ship.y - p.y) < p.size + 15) {
            if (p.type === 'shield') { hasShield = true; setTimeout(() => hasShield = false, 5000); showToast('🛡 Escudo activado!', 'success'); }
            else if (p.type === 'rapidfire') { rapidFire = true; rapidFireTimer = 200; showToast('⚡ Disparo rápido!', 'info'); }
            else if (p.type === 'life') { lives = Math.min(lives + 1, 5); showToast('❤️ Vida extra!', 'success'); }
            powerups.splice(i, 1);
          }
        }
      }

      if (rapidFire) {
        rapidFireTimer--;
        if (rapidFireTimer <= 0) rapidFire = false;
      }

      if (hitFlash > 0) hitFlash--;

      particles = particles.filter(p => {
        p.x += p.vx; p.y += p.vy;
        p.vx *= 0.97; p.vy *= 0.97;
        p.life -= p.decay;
        p.size *= 0.99;
        return p.life > 0;
      });
    }

    function hitShip() {
      if (hasShield || !ship.active) return;
      lives--;
      hitFlash = 15;
      if (lives <= 0) {
        ship.active = false;
        running = false;
        stopGame();
      } else {
        createExplosion(ship.x, ship.y, '#ff4444', 15);
        ship.x = 400; ship.y = 400;
        ship.vx = 0; ship.vy = 0;
        hasShield = true;
        setTimeout(() => hasShield = false, 2000);
      }
    }

    function stopGame() {
      running = false;
      if (loopId) { cancelAnimationFrame(loopId); loopId = null; }
      $('startGameBtn').style.display = 'inline-block';
      $('restartGameBtn').style.display = 'inline-block';
      $('pauseGameBtn').style.display = 'none';
      finalScore = score;
      const highScore = cachedHighScore;
      if (score > highScore) {
        cachedHighScore = score;
        localStorage.setItem('astronomia_game_hs', score);
        $('gameOverOverlay').querySelector('h2').textContent = '🎉 ¡NUEVO RÉCORD!';
        $('gameOverOverlay').style.display = 'flex';
        $('finalScoreDisplay').textContent = score;
        $('gameNameInput').style.display = 'block';
        $('gamePlayerName').value = '';
        $('gamePlayerName').focus();
      } else {
        $('gameOverOverlay').querySelector('h2').textContent = '💥 FIN DEL JUEGO';
        $('goScore').textContent = score;
        $('gameOverOverlay').style.display = 'flex';
        APP.state.gameRanking.push({ username: 'Anónimo', score: score, date: new Date().toLocaleDateString('es-VE') });
        APP.state.gameRanking.sort((a, b) => b.score - a.score);
        APP.state.gameRanking = APP.state.gameRanking.slice(0, 10);
        saveState();
        renderGameRanking();
        const cur = getCurrentUser();
        if (cur) saveUserProgress(cur.username, 'game', score);
      }
    }

    async function submitGameScore() {
      const name = $('gamePlayerName').value.trim() || 'Anónimo';
      APP.state.gameRanking.push({ username: name, score: finalScore, date: new Date().toLocaleDateString() });
      APP.state.gameRanking.sort((a, b) => b.score - a.score);
      APP.state.gameRanking = APP.state.gameRanking.slice(0, 10);
      renderGameRanking();
      $('gameNameInput').style.display = 'none';
      $('gameOverOverlay').querySelector('h2').textContent = '💥 FIN DEL JUEGO';
      showToast(`🏆 ${name} guardado en el ranking!`, 'success');
      const cur = getCurrentUser();
      if (cur) saveUserProgress(cur.username, 'game', finalScore);
      try {
        await api('/api/ranking/game', { method: 'POST', body: JSON.stringify({ username: name, score: finalScore }) });
      } catch(e) {}
    }

    function drawAsteroid(a) {
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.rot);
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 2;
      ctx.fillStyle = a.color + '44';
      ctx.beginPath();
      ctx.moveTo(a.shape[0].x, a.shape[0].y);
      for (let i = 1; i < a.shape.length; i++) {
        ctx.lineTo(a.shape[i].x, a.shape[i].y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    function draw() {
      ctx.fillStyle = '#050a14';
      ctx.fillRect(0, 0, 800, 800);

      bgStars.forEach(s => {
        ctx.fillStyle = `rgba(255,255,255,${0.3 + 0.7 * (0.5 + 0.5 * Math.sin(s.s * gameTime * 10))})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, 2 * Math.PI);
        ctx.fill();
      });

      asteroids.forEach(drawAsteroid);

      enemies.forEach(e => {
        ctx.save();
        ctx.translate(e.x, e.y);
        if (e.type === 'shooter') {
          ctx.rotate(e.angle);
          ctx.fillStyle = '#e94560';
          ctx.shadowColor = '#e94560';
          ctx.shadowBlur = gLow ? 0 : 10;
          ctx.beginPath();
          ctx.moveTo(e.size, 0);
          ctx.lineTo(-e.size * 0.7, -e.size * 0.7);
          ctx.lineTo(-e.size * 0.7, e.size * 0.7);
          ctx.closePath();
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#ff6b81';
          ctx.beginPath();
          ctx.arc(e.size * 0.3, 0, e.size * 0.3, 0, 2 * Math.PI);
          ctx.fill();
        } else {
          ctx.fillStyle = e.color || '#ff8c00';
          ctx.shadowColor = e.color || '#ff8c00';
          ctx.shadowBlur = gLow ? 0 : 8;
          ctx.beginPath();
          ctx.arc(0, 0, e.size, 0, 2 * Math.PI);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.strokeStyle = 'rgba(255,255,255,0.2)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(-e.size * 0.2, -e.size * 0.2, e.size * 0.4, 0, 2 * Math.PI);
          ctx.stroke();
        }
        ctx.restore();
      });

      bullets.forEach(b => {
        ctx.fillStyle = b.enemyBullet ? '#ff4444' : '#ffff44';
        ctx.shadowColor = b.enemyBullet ? '#ff4444' : '#ffff44';
        ctx.shadowBlur = gLow ? 0 : 10;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.enemyBullet ? 4 : 3, 0, 2 * Math.PI);
        ctx.fill();
        ctx.shadowBlur = 0;
      });

      powerups.forEach(p => {
        const colors = { shield: '#00aaff', rapidfire: '#ffaa00', life: '#44ff44' };
        const col = colors[p.type] || '#fff';
        const s = p.size + 2 * Math.sin(p.pulse);
        ctx.fillStyle = col;
        ctx.shadowColor = col;
        ctx.shadowBlur = gLow ? 0 : 20;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, 2 * Math.PI);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'white';
        ctx.font = 'bold 13px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const icons = { shield: '🛡', rapidfire: '⚡', life: '❤' };
        ctx.fillText(icons[p.type] || '?', p.x, p.y);
      });

      particles.forEach(p => {
        ctx.globalAlpha = Math.min(p.life * 2, 1);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(p.size * p.life, 0.3), 0, 2 * Math.PI);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      if (ship.active) {
        ctx.save();
        ctx.translate(ship.x, ship.y);
        ctx.rotate(ship.angle);
        ctx.shadowColor = '#fff';
        ctx.shadowBlur = gLow ? 0 : (hitFlash > 0 ? 20 : 5);
        ctx.strokeStyle = hitFlash > 0 ? '#ff4444' : '#fff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(18, 0);
        ctx.lineTo(-12, -12);
        ctx.lineTo(-6, 0);
        ctx.lineTo(-12, 12);
        ctx.closePath();
        ctx.stroke();
        ctx.shadowBlur = gLow ? 0 : 5;
        ctx.fillStyle = 'rgba(100,180,255,0.15)';
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-6, -6);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-6, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        if (hasShield) {
          ctx.strokeStyle = 'rgba(0, 170, 255, ' + (0.2 + 0.3 * Math.sin(Date.now() * 0.01)) + ')';
          ctx.lineWidth = 2;
          ctx.shadowColor = '#00aaff';
          ctx.shadowBlur = gLow ? 0 : 15;
          ctx.beginPath();
          ctx.arc(ship.x, ship.y, 24, 0, 2 * Math.PI);
          ctx.stroke();
          ctx.shadowBlur = 0;
        }
        if (rapidFire) {
          ctx.fillStyle = 'rgba(255, 170, 0, 0.1)';
          ctx.beginPath();
          ctx.arc(ship.x, ship.y, 32, 0, 2 * Math.PI);
          ctx.fill();
        }
      }

      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.font = '13px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`🏆 ${cachedHighScore}`, 12, 25);
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.font = '12px monospace';
      ctx.fillText(`NIVEL ${level}`, 788, 25);
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.font = '11px monospace';
      ctx.fillText(`💥 ${asteroids.length}  👾 ${enemies.length}`, 12, 45);

      if (levelFlash > 0) {
        levelFlash--;
        const a = Math.min(1, levelFlash / 40);
        ctx.globalAlpha = a;
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.fillRect(0, 0, 800, 800);
        ctx.fillStyle = '#ffd700';
        ctx.font = 'bold 42px sans-serif';
        ctx.textAlign = 'center';
        ctx.shadowColor = '#ffd700';
        ctx.shadowBlur = 20;
        ctx.fillText(`NIVEL ${level}`, 400, 380);
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
      }

      if (paused && running) {
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(0, 0, 800, 800);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 36px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('⏸ PAUSA', 400, 400);
        ctx.font = '16px sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.fillText('Presiona P para continuar', 400, 440);
      }

      if (!ship.active && $('gameOverOverlay').style.display !== 'none') {
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(0, 0, 800, 800);
      }
    }

    function frame() {
      if (document.hidden || gFrame++ % (gLow ? 2 : 1) !== 0) {
        loopId = requestAnimationFrame(frame);
        return;
      }
      update();
      draw();
      loopId = requestAnimationFrame(frame);
    }

    function togglePause() {
      if (!running) return;
      paused = !paused;
      $('pauseGameBtn').textContent = paused ? '▶️ Reanudar' : '⏸️ Pausa';
    }

    window.addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.key === ' ') { e.preventDefault(); }
      keys[e.key] = true;
      if (e.key === 'p' || e.key === 'P') togglePause();
      if (e.key === 'Escape' && $('gameNameInput').style.display === 'block') {
        submitGameScore();
      } else if (e.key === 'Escape' && running) {
        togglePause();
      }
      if (e.key === 'Enter' && $('gameNameInput').style.display === 'block') {
        submitGameScore();
      } else if (e.key === 'Enter' && !running) {
        reset();
      }
    });
    window.addEventListener('keyup', e => { keys[e.key] = false; });

    const joystickZone = $('joystickZone');
    const joystickKnob = $('joystickKnob');
    const JZ_RADIUS = 40;
    let jzActive = false, jzId = null;

    function jzApply(dx, dy) {
      joyDX = Math.abs(dx) < 0.12 ? 0 : dx;
      joyDY = Math.abs(dy) < 0.12 ? 0 : dy;
    }
    function jzMove(clientX, clientY) {
      const r = joystickZone.getBoundingClientRect();
      let dx = clientX - (r.left + r.width / 2);
      let dy = clientY - (r.top + r.height / 2);
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > JZ_RADIUS) { dx = (dx / d) * JZ_RADIUS; dy = (dy / d) * JZ_RADIUS; }
      joystickKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      jzApply(dx / JZ_RADIUS, dy / JZ_RADIUS);
    }
    function jzReset() {
      joystickKnob.style.transform = 'translate(0,0)';
      joyDX = 0; joyDY = 0;
      jzActive = false; jzId = null;
    }
    joystickZone.addEventListener('touchstart', e => {
      e.preventDefault();
      jzActive = true;
      const t = e.touches[0];
      jzId = t.identifier;
      jzMove(t.clientX, t.clientY);
    }, { passive: false });
    joystickZone.addEventListener('touchmove', e => {
      e.preventDefault();
      if (!jzActive) return;
      const t = Array.from(e.touches).find(x => x.identifier === jzId);
      if (t) jzMove(t.clientX, t.clientY);
    }, { passive: false });
    joystickZone.addEventListener('touchend', e => {
      e.preventDefault();
      if (!Array.from(e.touches).some(x => x.identifier === jzId)) jzReset();
    }, { passive: false });
    joystickZone.addEventListener('touchcancel', jzReset);
    joystickZone.addEventListener('mousedown', e => {
      e.preventDefault();
      jzActive = true;
      jzMove(e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', e => { if (jzActive) jzMove(e.clientX, e.clientY); });
    window.addEventListener('mouseup', () => { if (jzActive) jzReset(); });

    const rightTouches = new Set();
    canvas.addEventListener('touchstart', e => {
      const r = canvas.getBoundingClientRect();
      for (const t of e.touches) {
        if ((t.clientX - r.left) / r.width > 0.5) rightTouches.add(t.identifier);
      }
      if (rightTouches.size > 0) { e.preventDefault(); mobileShoot = true; }
    }, { passive: false });
    canvas.addEventListener('touchend', e => {
      for (const t of e.changedTouches) rightTouches.delete(t.identifier);
      if (rightTouches.size === 0) mobileShoot = false;
    });
    canvas.addEventListener('touchcancel', e => {
      for (const t of e.changedTouches) rightTouches.delete(t.identifier);
      if (rightTouches.size === 0) mobileShoot = false;
    });

    $('mobileShootBtn').addEventListener('mousedown', e => { e.preventDefault(); mobileShoot = true; });
    $('mobileShootBtn').addEventListener('mouseup', () => mobileShoot = false);
    $('mobileShootBtn').addEventListener('mouseleave', () => mobileShoot = false);
    $('mobileShootBtn').addEventListener('touchstart', e => { e.preventDefault(); mobileShoot = true; });
    $('mobileShootBtn').addEventListener('touchend', () => mobileShoot = false);

    $('startGameBtn').addEventListener('click', reset);
    $('restartGameBtn').addEventListener('click', reset);
    $('pauseGameBtn').addEventListener('click', togglePause);
    $('submitGameScoreBtn').addEventListener('click', submitGameScore);
    $('gamePlayerName').addEventListener('keydown', e => { if (e.key === 'Enter') submitGameScore(); });
    $('fullscreenBtn').addEventListener('click', () => {
      if (!document.fullscreenElement) document.querySelector('.game-container').requestFullscreen();
      else document.exitFullscreen();
    });
  }

  // ==================== PROFILE MODAL ====================
  async function showProfileModal(user) {
    const userData = await getUserData(user.username);
    const body = $('profileModalBody');
    const trivia = userData?.trivia || [];
    const game = userData?.game || [];
    const bestTrivia = trivia.length ? Math.max(...trivia.map(t => t.score)) : 0;
    const totalTrivia = trivia.length;
    const bestGame = game.length ? Math.max(...game.map(g => g.score)) : 0;
    const totalGame = game.length;
    body.innerHTML = `
      <div style="text-align:center;margin:1rem 0;">
        <div style="font-size:2rem;">👤</div>
        <strong style="font-size:1.1rem;">${user.username}</strong>
      </div>
      <div style="border-top:1px solid var(--border);padding-top:1rem;">
        <h4 style="margin:0 0 0.5rem;">📊 Mis Puntajes</h4>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;">
          <div style="background:var(--bg-card);padding:0.8rem;border-radius:var(--radius);text-align:center;">
            <div style="font-size:0.75rem;color:var(--text-secondary);">🏆 Trivia</div>
            <div style="font-size:1.3rem;font-weight:700;">${bestTrivia} pts</div>
            <div style="font-size:0.7rem;color:var(--text-secondary);">${totalTrivia} partidas</div>
          </div>
          <div style="background:var(--bg-card);padding:0.8rem;border-radius:var(--radius);text-align:center;">
            <div style="font-size:0.75rem;color:var(--text-secondary);">🚀 Juego</div>
            <div style="font-size:1.3rem;font-weight:700;">${bestGame} pts</div>
            <div style="font-size:0.7rem;color:var(--text-secondary);">${totalGame} partidas</div>
          </div>
        </div>
      </div>
      <div style="margin-top:1rem;padding-top:1rem;border-top:1px solid var(--border);">
        <details>
          <summary style="cursor:pointer;font-size:0.85rem;color:var(--accent);">📜 Historial completo</summary>
          <div style="margin-top:0.5rem;max-height:150px;overflow-y:auto;">
            ${trivia.length ? trivia.map(t => `<div style="font-size:0.8rem;padding:0.2rem 0;">🏆 Trivia: ${t.score} pts (${new Date(t.date).toLocaleDateString('es-VE')})</div>`).join('') : ''}
            ${game.length ? game.map(g => `<div style="font-size:0.8rem;padding:0.2rem 0;">🚀 Juego: ${g.score} pts (${new Date(g.date).toLocaleDateString('es-VE')})</div>`).join('') : ''}
            ${!trivia.length && !game.length ? '<div style="font-size:0.8rem;color:var(--text-secondary);">Aún no has jugado</div>' : ''}
          </div>
        </details>
      </div>`;
    $('profileModal').classList.add('open');
  }

  // ==================== AULA VIRTUAL ====================
  async function loadCursosFromAPI() {
    try {
      const remote = await api('/api/cursos');
      if (remote && remote.length > 0) {
        DATA.cursosVirtuales = remote.map(c => {
          const sections = c.sections || [];
          const modulos = sections.map((sec, i) => ({
            titulo: sec.name || ('Sección ' + (i + 1)),
            lecciones: [
              ...(sec.videos || []).map((url, vi) => ({
                titulo: sec.name + ' - Video ' + (vi + 1),
                video: url,
                texto: '',
                tipo: 'video'
              })),
              ...(sec.pdfs || []).map((url, pi) => ({
                titulo: sec.name + ' - PDF ' + (pi + 1),
                video: '',
                texto: url,
                tipo: 'pdf'
              }))
            ]
          }));
          return {
            id: c.course_id,
            titulo: c.title || c.titulo || c.course_id,
            siglas: (c.siglas || c.course_id || '').substring(0, 4).toUpperCase(),
            desc: c.description || c.desc || '',
            profesor: c.profesor || '',
            img: c.image_url || c.img || '',
            color: c.color || '#ffffff',
            genially: c.genially || '',
            foros: c.foros || { anuncios: { titulo: 'Anuncios', desc: '' }, preguntas: { titulo: 'Preguntas', desc: '' } },
            modulos: modulos
          };
        });
      }
    } catch(e) { /* fallback to DATA.cursosVirtuales from data.js */ }
  }

  function initAulaVirtual() {
    const backToCoursesBtn = $('backToCoursesBtn');
    const coursesContainer = $('coursesContainer');
    const courseDetailView = $('courseDetailView');
    const courseDetailContent = $('courseDetailContent');
    const courseGeniallyContainer = $('courseGeniallyContainer');
    const courseForosContainer = $('courseForosContainer');
    const courseForosTabs = $('courseForosTabs');
    const courseForosContent = $('courseForosContent');
    const courseTutorContainer = $('courseTutorContainer');
    const studentDashboard = $('studentDashboard');
    const studentProgress = $('studentProgress');

    let currentStudent = null;
    let completedLessons = {};
    let currentCourseId = null;
    let currentForoType = 'anuncios';

    function loadStudent() {
      try {
        const user = getCurrentUser();
        currentStudent = user ? user.username : null;
        const completed = localStorage.getItem('aulaCompleted');
        if (completed) completedLessons = JSON.parse(completed);
      } catch(e) {}
    }

    function saveStudent() {
      localStorage.setItem('aulaCompleted', JSON.stringify(completedLessons));
    }

    function updateUI() {
      if (currentStudent) {
        studentDashboard.style.display = 'block';
        const totalLessons = DATA.cursosVirtuales.reduce((sum, c) => sum + c.modulos.reduce((s, m) => s + m.lecciones.length, 0), 0);
        const completedCount = Object.keys(completedLessons).length;
        const pct = totalLessons > 0 ? Math.round(completedCount / totalLessons * 100) : 0;
        studentProgress.innerHTML = `👋 Bienvenido, <strong>${currentStudent}</strong>! · Progreso: ${completedCount}/${totalLessons} lecciones (${pct}%)`;
      } else {
        studentDashboard.style.display = 'none';
      }
    }

    function renderCourses() {
      coursesContainer.style.display = 'block';
      courseDetailView.style.display = 'none';

      let html = '<div class="aula-courses-grid">';
      DATA.cursosVirtuales.forEach(curso => {
        const totalVideos = curso.modulos.reduce((s, m) => s + m.lecciones.filter(l => l.tipo === 'video').length, 0);
        const totalPdfs = curso.modulos.reduce((s, m) => s + m.lecciones.filter(l => l.tipo === 'pdf').length, 0);
        const completedCount = curso.modulos.reduce((s, m) => s + m.lecciones.filter(l => l.tipo === 'video' && completedLessons[curso.id + '-' + l.titulo]).length, 0);
        html += `<div class="aula-course-card" data-course-id="${curso.id}" style="--course-color:${curso.color};">
          <div class="aula-course-img" style="background-image:url('${curso.img}');">
            <span class="aula-course-badge">${curso.siglas}</span>
          </div>
          <div class="aula-course-body">
            <h4>${curso.titulo}</h4>
            <div class="aula-course-teacher">👨‍🏫 ${curso.profesor}</div>
            <div class="aula-course-desc">${curso.desc}</div>
            <div style="margin-top:0.75rem;font-size:0.8rem;color:var(--text-secondary);">
              ${curso.modulos.length} secciones · ${totalVideos} videos · ${totalPdfs} PDFs
              ${totalVideos > 0 ? ' · ' + completedCount + ' completados' : ''}
            </div>
          </div>
        </div>`;
      });
      html += '</div>';
      coursesContainer.innerHTML = html;
      updateUI();

      document.querySelectorAll('.aula-course-card').forEach(card => {
        card.addEventListener('click', () => renderCourseDetail(card.dataset.courseId));
      });
    }

    function renderCourseDetail(courseId) {
      const curso = DATA.cursosVirtuales.find(c => c.id === courseId);
      if (!curso) return renderCourses();
      currentCourseId = courseId;
      coursesContainer.style.display = 'none';
      courseDetailView.style.display = 'block';

      // Modules
      let html = `<h2 style="margin-bottom:0.5rem;">${curso.titulo}</h2>
        <p style="color:var(--text-secondary);font-size:0.9rem;margin-bottom:1.5rem;">👨‍🏫 ${curso.profesor} · ${curso.modulos.reduce((s,m) => s + m.lecciones.filter(l => l.tipo === 'video').length, 0)} videos · ${curso.modulos.reduce((s,m) => s + m.lecciones.filter(l => l.tipo === 'pdf').length, 0)} PDFs</p>`;

      curso.modulos.forEach(mod => {
        const modCompleted = mod.lecciones.filter(l => l.tipo === 'video' && completedLessons[curso.id + '-' + l.titulo]).length;
        const totalVideos = mod.lecciones.filter(l => l.tipo === 'video').length;
        html += `<div class="modulo-card card" style="margin-bottom:1rem;">
          <h3 style="margin-bottom:0.25rem;">${mod.titulo}</h3>
          <div style="font-size:0.8rem;color:var(--text-secondary);">${modCompleted}/${totalVideos} videos completados</div>
          <div class="lecciones-list">`;
        mod.lecciones.forEach(lec => {
          if (lec.tipo === 'pdf') {
            html += `<div class="leccion-item" style="cursor:pointer;" data-url="${esc(lec.texto)}" onclick="window.open(this.dataset.url,'_blank')">
              <span class="leccion-status">📄</span>
              <div class="leccion-info">
                <strong>${lec.titulo}</strong>
                <span style="font-size:0.75rem;color:var(--text-secondary);">Haz clic para abrir el PDF</span>
              </div>
            </div>`;
          } else {
            const key = curso.id + '-' + lec.titulo;
            const done = completedLessons[key];
            html += `<div class="leccion-item${done ? ' completed' : ''}" data-course="${curso.id}" data-titulo="${lec.titulo.replace(/"/g, '&quot;')}">
              <span class="leccion-status">${done ? '✅' : '▶️'}</span>
              <div class="leccion-info">
                <strong>${lec.titulo}</strong>
                <span style="font-size:0.75rem;color:var(--text-secondary);">Clic para ver el video</span>
              </div>
            </div>`;
          }
        });
        html += '</div></div>';
      });

      courseDetailContent.innerHTML = html;
      updateUI();

      document.querySelectorAll('.leccion-item[data-course]').forEach(item => {
        item.addEventListener('click', () => {
          playLeccion(item.dataset.course, item.dataset.titulo);
        });
      });

      // Genially
      if (curso.genially) {
        courseGeniallyContainer.style.display = 'block';
        courseGeniallyContainer.innerHTML = `
          <h3>🗺️ Ruta de Aprendizaje</h3>
          <p style="color:var(--text-secondary);font-size:0.85rem;margin-bottom:0.75rem;">Explora el plan del curso de forma interactiva.</p>
          <div class="genially-container">
            <iframe src="${curso.genially}" allowfullscreen="allowfullscreen" loading="lazy"></iframe>
          </div>
        `;
      } else {
        courseGeniallyContainer.style.display = 'none';
      }

      // Foros
      if (curso.foros) {
        courseForosContainer.style.display = 'block';
        const foroTypes = Object.keys(curso.foros);
        courseForosTabs.innerHTML = foroTypes.map(t => `
          <button class="foro-tab-btn${t === currentForoType ? ' active' : ''}" data-foro-type="${t}">${curso.foros[t].titulo}</button>
        `).join('');
        renderCurrentForo();

        courseForosTabs.querySelectorAll('.foro-tab-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            currentForoType = btn.dataset.foroType;
            courseForosTabs.querySelectorAll('.foro-tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            renderCurrentForo();
          });
        });
      } else {
        courseForosContainer.style.display = 'none';
      }

      // Tutor IA
      courseTutorContainer.style.display = 'block';
      const tutorChatBox = $('tutorChatBox');
      if (tutorChatBox) {
        tutorChatBox.innerHTML = `
          <div class="chat-msg bot">🔭 ¡Hola! Soy tu tutor virtual del curso <strong>${curso.titulo}</strong>. Pregúntame sobre cualquier tema de astronomía.</div>
        `;
      }
    }

    async function renderCurrentForo() {
      const curso = DATA.cursosVirtuales.find(c => c.id === currentCourseId);
      if (!curso || !curso.foros || !curso.foros[currentForoType]) return;
      const foroData = curso.foros[currentForoType];
      const foroContentId = 'courseForosContent';
      const container = $(foroContentId);
      if (!container) return;

      const currentStudent = (getCurrentUser() && getCurrentUser().username) || 'Anónimo';
      const posts = await getForoPosts(currentCourseId, currentForoType);

      let html = `<div style="margin-bottom:1rem;">
        <h3 style="font-size:1rem;">${foroData.titulo}</h3>
        <p style="font-size:0.85rem;color:var(--text-secondary);">${foroData.desc}</p>
      </div>`;

      if (posts.length === 0) {
        html += '<div class="foro-empty">💬 Aún no hay publicaciones. ¡Sé el primero en preguntar!</div>';
      } else {
        html += posts.map((post, idx) => `
          <div class="foro-post">
            <div class="foro-post-header">
              <span class="foro-post-author">${post.author}</span>
              <span class="foro-post-date">${post.date}</span>
            </div>
            <div class="foro-post-text">${post.text}</div>
            ${(post.replies || []).map(r => `
              <div class="foro-post-reply">
                <span class="reply-author">${r.author}</span>: ${r.text}
                <span style="float:right;font-size:0.7rem;color:var(--text-secondary);">${r.date}</span>
              </div>
            `).join('')}
            <div style="margin-top:0.5rem;">
              <button class="btn btn-xs btn-secondary foro-reply-btn" data-post-id="${post.id}">💬 Responder</button>
            </div>
          </div>
        `).join('');
      }

      html += `
        <div class="foro-new-post-area">
          <strong style="font-size:0.9rem;">Nueva publicación</strong>
          <textarea class="form-input" id="foroNewPostText_${currentCourseId}_${currentForoType}" rows="2" placeholder="Escribe tu mensaje..."></textarea>
          <button class="btn btn-sm btn-primary foro-new-post-btn" data-course="${currentCourseId}" data-foro="${currentForoType}">Publicar</button>
        </div>
      `;

      container.innerHTML = html;
    }

    function playLeccion(courseId, titulo) {
      const curso = DATA.cursosVirtuales.find(c => c.id === courseId);
      if (!curso) return;
      let leccion = null;
      curso.modulos.forEach(m => m.lecciones.forEach(l => { if (l.titulo === titulo) leccion = l; }));
      if (!leccion) return;

      if (leccion.tipo === 'pdf') {
        window.open(leccion.texto, '_blank');
        return;
      }

      const key = courseId + '-' + titulo;
      const overlay = document.createElement('div');
      overlay.className = 'modal-overlay open';
      overlay.innerHTML = `
        <div class="modal-box leccion-modal-box">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;">
            <h3 style="margin:0;">${leccion.titulo}</h3>
            <button class="btn btn-sm btn-secondary leccion-close">✕</button>
          </div>
          <div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:var(--radius-sm);margin-bottom:1rem;">
            <iframe src="${leccion.video}" style="position:absolute;top:0;left:0;width:100%;height:100%;border:none;" allowfullscreen loading="lazy"></iframe>
          </div>
          <div style="margin-top:1rem;display:flex;gap:0.5rem;flex-wrap:wrap;">
            <button class="btn btn-primary mark-completed-btn">${completedLessons[key] ? '✅ Completada' : 'Marcar como completada'}</button>
            <button class="btn btn-secondary leccion-close">Cerrar</button>
          </div>
        </div>`;
      document.body.appendChild(overlay);

      overlay.querySelector('.mark-completed-btn').addEventListener('click', function() {
        completedLessons[key] = true;
        saveStudent();
        this.textContent = '✅ Completada';
        renderCourseDetail(courseId);
        updateUI();
        addNotification('✅', `Completaste "${leccion.titulo}" en ${curso.titulo}`);
        showToast('✅ Lección marcada como completada', 'success');
      });

      overlay.querySelectorAll('.leccion-close').forEach(btn => {
        btn.addEventListener('click', () => overlay.remove());
      });

      overlay.addEventListener('click', e => {
        if (e.target === overlay) overlay.remove();
      });
    }

    // Foro event delegation
    document.addEventListener('click', async function(e) {
      const replyBtn = e.target.closest('.foro-reply-btn');
      if (replyBtn) {
        const postId = replyBtn.dataset.postId;
        const autor = getCurrentUser() ? getCurrentUser().username : 'Anónimo';
        const replyText = prompt('Escribe tu respuesta:');
        if (replyText && replyText.trim()) {
          await addForoReply(postId, autor, replyText.trim());
          await renderCurrentForo();
        }
        return;
      }

      const postBtn = e.target.closest('.foro-new-post-btn');
      if (postBtn) {
        const course = postBtn.dataset.course;
        const foro = postBtn.dataset.foro;
        const textarea = document.getElementById(`foroNewPostText_${course}_${foro}`);
        const texto = textarea ? textarea.value.trim() : '';
        if (!texto) { showToast('⚠️ Escribe un mensaje', 'warning'); return; }
        const autor = getCurrentUser() ? getCurrentUser().username : 'Anónimo';
        await addForoPost(course, foro, autor, texto);
        if (textarea) textarea.value = '';
        if (course === currentCourseId && foro === currentForoType) {
          await renderCurrentForo();
        }
        addNotification('💬', `${autor} publicó en el foro de ${DATA.cursosVirtuales.find(c => c.id === course)?.titulo || course}`);
        showToast('✅ Publicación creada', 'success');
        return;
      }
    });

    $('logoutStudentBtn').addEventListener('click', () => {
      currentStudent = null;
      completedLessons = {};
      saveStudent();
      updateUI();
      renderCourses();
      showToast('👋 Sesión cerrada', 'info');
    });

    backToCoursesBtn.addEventListener('click', function() {
      renderCourses();
      courseGeniallyContainer.style.display = 'none';
      courseForosContainer.style.display = 'none';
      courseTutorContainer.style.display = 'none';
    });

    loadStudent();
    renderCourses();
    updateUI();
    initTutorIA();

    window.refreshAula = function() {
      loadStudent();
      renderCourses();
      updateUI();
    };
  }

  // fallback: refresh aula if it wasn't initialized yet
  function refreshAulaData() {
    if (window.refreshAula) window.refreshAula();
  }

  // ==================== AULA SUB-TABS ====================
  function switchAulaTab(tab) {
    qsa('.aula-sub-btn').forEach(b => b.classList.toggle('active', b.dataset.aulaTab === tab));
    qsa('.aula-sub-content').forEach(c => c.classList.toggle('active', c.id === 'aula' + tab.charAt(0).toUpperCase() + tab.slice(1) + 'Tab'));
  }

  function initAulaSubTabs() {
    qsa('.aula-sub-btn').forEach(btn => {
      btn.addEventListener('click', () => switchAulaTab(btn.dataset.aulaTab));
    });
  }

  // ==================== BIBLIOTECA ====================
  async function initBiblioteca() {
    await renderBiblioteca();
    updateBiblioStats();
    $('biblioSearch').addEventListener('input', () => renderBiblioteca($('biblioSearch').value));
    $('biblioViewerClose').addEventListener('click', () => $('biblioViewerModal').classList.remove('open'));
    $('biblioViewerCloseBtn').addEventListener('click', () => $('biblioViewerModal').classList.remove('open'));
    $('biblioViewerModal').addEventListener('click', e => {
      if (e.target === $('biblioViewerModal')) $('biblioViewerModal').classList.remove('open');
    });
  }

  async function renderBiblioteca(filter) {
    const container = $('bibliotecaContainer');
    if (!container) return;
    try {
      APP.state.biblioteca = await api('/api/biblioteca');
    } catch(e) {}

    let docs = APP.state.biblioteca;
    if (filter) {
      const q = filter.toLowerCase();
      docs = docs.filter(d =>
        String(d.title || '').toLowerCase().includes(q) ||
        String(d.desc || '').toLowerCase().includes(q) ||
        String(d.category || '').toLowerCase().includes(q)
      );
    }

    if (!docs.length) {
      container.innerHTML = `
        <div style="grid-column:1/-1;text-align:center;padding:3rem 1rem;color:var(--text-secondary);">
          <div style="font-size:3rem;margin-bottom:1rem;">📚</div>
          <h3 style="color:var(--text-primary);">${filter ? 'Sin resultados para "' + filter + '"' : 'Biblioteca vacía'}</h3>
          <p style="margin-top:0.5rem;">${filter ? 'Prueba con otros términos de búsqueda.' : 'Los administradores pueden agregar documentos PDF usando el botón "Añadir Documento".'}</p>
        </div>`;
      return;
    }

    const icons = { 'Guías': '📘', 'Libros': '📕', 'Artículos': '📰', 'Apuntes': '📝', 'Tesis': '🎓', 'Otro': '📎' };

    container.innerHTML = docs.map(d => `
      <div class="biblio-card" data-biblio-id="${d.id}">
        <div class="biblio-cover"${d.cover ? ` style="background-image:url('${driveImg(d.cover)}');"` : ''}>
          ${d.cover ? '<div class="biblio-cover-overlay"></div>' : (icons[d.category] || '📄')}
        </div>
        <div class="biblio-body">
          <span class="biblio-category">${icons[d.category] || '📄'} ${d.category}</span>
          <h4>${d.title}</h4>
          <p>${d.desc}</p>
        </div>
        <div class="biblio-footer">
          <span>📅 ${d.date}</span>
          <span>⬇️ ${d.downloads || 0}</span>
        </div>
      </div>
    `).join('');

    container.querySelectorAll('.biblio-card').forEach(card => {
      card.addEventListener('click', e => {
        const id = parseInt(card.dataset.biblioId);
        const doc = APP.state.biblioteca.find(d => d.id === id);
        if (doc) openBiblioViewer(doc);
      });
    });
  }

  function openBiblioViewer(doc) {
    $('biblioViewerTitle').textContent = `📖 ${doc.title}`;

    $('biblioDownloadBtn').onclick = async () => {
      const a = document.createElement('a');
      a.href = doc.url;
      a.target = '_blank';
      a.download = doc.title.replace(/[^a-zA-Z0-9]/g, '_') + '.pdf';
      a.click();
      try { await api(`/api/biblioteca/${doc.id}/download`, { method: 'PUT' }); } catch(e) {}
      updateBiblioStats();
      showToast('⬇️ Descargando PDF...', 'info');
    };

    $('biblioViewerModal').classList.add('open');
  }

  function updateBiblioStats() {
    const total = $('bibliotecaTotalDocs');
    const downloads = $('bibliotecaTotalDownloads');
    const cats = $('bibliotecaTotalCategorias');
    if (total) total.textContent = APP.state.biblioteca.length;
    if (downloads) downloads.textContent = APP.state.biblioteca.reduce((s, d) => s + (d.downloads || 0), 0);
    if (cats) {
      const uniqueCats = new Set(APP.state.biblioteca.map(d => d.category)).size;
      cats.textContent = uniqueCats;
    }
  }

  // ==================== LOGIN GATE ====================
  function initLoginGate() {
    const user = getCurrentUser();
    if (user) {
      $('authGateOverlay').classList.add('hidden');
      if (window._onAuthCallback) { window._onAuthCallback(user); window._onAuthCallback = null; }
      return;
    }
    $('authGateOverlay').classList.remove('hidden');
    const sc = $('gateStars');
    if (sc && !sc.children.length) { const _n = BADGE_END ? 20 : 32; for (let i = 0; i < _n; i++) { const s = document.createElement('div'); s.className = 'gate-star'; s.style.left = Math.random()*100+'%'; s.style.top = Math.random()*100+'%'; s.style.setProperty('--dur', (2+Math.random()*4)+'s'); s.style.animationDelay = Math.random()*5+'s'; s.style.width = s.style.height = (1+Math.random()*2)+'px'; sc.appendChild(s); } }
    setTimeout(() => { const f = $('gateLoginUser'); if (f) f.focus(); }, 60);
  }

  function _gateSetBusy(id, busy, busyText) {
    const btn = $(id);
    if (!btn) return;
    if (busy) {
      if (!btn.dataset.txt) btn.dataset.txt = btn.textContent;
      btn.textContent = busyText;
      btn.disabled = true;
      btn.classList.add('loading');
    } else {
      btn.textContent = btn.dataset.txt || '';
      btn.disabled = false;
      btn.classList.remove('loading');
    }
  }

  function _hideAllGateSections() {
    ['authGateLogin','authGateRegister','authGateForgot','authGateReset'].forEach(id => {
      const el = $(id);
      if (el) el.style.display = 'none';
    });
  }
  window.gateShowRegister = function() {
    _hideAllGateSections();
    const reg = $('authGateRegister');
    const txt = $('gateToggleText');
    if (reg) reg.style.display = '';
    if (txt) txt.textContent = 'Regístrate para acceder a la plataforma.';
  };
  window.gateShowLogin = function() {
    _hideAllGateSections();
    const login = $('authGateLogin');
    const txt = $('gateToggleText');
    if (login) login.style.display = '';
    if (txt) txt.textContent = 'Inicia sesión para acceder a la plataforma.';
  };
  window.gateShowForgot = function() {
    _hideAllGateSections();
    const frg = $('authGateForgot');
    const txt = $('gateToggleText');
    if (frg) frg.style.display = '';
    if (txt) txt.textContent = '🔑 Recuperar Contraseña';
    ['gateForgotError','gateForgotSuccess'].forEach(id => { const el = $(id); if(el) el.style.display = 'none'; });
    if ($('gateForgotEmail')) $('gateForgotEmail').value = '';
  };
  window.gateForgot = async function() {
    _gateSetBusy('gateForgotBtn', true, 'Enviando…');
    try {
      const email = $('gateForgotEmail')?.value.trim();
      if (!email || !email.includes('@')) {
        const el = $('gateForgotError');
        if (el) { el.textContent = 'Ingresa un correo válido'; el.style.display = ''; }
        _gateSetBusy('gateForgotBtn', false);
        return;
      }
      const res = await api('/api/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
      window._resetData = { email, token: res.resetToken };
      const el = $('gateForgotSuccess');
      if (el) { el.textContent = '✅ Código verificado. Ahora elige tu nueva contraseña.'; el.style.display = ''; }
      const err = $('gateForgotError');
      if (err) err.style.display = 'none';
      _gateSetBusy('gateForgotBtn', false);
      setTimeout(() => window.gateShowReset(), 800);
    } catch(e) {
      _gateSetBusy('gateForgotBtn', false);
      const el = $('gateForgotError');
      if (el) { el.textContent = e.message; el.style.display = ''; }
    }
  };
  window.gateShowReset = function() {
    const frg = $('authGateForgot');
    const rst = $('authGateReset');
    if (frg) frg.style.display = 'none';
    if (rst) rst.style.display = '';
    ['gateResetError','gateResetSuccess'].forEach(id => { const el = $(id); if(el) el.style.display = 'none'; });
    if ($('gateResetPass')) $('gateResetPass').value = '';
    if ($('gateResetPass2')) $('gateResetPass2').value = '';
  };
  window.gateReset = async function() {
    _gateSetBusy('gateResetBtn', true, 'Guardando…');
    try {
      const { email, token } = window._resetData || {};
      if (!email || !token) {
        const el = $('gateResetError');
        if (el) { el.textContent = 'Sesión expirada. Solicita el cambio de nuevo.'; el.style.display = ''; }
        _gateSetBusy('gateResetBtn', false);
        return;
      }
      const pass = $('gateResetPass')?.value;
      const pass2 = $('gateResetPass2')?.value;
      if (!pass || pass.length < 6) {
        const el = $('gateResetError');
        if (el) { el.textContent = 'La contraseña debe tener al menos 6 caracteres'; el.style.display = ''; }
        _gateSetBusy('gateResetBtn', false);
        return;
      }
      if (pass !== pass2) {
        const el = $('gateResetError');
        if (el) { el.textContent = 'Las contraseñas no coinciden'; el.style.display = ''; }
        _gateSetBusy('gateResetBtn', false);
        return;
      }
      await api('/api/reset-password', { method: 'POST', body: JSON.stringify({ email, token, newPassword: pass }) });
      const el = $('gateResetSuccess');
      if (el) { el.textContent = '✅ Contraseña actualizada. Ahora puedes iniciar sesión.'; el.style.display = ''; }
      const err = $('gateResetError');
      if (err) err.style.display = 'none';
      window._resetData = null;
      _gateSetBusy('gateResetBtn', false);
      setTimeout(() => window.gateShowLogin(), 1500);
    } catch(e) {
      _gateSetBusy('gateResetBtn', false);
      const el = $('gateResetError');
      if (el) { el.textContent = e.message; el.style.display = ''; }
    }
  };
  window.gateLogin = async function() {
    _gateSetBusy('gateLoginBtn', true, 'Ingresando…');
    try {
      const user = $('gateLoginUser').value.trim();
      const pass = $('gateLoginPass').value.trim();
      if (!user || !pass) { $('gateLoginError').textContent = 'Completa todos los campos'; $('gateLoginError').style.display = ''; _gateSetBusy('gateLoginBtn', false); return; }
      const remember = !!($('gateRemember') && $('gateRemember').checked);
      const result = await loginUser(user, pass, remember);
      setCurrentUser(result.user, remember);
      updateUserBtn();
      $('authGateOverlay').classList.add('hidden');
      showToast(`✨ ¡Bienvenido, ${result.user.username}!`, 'success');
      if (window._onAuthCallback) { window._onAuthCallback(result.user); window._onAuthCallback = null; }
      refreshAulaData();
      _gateSetBusy('gateLoginBtn', false);
    } catch(e) {
      _gateSetBusy('gateLoginBtn', false);
      $('gateLoginError').textContent = e.message;
      $('gateLoginError').style.display = '';
    }
  };
  window.gateRegister = async function() {
    _gateSetBusy('gateRegisterBtn', true, 'Registrando…');
    try {
      const email = $('gateRegEmail').value.trim();
      const user = $('gateRegUser').value.trim();
      const pass = $('gateRegPass').value.trim();
      if (!email || !user || !pass) { $('gateRegError').textContent = 'Completa todos los campos'; $('gateRegError').style.display = ''; _gateSetBusy('gateRegisterBtn', false); return; }
      await registerUser(email, user, pass);
      const result = await loginUser(user, pass);
      setCurrentUser(result.user);
      updateUserBtn();
      $('authGateOverlay').classList.add('hidden');
      showToast(`✨ ¡Bienvenido, ${result.user.username}!`, 'success');
      if (window._onAuthCallback) { window._onAuthCallback(result.user); window._onAuthCallback = null; }
      refreshAulaData();
      _gateSetBusy('gateRegisterBtn', false);
    } catch(e) {
      _gateSetBusy('gateRegisterBtn', false);
      $('gateRegError').textContent = e.message;
      $('gateRegError').style.display = '';
    }
  };

  // ==================== CHAT ====================
  let _chatLastId = 0;
  let _chatInterval = null;

  async function loadChat() {
    try {
      const msgs = await api(`/api/chat?since=${_chatLastId}`);
      const box = $('generalChatBox');
      if (!box) return;
      if (msgs.length === 0 && _chatLastId === 0) {
        box.innerHTML = '<div class="chat-msg bot">💬 Bienvenido al chat general. Inicia sesión para participar.</div>';
        return;
      }
      for (const m of msgs) {
        if (m.id > _chatLastId) _chatLastId = m.id;
        const time = new Date(m.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const div = document.createElement('div');
        div.className = 'chat-msg user';
        div.innerHTML = `<span class="chat-user">${esc(m.username)}</span> ${esc(m.message)} <span class="chat-time">${time}</span>`;
        box.appendChild(div);
      }
      if (msgs.length > 0) box.scrollTop = box.scrollHeight;
    } catch(e) {}
  }

  async function sendChat() {
    const input = $('chatInput');
    const msg = input.value.trim();
    if (!msg) return;
    try {
      await api('/api/chat', {
        method: 'POST',
        body: JSON.stringify({ message: msg })
      });
      input.value = '';
      await loadChat();
    } catch(e) {
      showToast('Error al enviar mensaje: ' + e.message, 'error');
    }
  }

  function initChat() {
    const sendBtn = $('chatSendBtn');
    const input = $('chatInput');
    if (sendBtn) sendBtn.addEventListener('click', sendChat);
    if (input) input.addEventListener('keydown', e => { if (e.key === 'Enter') sendChat(); });
    _chatLastId = 0;
    loadChat();
    if (_chatInterval) clearInterval(_chatInterval);
    _chatInterval = setInterval(() => {
      if (!document.hidden) loadChat();
    }, IS_LOW_END ? 12000 : 5000);
  }

  // ==================== SCHEDULED CALLS ====================
  async function loadCalls() {
    const list = $('scheduledCallsList');
    if (!list) return;
    try {
      const calls = await api('/api/calls');
      const now = new Date();
      const upcoming = calls.filter(c => new Date(c.scheduled_at) > now).sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at));
      const past = calls.filter(c => new Date(c.scheduled_at) <= now).sort((a, b) => new Date(b.scheduled_at) - new Date(a.scheduled_at));

      let html;
      if (upcoming.length === 0) {
        html = '<div class="call-card"><strong>Reunión semanal</strong><div style="font-size:0.85rem;color:var(--text-secondary);">8/7/2026 10:00</div><div style="font-size:0.85rem;margin-top:0.25rem;">Charlaremos sobre astronomía</div></div>';
      } else {
        html = upcoming.map(c => `
          <div class="call-card">
            <strong>${esc(c.title)}</strong>
            <div style="font-size:0.85rem;color:var(--text-secondary);">${new Date(c.scheduled_at).toLocaleString('es-VE')}</div>
            <div style="font-size:0.85rem;margin-top:0.25rem;">${esc(c.description || '')}</div>
          </div>
        `).join('');
      }

      // Check for calls starting within 15 minutes
      for (const c of calls) {
        const callTime = new Date(c.scheduled_at);
        const diff = (callTime - now) / 1000 / 60;
        if (diff > 0 && diff <= 15) {
          showToast(`📹 "${c.title}" está por comenzar. ¡Únete a la reunión!`, 'info', 15000);
        }
      }

      list.innerHTML = html;
    } catch(e) {
      list.innerHTML = '<div class="call-card"><strong>Reunión semanal</strong><div style="font-size:0.85rem;color:var(--text-secondary);">8/7/2026 10:00</div><div style="font-size:0.85rem;margin-top:0.25rem;">Charlaremos sobre astronomía</div></div>';
    }
  }

  function initScheduledCalls() {
    const list = $('scheduledCallsList');
    if (!list) return;
    loadCalls();
    setInterval(() => { if (!document.hidden) loadCalls(); }, IS_LOW_END ? 120000 : 60000);
    const btn = $('scheduleCallBtn');
    if (btn) {
      btn.addEventListener('click', async () => {
        const title = $('callTitle').value.trim();
        const desc = $('callDesc').value.trim();
        const datetime = $('callDatetime').value;
        if (!title || !datetime) { $('callStatus').textContent = 'Completa título y fecha'; return; }
        try {
          await api('/api/calls', {
            method: 'POST',
            body: JSON.stringify({ title, description: desc, scheduled_at: new Date(datetime).toISOString() })
          });
          $('callTitle').value = '';
          $('callDesc').value = '';
          $('callDatetime').value = '';
          $('callStatus').textContent = '✅ Reunión programada';
          loadCalls();
        } catch(e) {
          $('callStatus').textContent = 'Error: ' + e.message;
        }
      });
    }
  }

  // ==================== SALA DE REUNIÓN ====================
  async function initMeetingRoom() {
    try {
      var r = await fetch(API_URL + '/api/settings');
      var s = await r.json();
      var settings = (s && s.settings) ? s.settings : (s || {});
      var btn = $('meetLink');
      var url = (settings.meet_url || '').trim();
      var msg = (settings.meet_msg || '').trim();
      if (btn) {
        btn.onclick = null;
        if (url && /^https:\/\/meet\.google\.com\//.test(url)) {
          btn.href = url;
        } else {
          btn.href = 'javascript:void(0)';
          btn.onclick = function(e) {
            e.preventDefault();
            showToast('No hay enlace de reunion configurado todavia', 'error');
          };
        }
      }
      var roomMeta = $('meetRoomMeta');
      if (roomMeta) roomMeta.textContent = msg || 'Únete con el enlace de abajo — la sala está disponible en cualquier momento';
    } catch(e) {}
  }

  // ==================== MARKETPLACE ====================
  var _marketplace = [];
  var _mpCategory = '';

  function formatPrice(val) {
    var n = Number(val || 0);
    if (n === 0) return 'Gratis';
    return '$' + n.toFixed(2);
  }

  function daysSince(dateStr) {
    if (!dateStr) return 999;
    var d = new Date(dateStr);
    if (isNaN(d)) return 999;
    return Math.floor((Date.now() - d.getTime()) / 86400000);
  }

  function mpCatColor(cat) {
    return '#ffffff';
  }

  function mpCatIcon(cat) {
    return cat === 'Telescopios' ? '🔭' : cat === 'Libros' ? '📖' : cat === 'Accesorios' ? '🔧' : cat === 'Instrumentos' ? '🎯' : cat === 'Fotos' ? '📸' : '📦';
  }

  async function loadMarketplace() {
    try {
      var r = await fetch(API_URL + '/api/marketplace');
      var data = await r.json();
      _marketplace = Array.isArray(data) ? data : (data.value || data || []);
      renderMpChips();
      renderMarketplace();
      var grid = $('marketplaceGrid');
      if (grid) grid.onclick = function(e) {
        var card = e.target.closest('.mp-card');
        if (card) openMpDetail(parseInt(card.dataset.mpid));
      };
    } catch(e) { showToast('⚠️ Error al cargar marketplace', 'error'); }
  }

  function renderMpChips() {
    var container = $('mpCategoryChips');
    if (!container) return;
    var counts = {};
    _marketplace.forEach(function(p) {
      var c = p.category || 'Otros';
      counts[c] = (counts[c] || 0) + 1;
    });
    var html = '<button class="mp-cat-chip' + (!_mpCategory ? ' active' : '') + '" data-cat="" onclick="setMpCategory(\'\')" style="background:var(--bg-card);color:var(--text-primary);border:1px solid var(--border);">📦 Todos (' + _marketplace.length + ')</button>';
    Object.keys(counts).sort().forEach(function(cat) {
      var cc = mpCatColor(cat);
      html += '<button class="mp-cat-chip' + (_mpCategory === cat ? ' active' : '') + '" data-cat="' + esc(cat) + '" onclick="setMpCategory(\'' + esc(cat) + '\')" style="background:' + cc + '15;color:' + cc + ';border:1px solid ' + cc + '33;">' + mpCatIcon(cat) + ' ' + esc(cat) + ' (' + counts[cat] + ')</button>';
    });
    container.innerHTML = html;
  }

  function renderMarketplace() {
    var grid = $('marketplaceGrid');
    if (!grid) return;
    var q = ($('mpSearch')?.value || '').toLowerCase();
    var sort = $('mpSort')?.value || 'newest';
    var cat = _mpCategory;
    var items = _marketplace.filter(function(p) {
      if (q && !(p.title||'').toLowerCase().includes(q) && !(p.description||'').toLowerCase().includes(q)) return false;
      if (cat && (p.category||'').toLowerCase() !== cat.toLowerCase()) return false;
      return true;
    });
    if (sort === 'price_asc') items.sort(function(a,b){ return (a.price||0) - (b.price||0); });
    else if (sort === 'price_desc') items.sort(function(a,b){ return (b.price||0) - (a.price||0); });
    else items.sort(function(a,b){ return (a.created_at||'') > (b.created_at||'') ? -1 : 1; });
    if (!items.length) {
      grid.innerHTML = '<div class="empty-state"><div class="icon">🛒</div><h3>No hay productos disponibles</h3><p style="color:var(--text-secondary);">Pronto habrá nuevos productos astronómicos.</p></div>';
      var count = $('mpCount'); if (count) count.textContent = '0 productos';
      return;
    }
    grid.innerHTML = items.map(function(p) {
      var cc = mpCatColor(p.category);
      var isNew = daysSince(p.created_at) <= 7;
      var badge = isNew ? '<span class="mp-badge-new">🆕 Nuevo</span>' : '';
      var imgHtml = p.image_url
        ? '<img class="mp-card-img" src="' + escAttr(driveImg(p.image_url)) + '" alt="" onerror="this.style.display=\'none\'">'
        : '<div class="mp-card-img mp-card-img-placeholder">' + mpCatIcon(p.category) + '</div>';
      var methods = '';
      if (p.payment_methods) {
        try { var pm = typeof p.payment_methods === 'string' ? JSON.parse(p.payment_methods) : p.payment_methods; if (Array.isArray(pm) && pm.length) methods = '<div class="mp-card-methods">' + pm.slice(0,3).map(function(m){ return '<span class="mp-chip-sm">' + esc(m) + '</span>'; }).join('') + (pm.length > 3 ? '<span class="mp-chip-sm">+' + (pm.length-3) + '</span>' : '') + '</div>'; } catch(e) {}
      }
      var days = daysSince(p.created_at);
      var timeStr = days === 0 ? 'Hoy' : days === 1 ? 'Ayer' : 'Hace ' + days + 'd';
      return '<div class="mp-card" data-mpid="' + p.id + '">' +
        imgHtml + badge +
        '<div class="mp-card-body"><div class="mp-card-top"><span class="mp-card-cat" style="background:' + cc + '22;color:' + cc + '">' + mpCatIcon(p.category) + ' ' + esc(p.category||'General') + '</span>' +
        '<span class="mp-card-price">' + formatPrice(p.price) + '</span></div>' +
        '<h4 class="mp-card-title">' + esc(p.title) + '</h4>' +
        '<p class="mp-card-desc">' + esc((p.description||'').substring(0,90)) + (p.description&&p.description.length>90?'...':'') + '</p>' +
        methods +
        '<div class="mp-card-footer"><span>👤 ' + esc(p.seller||'Anónimo') + '</span><span>' + timeStr + '</span></div></div></div>';
    }).join('');
    var count = $('mpCount'); if (count) count.textContent = items.length + ' producto' + (items.length !== 1 ? 's' : '');
  }

  function openMpDetail(id) {
    var p = _marketplace.find(function(x){ return x.id === id; });
    if (!p) return;
    var body = $('mpDetailBody');
    var cc = mpCatColor(p.category);
    var imgHtml = p.image_url
      ? '<img class="mp-modal-img" src="' + escAttr(driveImg(p.image_url)) + '" alt="" onerror="this.style.display=\'none\'" style="cursor:zoom-in" onclick="window.open(this.src,\'' + '_blank' + '\')">'
      : '';
    var methodsHtml = '';
    if (p.payment_methods) {
      try {
        var pm = typeof p.payment_methods === 'string' ? JSON.parse(p.payment_methods) : p.payment_methods;
        if (Array.isArray(pm) && pm.length) {
          methodsHtml = '<div class="mp-modal-block"><div class="mp-modal-label">💳 Formas de pago</div><div class="mp-chips">' +
            pm.map(function(m){ return '<span class="mp-chip">' + esc(m) + '</span>'; }).join('') + '</div></div>';
        }
      } catch(e) {}
    }
    var notesHtml = '';
    if (p.payment_notes && p.payment_notes.trim()) {
      notesHtml = '<div class="mp-modal-block"><div class="mp-modal-label">📝 Notas de pago</div><div class="mp-notes">' + esc(p.payment_notes).replace(/\n/g,'<br>') + '</div></div>';
    }
    var days = daysSince(p.created_at);
    var dateStr = p.created_at ? new Date(p.created_at).toLocaleDateString('es-VE', {day:'numeric', month:'long', year:'numeric'}) : '';
    var daysText = days === 0 ? 'Publicado hoy' : days === 1 ? 'Publicado ayer' : 'Publicado hace ' + days + ' días';
    var sellerName = esc(p.seller || 'Anónimo');
    var phone = (p.seller_phone || '').replace(/[^0-9+]/g, '');
    var phoneHtml = phone ? '<div class="mp-modal-block"><div class="mp-modal-label">📱 Contacto</div><p style="margin:0;font-weight:500">' + esc(phone) + '</p></div>' : '';
    var waMsg = encodeURIComponent('Hola! Estoy interesado en: ' + (p.title||'') + ' ($' + Number(p.price||0).toFixed(2) + ')');
    var waUrl = phone
      ? 'https://wa.me/' + phone.replace(/^\+/, '') + '?text=' + waMsg
      : 'https://wa.me/584242102123?text=' + waMsg;
    body.innerHTML =
      imgHtml +
      '<div class="mp-modal-content">' +
        '<div class="mp-modal-top">' +
          '<div><span class="mp-card-cat" style="background:' + cc + '22;color:' + cc + ';margin-bottom:.4rem;display:inline-block">' + mpCatIcon(p.category) + ' ' + esc(p.category||'General') + '</span>' +
          '<h3 class="mp-modal-title">' + esc(p.title) + '</h3></div>' +
          '<div class="mp-modal-price">' + formatPrice(p.price) + '</div>' +
        '</div>' +
        '<div class="mp-modal-block"><div class="mp-modal-label">📋 Descripción</div><p class="mp-modal-desc">' + esc(p.description||'Sin descripción') + '</p></div>' +
        '<div class="mp-modal-block"><div class="mp-modal-label">👤 Vendedor</div><p style="margin:0;font-weight:600">' + sellerName + '</p></div>' +
        phoneHtml +
        methodsHtml + notesHtml +
        '<div class="mp-modal-meta">📅 ' + daysText + (dateStr ? ' · ' + dateStr : '') + '</div>' +
        '<div class="mp-modal-actions">' +
          '<a href="' + waUrl + '" target="_blank" class="btn btn-whatsapp">💬 Contactar vendedor</a>' +
          '<button class="btn btn-secondary" onclick="closeMpDetail()">Cerrar</button>' +
        '</div>' +
      '</div>';
    $('mpDetailModal').classList.add('open');
  }

  window.openMpDetail = openMpDetail;
  window.closeMpDetail = function closeMpDetail() { $('mpDetailModal').classList.remove('open'); };
  window.renderMarketplace = renderMarketplace;
  window.setMpCategory = function setMpCategory(cat) {
    _mpCategory = _mpCategory === cat ? '' : cat;
    document.querySelectorAll('.mp-cat-chip').forEach(function(c){ c.classList.toggle('active', c.dataset.cat === _mpCategory && _mpCategory); });
    renderMarketplace();
  };

  // ==================== SUPPORT TICKETS ====================
  function initSupportTickets() {
    const btn = $('sendTicketBtn');
    if (btn) {
      btn.addEventListener('click', async () => {
        const email = $('ticketEmail').value.trim();
        const subject = $('ticketSubject').value.trim();
        const message = $('ticketMessage').value.trim();
        if (!email || !subject || !message) { $('ticketStatus').textContent = 'Completa todos los campos'; return; }
        try {
          const cur = getCurrentUser();
          await api('/api/support', {
            method: 'POST',
            body: JSON.stringify({ username: cur ? cur.username : null, email, subject, message })
          });
          $('ticketEmail').value = '';
          $('ticketSubject').value = '';
          $('ticketMessage').value = '';
          $('ticketStatus').textContent = '✅ Ticket enviado. Te responderemos pronto.';
          showToast('📨 Ticket de soporte enviado', 'success');
        } catch(e) {
          $('ticketStatus').textContent = 'Error: ' + e.message;
        }
      });
    }
    loadSupportTickets();
  }

  async function loadSupportTickets() {
    const list = $('ticketsList');
    if (!list) return;
    const user = getCurrentUser();
    if (!user || user.role !== 'admin') {
      list.innerHTML = '<p style="color:var(--text-secondary);">Los tickets son gestionados por el equipo. Envía el tuyo arriba y te responderemos.</p>';
      return;
    }
    try {
      const tickets = await api('/api/support');
      if (tickets.length === 0) { list.innerHTML = '<p style="color:var(--text-secondary);">No hay tickets.</p>'; return; }
      let html = '';
      for (const t of tickets) {
        const statusColors = { 'abierto': 'var(--success)', 'en progreso': 'var(--accent)', 'resuelto': 'var(--info)', 'cerrado': 'var(--text-secondary)' };
        html += `<div style="border:1px solid var(--border);border-radius:var(--radius-sm);padding:0.75rem;margin-bottom:0.5rem;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">
            <strong>${esc(t.subject)}</strong>
            <span style="font-size:0.8rem;color:${statusColors[t.status] || 'var(--text-secondary)'};">${esc(t.status)}</span>
          </div>
          <div style="font-size:0.85rem;color:var(--text-secondary);margin:0.25rem 0;">
            ${esc(t.email)} ${t.username ? '· @' + esc(t.username) : ''} · ${new Date(t.created_at).toLocaleDateString()}
          </div>
          <p style="font-size:0.9rem;margin:0.25rem 0;">${esc(t.message)}</p>
          <div style="border-top:1px solid var(--border);margin-top:0.5rem;padding-top:0.5rem;">`;
        if (t.replies && t.replies.length > 0) {
          for (const r of t.replies) {
            html += `<div style="font-size:0.85rem;padding:0.25rem 0;color:var(--accent);">🛡️ ${esc(r.admin_username)}: ${esc(r.message)}</div>`;
          }
        }
        html += `<div style="display:flex;gap:0.5rem;margin-top:0.5rem;">
          <input class="form-input" type="text" id="ticketReply_${t.id}" placeholder="Responder..." style="flex:1;font-size:0.85rem;">
          <button class="btn btn-sm btn-primary" onclick="window.ticketReply(${t.id})">Enviar</button>
        </div>
        <div style="display:flex;gap:0.5rem;margin-top:0.25rem;">
          <select class="form-input" id="ticketStatus_${t.id}" style="font-size:0.85rem;width:auto;">
            <option value="abierto" ${t.status==='abierto'?'selected':''}>Abierto</option>
            <option value="en progreso" ${t.status==='en progreso'?'selected':''}>En progreso</option>
            <option value="resuelto" ${t.status==='resuelto'?'selected':''}>Resuelto</option>
            <option value="cerrado" ${t.status==='cerrado'?'selected':''}>Cerrado</option>
          </select>
          <button class="btn btn-sm btn-secondary" onclick="window.ticketUpdateStatus(${t.id})">Actualizar</button>
        </div>
        </div></div>`;
      }
      list.innerHTML = html;
    } catch(e) {
      list.innerHTML = '<p style="color:var(--text-secondary);">Error al cargar tickets.</p>';
    }
  }

  window.ticketReply = async function(id) {
    const el = $('ticketReply_' + id);
    if (!el) return;
    try {
      const msg = el.value.trim();
      if (!msg) return;
      await api('/api/support/' + id + '/reply', { method: 'POST', body: JSON.stringify({message: msg}) });
      el.value = '';
      loadSupportTickets();
    } catch(e) { showToast(e.message, 'error'); }
  };
  window.ticketUpdateStatus = async function(id) {
    try {
      const el = $('ticketStatus_' + id);
      if (!el) return;
      await api('/api/support/' + id + '/status', { method: 'POST', body: JSON.stringify({status: el.value}) });
      loadSupportTickets();
    } catch(e) { showToast(e.message, 'error'); }
  };

  // ==================== BLOCKED USERS ====================
  function initBlockedUsers() {
    const btn = $('blockUserBtn');
    if (btn) {
      btn.addEventListener('click', async () => {
        const username = $('blockUsername').value.trim();
        if (!username) return;
        try {
          await api('/api/blocked', {
            method: 'POST',
            body: JSON.stringify({ username })
          });
          $('blockUsername').value = '';
          showToast(`🚫 Usuario "${username}" bloqueado`, 'success');
          loadBlockedUsers();
        } catch(e) {
          showToast('Error: ' + e.message, 'error');
        }
      });
    }
    loadBlockedUsers();
  }

  async function loadBlockedUsers() {
    const list = $('blockedUsersList');
    if (!list) return;
    try {
      const blocked = await api('/api/blocked');
      if (blocked.length === 0) { list.innerHTML = '<p style="color:var(--text-secondary);">No hay usuarios bloqueados.</p>'; return; }
      list.innerHTML = '';
      for (const b of blocked) {
        const div = document.createElement('div');
        div.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:0.5rem;border:1px solid var(--border);border-radius:var(--radius-sm);margin-bottom:0.3rem;';
        div.innerHTML = `<span>🚫 <strong>${b.username}</strong> <span style="font-size:0.8rem;color:var(--text-secondary);">por ${b.blocked_by} · ${new Date(b.blocked_at).toLocaleDateString()}</span></span>`;
        const btn = document.createElement('button');
        btn.className = 'btn btn-sm btn-secondary';
        btn.textContent = 'Desbloquear';
        btn.dataset.username = b.username;
        btn.addEventListener('click', async () => {
          try { await api('/api/blocked/'+encodeURIComponent(btn.dataset.username), { method:'DELETE' }); loadBlockedUsers(); showToast('✅ Usuario desbloqueado','success'); } catch(e) { showToast(e.message,'error'); }
        });
        div.appendChild(btn);
        list.appendChild(div);
      }
    } catch(e) {
      list.innerHTML = '<p style="color:var(--text-secondary);">Error al cargar.</p>';
    }
  }

  // ==================== GLOBAL SEARCH (API) ====================
  function initSearch() {
    const searchBtn = $('globalSearchBtn');
    const searchInput = $('globalSearch');
    if (searchBtn) searchBtn.addEventListener('click', performGlobalSearch);
    if (searchInput) searchInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') performGlobalSearch();
      if (e.key === 'Escape') { e.target.value = ''; closeSearchOverlay(); }
    });
  }

  function createSearchOverlay() {
    if ($('searchOverlay')) return;
    const overlay = document.createElement('div');
    overlay.id = 'searchOverlay';
    overlay.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,.7);backdrop-filter:blur(8px);z-index:9998;align-items:flex-start;justify-content:center;padding-top:10vh;';
    overlay.innerHTML = `
      <div style="width:100%;max-width:600px;margin:0 1rem;background:var(--bg-card);border:1px solid var(--border);border-radius:16px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.5);">
        <div style="padding:1rem;border-bottom:1px solid var(--border);display:flex;gap:.5rem;align-items:center;">
          <span style="font-size:1.2rem;">🔍</span>
          <input type="text" id="searchOverlayInput" placeholder="Buscar en tienda, biblioteca, cursos, noticias..." style="flex:1;background:none;border:none;color:var(--text-primary);font-size:1rem;outline:none;">
          <button onclick="closeSearchOverlay()" style="background:none;border:none;color:var(--text-secondary);cursor:pointer;font-size:1.2rem;">✕</button>
        </div>
        <div id="searchResults" style="max-height:50vh;overflow-y:auto;padding:.5rem;">
          <div style="text-align:center;padding:2rem;color:var(--text-secondary);font-size:.85rem;">Escribe al menos 2 caracteres para buscar</div>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    overlay.addEventListener('click', e => { if (e.target === overlay) closeSearchOverlay(); });
    const input = overlay.querySelector('#searchOverlayInput');
    let debounce;
    input.addEventListener('input', () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        const q = input.value.trim();
        if (q.length >= 2) fetchSearchResults(q);
        else $('searchResults').innerHTML = '<div style="text-align:center;padding:2rem;color:var(--text-secondary);font-size:.85rem;">Escribe al menos 2 caracteres para buscar</div>';
      }, 300);
    });
    return input;
  }

  window.closeSearchOverlay = function() {
    const o = $('searchOverlay');
    if (o) o.style.display = 'none';
  };

  async function performGlobalSearch() {
    const q = $('globalSearch').value.trim();
    if (!q) return;
    const input = createSearchOverlay();
    const overlay = $('searchOverlay');
    overlay.style.display = 'flex';
    input.value = q;
    input.focus();
    fetchSearchResults(q);
  }

  async function fetchSearchResults(q) {
    const container = $('searchResults');
    container.innerHTML = '<div style="text-align:center;padding:1.5rem;color:var(--text-secondary);"><div style="font-size:1.5rem;margin-bottom:.5rem;">⏳</div>Buscando...</div>';
    try {
      const data = await api('/api/search?q=' + encodeURIComponent(q));
      const results = (data.results || []).filter(r => r.type !== 'evento');
      if (!results.length) {
        container.innerHTML = '<div style="text-align:center;padding:2rem;color:var(--text-secondary);font-size:.85rem;">❌ No se encontraron resultados para "' + esc(q) + '"</div>';
        return;
      }
      const typeIcons = { marketplace: '🛒', biblioteca: '📖', curso: '🎓', noticia: '📰' };
      const typeLabels = { marketplace: 'Tienda', biblioteca: 'Biblioteca', curso: 'Cursos', noticia: 'Noticias' };
      const typeTabs = { marketplace: 'tab13', biblioteca: 'tab2', curso: 'tab2', noticia: 'tab6' };
      container.innerHTML = results.map(r => {
        const icon = typeIcons[r.type] || '📄';
        const label = typeLabels[r.type] || r.type;
        const tab = typeTabs[r.type] || 'tab1';
        return '<div class="search-result-item" data-tab="' + tab + '" style="padding:.75rem 1rem;border-bottom:1px solid var(--border);cursor:pointer;transition:background .15s;display:flex;gap:.75rem;align-items:flex-start;">' +
          '<span style="font-size:1.3rem;flex-shrink:0;margin-top:.1rem;">' + icon + '</span>' +
          '<div style="flex:1;min-width:0;">' +
            '<div style="display:flex;align-items:center;gap:.4rem;margin-bottom:.15rem;">' +
              '<span style="font-size:.6rem;padding:1px 6px;border-radius:6px;background:rgba(255,255,255,.1);color:#ffffff;font-weight:600;">' + label + '</span>' +
              '<strong style="font-size:.88rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(r.title) + '</strong>' +
            '</div>' +
            '<p style="font-size:.78rem;color:var(--text-secondary);margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc((r.description||'').substring(0, 120)) + '</p>' +
          '</div>' +
          '<span style="font-size:.75rem;color:var(--text-secondary);flex-shrink:0;">→</span>' +
        '</div>';
      }).join('');
      container.querySelectorAll('.search-result-item').forEach(item => {
        item.addEventListener('mouseenter', () => item.style.background = 'rgba(255,255,255,.03)');
        item.addEventListener('mouseleave', () => item.style.background = '');
        item.addEventListener('click', () => {
          const tab = item.dataset.tab;
          closeSearchOverlay();
          $('globalSearch').value = '';
          const btn = qs('.tab-btn[data-tab="' + tab + '"]');
          if (btn) btn.click();
        });
      });
    } catch(e) {
      container.innerHTML = '<div style="text-align:center;padding:2rem;color:var(--danger);font-size:.85rem;">Error al buscar: ' + esc(e.message) + '</div>';
    }
  }

  // ==================== ABOUT / QUIÉNES SOMOS (tab16) ====================
  function initAboutPage() {
    const tab = qs('.tab-btn[data-tab="tab16"]');
    if (tab) tab.addEventListener('click', loadAboutPage);
  }

  async function loadAboutPage() {
    try {
      const data = await api('/api/settings');
      const settings = (data && data.settings) ? data.settings : (data || {});
      if (settings.about_title) $('aboutTitle').textContent = settings.about_title;
      if (settings.about_content) {
        $('aboutContent').innerHTML = settings.about_content.replace(/\n/g, '<br>');
      } else {
        $('aboutContent').innerHTML = `
          <p><strong>Astronomía Caracas</strong> es una comunidad dedicada a la promoción de la astronomía y la ciencia en Venezuela.</p>
          <p>Fundamos este portal con el objetivo de acercar el espacio a todos los estudiantes y entusiastas a través de herramientas interactivas, cursos gratuitos, recursos educativos y una comunidad activa.</p>
          <p>Nuestro equipo está compuesto por profesores, astrónomos amateur y desarrolladores comprometidos con la educación científica.</p>
          <p style="margin-top:1rem;"><strong>🌍 Nuestra misión:</strong> Inspirar la próxima generación de astrónomos venezolanos.</p>
          <p><strong>📧 Contacto:</strong> <a href="https://wa.me/584242102123" target="_blank" style="color:var(--accent);">WhatsApp</a></p>
        `;
      }
    } catch(e) {
      $('aboutContent').innerHTML = '<p>Error al cargar información.</p>';
    }
  }

  // ==================== PUSH NOTIFICATIONS ====================
  function initPushNotifications() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  // ==================== BACK TO TOP ====================
  function initBackToTop() {
    const btn = $('backToTopBtn');
    if (!btn) return;
    window.addEventListener('scroll', () => {
      btn.classList.toggle('visible', window.scrollY > 400);
    });
    btn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  // ==================== SHOOTING STARS ====================
  function createShootingStar() {
    const star = document.createElement('div');
    star.style.cssText = `
      position:fixed; width:3px; height:3px; background:white; border-radius:50%;
      pointer-events:none; z-index:9999;
      left:${Math.random() * 80 + 10}%; top:${Math.random() * 40 + 5}%;
      animation: shoot 1s ease-out forwards;
    `;
    document.body.appendChild(star);
    setTimeout(() => star.remove(), 1200);
  }

  // ==================== WELCOME ====================
  function showWelcome() {
    const hora = new Date().getHours();
    let saludo = 'Buenos días';
    if (hora >= 12 && hora < 18) saludo = 'Buenas tardes';
    else if (hora >= 18) saludo = 'Buenas noches';
    setTimeout(() => showToast(`✨ ${saludo}, bienvenido a Astronomía Caracas`, 'success'), 1500);
  }

  // ==================== INIT ====================
  (async function init() {
    if (APP.state.biblioteca.length === 0 && DATA.bibliotecaSample) {
      APP.state.biblioteca = DATA.bibliotecaSample.map((d, i) => ({
        ...d, id: 'sample_' + i, date: d.date || new Date().toLocaleDateString('es-VE')
      }));
    }

    // Restore session token from previous page load
    const savedUser = getCurrentUser();
    if (savedUser) {
      try { _authToken = localStorage.getItem('astronomia_auth_token') || sessionStorage.getItem('astronomia_auth_token'); } catch(e) {}
    }

    initLoginGate();
    initTabs();
    initScrollNav();
    loadState();
    checkDailyReset();
    initTheme();
    initUserBtn();
    updateUserBtn();
    initBackToTop();
    initWelcomeGreeting();

    // Diferir carga pesada para que el primer pintado sea rápido en gama baja
    const defer = (fn) => {
      if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 1500 });
      else setTimeout(fn, 100);
    };
    const deferAsync = (fn) => {
      if (window.requestIdleCallback) requestIdleCallback(() => fn(), { timeout: 3000 });
      else setTimeout(() => fn(), 200);
    };

    defer(() => {
      initRobot();
      initGravitySim();
      initSolarSystem();
      initGame();
    });
    defer(() => {
      initCalculators();
      initAgeWeight();
      initPlanetGrid();
      initComparativa();
      showPlanetDetail((DATA.planetas && (DATA.planetas.find(p=>p.name==='Tierra')||DATA.planetas[0]) || {}).name);
      initAIChat();
      initQuiz();
    });
    deferAsync(async () => {
      await loadCursosFromAPI();
      initAulaVirtual();
      initAulaSubTabs();
    });
    deferAsync(async () => {
      await initNotifications();
      initSpaceHistory();
      initRandomSpace();
      initFacts();
    });
    deferAsync(async () => {
      await initBiblioteca();
      initChat();
      initScheduledCalls();
      initSupportTickets();
      initBlockedUsers();
    });
    defer(() => {
      const goBtn = $('goToBibliotecaBtn');
      if (goBtn) {
        goBtn.addEventListener('click', () => {
          const tab = qs('.tab-btn[data-tab="tab2"]');
          if (tab) tab.click();
          switchAulaTab('biblioteca');
        });
      }
      initSearch();
      initAboutPage();
      initPushNotifications();
    });

    initPlanetGrid();
    initComparativa();
    renderGallery();
    deferAsync(async () => {
      try {
        const v = await api('/api/visits');
        if (Array.isArray(v)) {
          const today = new Date().toISOString().slice(0, 10);
          APP.state.visitas.total = v.reduce((s, d) => s + (d.count || 0), 0);
          const todays = v.find(d => String(d.date || '').slice(0, 10) === today);
          APP.state.visitas.hoy = todays ? (todays.count || 0) : 0;
        } else if (v && typeof v === 'object') {
          APP.state.visitas.total = v.total || 0;
          APP.state.visitas.hoy = v.today || 0;
        }
      } catch(e) {}
      await renderNews();
      await renderRanking();
      await renderGameRanking();
      renderEvents();
      renderMissions();
      rotateEfemerides();
      drawMoon();

      setInterval(rotateEfemerides, IS_LOW_END ? 20000 : 10000);
      setInterval(drawMoon, 3600000);
      if (!BADGE_END) setInterval(createShootingStar, 8000);

      loadAPOD();
      await countVisit();
      updateVisitDisplay();
    });

    setTimeout(showWelcome, 1200);

    document.body.addEventListener('click', () => {
      // first click to enable audio
    }, { once: true });
  })();

})();

