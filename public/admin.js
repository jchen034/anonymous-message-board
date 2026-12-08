const loginPanel = document.querySelector('#login-panel');
const adminPanel = document.querySelector('#admin-panel');
const loginForm = document.querySelector('#login-form');
const passwordInput = document.querySelector('#admin-password');
const logoutButton = document.querySelector('#logout-button');
const adminList = document.querySelector('#admin-list');
const adminTotal = document.querySelector('#admin-total');
const adminStatus = document.querySelector('#admin-status');

const formatter = new Intl.DateTimeFormat('zh-TW', {
  year: 'numeric', month: 'numeric', day: 'numeric',
  hour: '2-digit', minute: '2-digit',
});

function showStatus(message) {
  adminStatus.textContent = message;
}

function showLogin() {
  loginPanel.hidden = false;
  adminPanel.hidden = true;
  adminList.replaceChildren();
}

function renderMessages(messages) {
  adminTotal.textContent = messages.length;
  adminList.replaceChildren();
  if (messages.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'admin-empty';
    empty.textContent = '目前沒有留言。';
    adminList.append(empty);
    return;
  }

  for (const message of messages) {
    const card = document.createElement('article');
    card.className = 'message-card';
    const meta = document.createElement('div');
    meta.className = 'message-meta';
    const author = document.createElement('span');
    author.className = 'message-author';
    author.textContent = '✳ 匿名訪客';
    const time = document.createElement('time');
    time.className = 'message-time';
    time.dateTime = message.createdAt;
    time.textContent = formatter.format(new Date(message.createdAt));
    meta.append(author, time);
    const content = document.createElement('p');
    content.className = 'message-content';
    content.textContent = message.content;
    const actions = document.createElement('div');
    actions.className = 'admin-actions';
    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'delete-button';
    deleteButton.textContent = '刪除留言';
    deleteButton.addEventListener('click', () => deleteMessage(message.id, deleteButton));
    actions.append(deleteButton);
    card.append(meta, content, actions);
    adminList.append(card);
  }
}

async function loadAdminMessages() {
  const response = await fetch('/api/admin/messages', { cache: 'no-store' });
  if (response.status === 401) {
    showLogin();
    return;
  }
  if (!response.ok) throw new Error('無法載入留言，請稍後再試。');
  const data = await response.json();
  loginPanel.hidden = true;
  adminPanel.hidden = false;
  renderMessages(data.messages);
  showStatus('');
}

async function deleteMessage(id, button) {
  if (!window.confirm('確定要刪除這則留言嗎？刪除後無法復原。')) return;
  button.disabled = true;
  try {
    const response = await fetch(`/api/admin/messages/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '刪除失敗。');
    await loadAdminMessages();
  } catch (error) {
    showStatus(error.message);
    button.disabled = false;
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = loginForm.querySelector('button');
  button.disabled = true;
  showStatus('');
  try {
    const response = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: passwordInput.value }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '登入失敗。');
    passwordInput.value = '';
    await loadAdminMessages();
  } catch (error) {
    showStatus(error.message);
  } finally {
    button.disabled = false;
  }
});

logoutButton.addEventListener('click', async () => {
  try {
    await fetch('/api/admin/logout', { method: 'POST' });
  } finally {
    showLogin();
    showStatus('已登出。');
  }
});

fetch('/api/admin/session')
  .then((response) => response.json())
  .then(async (session) => {
    if (!session.configured) {
      showLogin();
      showStatus('請先在 Railway 的 Variables 設定至少 12 字元的 ADMIN_PASSWORD。');
    } else if (session.authenticated) {
      await loadAdminMessages();
    } else {
      showLogin();
    }
  })
  .catch(() => showStatus('無法連線到伺服器，請稍後重新整理。'));
