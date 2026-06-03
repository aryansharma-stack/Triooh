const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const multer = require('multer');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const dbModule = require('./db');

// Create a dynamic db proxy that works with test injection
const db = new Proxy({}, {
  get(target, prop) {
    // Always get the current db from the module
    const currentDb = dbModule.db && typeof dbModule.db === 'object' && 'prepare' in dbModule.db 
      ? dbModule.db 
      : dbModule;
    return currentDb[prop];
  }
});

const app = express();
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-key-for-dev';
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(cookieParser());

app.get('/api/health', (req, res) => {
  res.json({ success: true, message: 'DGDrive API is running', db: process.env.DB_NAME });
});

app.get('/api', (req, res) => {
  res.json({ success: true, message: 'DGDrive API', version: '1.0.0' });
});

app.get('/api/auth/login', (req, res) => {
  res.json({
    success: true,
    message: 'Login endpoint is working. Use POST with JSON body: { "email": "...", "password": "..." }',
  });
});

const getAppBaseUrl = (req) => {
  const configured = process.env.APP_BASE_URL?.replace(/\/$/, '');
  if (configured) return configured;
  return `${req.protocol}://${req.get('host')}`;
};

const mapImage = (img, req) => {
  const baseUrl = getAppBaseUrl(req);
  return {
    id: img.id,
    name: img.name,
    original_name: img.original_name,
    path: `${baseUrl}/api/images/${img.id}/file`,
    size: img.size,
    folder_id: img.folder_id,
    village_id: img.village_id,
    created_at: img.created_at,
  };
};

const initDb = async () => {
  const admin = await db.prepare('SELECT * FROM users WHERE email = ?').get('admin@drive.local');
  if (!admin) {
    const hash = await bcrypt.hash('Admin@123', 10);
    await db.prepare('INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)').run('Super Admin', 'admin@drive.local', hash, 'super_admin');
  }

  const countries = await db.prepare('SELECT count(*) as c FROM countries').get();
  if (countries.c === 0) {
    const infoC = await db.prepare('INSERT INTO countries (name, code) VALUES (?, ?)').run('India', 'IN');
    const infoS = await db.prepare('INSERT INTO states (name, country_id) VALUES (?, ?)').run('Rajasthan', infoC.lastInsertRowid);
    const infoCity = await db.prepare('INSERT INTO cities (name, state_id) VALUES (?, ?)').run('Jaipur', infoS.lastInsertRowid);
    await db.prepare('INSERT INTO villages (name, city_id) VALUES (?, ?)').run('Kaladera', infoCity.lastInsertRowid);
    await db.prepare('INSERT INTO villages (name, city_id) VALUES (?, ?)').run('Chomu', infoCity.lastInsertRowid);
  }
};

const auth = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1] || req.cookies.access_token;
    if (!token) return res.status(401).json({ success: false, message: 'Unauthorized' });
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = await db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(decoded.id);
    if (!req.user) return res.status(401).json({ success: false, message: 'User not found' });
    next();
  } catch (err) { res.status(401).json({ success: false, message: 'Invalid token' }); }
};

const adminAuth = (req, res, next) => {
  if (req.user?.role !== 'super_admin') return res.status(403).json({ success: false, message: 'Forbidden' });
  next();
};

// --- AUTH & USERS ---
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  const user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !(await bcrypt.compare(password, user.password))) return res.status(401).json({ success: false, message: 'Invalid credentials' });
  const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '1d' });
  res.cookie('access_token', token, { httpOnly: false });
  res.json({ success: true, data: { access_token: token, user: { id: user.id, name: user.name, email: user.email, role: user.role } } });
});
app.post('/api/auth/logout', (req, res) => { res.clearCookie('access_token'); res.json({ success: true, message: 'Logged out' }); });
app.get('/api/auth/me', auth, (req, res) => res.json({ success: true, data: req.user }));

app.get('/api/users', auth, adminAuth, async (req, res) => {
  const users = await db.prepare('SELECT id, name, email, role, created_at FROM users').all();
  res.json({ success: true, data: users });
});
app.put('/api/users/:id/role', auth, adminAuth, async (req, res) => {
  await db.prepare('UPDATE users SET role = ? WHERE id = ?').run(req.body.role, req.params.id);
  res.json({ success: true, message: 'Role updated' });
});
app.post('/api/users', auth, adminAuth, async (req, res) => {
  const { name, email, password, role } = req.body;
  try {
    const hash = await bcrypt.hash(password, 10);
    await db.prepare('INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)').run(name, email, hash, role || 'viewer');
    res.json({ success: true, message: 'User created' });
  } catch (e) { res.status(400).json({ success: false, message: 'Email may exist' }); }
});

// --- LOCATIONS ---
app.get('/api/locations/countries', auth, async (req, res) => {
  res.json({ success: true, data: await db.prepare('SELECT * FROM countries ORDER BY name ASC').all() });
});
app.get('/api/locations/states', auth, async (req, res) => {
  const states = req.query.country_id
    ? await db.prepare('SELECT * FROM states WHERE country_id = ? ORDER BY name ASC').all(req.query.country_id)
    : await db.prepare('SELECT * FROM states ORDER BY name ASC').all();
  res.json({ success: true, data: states });
});
app.get('/api/locations/cities', auth, async (req, res) => {
  const cities = req.query.state_id
    ? await db.prepare('SELECT * FROM cities WHERE state_id = ? ORDER BY name ASC').all(req.query.state_id)
    : await db.prepare('SELECT * FROM cities ORDER BY name ASC').all();
  res.json({ success: true, data: cities });
});
app.get('/api/locations/villages', auth, async (req, res) => {
  const villages = req.query.city_id
    ? await db.prepare('SELECT * FROM villages WHERE city_id = ? ORDER BY name ASC').all(req.query.city_id)
    : await db.prepare('SELECT * FROM villages ORDER BY name ASC').all();
  res.json({ success: true, data: villages });
});

app.post('/api/locations/:type', auth, adminAuth, async (req, res) => {
  const { type } = req.params;
  const { name, parent_id, code } = req.body;
  try {
    if (type === 'countries') await db.prepare('INSERT INTO countries (name, code) VALUES (?, ?)').run(name, code);
    if (type === 'states') await db.prepare('INSERT INTO states (name, country_id) VALUES (?, ?)').run(name, parent_id);
    if (type === 'cities') await db.prepare('INSERT INTO cities (name, state_id) VALUES (?, ?)').run(name, parent_id);
    if (type === 'villages') await db.prepare('INSERT INTO villages (name, city_id) VALUES (?, ?)').run(name, parent_id);
    res.json({ success: true, message: 'Created' });
  } catch (e) { res.status(400).json({ success: false, message: e.message }); }
});

app.delete('/api/locations/:type/:id', auth, adminAuth, async (req, res) => {
  const { type, id } = req.params;
  try {
    await db.prepare(`DELETE FROM ${type} WHERE id = ?`).run(id);
    res.json({ success: true, message: 'Deleted' });
  } catch (e) { res.status(400).json({ success: false, message: e.message }); }
});

// --- DRIVE ---
app.get('/api/folders', auth, async (req, res) => {
  const { village_id } = req.query;
  const folders = village_id
    ? await db.prepare('SELECT * FROM folders WHERE village_id = ? ORDER BY name ASC').all(village_id)
    : await db.prepare('SELECT * FROM folders ORDER BY name ASC').all();
  res.json({ success: true, data: folders });
});
app.post('/api/folders', auth, async (req, res) => {
  const { name, village_id, parent_id } = req.body;
  const info = await db.prepare('INSERT INTO folders (name, village_id, parent_id) VALUES (?, ?, ?)').run(name, village_id, parent_id || null);
  res.json({ success: true, data: await db.prepare('SELECT * FROM folders WHERE id = ?').get(info.lastInsertRowid) });
});
app.put('/api/folders/:id', auth, async (req, res) => {
  await db.prepare('UPDATE folders SET name = ? WHERE id = ?').run(req.body.name, req.params.id);
  res.json({ success: true, message: 'Updated' });
});
app.delete('/api/folders/:id', auth, async (req, res) => {
  await db.prepare('DELETE FROM folders WHERE id = ?').run(req.params.id);
  res.json({ success: true, message: 'Deleted' });
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

app.get('/api/images', auth, async (req, res) => {
  const { folder_id } = req.query;
  const images = folder_id
    ? await db.prepare('SELECT id, name, original_name, size, folder_id, village_id, created_at FROM images WHERE folder_id = ? ORDER BY created_at DESC').all(folder_id)
    : await db.prepare('SELECT id, name, original_name, size, folder_id, village_id, created_at FROM images WHERE folder_id IS NULL ORDER BY created_at DESC').all();
  res.json({ success: true, data: images.map((img) => mapImage(img, req)) });
});

app.get('/api/images/:id/file', async (req, res) => {
  const img = await db.prepare('SELECT data, mime_type, original_name FROM images WHERE id = ?').get(req.params.id);
  if (!img?.data) return res.status(404).json({ success: false, message: 'Image not found' });
  res.set('Content-Type', img.mime_type || 'application/octet-stream');
  res.set('Cache-Control', 'public, max-age=31536000');
  res.send(img.data);
});

app.post('/api/images/upload', auth, upload.array('images[]'), async (req, res) => {
  const { folder_id, village_id } = req.body;
  const results = [];
  for (const file of req.files) {
    const storedName = `${Date.now()}-${file.originalname}`;
    const info = await db.prepare(
      'INSERT INTO images (name, original_name, size, folder_id, village_id, data, mime_type) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      storedName,
      file.originalname,
      file.size,
      folder_id || null,
      village_id || null,
      file.buffer,
      file.mimetype || 'application/octet-stream'
    );
    const row = await db.prepare('SELECT id, name, original_name, size, folder_id, village_id, created_at FROM images WHERE id = ?').get(info.lastInsertRowid);
    results.push(mapImage(row, req));
  }
  res.json({ success: true, data: results });
});

app.delete('/api/images/:id', auth, async (req, res) => {
  await db.prepare('DELETE FROM images WHERE id = ?').run(req.params.id);
  res.json({ success: true, message: 'Deleted' });
});

// Export app for tests, only start server if not being required
if (require.main === module) {
  initDb()
    .then(() => {
      app.listen(PORT, () => console.log(`Backend running on port ${PORT} (MySQL: ${process.env.DB_NAME})`));
    })
    .catch((err) => {
      console.error('Failed to connect to database:', err.message);
      process.exit(1);
    });
}

module.exports = app;
