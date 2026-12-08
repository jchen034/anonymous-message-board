const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'message-board-test-'));
process.env.DATA_FILE = path.join(testDir, 'messages.json');
process.env.ADMIN_PASSWORD = 'test-password-very-long';
const { createServer } = require('../server');

test('匿名留言送出後可由其他請求讀取，內容會保存在資料檔', async (context) => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => server.close());
  context.after(() => {
    fs.unlinkSync(process.env.DATA_FILE);
    fs.rmdirSync(testDir);
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  const empty = await (await fetch(`${base}/api/messages`)).json();
  assert.deepEqual(empty, { messages: [], total: 0 });

  const invalid = await fetch(`${base}/api/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: '   ' }),
  });
  assert.equal(invalid.status, 400);

  const posted = await fetch(`${base}/api/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: '  大家好！  ' }),
  });
  assert.equal(posted.status, 201);

  const data = await (await fetch(`${base}/api/messages`)).json();
  assert.equal(data.total, 1);
  assert.equal(data.messages[0].content, '大家好！');
  assert.equal(JSON.parse(fs.readFileSync(process.env.DATA_FILE, 'utf8'))[0].content, '大家好！');

  const id = data.messages[0].id;
  assert.equal((await fetch(`${base}/api/admin/messages`)).status, 401);
  assert.equal((await fetch(`${base}/api/admin/messages/${id}`, {
    method: 'DELETE', headers: { Origin: base },
  })).status, 401);

  const wrongLogin = await fetch(`${base}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ password: 'wrong-password' }),
  });
  assert.equal(wrongLogin.status, 401);

  const login = await fetch(`${base}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.match(login.headers.get('set-cookie'), /HttpOnly/);

  const adminMessages = await (await fetch(`${base}/api/admin/messages`, {
    headers: { Cookie: cookie },
  })).json();
  assert.equal(adminMessages.messages[0].id, id);
  assert.equal((await fetch(`${base}/api/admin/messages/${id}`, {
    method: 'DELETE', headers: { Cookie: cookie, Origin: 'https://another-site.example' },
  })).status, 403);

  const deleted = await fetch(`${base}/api/admin/messages/${id}`, {
    method: 'DELETE', headers: { Cookie: cookie, Origin: base },
  });
  assert.equal(deleted.status, 200);
  assert.deepEqual(await (await fetch(`${base}/api/messages`)).json(), { messages: [], total: 0 });
  assert.deepEqual(JSON.parse(fs.readFileSync(process.env.DATA_FILE, 'utf8')), []);
});
