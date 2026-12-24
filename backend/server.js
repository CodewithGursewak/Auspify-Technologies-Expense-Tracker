const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const { connectDb, getDb, toObjectId } = require('./db');
const { hashPassword, verifyPassword, signToken, verifyToken } = require('./auth');

const PORT = Number(process.env.PORT) || 3000;
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function formatUser(doc) {
  return {
    id: doc._id.toString(),
    name: doc.name,
    email: doc.email,
    currency: doc.currency || 'USD',
    monthly_budget: doc.monthly_budget ?? 3000,
    created_at: doc.created_at,
  };
}

function formatTx(doc) {
  return {
    id: doc._id.toString(),
    type: doc.type,
    title: doc.title,
    amount: doc.amount,
    category: doc.category,
    payment_method: doc.payment_method,
    date: doc.date,
    notes: doc.notes || '',
    created_at: doc.created_at,
  };
}

async function authenticate(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload || !payload.userId) return null;

  const userObjId = toObjectId(payload.userId);
  if (!userObjId) return null;

  const doc = await getDb().collection('users').findOne({ _id: userObjId });
  return doc ? { ...formatUser(doc), _id: doc._id } : null;
}

function getCurrentMonthPrefix() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function getMonthLabels(count) {
  const months = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleString('en-US', { month: 'short', year: '2-digit' });
    months.push({ key, label });
  }
  return months;
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  const method = req.method;
  const database = getDb();

  // Health check
  if (pathname === '/api/health' && method === 'GET') {
    return sendJson(res, 200, { status: 'ok', database: 'mongodb-atlas', time: new Date().toISOString() });
  }

  // Auth: Register
  if (pathname === '/api/auth/register' && method === 'POST') {
    const body = await parseBody(req);
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const currency = String(body.currency || 'USD').trim().toUpperCase().slice(0, 5);

    if (!name || name.length < 2) {
      return sendJson(res, 400, { error: 'Name must be at least 2 characters.' });
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return sendJson(res, 400, { error: 'Please provide a valid email address.' });
    }
    if (!password || password.length < 6) {
      return sendJson(res, 400, { error: 'Password must be at least 6 characters.' });
    }

    const usersCol = database.collection('users');
    const existing = await usersCol.findOne({ email });
    if (existing) {
      return sendJson(res, 409, { error: 'An account with this email already exists.' });
    }

    const newUser = {
      name,
      email,
      password_hash: hashPassword(password),
      currency: currency || 'USD',
      monthly_budget: 3000,
      created_at: new Date().toISOString(),
    };
    const result = await usersCol.insertOne(newUser);
    const user = formatUser({ ...newUser, _id: result.insertedId });
    const token = signToken({ userId: user.id, email: user.email });
    return sendJson(res, 201, { token, user });
  }

  // Auth: Login
  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = await parseBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!email || !password) {
      return sendJson(res, 400, { error: 'Email and password are required.' });
    }

    const userRow = await database.collection('users').findOne({ email });
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      return sendJson(res, 401, { error: 'Invalid email or password.' });
    }

    const user = formatUser(userRow);
    const token = signToken({ userId: user.id, email: user.email });
    return sendJson(res, 200, { token, user });
  }

  // Protected routes below
  const user = await authenticate(req);
  if (!user) {
    return sendJson(res, 401, { error: 'Authentication required. Please sign in.' });
  }

  // Auth: Current user
  if (pathname === '/api/auth/me' && method === 'GET') {
    const { _id, ...publicUser } = user;
    return sendJson(res, 200, { user: publicUser });
  }

  // Auth: Update profile
  if (pathname === '/api/auth/profile' && method === 'PUT') {
    const body = await parseBody(req);
    const name = String(body.name ?? user.name).trim();
    const currency = String(body.currency ?? user.currency).trim().toUpperCase().slice(0, 5);
    const monthlyBudget = Number(body.monthly_budget ?? user.monthly_budget);

    if (!name || name.length < 2) {
      return sendJson(res, 400, { error: 'Name must be at least 2 characters.' });
    }
    if (!Number.isFinite(monthlyBudget) || monthlyBudget < 0) {
      return sendJson(res, 400, { error: 'Monthly budget must be a valid non-negative number.' });
    }

    await database
      .collection('users')
      .updateOne({ _id: user._id }, { $set: { name, currency: currency || 'USD', monthly_budget: monthlyBudget } });

    const updated = await database.collection('users').findOne({ _id: user._id });
    return sendJson(res, 200, { user: formatUser(updated) });
  }

  // Auth: Change password
  if (pathname === '/api/auth/password' && method === 'PUT') {
    const body = await parseBody(req);
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');

    if (!currentPassword || !newPassword || newPassword.length < 6) {
      return sendJson(res, 400, { error: 'New password must be at least 6 characters.' });
    }

    const row = await database.collection('users').findOne({ _id: user._id });
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      return sendJson(res, 400, { error: 'Current password is incorrect.' });
    }

    await database.collection('users').updateOne({ _id: user._id }, { $set: { password_hash: hashPassword(newPassword) } });
    return sendJson(res, 200, { message: 'Password updated successfully.' });
  }

  const txCol = database.collection('transactions');

  // Transactions: List with filters
  if (pathname === '/api/transactions' && method === 'GET') {
    const type = url.searchParams.get('type');
    const category = url.searchParams.get('category');
    const search = url.searchParams.get('search');
    const startDate = url.searchParams.get('startDate');
    const endDate = url.searchParams.get('endDate');
    const sort = url.searchParams.get('sort') || 'date_desc';

    const filter = { user_id: user._id };
    if (type === 'income' || type === 'expense') filter.type = type;
    if (category && category !== 'all') filter.category = category;
    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: regex }, { notes: regex }, { category: regex }];
    }
    if (startDate || endDate) {
      filter.date = {};
      if (startDate) filter.date.$gte = startDate;
      if (endDate) filter.date.$lte = endDate;
    }

    const sortMap = {
      date_desc: { date: -1, _id: -1 },
      date_asc: { date: 1, _id: 1 },
      amount_desc: { amount: -1, date: -1 },
      amount_asc: { amount: 1, date: -1 },
    };

    const docs = await txCol.find(filter).sort(sortMap[sort] || sortMap.date_desc).toArray();
    return sendJson(res, 200, { transactions: docs.map(formatTx) });
  }

  // Transactions: Create
  if (pathname === '/api/transactions' && method === 'POST') {
    const body = await parseBody(req);
    const type = body.type === 'income' ? 'income' : body.type === 'expense' ? 'expense' : null;
    const title = String(body.title || '').trim();
    const amount = Number(body.amount);
    const category = String(body.category || '').trim();
    const paymentMethod = String(body.payment_method || 'Card').trim();
    const date = String(body.date || '').trim();
    const notes = String(body.notes || '').trim();

    if (!type) return sendJson(res, 400, { error: 'Type must be income or expense.' });
    if (!title) return sendJson(res, 400, { error: 'Title is required.' });
    if (!Number.isFinite(amount) || amount <= 0) {
      return sendJson(res, 400, { error: 'Amount must be greater than zero.' });
    }
    if (!category) return sendJson(res, 400, { error: 'Category is required.' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return sendJson(res, 400, { error: 'Date must be in YYYY-MM-DD format.' });
    }

    const doc = {
      user_id: user._id,
      type,
      title,
      amount,
      category,
      payment_method: paymentMethod || 'Card',
      date,
      notes,
      created_at: new Date().toISOString(),
    };
    const result = await txCol.insertOne(doc);
    return sendJson(res, 201, { transaction: formatTx({ ...doc, _id: result.insertedId }) });
  }

  // Transactions: Update or Delete by ID
  const txMatch = pathname.match(/^\/api\/transactions\/([^/]+)$/);
  if (txMatch) {
    const txObjId = toObjectId(txMatch[1]);
    if (!txObjId) {
      return sendJson(res, 404, { error: 'Transaction not found.' });
    }

    const existing = await txCol.findOne({ _id: txObjId, user_id: user._id });
    if (!existing) {
      return sendJson(res, 404, { error: 'Transaction not found.' });
    }

    if (method === 'PUT') {
      const body = await parseBody(req);
      const type = body.type === 'income' ? 'income' : body.type === 'expense' ? 'expense' : existing.type;
      const title = String(body.title ?? existing.title).trim();
      const amount = Number(body.amount ?? existing.amount);
      const category = String(body.category ?? existing.category).trim();
      const paymentMethod = String(body.payment_method ?? existing.payment_method).trim();
      const date = String(body.date ?? existing.date).trim();
      const notes = String(body.notes ?? existing.notes).trim();

      if (!title) return sendJson(res, 400, { error: 'Title is required.' });
      if (!Number.isFinite(amount) || amount <= 0) {
        return sendJson(res, 400, { error: 'Amount must be greater than zero.' });
      }
      if (!category) return sendJson(res, 400, { error: 'Category is required.' });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return sendJson(res, 400, { error: 'Date must be in YYYY-MM-DD format.' });
      }

      await txCol.updateOne(
        { _id: txObjId, user_id: user._id },
        { $set: { type, title, amount, category, payment_method: paymentMethod, date, notes } }
      );
      const updated = await txCol.findOne({ _id: txObjId });
      return sendJson(res, 200, { transaction: formatTx(updated) });
    }

    if (method === 'DELETE') {
      await txCol.deleteOne({ _id: txObjId, user_id: user._id });
      return sendJson(res, 200, { deleted: true, id: txMatch[1] });
    }
  }

  // Dashboard Summary
  if (pathname === '/api/summary' && method === 'GET') {
    const monthPrefix = getCurrentMonthPrefix();
    const allTx = await txCol.find({ user_id: user._id }).sort({ date: -1, _id: -1 }).toArray();

    let totalIncome = 0;
    let totalExpenses = 0;
    let monthIncome = 0;
    let monthExpenses = 0;
    const catMap = new Map();
    const monthMap = new Map();

    for (const tx of allTx) {
      const mKey = tx.date.slice(0, 7);
      if (!monthMap.has(mKey)) monthMap.set(mKey, { income: 0, expense: 0 });
      const mEntry = monthMap.get(mKey);

      if (tx.type === 'income') {
        totalIncome += tx.amount;
        mEntry.income += tx.amount;
        if (mKey === monthPrefix) monthIncome += tx.amount;
      } else {
        totalExpenses += tx.amount;
        mEntry.expense += tx.amount;
        if (mKey === monthPrefix) {
          monthExpenses += tx.amount;
          catMap.set(tx.category, (catMap.get(tx.category) || 0) + tx.amount);
        }
      }
    }

    const categoryBreakdown = Array.from(catMap.entries())
      .map(([category, total]) => ({ category, total: Number(total.toFixed(2)) }))
      .sort((a, b) => b.total - a.total);

    const monthlyTrend = getMonthLabels(6).map((m) => {
      const hit = monthMap.get(m.key);
      return {
        month: m.label,
        key: m.key,
        income: hit ? Number(hit.income.toFixed(2)) : 0,
        expense: hit ? Number(hit.expense.toFixed(2)) : 0,
      };
    });

    const netBalance = Number((totalIncome - totalExpenses).toFixed(2));
    const savingsRate =
      monthIncome > 0 ? Number((((monthIncome - monthExpenses) / monthIncome) * 100).toFixed(1)) : 0;
    const budgetUsedPct =
      user.monthly_budget > 0 ? Number(((monthExpenses / user.monthly_budget) * 100).toFixed(1)) : 0;

    return sendJson(res, 200, {
      totalIncome: Number(totalIncome.toFixed(2)),
      totalExpenses: Number(totalExpenses.toFixed(2)),
      netBalance,
      totalCount: allTx.length,
      monthIncome: Number(monthIncome.toFixed(2)),
      monthExpenses: Number(monthExpenses.toFixed(2)),
      monthlyBudget: user.monthly_budget,
      budgetUsedPct,
      savingsRate,
      recentTransactions: allTx.slice(0, 6).map(formatTx),
      categoryBreakdown,
      monthlyTrend,
    });
  }

  // Reports & Analytics
  if (pathname === '/api/reports' && method === 'GET') {
    const monthsCount = Math.min(Math.max(Number(url.searchParams.get('months')) || 6, 1), 12);
    const months = getMonthLabels(monthsCount);
    const minKey = months[0].key;
    const monthPrefix = getCurrentMonthPrefix();

    const periodTx = await txCol
      .find({ user_id: user._id, date: { $gte: `${minKey}-01` } })
      .sort({ amount: -1 })
      .toArray();

    const monthMap = new Map();
    const expCatMap = new Map();
    const incCatMap = new Map();
    const methodMap = new Map();
    const currMonthCatSpend = new Map();
    const topExpenses = [];

    for (const tx of periodTx) {
      const mKey = tx.date.slice(0, 7);
      if (!monthMap.has(mKey)) monthMap.set(mKey, { income: 0, expense: 0 });
      const mEntry = monthMap.get(mKey);

      if (tx.type === 'income') {
        mEntry.income += tx.amount;
        const prev = incCatMap.get(tx.category) || { total: 0, count: 0 };
        incCatMap.set(tx.category, { total: prev.total + tx.amount, count: prev.count + 1 });
      } else {
        mEntry.expense += tx.amount;
        const prevCat = expCatMap.get(tx.category) || { total: 0, count: 0 };
        expCatMap.set(tx.category, { total: prevCat.total + tx.amount, count: prevCat.count + 1 });

        const prevMethod = methodMap.get(tx.payment_method) || { total: 0, count: 0 };
        methodMap.set(tx.payment_method, { total: prevMethod.total + tx.amount, count: prevMethod.count + 1 });

        if (mKey === monthPrefix) {
          currMonthCatSpend.set(tx.category, (currMonthCatSpend.get(tx.category) || 0) + tx.amount);
        }
        if (topExpenses.length < 5) {
          topExpenses.push(formatTx(tx));
        }
      }
    }

    const monthlySeries = months.map((m) => {
      const hit = monthMap.get(m.key);
      const income = hit ? Number(hit.income.toFixed(2)) : 0;
      const expense = hit ? Number(hit.expense.toFixed(2)) : 0;
      return { month: m.label, key: m.key, income, expense, net: Number((income - expense).toFixed(2)) };
    });

    const mapToList = (map, keyName) =>
      Array.from(map.entries())
        .map(([k, v]) => ({ [keyName]: k, total: Number(v.total.toFixed(2)), count: v.count }))
        .sort((a, b) => b.total - a.total);

    const budgets = await database.collection('budgets').find({ user_id: user._id }).toArray();
    const budgetComparison = budgets.map((b) => ({
      category: b.category,
      limit: b.limit_amount,
      spent: Number((currMonthCatSpend.get(b.category) || 0).toFixed(2)),
    }));

    return sendJson(res, 200, {
      monthlySeries,
      expenseByCategory: mapToList(expCatMap, 'category'),
      incomeByCategory: mapToList(incCatMap, 'category'),
      paymentMethods: mapToList(methodMap, 'method'),
      topExpenses,
      budgetComparison,
    });
  }

  // Budgets
  const budgetsCol = database.collection('budgets');
  if (pathname === '/api/budgets' && method === 'GET') {
    const budgets = await budgetsCol.find({ user_id: user._id }).sort({ category: 1 }).toArray();
    return sendJson(res, 200, {
      budgets: budgets.map((b) => ({ category: b.category, limit_amount: b.limit_amount })),
    });
  }

  if (pathname === '/api/budgets' && method === 'PUT') {
    const body = await parseBody(req);
    const category = String(body.category || '').trim();
    const limitAmount = Number(body.limit_amount);
    if (!category) return sendJson(res, 400, { error: 'Category is required.' });
    if (!Number.isFinite(limitAmount) || limitAmount < 0) {
      return sendJson(res, 400, { error: 'Budget limit must be a non-negative number.' });
    }

    await budgetsCol.updateOne(
      { user_id: user._id, category },
      { $set: { user_id: user._id, category, limit_amount: limitAmount } },
      { upsert: true }
    );

    const budgets = await budgetsCol.find({ user_id: user._id }).sort({ category: 1 }).toArray();
    return sendJson(res, 200, {
      budgets: budgets.map((b) => ({ category: b.category, limit_amount: b.limit_amount })),
    });
  }

  // Export CSV
  if (pathname === '/api/export' && method === 'GET') {
    const rows = await txCol.find({ user_id: user._id }).sort({ date: -1 }).toArray();

    const escapeCsv = (val) => {
      const s = String(val ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const header = 'Date,Type,Title,Category,Payment Method,Amount,Notes';
    const lines = rows.map((r) =>
      [r.date, r.type, r.title, r.category, r.payment_method, r.amount, r.notes].map(escapeCsv).join(',')
    );
    const csv = [header, ...lines].join('\n');

    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="expense-tracker-export.csv"',
    });
    return res.end(csv);
  }

  return sendJson(res, 404, { error: 'API endpoint not found.' });
}

function serveStatic(req, res, url) {
  let reqPath = decodeURIComponent(url.pathname);
  if (reqPath === '/') reqPath = '/index.html';

  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(FRONTEND_DIR, safePath);

  if (!fullPath.startsWith(FRONTEND_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
}

async function startServer() {
  await connectDb();

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    try {
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
      } else {
        serveStatic(req, res, url);
      }
    } catch (err) {
      console.error('Server error:', err);
      if (!res.headersSent) {
        sendJson(res, 500, { error: err.message || 'Internal server error' });
      }
    }
  });

  server.listen(PORT, () => {
    console.log(`FinTrack Expense Tracker running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
