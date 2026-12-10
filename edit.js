import { todayKey, normalizeSubject, subjectList } from './repo.js';

const $ = (id) => document.getElementById(id);
const DRAFT_KEY = 'kt:edit-draft';

let allData = {};
let currentDate = todayKey();
let currentList = [];

function status(id, text, isError) {
  const el = $(id);
  el.textContent = text;
  el.style.color = isError ? '#d9534f' : '';
}

function saveDraft() {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ allData, savedAt: Date.now() })); }
  catch (_) {}
}

function toEditList(list) {
  return (list || []).map((t) => ({
    title: t.title || '',
    subject: normalizeSubject(t.subject),
    minutes: t.minutes ? String(t.minutes) : ''
  }));
}

function commitCurrent() {
  allData[currentDate] = currentList
    .filter((t) => t.title && t.title.trim())
    .map((t) => ({
      title: t.title.trim(),
      subject: normalizeSubject(t.subject),
      minutes: Number(t.minutes) || 0
    }));
  saveDraft();
}

function mini(text, handler, danger) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `mini${danger ? ' danger' : ''}`;
  button.textContent = text;
  button.addEventListener('click', handler);
  return button;
}

function rowElement(task, index) {
  const row = document.createElement('div');
  row.className = 'task-row';

  const title = document.createElement('input');
  title.type = 'text';
  title.placeholder = '要做什么，例如：读绘本 10 页';
  title.value = task.title;

  const subject = document.createElement('select');
  subjectList().forEach((name) => {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = name;
    subject.appendChild(option);
  });
  subject.value = normalizeSubject(task.subject);

  const minutes = document.createElement('input');
  minutes.type = 'number';
  minutes.min = '0';
  minutes.placeholder = '分钟';
  minutes.value = task.minutes;

  const ops = document.createElement('div');
  ops.className = 'row-ops';
  ops.append(
    mini('上移', () => move(index, -1)),
    mini('下移', () => move(index, 1)),
    mini('删除', () => remove(index), true)
  );

  row.append(title, subject, minutes, ops);

  title.addEventListener('input', () => { currentList[index].title = title.value; saveDraft(); });
  subject.addEventListener('change', () => { currentList[index].subject = subject.value; saveDraft(); });
  minutes.addEventListener('input', () => { currentList[index].minutes = minutes.value; saveDraft(); });
  return row;
}

function renderRows() {
  const box = $('rows');
  box.innerHTML = '';
  if (!currentList.length) {
    const hint = document.createElement('p');
    hint.style.cssText = 'color:var(--ink-soft);font-size:14px;padding:8px 0';
    hint.textContent = '这一天还没有任务，点下面「+ 添加一条」开始。';
    box.appendChild(hint);
    return;
  }
  currentList.forEach((task, index) => box.appendChild(rowElement(task, index)));
}

function move(index, delta) {
  const target = index + delta;
  if (target < 0 || target >= currentList.length) return;
  const temp = currentList[index];
  currentList[index] = currentList[target];
  currentList[target] = temp;
  saveDraft();
  renderRows();
}

function remove(index) {
  currentList.splice(index, 1);
  saveDraft();
  renderRows();
}

function add() {
  currentList.push({ title: '', subject: '其他', minutes: '' });
  saveDraft();
  renderRows();
  const inputs = $('rows').querySelectorAll('input[type="text"]');
  if (inputs.length) inputs[inputs.length - 1].focus();
}

function switchDate(value) {
  if (!value) return;
  commitCurrent();
  currentDate = value;
  currentList = toEditList(allData[currentDate]);
  renderRows();
  status('loadStatus', `正在编辑 ${currentDate}，共 ${currentList.length} 件`, false);
}

async function reloadFromRepo() {
  status('loadStatus', '正在从 tasks.json 读取…');
  try {
    const response = await fetch('./tasks.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const raw = await response.json();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('顶层必须是一个对象');
    }
    allData = {};
    Object.keys(raw).forEach((date) => {
      if (!Array.isArray(raw[date])) return;
      allData[date] = raw[date].map((t) => ({
        title: String((t && t.title) || '').trim(),
        subject: normalizeSubject(t && t.subject),
        minutes: Number(t && t.minutes) || 0
      }));
    });
    saveDraft();
    currentList = toEditList(allData[currentDate]);
    renderRows();
    status('loadStatus', `已从仓库载入，共 ${Object.keys(allData).length} 天`, false);
    generate();
  } catch (error) {
    status('loadStatus', `读取失败：${error.message}`, true);
  }
}

function buildOutput() {
  commitCurrent();
  const out = {};
  Object.keys(allData).sort().forEach((date) => {
    const list = (allData[date] || []).filter((t) => t.title && t.title.trim());
    if (!list.length) return;
    out[date] = list.map((t) => {
      const item = { title: t.title.trim(), subject: normalizeSubject(t.subject) };
      const minutes = Number(t.minutes);
      if (Number.isFinite(minutes) && minutes > 0) item.minutes = minutes;
      return item;
    });
  });
  return JSON.stringify(out, null, 2);
}

function generate() {
  $('jsonOut').textContent = buildOutput();
  status('copyStatus', '', false);
}

async function copyJson() {
  const text = $('jsonOut').textContent;
  if (!text) { status('copyStatus', '请先点「生成 JSON」', true); return; }
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch (_) {}
  if (!ok) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    try { ok = document.execCommand('copy'); } catch (_) {}
    textarea.remove();
  }
  status(
    'copyStatus',
    ok ? '已复制，去 GitHub 仓库粘贴到 tasks.json 并提交吧' : '复制失败，请手动选中上方内容复制',
    !ok
  );
}

function bind() {
  $('addBtn').addEventListener('click', add);
  $('clearBtn').addEventListener('click', () => {
    currentList = [];
    saveDraft();
    renderRows();
    generate();
  });
  $('genBtn').addEventListener('click', generate);
  $('copyBtn').addEventListener('click', copyJson);
  $('reloadBtn').addEventListener('click', reloadFromRepo);
  $('dateInput').addEventListener('change', (event) => switchDate(event.target.value));
}

async function init() {
  $('dateInput').value = currentDate;
  bind();
  let restored = false;
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (draft && draft.allData && Object.keys(draft.allData).length) {
      allData = draft.allData;
      currentList = toEditList(allData[currentDate]);
      renderRows();
      status('loadStatus', '已恢复上次未提交的编辑；点「从仓库重新载入」可放弃草稿', false);
      restored = true;
    }
  } catch (_) {}
  if (!restored) await reloadFromRepo();
  generate();
}

init();
