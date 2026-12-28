'use strict';

const STORAGE_KEY = 'personal-tasks';
const PRIORITIES = {
  high: { label: '높음', order: 0 },
  medium: { label: '보통', order: 1 },
  low: { label: '낮음', order: 2 },
};
const EMPTY_MESSAGES = {
  all: '등록된 업무가 없습니다. 위에서 첫 업무를 등록해 보세요.',
  active: '진행 중인 업무가 없습니다.',
  completed: '완료한 업무가 없습니다.',
};

const $ = (selector) => document.querySelector(selector);
const addForm = $('#add-form');
const editForm = $('#edit-form');
const editDialog = $('#edit-dialog');
const filters = $('#filters');
const list = $('#task-list');

let tasks = [];
let filter = 'all';
let editingId = null;

/* ---------- 저장소 ---------- */

// 저장된 값을 앱에서 쓰는 형식으로 맞춘다. 업무로 볼 수 없으면 null.
function normalizeTask(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.title !== 'string' || !raw.title.trim()) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : createId(),
    title: raw.title,
    memo: typeof raw.memo === 'string' ? raw.memo : '',
    priority: Object.hasOwn(PRIORITIES, raw.priority) ? raw.priority : 'medium',
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(raw.dueDate) ? raw.dueDate : '',
    completed: raw.completed === true,
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : 0,
  };
}

function loadTasks() {
  let stored;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    showNotice('브라우저 저장소를 사용할 수 없습니다. 창을 닫으면 업무가 사라집니다.');
    return;
  }

  tasks = [];
  if (stored === null) return;

  let damaged = false;
  try {
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) throw new Error('not an array');
    tasks = parsed.map(normalizeTask).filter(Boolean);
    damaged = tasks.length !== parsed.length;
  } catch {
    damaged = true;
  }

  if (damaged) {
    const backupKey = `${STORAGE_KEY}-backup-${Date.now()}`;
    try {
      localStorage.setItem(backupKey, stored);
    } catch {
      showNotice('저장된 업무 일부를 읽을 수 없고, 원본을 따로 보관하지도 못했습니다.');
      return;
    }
    if (saveTasks()) {
      showNotice(`저장된 업무 일부를 읽을 수 없어 원본을 "${backupKey}"에 따로 보관했습니다.`);
    }
  }
}

function saveTasks() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    hideNotice();
    return true;
  } catch {
    showNotice('변경 내용을 저장하지 못했습니다. 창을 닫으면 사라질 수 있습니다.');
    return false;
  }
}

function showNotice(message) {
  $('#notice').textContent = message;
  $('#notice').hidden = false;
}

function hideNotice() {
  $('#notice').hidden = true;
}

/* ---------- 도우미 ---------- */

function createId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

// 사용자 현지 날짜를 YYYY-MM-DD로 반환한다. (toISOString은 UTC라 하루 어긋날 수 있음)
function today() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function compareTasks(a, b) {
  return (
    a.completed - b.completed ||
    PRIORITIES[a.priority].order - PRIORITIES[b.priority].order ||
    (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99') ||
    b.createdAt - a.createdAt
  );
}

function matchesFilter(task) {
  if (filter === 'active') return !task.completed;
  if (filter === 'completed') return task.completed;
  return true;
}

// 폼 값을 읽는다. 업무명이 비어 있으면 안내를 띄우고 null을 반환한다.
function readForm(form) {
  const { title, memo, priority, dueDate } = form.elements;
  if (!title.value.trim()) {
    title.setCustomValidity('업무명을 입력해 주세요.');
    title.reportValidity();
    return null;
  }
  return {
    title: title.value.trim(),
    memo: memo.value.trim(),
    priority: priority.value,
    dueDate: dueDate.value,
  };
}

/* ---------- 화면 ---------- */

// 사용자 입력은 textContent로만 넣어 HTML로 해석되지 않게 한다.
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function actionButton(action, label, title) {
  const button = element('button', action, label);
  button.type = 'button';
  button.dataset.action = action;
  button.setAttribute('aria-label', `${title} ${label}`);
  return button;
}

function dueDateElement(task) {
  const now = today();
  const date = task.dueDate.replaceAll('-', '.');
  let text = `${date} 마감`;
  let className = 'due';
  if (!task.completed && task.dueDate < now) {
    text = `${date} 기한 지남`;
    className += ' overdue';
  } else if (!task.completed && task.dueDate === now) {
    text = '오늘 마감';
    className += ' due-today';
  }
  const node = element('time', className, text);
  node.dateTime = task.dueDate;
  return node;
}

function taskElement(task) {
  const item = element('li', task.completed ? 'task completed' : 'task');
  item.dataset.id = task.id;

  const label = element('label', 'check');
  const checkbox = element('input');
  checkbox.type = 'checkbox';
  checkbox.checked = task.completed;
  checkbox.dataset.action = 'toggle';
  checkbox.setAttribute('aria-label', `${task.title} 완료`);
  label.append(checkbox);

  const body = element('div', 'task-body');
  body.append(element('h3', '', task.title));
  if (task.memo) body.append(element('p', 'memo', task.memo));

  const meta = element('div', 'meta');
  meta.append(element('span', `priority ${task.priority}`, PRIORITIES[task.priority].label));
  if (task.dueDate) meta.append(dueDateElement(task));
  body.append(meta);

  const actions = element('div', 'task-actions');
  actions.append(
    actionButton('edit', '수정', task.title),
    actionButton('delete', '삭제', task.title),
  );

  item.append(label, body, actions);
  return item;
}

function render() {
  // 목록을 다시 그려도 키보드 포커스가 유지되도록 위치를 기억한다.
  const focused = list.contains(document.activeElement) ? document.activeElement : null;
  const focusedId = focused?.closest('.task').dataset.id;
  const focusedAction = focused?.dataset.action;

  const visible = tasks.filter(matchesFilter).sort(compareTasks);
  list.replaceChildren(...visible.map(taskElement));

  if (focused) {
    const item = [...list.children].find((node) => node.dataset.id === focusedId);
    (item?.querySelector(`[data-action="${focusedAction}"]`) ?? $('#list-heading')).focus();
  }

  const completed = tasks.filter((task) => task.completed).length;
  const counts = { all: tasks.length, active: tasks.length - completed, completed };
  for (const button of filters.children) {
    button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
    button.querySelector('span').textContent = counts[button.dataset.filter];
  }

  $('#summary').textContent = counts.active
    ? `남은 업무 ${counts.active}개`
    : counts.all ? '모든 업무를 마쳤습니다' : '';
  $('#empty').textContent = EMPTY_MESSAGES[filter];
  $('#empty').hidden = visible.length > 0;
}

/* ---------- 동작 ---------- */

function openEditor(task) {
  editingId = task.id;
  for (const name of ['title', 'memo', 'priority', 'dueDate']) {
    editForm.elements[name].value = task[name];
  }
  editForm.elements.title.setCustomValidity('');
  editDialog.showModal();
}

addForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const values = readForm(addForm);
  if (!values) return;
  tasks.push({ id: createId(), ...values, completed: false, createdAt: Date.now() });
  if (filter === 'completed') filter = 'all'; // 방금 등록한 업무가 보이도록
  saveTasks();
  render();
  addForm.reset();
  addForm.elements.title.focus();
});

editForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const values = readForm(editForm);
  if (!values) return;
  const task = tasks.find((item) => item.id === editingId);
  editDialog.close();
  if (!task) {
    showNotice('다른 탭에서 삭제된 업무라 수정하지 못했습니다.');
    return;
  }
  Object.assign(task, values);
  saveTasks();
  render();
});

$('#cancel-edit').addEventListener('click', () => editDialog.close());

for (const form of [addForm, editForm]) {
  form.elements.title.addEventListener('input', (event) => event.target.setCustomValidity(''));
}

list.addEventListener('click', (event) => {
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (!action) return;
  const { id } = event.target.closest('.task').dataset;
  const task = tasks.find((item) => item.id === id);
  if (!task) return;

  if (action === 'edit') {
    openEditor(task);
    return;
  }
  if (action === 'delete') {
    if (!confirm(`"${task.title}" 업무를 삭제할까요?`)) return;
    tasks = tasks.filter((item) => item.id !== id);
  } else {
    task.completed = event.target.checked;
  }
  saveTasks();
  render();
});

filters.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  filter = button.dataset.filter;
  render();
});

// 다른 탭에서 변경한 내용을 반영한다. (key가 null이면 저장소 전체 삭제)
window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  loadTasks();
  render();
});

// 자정을 넘긴 뒤 돌아와도 마감 표시가 맞도록 다시 그린다.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) render();
});

loadTasks();
render();
