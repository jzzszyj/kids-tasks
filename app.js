import {
  todayKey, formatDate, loadTaskFile, cacheTasks, cachedTasks,
  readState, writeState, taskKey, subjectColor
} from './repo.js';
import { speechSupported, primeSpeech, speak, speakQueue, stopSpeech } from './speech.js';

const $ = (id) => document.getElementById(id);
const dateKey = todayKey();
let tasks = [];
let state = { done: {} };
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

function pendingItems() {
  return tasks
    .map((task, index) => ({ task, number: index + 1 }))
    .filter((item) => !state.done[taskKey(item.task)]);
}

async function toggle(task) {
  const key = taskKey(task);
  if (state.done[key]) delete state.done[key];
  else state.done[key] = Date.now();
  await writeState(dateKey, state);
  render();
}

function render() {
  const list = $('taskList');
  const doneCount = tasks.filter((t) => state.done[taskKey(t)]).length;
  const remain = tasks.length - doneCount;

  $('remainNum').textContent = String(remain);
  $('progressFill').style.width = tasks.length ? `${(doneCount / tasks.length) * 100}%` : '0%';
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
    const done = Boolean(state.done[taskKey(task)]);
    const card = document.createElement('div');
    card.className = `task-card${done ? ' done' : ''}`;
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
    num.style.background = subjectColor(task.subject);
    num.textContent = String(index + 1);
    card.querySelector('.task-title').textContent = task.title;
    card.querySelector('.task-meta').textContent = [
      task.subject,
      task.minutes ? `约 ${task.minutes} 分钟` : ''
    ].filter(Boolean).join(' · ');

    card.querySelector('.speak').addEventListener('click', () => {
      primeSpeech();
      speak(`第 ${index + 1} 件，${task.title}`);
    });
    card.querySelector('.check').addEventListener('click', () => toggle(task));
    list.appendChild(card);
  });

  const minutes = tasks
    .filter((t) => state.done[taskKey(t)] && t.minutes)
    .reduce((sum, t) => sum + t.minutes, 0);
  $('sumDone').textContent = String(doneCount);
  $('sumTotal').textContent = String(tasks.length);
  $('sumMinutes').textContent = String(minutes);
}

let refreshing = false;

async function refreshTasks() {
  if (refreshing) return;
  refreshing = true;
  const btn = $('refreshBtn');
  btn.classList.add('busy');
  btn.disabled = true;
  toast('正在更新任务…');
  try {
    const result = await loadTaskFile({ force: true });
    if (result.errors.length) console.warn('[tasks.json] 已跳过异常行：', result.errors.join('；'));
    cacheTasks(result.data);
    tasks = result.data[dateKey] || [];
    banner = null;
    if (!tasks.length) {
      setBanner('今天还没有安排任务', '请让爸爸妈妈在 tasks.json 里加上今天的安排。');
    }
    state = await readState(dateKey);
    render();
    const time = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    toast(tasks.length ? `已更新 · ${time} · 今天 ${tasks.length} 件` : `已更新 · ${time} · 今天还没有任务`);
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
  $('readAllBtn').addEventListener('click', () => {
    primeSpeech();
    const pending = pendingItems();
    if (!pending.length) { toast('今天的任务都做完啦'); return; }
    if (!speechSupported()) { toast('这台设备不支持朗读'); return; }
    stopSpeech();
    const lines = pending.map((item) => `第 ${item.number} 件，${item.task.title}`);
    speakQueue(lines, null, null);
  });

  $('summaryBtn').addEventListener('click', () => {
    $('summary').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  $('refreshBtn').addEventListener('click', () => {
    stopSpeech();
    refreshTasks();
  });

  document.addEventListener('pointerdown', (event) => {
    if (firstReadDone) return;
    firstReadDone = true;
    primeSpeech();
    $('hint').textContent = '点喇叭可以再听一遍';
    if (event.target.closest('button')) return;
    const pending = pendingItems();
    const first = pending[0];
    if (first && speechSupported()) {
      speak(`今天有 ${pending.length} 件事。第一件，${first.task.title}`);
    }
  }, { once: true });
}

async function init() {
  $('dateLabel').textContent = formatDate(dateKey);
  bindActions();

  try {
    const result = await loadTaskFile();
    if (result.errors.length) console.warn('[tasks.json] 已跳过异常行：', result.errors.join('；'));
    cacheTasks(result.data);
    tasks = result.data[dateKey] || [];
    if (!tasks.length) {
      setBanner('今天还没有安排任务', '请让爸爸妈妈在 tasks.json 里加上今天的安排。');
    }
  } catch (error) {
    console.error(error);
    const cached = cachedTasks();
    tasks = Array.isArray(cached[dateKey]) ? cached[dateKey] : [];
    setBanner('今天的任务没读到', `${error.message}。已显示上次成功读取的内容。`);
  }

  state = await readState(dateKey);
  render();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.warn('Service Worker 注册失败', error);
    });
  }
}

init();
