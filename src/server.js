'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');
const { openDatabase } = require('./db');
const { validateEmployee } = require('./validation');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 3000);
const MAX_BODY = 64 * 1024;
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (Buffer.byteLength(raw) > MAX_BODY) {
        reject(Object.assign(new Error('Слишком большой запрос'), { status: 413 }));
        req.resume();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error('Некорректные данные формы'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function employeeQuery(db, id) {
  return db.prepare(`SELECT e.*, d.name AS department, p.name AS position,
    trim(e.last_name || ' ' || e.first_name || ' ' || e.middle_name) AS full_name
    FROM employees e
    JOIN departments d ON d.id = e.department_id
    JOIN positions p ON p.id = e.position_id
    WHERE e.id = ?`).get(id);
}

function saveFields(input) {
  return [
    String(input.lastName).trim(),
    String(input.firstName).trim(),
    String(input.middleName || '').trim(),
    input.birthDate,
    input.passportNumber,
    input.phone,
    String(input.email || '').trim(),
    String(input.address).trim(),
    Number(input.departmentId),
    Number(input.positionId),
    Number(input.salary),
    input.hireDate
  ];
}

function createApp(options = {}) {
  const db = options.db || openDatabase(options.dbPath);

  const server = http.createServer(async (req, res) => {
    let pathname;
    let url;
    try {
      url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return sendJson(res, 400, { error: 'Некорректный адрес запроса' });
    }

    try {
      if (req.method === 'GET' && pathname === '/api/health') {
        db.prepare('SELECT 1').get();
        return sendJson(res, 200, { ok: true, database: 'sqlite' });
      }

      if (req.method === 'GET' && pathname === '/api/meta') {
        return sendJson(res, 200, {
          departments: db.prepare('SELECT id, name FROM departments ORDER BY name').all(),
          positions: db.prepare('SELECT id, name FROM positions ORDER BY name').all()
        });
      }

      if (req.method === 'GET' && pathname === '/api/employees') {
        const where = [];
        const args = [];
        const departmentId = url.searchParams.get('departmentId');
        const positionId = url.searchParams.get('positionId');
        const status = url.searchParams.get('status');
        if (departmentId && /^\d+$/.test(departmentId)) {
          where.push('e.department_id = ?');
          args.push(Number(departmentId));
        }
        if (positionId && /^\d+$/.test(positionId)) {
          where.push('e.position_id = ?');
          args.push(Number(positionId));
        }
        if (status === 'active' || status === 'dismissed') {
          where.push('e.status = ?');
          args.push(status);
        }
        const rows = db.prepare(`SELECT e.*, d.name AS department, p.name AS position,
          trim(e.last_name || ' ' || e.first_name || ' ' || e.middle_name) AS full_name
          FROM employees e
          JOIN departments d ON d.id = e.department_id
          JOIN positions p ON p.id = e.position_id
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
          ORDER BY CASE e.status WHEN 'active' THEN 0 ELSE 1 END,
          e.last_name COLLATE NOCASE, e.first_name COLLATE NOCASE`).all(...args);
        const search = (url.searchParams.get('search') || '').trim().toLocaleLowerCase('ru-RU');
        const employees = search
          ? rows.filter(row => row.full_name.toLocaleLowerCase('ru-RU').includes(search))
          : rows;
        const stats = db.prepare(`SELECT COUNT(*) AS total,
          SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
          SUM(CASE WHEN status = 'dismissed' THEN 1 ELSE 0 END) AS dismissed
          FROM employees`).get();
        return sendJson(res, 200, { employees, stats });
      }

      if (req.method === 'POST' && pathname === '/api/employees') {
        const input = await readBody(req);
        const check = validateEmployee(input);
        if (!check.valid) {
          return sendJson(res, 422, { error: 'Проверьте введённые данные', fields: check.errors });
        }
        const dep = db.prepare('SELECT id FROM departments WHERE id = ?').get(Number(input.departmentId));
        const pos = db.prepare('SELECT id FROM positions WHERE id = ?').get(Number(input.positionId));
        if (!dep || !pos) return sendJson(res, 422, { error: 'Выберите отдел и должность из списка' });
        try {
          const result = db.prepare(`INSERT INTO employees
            (last_name, first_name, middle_name, birth_date, passport_number, phone, email, address,
             department_id, position_id, salary, hire_date)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(...saveFields(input));
          return sendJson(res, 201, { employee: employeeQuery(db, Number(result.lastInsertRowid)) });
        } catch (error) {
          if (String(error.message).includes('UNIQUE')) return sendJson(res, 409, { error: 'Такой номер паспорта уже есть в списке' });
          throw error;
        }
      }

      const employeeRoute = pathname.match(/^\/api\/employees\/(\d+)(?:\/(dismiss))?$/);
      if (employeeRoute) {
        const id = Number(employeeRoute[1]);
        const dismissRoute = employeeRoute[2] === 'dismiss';
        const existing = employeeQuery(db, id);
        if (!existing) return sendJson(res, 404, { error: 'Запись не найдена' });

        if (req.method === 'GET' && !dismissRoute) {
          return sendJson(res, 200, { employee: existing });
        }
        if (req.method === 'POST' && dismissRoute) {
          if (existing.status === 'dismissed') return sendJson(res, 409, { error: 'Сотрудник уже отмечен как уволенный' });
          const today = new Date().toISOString().slice(0, 10);
          db.prepare("UPDATE employees SET status = 'dismissed', dismissed_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(today, id);
          return sendJson(res, 200, { employee: employeeQuery(db, id) });
        }
        if (req.method === 'PUT' && !dismissRoute) {
          if (existing.status === 'dismissed') return sendJson(res, 409, { error: 'Уволенную запись нельзя редактировать' });
          const input = await readBody(req);
          const check = validateEmployee(input);
          if (!check.valid) return sendJson(res, 422, { error: 'Проверьте введённые данные', fields: check.errors });
          const dep = db.prepare('SELECT id FROM departments WHERE id = ?').get(Number(input.departmentId));
          const pos = db.prepare('SELECT id FROM positions WHERE id = ?').get(Number(input.positionId));
          if (!dep || !pos) return sendJson(res, 422, { error: 'Выберите отдел и должность из списка' });
          try {
            db.prepare(`UPDATE employees SET last_name = ?, first_name = ?, middle_name = ?, birth_date = ?,
              passport_number = ?, phone = ?, email = ?, address = ?, department_id = ?, position_id = ?,
              salary = ?, hire_date = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(...saveFields(input), id);
          } catch (error) {
            if (String(error.message).includes('UNIQUE')) return sendJson(res, 409, { error: 'Такой номер паспорта уже есть в списке' });
            throw error;
          }
          return sendJson(res, 200, { employee: employeeQuery(db, id) });
        }
      }

      if (pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'Запрос не найден' });
      if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'Метод не поддерживается' });

      const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const target = path.resolve(PUBLIC, relativePath);
      if (!target.startsWith(`${PUBLIC}${path.sep}`) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not found');
      }
      const content = fs.readFileSync(target);
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[path.extname(target)] || 'application/octet-stream',
        'Content-Length': content.length,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-cache'
      });
      return res.end(req.method === 'HEAD' ? undefined : content);
    } catch (error) {
      if (res.headersSent) return res.end();
      const status = Number(error.status) || 500;
      if (status >= 500) console.error('[server]', error);
      return sendJson(res, status, { error: status === 500 ? 'Внутренняя ошибка сервера' : error.message });
    }
  });

  return { server, db };
}

if (require.main === module) {
  const { server, db } = createApp();
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Сервер запущен: http://localhost:${PORT}`);
    console.log('База данных сохраняется в папке data. Для остановки нажмите Ctrl+C.');
  });
  const shutdown = () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createApp };
