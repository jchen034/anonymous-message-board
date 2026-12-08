const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, randomBytes, createHash, createHmac, timingSafeEqual } = require('node:crypto');

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '127.0.0.1';
const dataFile = process.env.DATA_FILE || path.join(__dirname, 'data', 'messages.json');
const publicDir = path.join(__dirname, 'public');
const maxLength = 500;
const adminPassword = process.env.ADMIN_PASSWORD || '';
const sessionSecret = randomBytes(32);
const sessionLifetime = 12 * 60 * 60 * 1000;
const loginAttempts = new Map();

const staticFiles = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/admin': ['admin.html', 'text/html; charset=utf-8'],
  '/admin.js': ['admin.js', 'text/javascript; charset=utf-8'],
};

function send(res, status, body, type = 'application/json; charset=utf-8', extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}

function passwordMatches(candidate) {
  if (typeof candidate !== 'string' || !adminPassword) return false;
  const expected = createHash('sha256').update(adminPassword).digest();
  const actual = createHash('sha256').update(candidate).digest();
  return timingSafeEqual(expected, actual);
}

function sessionCookie(req, value, maxAge) {
  const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
  return `admin_session=${value}; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function signedSession() {
  const payload = `${Date.now() + sessionLifetime}.${randomBytes(16).toString('hex')}`;
  const signature = createHmac('sha256', sessionSecret).update(payload).digest('hex');
  return `${payload}.${signature}`;
}

function isAdmin(req) {
  const cookie = req.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith('admin_session='));
  if (!cookie) return false;
  const value = cookie.slice('admin_session='.length);
  const match = /^(\d+)\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(value);
  if (!match || Number(match[1]) < Date.now()) return false;
  const payload = `${match[1]}.${match[2]}`;
  const expected = createHmac('sha256', sessionSecret).update(payload).digest();
  return timingSafeEqual(expected, Buffer.from(match[3], 'hex'));
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

function readMessages() {
  if (!fs.existsSync(dataFile)) return [];
  const messages = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  if (!Array.isArray(messages)) throw new Error('Invalid messages data');
  return messages;
}

function saveMessages(messages) {
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  const temporaryFile = `${dataFile}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryFile, JSON.stringify(messages, null, 2), 'utf8');
  fs.renameSync(temporaryFile, dataFile);
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) {
      const error = new Error('Request too large');
      error.status = 413;
      throw error;
    }
  }
  try {
    return JSON.parse(raw);
  } catch {
    const error = new Error('Invalid JSON');
    error.status = 400;
    throw error;
  }
}

function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, 'http://localhost').pathname;

      if (pathname === '/api/messages' && req.method === 'GET') {
        const messages = readMessages();
        return send(res, 200, { messages: messages.slice(-100).reverse(), total: messages.length });
      }

      if (pathname === '/api/messages' && req.method === 'POST') {
        if (!req.headers['content-type']?.startsWith('application/json')) {
          return send(res, 415, { error: '請使用 JSON 格式送出。' });
        }
        const body = await readJson(req);
        const content = typeof body.content === 'string' ? body.content.trim() : '';
        if (!content || content.length > maxLength) {
          return send(res, 400, { error: `留言需為 1 到 ${maxLength} 個字。` });
        }
        const message = { id: randomUUID(), content, createdAt: new Date().toISOString() };
        const messages = readMessages();
        messages.push(message);
        saveMessages(messages);
        return send(res, 201, { message });
      }

      if (pathname === '/api/admin/session' && req.method === 'GET') {
        return send(res, 200, { authenticated: isAdmin(req), configured: adminPassword.length >= 12 });
      }

      if (pathname === '/api/admin/login' && req.method === 'POST') {
        if (adminPassword.length < 12) return send(res, 503, { error: '請先設定至少 12 字元的 ADMIN_PASSWORD。' });
        if (!sameOrigin(req)) return send(res, 403, { error: '請從管理頁登入。' });
        if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: '請使用 JSON 格式送出。' });
        const key = req.socket.remoteAddress || 'unknown';
        const attempt = loginAttempts.get(key);
        if (attempt && attempt.count >= 10 && attempt.until > Date.now()) {
          return send(res, 429, { error: '登入嘗試過多，請 15 分鐘後再試。' });
        }
        const body = await readJson(req);
        if (!passwordMatches(body.password)) {
          const current = attempt && attempt.until > Date.now() ? attempt : { count: 0, until: Date.now() + 15 * 60 * 1000 };
          current.count++;
          loginAttempts.set(key, current);
          return send(res, 401, { error: '密碼不正確。' });
        }
        loginAttempts.delete(key);
        return send(res, 200, { authenticated: true }, undefined, {
          'Set-Cookie': sessionCookie(req, signedSession(), Math.floor(sessionLifetime / 1000)),
        });
      }

      if (pathname === '/api/admin/logout' && req.method === 'POST') {
        if (!sameOrigin(req)) return send(res, 403, { error: '請從管理頁操作。' });
        return send(res, 200, { authenticated: false }, undefined, {
          'Set-Cookie': sessionCookie(req, '', 0),
        });
      }

      if (pathname === '/api/admin/messages' && req.method === 'GET') {
        if (!isAdmin(req)) return send(res, 401, { error: '請先登入管理頁。' });
        const messages = readMessages();
        return send(res, 200, { messages: messages.reverse() });
      }

      const deleteMatch = /^\/api\/admin\/messages\/([a-f0-9-]+)$/.exec(pathname);
      if (deleteMatch && req.method === 'DELETE') {
        if (!isAdmin(req)) return send(res, 401, { error: '請先登入管理頁。' });
        if (!sameOrigin(req)) return send(res, 403, { error: '請從管理頁操作。' });
        const messages = readMessages();
        const index = messages.findIndex((message) => message.id === deleteMatch[1]);
        if (index === -1) return send(res, 404, { error: '找不到這則留言。' });
        messages.splice(index, 1);
        saveMessages(messages);
        return send(res, 200, { deleted: true });
      }

      if (pathname in staticFiles && req.method === 'GET') {
        const [filename, type] = staticFiles[pathname];
        return send(res, 200, fs.readFileSync(path.join(publicDir, filename)), type);
      }

      return send(res, 404, { error: '找不到這個頁面。' });
    } catch (error) {
      console.error(error);
      return send(res, error.status || 500, {
        error: error.status ? '送出的資料格式有誤。' : '伺服器暫時無法處理，請稍後再試。',
      });
    }
  });
}

if (require.main === module) {
  createServer().listen(port, host, () => {
    console.log(`留言板已啟動：http://${host}:${port}`);
  });
}

module.exports = { createServer };
