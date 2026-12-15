/* =========================================================
   data.js — IndexedDB, Cover Compression, AO3 + LoL RPF
   Official Tag Dictionary, AO3 HTML Parser & WIP Updater
   ========================================================= */

const DB_NAME = 'WiredLainFicLibraryDB';
const DB_VERSION = 1;

const DEFAULT_SETTINGS = {
  appName: 'my fic library ♡',
  coverStamp: '♡ personal archive ♡',
  darkMode: false,
  themeFont: 'clean',
  fontScope: 'reading',
  viewMode: 'list',
  sortBy: 'recent',
  readerTheme: 'pink',
  readerFontSize: 17,
  readerLineHeight: 1.72,
  readerMargins: 18,
  readerDim: 0,
  collapseNotes: true,
  pinEnabled: false,
  pinCode: '',
  pinAutoLock: 'immediate',
  lastBackupAt: null
};

/* ---------- Official AO3 & League of Legends RPF Tags ---------- */
const OFFICIAL_TAGS = {
  fandoms: [
    { tag: 'League of Legends (Video Game) RPF', aliases: 'lol rpf lck t1 geng esports' },
    { tag: 'League of Legends RPF', aliases: 'lol rpf lck' },
    { tag: 'League of Legends', aliases: 'lol game' },
    { tag: 'LCK RPF', aliases: 'korean lol league' },
    { tag: 'T1 (Esports) RPF', aliases: 'skt zofgk dofgk faker' },
    { tag: 'Gen.G (Esports) RPF', aliases: 'geng chovy' },
    { tag: 'Esports RPF', aliases: 'pro gamer' },
    { tag: 'Arcane: League of Legends (Cartoon 2021)', aliases: 'arcane lol' },
    { tag: 'Original Work', aliases: 'oc original' },
    { tag: 'Genshin Impact (Video Game)', aliases: 'genshin' },
    { tag: 'Honkai: Star Rail (Video Game)', aliases: 'hsr star rail' },
    { tag: 'Jujutsu Kaisen (Manga)', aliases: 'jjk' },
    { tag: 'Haikyuu!!', aliases: 'hq volleyball' }
  ],
  characters: [
    { tag: 'Lee "Faker" Sang-hyeok', aliases: 'faker sanghyeok t1 skt mid' },
    { tag: 'Jeong "Chovy" Ji-hoon', aliases: 'chovy jihoon geng mid' },
    { tag: 'Lee "Gumayusi" Min-hyeong', aliases: 'guma gumayusi minhyeong t1 adc' },
    { tag: 'Ryu "Keria" Min-seok', aliases: 'keria minseok t1 sup support' },
    { tag: 'Choi "Zeus" Woo-je', aliases: 'zeus wooje t1 hle top' },
    { tag: 'Mun "Oner" Hyeon-jun', aliases: 'oner hyeonjun t1 jg jungle' },
    { tag: 'Choi "Doran" Hyeon-joon', aliases: 'doran hyeonjoon t1 geng hle top' },
    { tag: 'Han "Peanut" Wang-ho', aliases: 'peanut wangho hle geng jg' },
    { tag: 'Park "Ruler" Jae-hyuk', aliases: 'ruler jaehyuk geng jdg adc' },
    { tag: 'Kim "Deft" Hyuk-kyu', aliases: 'deft hyukkyu kt drx adc' },
    { tag: 'Kim "Canyon" Geon-bu', aliases: 'canyon geonbu geng dk jg' },
    { tag: 'Heo "ShowMaker" Su', aliases: 'showmaker su dk mid' },
    { tag: 'Son "Lehends" Si-woo', aliases: 'lehends siwoo geng kt sup' },
    { tag: 'Kim "Kiin" Gi-in', aliases: 'kiin giin geng top' },
    { tag: 'Kim "Peyz" Su-hwan', aliases: 'peyz suhwan geng adc' },
    { tag: 'Yoo "Delight" Hwan-joong', aliases: 'delight hwanjoong hle geng sup' },
    { tag: 'Park "Viper" Do-hyeon', aliases: 'viper dohyeon hle adc' },
    { tag: 'Kim "Zeka" Geon-woo', aliases: 'zeka geonwoo hle mid' },
    { tag: 'Cho "BeryL" Geon-hee', aliases: 'beryl geonhee drx dk sup' },
    { tag: 'Kwak "Bdd" Bo-seong', aliases: 'bdd boseong kt mid' },
    { tag: 'Seo "Kanavi" Jin-hyeok', aliases: 'kanavi jinhyeok jdg jg' },
    { tag: 'Lee "Scout" Ye-chan', aliases: 'scout yechan lng edg mid' },
    { tag: 'Park "Teddy" Jin-seong', aliases: 'teddy jinseong t1 adc' },
    { tag: 'Moon "Cuzz" Woo-chan', aliases: 'cuzz woochan kt jg' },
    { tag: 'Kim "Khan" Dong-ha', aliases: 'khan dongha top' },
    { tag: 'Bae "Bang" Jun-sik', aliases: 'bang junsik skt' },
    { tag: 'Lee "Wolf" Jae-wan', aliases: 'wolf jaewan skt' },
    { tag: 'Bae "Bengi" Seong-woong', aliases: 'bengi seongwoong skt' },
    { tag: 'Kim "kkOma" Jeong-gyun', aliases: 'kkoma coach t1' },
    { tag: 'Im "Tom" Jae-hyeon', aliases: 'tom coach t1' },
    { tag: 'Martin "Rekkles" Larsson', aliases: 'rekkles t1a fnc' },
    { tag: 'Rasmus "Caps" Winther', aliases: 'caps g2 mid' },
    { tag: 'Kang "TheShy" Seung-lok', aliases: 'theshy ig wbg top' },
    { tag: 'Song "Rookie" Eui-jin', aliases: 'rookie mid' },
    { tag: 'Zhuo "Knight" Ding', aliases: 'knight blg jdg mid' },
    { tag: 'Chen "Bin" Ze-bin', aliases: 'bin blg top' },
    { tag: 'Yu "JackeyLove" Wen-bo', aliases: 'jackeylove tes adc' },
    { tag: 'Tian "Meiko" Ye', aliases: 'meiko tes edg sup' }
  ],
  ships: [
    { tag: 'Jeong "Chovy" Ji-hoon/Lee "Faker" Sang-hyeok', aliases: 'chofaker fachovy chovy/faker faker/chovy' },
    { tag: 'Lee "Gumayusi" Min-hyeong/Ryu "Keria" Min-seok', aliases: 'gumakeria guke guma/keria keria/guma' },
    { tag: 'Choi "Zeus" Woo-je/Mun "Oner" Hyeon-jun', aliases: 'zeoner onerzeus zeus/oner oner/zeus' },
    { tag: 'Choi "Doran" Hyeon-joon/Lee "Faker" Sang-hyeok', aliases: 'dofaker fadoran doran/faker faker/doran' },
    { tag: 'Choi "Doran" Hyeon-joon/Jeong "Chovy" Ji-hoon', aliases: 'dochovy choran doran/chovy chovy/doran' },
    { tag: 'Choi "Doran" Hyeon-joon/Mun "Oner" Hyeon-jun', aliases: 'dooner onerdo doran/oner oner/doran' },
    { tag: 'Han "Peanut" Wang-ho/Lee "Faker" Sang-hyeok', aliases: 'peafaker fapeanut peanut/faker faker/peanut' },
    { tag: 'Kim "Deft" Hyuk-kyu/Lee "Faker" Sang-hyeok', aliases: 'deftfaker fadeft mapo deft/faker faker/deft' },
    { tag: 'Kim "Deft" Hyuk-kyu/Ryu "Keria" Min-seok', aliases: 'deftkeria deft/keria' },
    { tag: 'Han "Peanut" Wang-ho/Jeong "Chovy" Ji-hoon', aliases: 'peachovy peanut/chovy' },
    { tag: 'Jeong "Chovy" Ji-hoon/Park "Ruler" Jae-hyuk', aliases: 'chovyruler chovy/ruler' },
    { tag: 'Jeong "Chovy" Ji-hoon/Son "Lehends" Si-woo', aliases: 'cholehends chovy/lehends' },
    { tag: 'Choi "Zeus" Woo-je/Lee "Faker" Sang-hyeok', aliases: 'zeufaker zeus/faker' },
    { tag: 'Lee "Faker" Sang-hyeok/Mun "Oner" Hyeon-jun', aliases: 'onerfaker oner/faker' },
    { tag: 'Lee "Faker" Sang-hyeok/Ryu "Keria" Min-seok', aliases: 'kerfaker keria/faker' },
    { tag: 'Lee "Faker" Sang-hyeok/Lee "Gumayusi" Min-hyeong', aliases: 'gumafaker guma/faker' },
    { tag: 'Lee "Gumayusi" Min-hyeong/Mun "Oner" Hyeon-jun', aliases: 'gumaoner guma/oner' },
    { tag: 'Choi "Zeus" Woo-je/Ryu "Keria" Min-seok', aliases: 'zeukeria zeus/keria' },
    { tag: 'Choi "Doran" Hyeon-joon/Han "Peanut" Wang-ho', aliases: 'dopeanut doran/peanut' },
    { tag: 'Choi "Doran" Hyeon-joon/Ryu "Keria" Min-seok', aliases: 'dokeria doran/keria' },
    { tag: 'Choi "Doran" Hyeon-joon/Lee "Gumayusi" Min-hyeong', aliases: 'doguma doran/guma' },
    { tag: 'Kim "Canyon" Geon-bu/Heo "ShowMaker" Su', aliases: 'canshow showcan canyon/showmaker' },
    { tag: 'Kim "Canyon" Geon-bu/Jeong "Chovy" Ji-hoon', aliases: 'canchovy canyon/chovy' },
    { tag: 'Kim "Kiin" Gi-in/Jeong "Chovy" Ji-hoon', aliases: 'kiinchovy kiin/chovy' },
    { tag: 'Park "Viper" Do-hyeon/Son "Lehends" Si-woo', aliases: 'viperlehends viper/lehends' },
    { tag: 'Kim "Peyz" Su-hwan/Yoo "Delight" Hwan-joong', aliases: 'peyzdelight peyz/delight' },
    { tag: 'Bae "Bengi" Seong-woong/Lee "Faker" Sang-hyeok', aliases: 'bengifaker bengi/faker' },
    { tag: 'Lee "Gumayusi" Min-hyeong & Ryu "Keria" Min-seok', aliases: 'guke platonic friends' },
    { tag: 'Choi "Zeus" Woo-je & Lee "Faker" Sang-hyeok', aliases: 'zeus faker platonic' },
    { tag: 'Lee "Faker" Sang-hyeok & Ryu "Keria" Min-seok', aliases: 'keria faker platonic' },
    { tag: 'T1 Team & T1 Team', aliases: 'zofgk dofgk t1 team platonic' }
  ],
  tags: [
    'Fluff', 'Domestic Fluff', 'Tooth-Rotting Fluff', 'Angst', 'Angst with a Happy Ending',
    'Hurt/Comfort', 'Emotional Hurt/Comfort', 'Slow Burn', 'Mutual Pining', 'Pining',
    'Idiots in Love', 'Friends to Lovers', 'Enemies to Lovers', 'Rivals to Lovers',
    'Fake/Pretend Relationship', 'Secret Relationship', 'Established Relationship',
    'Getting Together', 'First Kiss', 'First Time', 'Confessions', 'Love Confessions',
    'Only One Bed', 'Sharing a Bed', 'Roommates', 'Cuddling & Snuggling', 'Kissing',
    'Jealousy', 'Possessive Behavior', 'Protective', 'Praise Kink', 'Smut',
    'Plot What Plot/Porn Without Plot', 'Porn with Feelings', 'Fluff and Smut',
    'Angst and Fluff', 'Humor', 'Crack', 'Crack Treated Seriously', 'Chatfic', 'Texting',
    'Social Media', 'KakaoTalk', 'Livestreaming', 'Twitch/Streaming', 'Esports', 'LCK',
    'League of Legends World Championship', 'Post-Worlds', 'MSI', 'Solo Queue',
    'Team House', 'Dorm Life', 'Found Family', 'Teammates', 'Mentorship', 'Canon Compliant',
    'Alternate Universe', 'Alternate Universe - College/University',
    'Alternate Universe - Coffee Shops & Cafés', 'Alternate Universe - Soulmates',
    'Alternate Universe - Fantasy', 'Alternate Universe - Royalty',
    'Alternate Universe - High School', 'Alternate Universe - Office/Work',
    'Alternate Universe - Omegaverse', 'Alpha/Beta/Omega Dynamics',
    'Soulmate-Identifying Marks', 'Hanahaki Disease', 'Time Loop', 'Memory Loss',
    'Sickfic', 'Caretaking', 'Sleepy Cuddles', 'Late Night Conversations',
    'Misunderstandings', 'Miscommunication', 'Communication', 'Happy Ending',
    'Bittersweet Ending', 'Open Ending', 'One Shot', 'Drabble', '5+1 Things',
    'Epistolary', 'Slice of Life', 'Soft'
  ].map((t) => ({ tag: t, aliases: t.toLowerCase() }))
};

/* ---------- IndexedDB Wrapper ---------- */
const DB = {
  db: null,

  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('fics')) db.createObjectStore('fics', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('folders')) db.createObjectStore('folders', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = () => {
        this.db = req.result;
        if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
        resolve(this.db);
      };
      req.onerror = () => reject(req.error);
    });
  },

  async tx(storeName, mode, fn) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(storeName, mode);
      const req = fn(t.objectStore(storeName));
      if (req && typeof req.onsuccess !== 'undefined') {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } else {
        t.oncomplete = () => resolve();
        t.onerror = () => reject(t.error);
      }
    });
  },

  getAll(store) { return this.tx(store, 'readonly', (s) => s.getAll()); },
  get(store, key) { return this.tx(store, 'readonly', (s) => s.get(key)); },
  put(store, val) { return this.tx(store, 'readwrite', (s) => s.put(val)); },
  delete(store, key) { return this.tx(store, 'readwrite', (s) => s.delete(key)); },
  clear(store) { return this.tx(store, 'readwrite', (s) => s.clear()); }
};

/* ---------- Utilities ---------- */
function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function countWords(htmlOrText = '') {
  const plain = String(htmlOrText).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  return plain ? plain.split(' ').length : 0;
}

function formatWords(n = 0) {
  return Number(n || 0).toLocaleString();
}

function estimateMinutes(words = 0) {
  return Math.max(1, Math.round((words || 0) / 230));
}

function textToHtmlParagraphs(text = '') {
  const cleaned = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!cleaned) return '';
  return cleaned.split(/\n{2,}/).map((b) => `<p>${esc(b).replace(/\n/g, '<br>')}</p>`).join('\n');
}

function sanitizeHTML(raw = '') {
  if (!raw) return '';
  const doc = new DOMParser().parseFromString(`<div>${raw}</div>`, 'text/html');
  const root = doc.body.firstChild;
  if (!root) return '';
  root.querySelectorAll('script, style, iframe, object, embed, link, meta, form, input, button').forEach((n) => n.remove());
  root.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on') || name === 'style' || name === 'id') {
        el.removeAttribute(attr.name);
      } else if ((name === 'href' || name === 'src') && val.startsWith('javascript:')) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return root.innerHTML.trim();
}

/* ---------- Auto-Compress Uploaded Cover Photos ---------- */
function compressCoverImage(file, maxWidth = 600, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image'));
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxWidth) {
          h = Math.round((h * maxWidth) / w);
          w = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff5f9';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function normalizeRating(raw = '') {
  const s = String(raw).toLowerCase();
  if (s === 'g' || s.includes('general')) return 'G';
  if (s === 't' || s.includes('teen')) return 'T';
  if (s === 'm' || s.includes('mature')) return 'M';
  if (s === 'e' || s.includes('explicit')) return 'E';
  return 'NR';
}

/* ---------- AO3 HTML Parser (Official Download + Saved Webpage) ---------- */
function parseAO3Html(htmlText, fallbackFilename = 'Untitled Fic') {
  const doc = new DOMParser().parseFromString(htmlText, 'text/html');

  let ao3Id = null;
  let ao3Url = '';
  const workMatch = htmlText.match(/https?:\/\/(?:www\.)?archiveofourown\.org\/works\/(\d+)/i);
  if (workMatch) {
    ao3Url = workMatch[0];
    ao3Id = workMatch[1];
  }

  const preface = doc.querySelector('#preface') || doc.querySelector('.work.meta') || doc.body;

  let title = '';
  const titleEl =
    doc.querySelector('#preface .meta h1') ||
    doc.querySelector('h2.title.heading') ||
    doc.querySelector('h1.title') ||
    doc.querySelector('h1') ||
    doc.querySelector('title');
  if (titleEl) title = titleEl.textContent.replace(/\s*-\s*Archive of Our Own.*$/i, '').trim();
  if (!title) title = fallbackFilename.replace(/\.(html?|txt)$/i, '');

  let author = 'Anonymous';
  const authorLinks = doc.querySelectorAll('#preface .byline a[rel="author"], .byline a[rel="author"], a[rel="author"]');
  if (authorLinks.length) {
    author = Array.from(new Set(Array.from(authorLinks).map((a) => a.textContent.trim()))).join(', ');
  } else {
    const byline = doc.querySelector('#preface .byline, .byline');
    if (byline) author = byline.textContent.replace(/^by\s+/i, '').trim() || 'Anonymous';
  }

  let rating = 'NR';
  const warnings = [];
  const fandoms = [];
  const ships = [];
  const characters = [];
  const tags = [];
  let seriesName = '';
  let seriesPart = null;
  let statsWordCount = 0;
  let chapterProgressText = '';
  let isComplete = true;

  doc.querySelectorAll('dl.tags dt, dl.work.meta dt, #preface dl dt').forEach((dt) => {
    const label = dt.textContent.trim().toLowerCase();
    const dd = dt.nextElementSibling;
    if (!dd || dd.tagName.toLowerCase() !== 'dd') return;

    const getList = () => {
      const links = Array.from(dd.querySelectorAll('a')).map((a) => a.textContent.trim()).filter(Boolean);
      return links.length ? links : dd.textContent.split(',').map((s) => s.trim()).filter(Boolean);
    };

    if (label.includes('rating')) rating = normalizeRating(dd.textContent);
    else if (label.includes('warning')) warnings.push(...getList());
    else if (label.includes('fandom')) fandoms.push(...getList());
    else if (label.includes('relationship')) ships.push(...getList());
    else if (label.includes('character')) characters.push(...getList());
    else if (label.includes('additional tag') || label.includes('freeform')) tags.push(...getList());
    else if (label.includes('series')) {
      const txt = dd.textContent.replace(/\s+/g, ' ').trim();
      const m = txt.match(/Part\s+(\d+)\s+of\s+(.+?)(?:\s*(?:Next Work|Previous Work|←|→|$))/i);
      const link = dd.querySelector('a');
      if (m) {
        seriesPart = parseInt(m[1], 10) || 1;
        seriesName = (link ? link.textContent : m[2]).trim();
      } else {
        seriesName = (link ? link.textContent : txt).trim();
        seriesPart = 1;
      }
    } else if (label.includes('stats')) {
      const st = dd.textContent.replace(/\s+/g, ' ');
      const wm = st.match(/Words:\s*([\d,]+)/i);
      if (wm) statsWordCount = parseInt(wm[1].replace(/,/g, ''), 10) || 0;
      const cm = st.match(/Chapters:\s*(\d+)\s*\/\s*(\d+|\?)/i);
      if (cm) {
        chapterProgressText = `${cm[1]}/${cm[2]}`;
        isComplete = cm[2] !== '?' && cm[1] === cm[2];
      }
    } else if (label.includes('words')) {
      const wm = dd.textContent.match(/([\d,]+)/);
      if (wm) statsWordCount = parseInt(wm[1].replace(/,/g, ''), 10) || 0;
    } else if (label.includes('chapters')) {
      const cm = dd.textContent.match(/(\d+)\s*\/\s*(\d+|\?)/);
      if (cm) {
        chapterProgressText = `${cm[1]}/${cm[2]}`;
        isComplete = cm[2] !== '?' && cm[1] === cm[2];
      }
    }
  });

  let summary = '';
  let notesBegin = '';
  let notesEnd = '';
  const prefaceMeta = doc.querySelector('#preface .meta') || preface;
  if (prefaceMeta) {
    prefaceMeta.querySelectorAll('p, h3').forEach((p) => {
      const txt = p.textContent.trim().toLowerCase();
      const next = p.nextElementSibling;
      if (!next || !next.matches('blockquote.userstuff, .userstuff')) return;
      if (txt === 'summary') summary = sanitizeHTML(next.innerHTML);
      else if (txt === 'notes' || txt === 'notes:') notesBegin = sanitizeHTML(next.innerHTML);
    });
  }
  if (!summary) {
    const el = doc.querySelector('.summary.module blockquote.userstuff');
    if (el) summary = sanitizeHTML(el.innerHTML);
  }
  if (!notesBegin) {
    const el = doc.querySelector('.preface .notes.module blockquote.userstuff');
    if (el) notesBegin = sanitizeHTML(el.innerHTML);
  }
  const afterEndEl = doc.querySelector('#afterword #endnotes blockquote.userstuff, #work_endnotes blockquote.userstuff');
  if (afterEndEl) notesEnd = sanitizeHTML(afterEndEl.innerHTML);

  const chapters = [];
  const chaptersRoot = doc.querySelector('#chapters');
  const cleanChapter = (el) => {
    const clone = el.cloneNode(true);
    clone.querySelectorAll('h3.landmark.heading, .landmark').forEach((n) => n.remove());
    return sanitizeHTML(clone.innerHTML);
  };

  if (chaptersRoot) {
    const liveChapters = chaptersRoot.querySelectorAll(':scope > .chapter');
    if (liveChapters.length > 0) {
      liveChapters.forEach((chEl, idx) => {
        const h = chEl.querySelector('.chapter.preface .title, h3.title');
        const chTitle = h ? h.textContent.replace(/\s+/g, ' ').trim() : `Chapter ${idx + 1}`;
        const chSum = chEl.querySelector('.summary blockquote.userstuff');
        const chNb = chEl.querySelector('.notes:not(.end) blockquote.userstuff');
        const chNe = chEl.querySelector('.end.notes blockquote.userstuff');
        const bodyEl = chEl.querySelector('div.userstuff[role="article"], div.userstuff.module, :scope > .userstuff');
        const content = bodyEl ? cleanChapter(bodyEl) : '';
        if (content) {
          chapters.push({
            id: uid('ch'),
            title: chTitle,
            summary: chSum ? sanitizeHTML(chSum.innerHTML) : '',
            notesBegin: chNb ? sanitizeHTML(chNb.innerHTML) : '',
            notesEnd: chNe ? sanitizeHTML(chNe.innerHTML) : '',
            content,
            wordCount: countWords(content)
          });
        }
      });
    } else {
      let currentMeta = null;
      for (const child of Array.from(chaptersRoot.children)) {
        if (child.matches('.meta, .meta.group')) {
          const heading = child.querySelector('h2, h3');
          if (heading) {
            let chSum = '';
            let chNb = '';
            child.querySelectorAll('p').forEach((p) => {
              const t = p.textContent.trim().toLowerCase();
              const nxt = p.nextElementSibling;
              if (!nxt || !nxt.matches('blockquote.userstuff, .userstuff')) return;
              if (t.includes('summary')) chSum = sanitizeHTML(nxt.innerHTML);
              else if (t.includes('note')) chNb = sanitizeHTML(nxt.innerHTML);
            });
            currentMeta = { title: heading.textContent.replace(/\s+/g, ' ').trim(), summary: chSum, notesBegin: chNb };
          } else if (chapters.length > 0) {
            const endBq = child.querySelector('blockquote.userstuff, .userstuff');
            if (endBq) {
              const endHtml = sanitizeHTML(endBq.innerHTML);
              const last = chapters[chapters.length - 1];
              last.notesEnd = last.notesEnd ? `${last.notesEnd}<hr>${endHtml}` : endHtml;
            }
          }
        } else if (child.matches('.userstuff') || child.classList.contains('userstuff')) {
          const content = cleanChapter(child);
          if (content) {
            chapters.push({
              id: uid('ch'),
              title: currentMeta?.title || (chapters.length === 0 ? title : `Chapter ${chapters.length + 1}`),
              summary: currentMeta?.summary || '',
              notesBegin: currentMeta?.notesBegin || '',
              notesEnd: '',
              content,
              wordCount: countWords(content)
            });
            currentMeta = null;
          }
        } else if (child.matches('.endnote, [id^="endnotes"]') && chapters.length > 0) {
          const endBq = child.querySelector('blockquote.userstuff, .userstuff') || child;
          chapters[chapters.length - 1].notesEnd = sanitizeHTML(endBq.innerHTML);
        }
      }
      if (chapters.length === 0) {
        const directContent = cleanChapter(chaptersRoot);
        if (directContent) {
          chapters.push({
            id: uid('ch'), title, summary: '', notesBegin: '', notesEnd: '',
            content: directContent, wordCount: countWords(directContent)
          });
        }
      }
    }
  }

  if (chapters.length === 0) {
    const bodyHtml = sanitizeHTML(doc.body.innerHTML);
    chapters.push({
      id: uid('ch'), title: 'Chapter 1', summary: '', notesBegin: '', notesEnd: '',
      content: bodyHtml || '<p>(Empty content)</p>', wordCount: countWords(bodyHtml)
    });
  }

  const computedWords = chapters.reduce((s, c) => s + c.wordCount, 0);
  const wordCount = statsWordCount || computedWords;
  if (!chapterProgressText) chapterProgressText = `${chapters.length}/${chapters.length}`;
  const isOneShot = chapterProgressText === '1/1' || (chapters.length === 1 && isComplete);
  const uniq = (arr) => Array.from(new Set(arr.map((s) => s.trim()).filter(Boolean)));

  return {
    id: uid('fic'),
    ao3Id, ao3Url, title, author, rating,
    warnings: uniq(warnings),
    fandoms: uniq(fandoms),
    ships: uniq(ships),
    characters: uniq(characters),
    tags: uniq(tags),
    summary, notesBegin, notesEnd,
    seriesName, seriesPart,
    chapters, wordCount, chapterProgressText, isComplete, isOneShot,
    cover: null,
    coverPalette: Math.floor(Math.random() * 8),
    status: 'unread',
    favorite: false,
    hearts: 0,
    folders: [],
    quotes: [],
    privateNotes: '',
    rereadCount: 0,
    readingPos: { chapterIndex: 0, scrollRatio: 0, updatedAt: 0 },
    dateAdded: Date.now(),
    dateUpdated: Date.now(),
    dateFinished: null
  };
}

/* ---------- Safe WIP Updater (Preserves Cover/Notes/Quotes/Spot) ---------- */
function applyWipUpdate(existing, incoming) {
  const hadMoreChapters = incoming.chapters.length > existing.chapters.length;
  const maxChIdx = Math.max(0, incoming.chapters.length - 1);
  const clampedChapter = Math.min(existing.readingPos?.chapterIndex || 0, maxChIdx);

  return {
    ...existing,
    ao3Id: incoming.ao3Id || existing.ao3Id,
    ao3Url: incoming.ao3Url || existing.ao3Url,
    title: incoming.title,
    author: incoming.author,
    rating: incoming.rating,
    warnings: incoming.warnings,
    fandoms: incoming.fandoms,
    ships: incoming.ships,
    characters: incoming.characters,
    tags: incoming.tags,
    summary: incoming.summary || existing.summary,
    notesBegin: incoming.notesBegin || existing.notesBegin,
    notesEnd: incoming.notesEnd || existing.notesEnd,
    seriesName: incoming.seriesName || existing.seriesName,
    seriesPart: incoming.seriesPart ?? existing.seriesPart,
    chapters: incoming.chapters,
    wordCount: incoming.wordCount,
    chapterProgressText: incoming.chapterProgressText,
    isComplete: incoming.isComplete,
    isOneShot: incoming.isOneShot,
    status: existing.status === 'finished' && hadMoreChapters ? 'reading' : existing.status,
    readingPos: {
      chapterIndex: clampedChapter,
      scrollRatio: clampedChapter === (existing.readingPos?.chapterIndex || 0) ? (existing.readingPos?.scrollRatio || 0) : 0,
      updatedAt: existing.readingPos?.updatedAt || 0
    },
    dateUpdated: Date.now()
  };
}