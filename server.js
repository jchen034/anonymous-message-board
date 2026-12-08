const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '127.0.0.1';
const dataFile = process.env.DATA_FILE || path.join(__dirname, 'data', 'messages.json');
const publicDir = path.join(__dirname, 'public');
const maxLength = 500;

const staticFiles = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
};

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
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
