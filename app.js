import {
  todayKey, formatDateParts, loadTaskFile, cacheTasks, cachedTasks,
  readStates, writeState, taskKey, subjectColor,
  pastDateKeys, collectMakeup, timeSummary, formatMinutes
} from './repo.js';
import { speechSupported, primeSpeech, speak, stopSpeech } from './speech.js';

const $ = (id) => document.getElementById(id);
const dateKey = todayKey();
const MAKEUP_DAYS = 7;
const RING_CIRCUMFERENCE = 2 * Math.PI * 52;
const TIME_NOTE_DEFAULT = '按每件任务的预估时间计算 · 补做的任务不算在内';

let tasks = [];
let states = {};
let makeup = [];
let banner = null;
let firstReadDone = false;
let toastTimer = null;

function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function setBanner(title, detail) {
  banner = { title, detail };
}

function stateOf(date) {
  if (!states[date]) states[date] = { done: {} };
  if (!states[date].done) states[date].done = {};
  return states[date];
}

function isDone(date, task) {
  return Boolean(stateOf(date).done[taskKey(task)]);
}

function pendingItems() {
  return tasks
    .map((task, index) => ({ task, number: index + 1 }))
    .filter((item) => !isDone(dateKey, item.task));
}

async function toggle(date, task) {
  const state = stateOf(date);
  const key = taskKey(task);
  if (state.done[key]) delete state.done[key];
  else state.done[key] = Date.now();
  await writeState(date, state);
  render();
}

function shortDate(date) {
  const [, m, d] = date.split('-');
  return `${Number(m)} 月 ${Number(d)} 日`;
}

function buildCard(task, number, date, { isMakeup = false } = {}) {
  const done = isDone(date, task);
  const card = document.createElement('div');
  card.className = `task-card${done ? ' done' : ''}${isMakeup ? ' makeup-card' : ''}`;
  card.innerHTML = `
    <div class="task-num"></div>
    <div class="task-body">
      <div class="task-title"></div>
      <div class="task-meta"></div>
    </div>
    <div class="task-actions">
      <button class="round-btn speak" type="button" aria-label="朗读这一条"><svg class="ico"><use href="#i-speaker"/></svg></button>
      <button class="round-btn check" type="button" aria-label="标记完成"><svg class="ico"><use href="#i-check"/></svg></button>
    </div>`;

  const num = card.querySelector('.task-num');
  num.style.background = isMakeup ? '#8b7bd8' : subjectColor(task.subject);
  num.textContent = String(number);
  card.querySelector('.task-title').textContent = task.title;

  const meta = card.querySelector('.task-meta');
  const bits = [task.subject, task.minutes ? `约 ${task.minutes} 分钟` : ''].filter(Boolean);
  if (isMakeup) {
    const tag = document.createElement('span');
    tag.className = 'date-tag';
    tag.textContent = shortDate(date);
    meta.appendChild(tag);
  }
  meta.appendChild(document.createTextNode(bits.join(' · ')));

  card.querySelector('.speak').addEventListener('click', () => {
    primeSpeech();
    const prefix = isMakeup ? `补做，${shortDate(date)}的，第 ${number} 件，` : `第 ${number} 件，`;
    speak(prefix + task.title);
  });
  card.querySelector('.check').addEventListener('click', () => toggle(date, task));
  return card;
}

async function loadStates(data) {
  const dates = [dateKey, ...pastDateKeys(dateKey, MAKEUP_DAYS)];
  states = await readStates(dates);
  makeup = collectMakeup(data, dateKey, states, MAKEUP_DAYS);
}

/** 按预估用时统计今天：总时长 / 已完成 / 还剩，并画圆环进度。 */
function renderTime() {
  const time = timeSummary(tasks, (task) => isDone(dateKey, task));

  $('timeTotal').textContent = String(time.total);
  $('timeDone').textContent = String(time.done);
  $('timeLeft').textContent = String(time.left);
  $('timeHours').textContent = time.total ? `约 ${formatMinutes(time.total)}` : '';
  $('timePct').textContent = `${time.percent}%`;

  const ring = $('ringFg');
  ring.style.strokeDasharray = `${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`;
  ring.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - time.percent / 100));

  const note = $('timeNote');
  if (!tasks.length) {
    note.textContent = '今天还没有安排任务';
  } else if (time.missing) {
    note.textContent = `有 ${time.missing} 件没填预估时间，未计入 · 按预估时间计算`;
  } else if (time.total && time.left === 0) {
    note.textContent = '今天的时间都完成啦，真棒';
  } else {
    note.textContent = TIME_NOTE_DEFAULT;
  }
  $('timeCard').classList.toggle('all-done', Boolean(time.total && time.left === 0));
  return time;
}

function render() {
  const list = $('taskList');
  const doneCount = tasks.filter((t) => isDone(dateKey, t)).length;
  const remain = tasks.length - doneCount;

  const time = renderTime();
  $('allDone').classList.toggle('show', tasks.length > 0 && remain === 0);

  list.innerHTML = '';
  if (banner) {
    const box = document.createElement('div');
    box.className = 'empty';
    const strong = document.createElement('strong');
    strong.textContent = banner.title;
    const p = document.createElement('p');
    p.textContent = banner.detail;
    box.append(strong, p);
    list.appendChild(box);
  }
  tasks.forEach((task, index) => {
    list.appendChild(buildCard(task, index + 1, dateKey));
  });

  $('sumDone').textContent = String(doneCount);
  $('sumTotal').textContent = String(tasks.length);
  $('sumMinutes').textContent = String(time.done);

  renderMakeup();
  return time;
}

function renderMakeup() {
  const box = $('makeup');
  const list = $('makeupList');
  list.innerHTML = '';

  const outstanding = makeup.filter((item) => !isDone(item.date, item.task)).length;
  box.hidden = makeup.length === 0;
  if (!makeup.length) return;

  $('makeupCount').textContent = outstanding ? `还欠 ${outstanding} 件` : '都补上啦';
  $('makeupTip').textContent = outstanding
    ? '漏掉的任务也在这里，补完就好啦'
    : '之前没做的都补完啦，真棒';

  makeup.forEach((item) => {
    list.appendChild(buildCard(item.task, item.number, item.date, { isMakeup: true }));
  });
}

let refreshing = false;

async function refreshTasks() {
  if (refreshing) return;
  refreshing = true;
  const btn = $('fetchBtn');
  btn.classList.add('busy');
  btn.disabled = true;
  toast('正在获取任务…');
  try {
    const result = await loadTaskFile({ force: true });
    if (result.errors.length) console.warn('[tasks.json] 已跳过异常行：', result.errors.join('；'));
    cacheTasks(result.data);
    tasks = result.data[dateKey] || [];
    banner = null;
    if (!tasks.length) {
      setBanner('今天还没有安排任务', '请让爸爸妈妈在 tasks.json 里加上今天的安排。');
    }
    await loadStates(result.data);
    const summary = render();
    const time = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    const outstanding = makeup.filter((item) => !isDone(item.date, item.task)).length;
    const extra = outstanding ? `，另欠 ${outstanding} 件` : '';
    toast(tasks.length
      ? `已更新 · ${time} · 今天 ${tasks.length} 件 · 约 ${formatMinutes(summary.total)}${extra}`
      : `已更新 · ${time} · 今天还没有任务${extra}`);
  } catch (error) {
    console.warn('[refresh] 更新失败：', error);
    toast('没连上，先用上次的');
  } finally {
    refreshing = false;
    btn.classList.remove('busy');
    btn.disabled = false;
  }
}

function bindActions() {
  $('fetchBtn').addEventListener('click', () => {
    stopSpeech();
    refreshTasks();
  });

  $('summaryBtn').addEventListener('click', () => {
    $('summary').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  document.addEventListener('pointerdown', (event) => {
    if (firstReadDone) return;
    firstReadDone = true;
    primeSpeech();
    if (event.target.closest('button')) return;
    const pending = pendingItems();
    const first = pending[0];
    if (first && speechSupported()) {
      speak(`今天有 ${pending.length} 件事。第一件，${first.task.title}`);
    }
  }, { once: true });
}

async function init() {
  const { date, week } = formatDateParts(dateKey);
  const label = $('dateLabel');
  label.textContent = '';
  const datePart = document.createElement('span');
  datePart.className = 'date-main';
  datePart.textContent = date;
  const sep = document.createElement('span');
  sep.className = 'date-sep';
  sep.textContent = ' · ';
  const weekPart = document.createElement('span');
  weekPart.className = 'date-week';
  weekPart.textContent = week;
  label.append(datePart, sep, weekPart);

  bindActions();

  let data = {};
  try {
    const result = await loadTaskFile();
    if (result.errors.length) console.warn('[tasks.json] 已跳过异常行：', result.errors.join('；'));
    data = result.data;
    cacheTasks(data);
    tasks = data[dateKey] || [];
    if (!tasks.length) {
      setBanner('今天还没有安排任务', '请让爸爸妈妈在 tasks.json 里加上今天的安排。');
    }
  } catch (error) {
    console.error(error);
    data = cachedTasks();
    tasks = Array.isArray(data[dateKey]) ? data[dateKey] : [];
    setBanner('今天的任务没读到', `${error.message}。已显示上次成功读取的内容。`);
  }

  await loadStates(data);
  render();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.warn('Service Worker 注册失败', error);
    });
  }
}

init();
