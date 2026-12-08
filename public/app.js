const form = document.querySelector('#message-form');
const textarea = document.querySelector('#message-content');
const submitButton = document.querySelector('#submit-button');
const count = document.querySelector('#character-count');
const total = document.querySelector('#message-total');
const list = document.querySelector('#message-list');
const status = document.querySelector('#status');

const dateFormatter = new Intl.DateTimeFormat('zh-TW', {
  year: 'numeric', month: 'numeric', day: 'numeric',
  hour: '2-digit', minute: '2-digit',
});

function setStatus(message) {
  status.textContent = message;
}

function render(messages, totalCount) {
  total.textContent = totalCount;
  list.replaceChildren();

  if (messages.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = '<span class="empty-icon" aria-hidden="true">✳</span><strong>這裡還沒有留言</strong><p>寫下第一句話，讓這面牆開始有故事。</p>';
    list.append(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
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
    time.textContent = dateFormatter.format(new Date(message.createdAt));
    meta.append(author, time);

    const content = document.createElement('p');
    content.className = 'message-content';
    content.textContent = message.content;
    card.append(meta, content);
    fragment.append(card);
  }
  list.append(fragment);
}

async function loadMessages({ silent = false } = {}) {
  try {
    const response = await fetch('/api/messages', { cache: 'no-store' });
    if (!response.ok) throw new Error('載入失敗');
    const data = await response.json();
    render(data.messages, data.total);
    setStatus('');
  } catch {
    if (!silent) setStatus('目前無法載入留言，請稍後重新整理。');
  }
}

textarea.addEventListener('input', () => {
  count.textContent = textarea.value.length;
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const content = textarea.value.trim();
  if (!content) {
    setStatus('先寫下一些內容再送出吧。');
    textarea.focus();
    return;
  }

  submitButton.disabled = true;
  setStatus('');
  try {
    const response = await fetch('/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '送出失敗');
    textarea.value = '';
    count.textContent = '0';
    await loadMessages();
  } catch (error) {
    setStatus(error.message || '送出失敗，請稍後再試。');
  } finally {
    submitButton.disabled = false;
  }
});

loadMessages();
setInterval(() => loadMessages({ silent: true }), 15000);
