const DB_NAME = 'kids-tasks';
const DB_VERSION = 1;
const STORE = 'day-state';
const CACHE_KEY = 'kt:last-tasks';

const SUBJECT_COLORS = {
  '语文': '#ff8a65',
  '数学': '#4fc3f7',
  '英语': '#81c784',
  '阅读': '#ffb74d',
  '练琴': '#ba68c8',
  '其他': '#90a4ae',
  '拼读': '#ec6f9e',
  '羽毛球': '#26a69a',
  '写字': '#8d6e63',
  '动画': '#7e77c9',
  '英孚': '#4f8fd8',
  '识字': '#d9a406'
};
const SUBJECTS = Object.keys(SUBJECT_COLORS);

export function normalizeSubject(value) {
  return SUBJECTS.includes(value) ? value : '其他';
}

export function subjectColor(value) {
  return SUBJECT_COLORS[normalizeSubject(value)];
}

export function subjectList() {
  return SUBJECTS.slice();
}

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateParts(key) {
  const [y, m, d] = key.split('-');
  const week = ['日', '一', '二', '三', '四', '五', '六'];
  const dt = new Date(Number(y), Number(m) - 1, Number(d));
  return {
    date: `${y} 年 ${Number(m)} 月 ${Number(d)} 日`,
    week: `星期${week[dt.getDay()]}`
  };
}

export function formatDate(key) {
  const { date, week } = formatDateParts(key);
  return `${date} · ${week}`;
}

export function validateTasks(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, data: null, errors: ['tasks.json 顶层必须是一个对象'] };
  }
  const clean = {};
  for (const [date, list] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      errors.push(`跳过非法日期：${date}`);
      continue;
    }
    if (!Array.isArray(list)) {
      errors.push(`跳过 ${date}：任务列表不是数组`);
      continue;
    }
    const items = [];
    list.forEach((task, index) => {
      if (!task || typeof task.title !== 'string' || !task.title.trim()) {
        errors.push(`跳过 ${date} 第 ${index + 1} 条：缺少任务内容`);
        return;
      }
      const minutes = Number(task.minutes);
      items.push({
        title: task.title.trim(),
        subject: normalizeSubject(task.subject),
        minutes: Number.isFinite(minutes) && minutes > 0 ? minutes : null
      });
    });
    clean[date] = items;
  }
  const total = Object.values(clean).reduce((sum, items) => sum + items.length, 0);
  return { ok: total > 0, data: clean, errors };
}

export async function loadTaskFile({ force = false } = {}) {
  const url = force ? `./tasks.json?refresh=${Date.now()}` : './tasks.json';
  const response = await fetch(url, { cache: 'no-store' });
  if (response.status === 503) throw new Error('没有连上网络，暂时拿不到新任务');
  if (!response.ok) throw new Error(`读取 tasks.json 失败（HTTP ${response.status}）`);
  const text = await response.text();
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`tasks.json 不是合法 JSON：${error.message}`);
  }
  const result = validateTasks(raw);
  if (!result.ok) {
    throw new Error(result.errors.join('；') || 'tasks.json 里没有读到任何任务');
  }
  return result;
}

export function cacheTasks(data) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (_) {}
}

export function cachedTasks() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); } catch (_) { return {}; }
}

export function taskKey(task) {
  return task.title;
}

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('IndexedDB 不可用')); return; }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readState(date) {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).get(date);
      request.onsuccess = () => resolve(request.result || { done: {} });
      request.onerror = () => reject(request.error);
    });
  } catch (_) {
    try { return JSON.parse(localStorage.getItem(`kt:${date}`)) || { done: {} }; }
    catch (__) { return { done: {} }; }
  }
}

export async function writeState(date, state) {
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(state, date);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch (_) {
    try { localStorage.setItem(`kt:${date}`, JSON.stringify(state)); } catch (__) {}
  }
}

/**
 * 今天往前 days 天的日期 key（不含今天），从近到远。
 * 用本地时间构造，避免 new Date('YYYY-MM-DD') 被当成 UTC 造成跨日偏移。
 */
export function pastDateKeys(today, days = 7) {
  const [y, m, d] = String(today).split('-').map(Number);
  const base = new Date(y, m - 1, d);
  const keys = [];
  for (let i = 1; i <= days; i += 1) {
    const dt = new Date(base);
    dt.setDate(base.getDate() - i);
    keys.push(todayKey(dt));
  }
  return keys;
}

/** 一次事务批量读多天状态；某天没打开过 iPad 会得到空 done，即「全部待补」。 */
export async function readStates(dates) {
  const out = {};
  const unique = Array.from(new Set(dates));
  try {
    const db = await openDB();
    await Promise.all(unique.map((date) => new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).get(date);
      request.onsuccess = () => { out[date] = request.result || { done: {} }; resolve(); };
      request.onerror = () => { out[date] = { done: {} }; resolve(); };
    })));
  } catch (_) {
    unique.forEach((date) => {
      try { out[date] = JSON.parse(localStorage.getItem(`kt:${date}`)) || { done: {} }; }
      catch (__) { out[date] = { done: {} }; }
    });
  }
  return out;
}

/**
 * 收集「之前没做的」：只看今天往前 days 天、且 tasks.json 里确实有任务的日期；
 * 该日期本地状态里没勾完成的条目即为待补。今天本身不参与。
 * 返回 [{ date, task, number }]，按日期从近到远。
 */
export function collectMakeup(data, today, states, days = 7) {
  const items = [];
  if (!data || typeof data !== 'object') return items;
  pastDateKeys(today, days).forEach((date) => {
    const list = data[date];
    if (!Array.isArray(list) || !list.length) return;
    const done = (states && states[date] && states[date].done) || {};
    list.forEach((task, index) => {
      if (!done[taskKey(task)]) items.push({ date, task, number: index + 1 });
    });
  });
  return items;
}

/**
 * 按「预估用时」统计一批任务的时间进度。
 * 只统计 minutes > 0 的任务；没填预估时间的任务单独计数、不计入总时长。
 * isDone(task) 由调用方提供（只有孩子端知道本地完成状态）。
 * 返回 { total, done, left, percent, withTime, missing }，单位均为分钟。
 */
export function timeSummary(tasks, isDone = () => false) {
  let total = 0;
  let done = 0;
  let withTime = 0;
  let missing = 0;
  const list = Array.isArray(tasks) ? tasks : [];
  list.forEach((task) => {
    const minutes = Number(task && task.minutes);
    if (!Number.isFinite(minutes) || minutes <= 0) { missing += 1; return; }
    withTime += 1;
    total += minutes;
    if (isDone(task)) done += minutes;
  });
  const left = Math.max(0, total - done);
  return {
    total, done, left,
    percent: total > 0 ? Math.round((done / total) * 100) : 0,
    withTime, missing
  };
}

/** 把分钟数说成人话：不足 1 小时显示分钟，否则显示「X 小时 Y 分」。 */
export function formatMinutes(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  if (m < 60) return `${m} 分钟`;
  const hours = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${hours} 小时 ${rest} 分` : `${hours} 小时`;
}
