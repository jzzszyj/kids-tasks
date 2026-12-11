import { todayKey, normalizeSubject, subjectList } from './repo.js';

const $ = (id) => document.getElementById(id);
const DRAFT_KEY = 'kt:edit-draft-v2';

/* ---------- 常用任务模板 ----------
   编号沿用家长给的 1-17：1-8 是每天固定流程，9-17 是其他常用。
   8 号「动画片」是垫底任务：除它以外的模板都插到它前面。 */
export const TEMPLATES = [
  { id: 1,  title: '拼读训练-Oxford Phonics World', subject: '拼读',   minutes: 20 },
  { id: 2,  title: '羽毛球训练-高远球挥拍 50 个',   subject: '羽毛球', minutes: 15 },
  { id: 3,  title: '羽毛球训练-跳绳50个',           subject: '羽毛球', minutes: 15 },
  { id: 4,  title: '羽毛球训练-正手颠球 每天50个',  subject: '羽毛球', minutes: 15 },
  { id: 5,  title: '羽毛球训练-平板支撑1分钟',      subject: '羽毛球', minutes: 1  },
  { id: 6,  title: '羽毛球训练-仰卧起坐30个',       subject: '羽毛球', minutes: 10 },
  { id: 7,  title: '写字课作业-写两行',             subject: '写字',   minutes: 20 },
  { id: 8,  title: '动画片-积木字母Alphablocks',    subject: '动画',   minutes: 20 },
  { id: 9,  title: '英孚-单词抄写',                 subject: '英孚',   minutes: 20 },
  { id: 10, title: '英孚-APP游戏',                  subject: '英孚',   minutes: 20 },
  { id: 11, title: '英孚-课本拍视频打卡',           subject: '英孚',   minutes: 20 },
  { id: 12, title: '英孚-自然拼读',                 subject: '英孚',   minutes: 5  },
  { id: 13, title: '英孚-阅读绘本',                 subject: '英孚',   minutes: 15 },
  { id: 14, title: '英孚-词汇训练',                 subject: '英孚',   minutes: 5  },
  { id: 15, title: '英孚-口语表达',                 subject: '英孚',   minutes: 5  },
  { id: 16, title: '英孚-字母描红',                 subject: '英孚',   minutes: 10 },
  { id: 17, title: '识字训练-一页',                 subject: '识字',   minutes: 20 }
];
const BY_ID = {};
TEMPLATES.forEach((tpl) => { BY_ID[tpl.id] = tpl; });
export const DAILY_ORDER = [3, 2, 1, 7, 4, 5, 6, 8];
export const ANCHOR = BY_ID[8];

let allData = {};
let currentDate = todayKey();
let currentList = [];
let toastTimer = null;
let drag = null;

/* ---------- 纯逻辑：模板插入 / 拖拽移动（不依赖 DOM，便于验证） ---------- */
export function insertTemplate(list, tpl, anchorTitle) {
  if (list.some((t) => (t.title || '').trim() === tpl.title)) return { list, added: false };
  const at = list.findIndex((t) => (t.title || '').trim() === anchorTitle);
  const index = at >= 0 ? at : list.length;
  const next = list.slice();
  next.splice(index, 0, { title: tpl.title, subject: tpl.subject, minutes: String(tpl.minutes) });
  return { list: next, added: true };
}

export function moveItem(list, from, to) {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function status(id, text, isError) {
  const el = $(id);
  el.textContent = text;
  el.style.color = isError ? '#d9534f' : '';
}

function toast(message) {
  const el = $('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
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

/* ---------- 拖拽排序：鼠标与触摸通用（Pointer Events） ---------- */
function startDrag(event, index, row) {
  if (event.button != null && event.button !== 0) return;
  event.preventDefault();
  drag = { from: index, row, to: null };
  row.classList.add('dragging');
  document.body.classList.add('kt-dragging');
  document.addEventListener('pointermove', onDragMove);
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);
}

function clearDropMarks() {
  document.querySelectorAll('.task-row').forEach((el) => el.classList.remove('drop-before', 'drop-after'));
}

function onDragMove(event) {
  if (!drag) return;
  const under = document.elementFromPoint(event.clientX, event.clientY);
  const row = under && under.closest ? under.closest('.task-row') : null;
  clearDropMarks();
  if (!row || row === drag.row) { drag.to = null; return; }
  const rect = row.getBoundingClientRect();
  const after = event.clientY > rect.top + rect.height / 2;
  row.classList.add(after ? 'drop-after' : 'drop-before');
  drag.to = { index: Number(row.dataset.index), after };
}

function endDrag() {
  document.removeEventListener('pointermove', onDragMove);
  document.removeEventListener('pointerup', endDrag);
  document.removeEventListener('pointercancel', endDrag);
  clearDropMarks();
  document.body.classList.remove('kt-dragging');
  const d = drag;
  drag = null;
  if (!d) return;
  d.row.classList.remove('dragging');
  if (!d.to) return;
  let to = d.to.index + (d.to.after ? 1 : 0);
  if (to > d.from) to -= 1;
  currentList = moveItem(currentList, d.from, to);
  saveDraft();
  renderRows();
  generate();
}

function rowElement(task, index) {
  const row = document.createElement('div');
  row.className = 'task-row';
  row.dataset.index = String(index);

  const handle = document.createElement('span');
  handle.className = 'drag-handle';
  handle.textContent = '≡';
  handle.title = '按住拖动排序';
  handle.setAttribute('aria-label', '按住拖动排序');

  const title = document.createElement('input');
  title.type = 'text';
  title.placeholder = '要做什么，例如：识字训练-一页';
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

  row.append(handle, title, subject, minutes, ops);

  handle.addEventListener('pointerdown', (event) => startDrag(event, index, row));
  title.addEventListener('input', () => { currentList[index].title = title.value; saveDraft(); });
  subject.addEventListener('change', () => { currentList[index].subject = subject.value; saveDraft(); });
  minutes.addEventListener('input', () => { currentList[index].minutes = minutes.value; saveDraft(); });
  return row;
}

function renderRows() {
  updateDrawerCount();
  const box = $('rows');
  box.innerHTML = '';
  if (!currentList.length) {
    const hint = document.createElement('p');
    hint.style.cssText = 'color:var(--ink-soft);font-size:14px;padding:8px 0';
    hint.textContent = '这一天还没有任务。点上面「一键添加每天固定任务」，或点某个模板开始。';
    box.appendChild(hint);
    return;
  }
  currentList.forEach((task, index) => box.appendChild(rowElement(task, index)));
}

function move(index, delta) {
  currentList = moveItem(currentList, index, index + delta);
  saveDraft();
  renderRows();
  generate();
}

function remove(index) {
  currentList.splice(index, 1);
  saveDraft();
  renderRows();
  generate();
}

function add() {
  commitCurrent();
  const at = currentList.findIndex((t) => (t.title || '').trim() === ANCHOR.title);
  const index = at >= 0 ? at : currentList.length;
  currentList.splice(index, 0, { title: '', subject: '其他', minutes: '' });
  saveDraft();
  renderRows();
  generate();
  const rows = $('rows').querySelectorAll('.task-row');
  const input = rows[index] && rows[index].querySelector('input[type="text"]');
  if (input) input.focus();
}

/* ---------- 右侧呼出层：常用任务模板 ---------- */
function setDrawer(open) {
  document.body.classList.toggle('drawer-open', open);
  $('tplDrawer').setAttribute('aria-hidden', open ? 'false' : 'true');
  if (open) $('tplCloseBtn').focus();
  else $('tplOpenBtn').focus();
}

function openTemplates() { setDrawer(true); }

function closeTemplates() {
  if (!document.body.classList.contains('drawer-open')) return;
  setDrawer(false);
}

function updateDrawerCount() {
  const el = $('tplListCount');
  if (el) el.textContent = `今天清单 ${currentList.length} 件`;
}

/* ---------- 模板区 ---------- */
function templateChip(tpl, kind) {
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = `tpl-chip ${kind}`;
  chip.innerHTML = '<span class="tpl-id"></span><span class="tpl-text"><span class="tpl-name"></span><span class="tpl-meta"></span></span><span class="tpl-plus">+</span>';
  chip.querySelector('.tpl-id').textContent = String(tpl.id);
  chip.querySelector('.tpl-name').textContent = tpl.title;
  chip.querySelector('.tpl-meta').textContent = `${tpl.subject} · 约 ${tpl.minutes} 分钟`;
  chip.addEventListener('click', () => addTemplate(tpl));
  return chip;
}

function renderTemplates() {
  const daily = $('tplDaily');
  const other = $('tplOther');
  daily.innerHTML = '';
  other.innerHTML = '';
  TEMPLATES.forEach((tpl) => {
    const kind = tpl.id <= 8 ? 'daily' : 'other';
    (kind === 'daily' ? daily : other).appendChild(templateChip(tpl, kind));
  });
  $('tplDailyCount').textContent = `${DAILY_ORDER.length} 件`;
  $('tplOtherCount').textContent = `${TEMPLATES.length - DAILY_ORDER.length} 件`;
  $('addDailyBtn').textContent = `一键添加每天固定任务（${DAILY_ORDER.length} 件）`;
}

function addTemplate(tpl) {
  commitCurrent();
  const result = insertTemplate(currentList, tpl, ANCHOR.title);
  if (!result.added) { toast(`「${tpl.title}」已经在清单里了`); return; }
  currentList = result.list;
  saveDraft();
  renderRows();
  generate();
  toast(`已插入：${tpl.title}`);
}

function addAllDaily() {
  commitCurrent();
  let list = currentList;
  let added = 0;
  DAILY_ORDER.forEach((id) => {
    const result = insertTemplate(list, BY_ID[id], ANCHOR.title);
    if (result.added) added += 1;
    list = result.list;
  });
  currentList = list;
  saveDraft();
  renderRows();
  generate();
  toast(added ? `已按固定顺序插入 ${added} 件` : '今天的固定任务都已经在清单里了');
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
  $('addDailyBtn').addEventListener('click', addAllDaily);
  $('tplOpenBtn').addEventListener('click', openTemplates);
  $('tplCloseBtn').addEventListener('click', closeTemplates);
  $('tplDoneBtn').addEventListener('click', closeTemplates);
  $('tplMask').addEventListener('click', closeTemplates);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeTemplates();
  });
}

async function init() {
  $('dateInput').value = currentDate;
  bind();
  renderTemplates();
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

if (typeof document !== 'undefined') init();
