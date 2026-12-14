import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { connectDB, isMongoConnected } from './config/db.js';
import apiRoutes from './routes/api.js';
import { seedDatabase } from './seeds/seedData.js';
import { dataService } from './services/dataService.js';
import { syncSeniorUserAccount } from './controllers/seniorController.js';
import { processReturnReminders } from './controllers/notificationController.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIST = path.resolve(__dirname, '../../frontend/dist');

const isProd = process.env.NODE_ENV === 'production';
const app = express();
const PORT = process.env.PORT || 5000;

// Behind Render/Vercel/nginx the real client IP is in X-Forwarded-For (needed for rate limiting)
app.set('trust proxy', 1);
app.disable('x-powered-by');

const configuredOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map(o => o.trim().replace(/\/$/, ''))
  .filter(Boolean);
if (process.env.RENDER_EXTERNAL_URL) configuredOrigins.push(process.env.RENDER_EXTERNAL_URL.replace(/\/$/, ''));
const allowedOrigins = new Set(['http://localhost:5173', 'http://127.0.0.1:5173', ...configuredOrigins]);

// CORS: allow configured origins AND same-origin requests (the built frontend is served by this
// server, and browsers attach an Origin header to same-origin POST/PUT). Disallowed origins simply get
// no CORS headers (browser blocks them) instead of a 500.
app.use(cors((req, callback) => {
  const origin = req.header('Origin');
  let sameOrigin = false;
  if (origin) {
    try { sameOrigin = new URL(origin).host === req.headers.host; } catch { /* malformed Origin */ }
  }
  callback(null, { origin: !origin || sameOrigin || allowedOrigins.has(origin), credentials: true });
}));

// Basic security headers (no extra dependency)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (isProd) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  next();
});

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Minimal in-memory rate limiter for credential endpoints (brute-force protection)
const attempts = new Map();
const rateLimitAuth = (max = 30, windowMs = 15 * 60 * 1000) => (req, res, next) => {
  const now = Date.now();
  const key = req.ip;
  const entry = attempts.get(key);
  if (!entry || entry.reset < now) {
    attempts.set(key, { count: 1, reset: now + windowMs });
    return next();
  }
  entry.count += 1;
  if (entry.count > max) {
    res.setHeader('Retry-After', Math.ceil((entry.reset - now) / 1000));
    return res.status(429).json({ success: false, message: 'Too many attempts. Please try again later.' });
  }
  next();
};
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of attempts) if (v.reset < now) attempts.delete(k);
}, 10 * 60 * 1000).unref();
app.use(['/api/auth/login', '/api/auth/register'], rateLimitAuth());

// Health Check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    database: isMongoConnected ? 'MongoDB Atlas' : 'Local Persistence Engine',
    appName: 'Robotics Club — Component Management System'
  });
});

// Mount API Routes
app.use('/api', apiRoutes);

// Unknown API routes → JSON 404 (never the SPA HTML)
app.use('/api', (req, res) => {
  res.status(404).json({ success: false, message: `API route not found: ${req.method} ${req.originalUrl}` });
});

// Serve built frontend bundle when dist exists
if (fs.existsSync(path.join(FRONTEND_DIST, 'index.html'))) {
  app.use(express.static(FRONTEND_DIST, { index: false, maxAge: '1h' }));
  app.get('*', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(FRONTEND_DIST, 'index.html'));
  });
}

// Error Handling Middleware
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error('Unhandled server error:', err);
  res.status(status).json({
    success: false,
    message: status >= 500 && isProd ? 'Internal Server Error' : (err.message || 'Internal Server Error')
  });
});

const assertProductionConfig = () => {
  if (!isProd) return;
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 16) {
    throw new Error('JWT_SECRET must be set (16+ chars) in production.');
  }
  if (process.env.ENABLE_DEMO_AUTH === 'true') {
    throw new Error('ENABLE_DEMO_AUTH=true lets anyone impersonate any user and must not be used in production.');
  }
};

// First boot on an empty database
const initialiseEmptyDatabase = async () => {
  const hasComponents = (await dataService.getComponents({ includeArchived: true })).length > 0;
  const hasUsers = (await dataService.getUsers()).length > 0;
  // Never seed (seeding WIPES data) if anything exists, e.g. all components archived or a user registered.
  if (hasComponents || hasUsers) return;

  if (!isProd || process.env.SEED_DEMO_DATA === 'true') {
    console.log('⚡ Empty database detected. Seeding demo robotics data...');
    await seedDatabase({ connect: false });
    return;
  }

  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || password.length < 8) {
    throw new Error('Empty production database: set ADMIN_EMAIL and ADMIN_PASSWORD (8+ chars) to create the first administrator.');
  }
  await dataService.createUser({
    fullName: process.env.ADMIN_NAME || 'Club Administrator',
    email,
    passwordHash: await bcrypt.hash(password, 10),
    membershipId: 'ADMIN-001',
    department: 'Robotics Club',
    academicYear: 'Staff',
    teamName: 'Administration',
    role: 'ADMIN',
    status: 'ACTIVE'
  });
  console.log(`🔐 Created first administrator account: ${email}`);
};

// Start Server
const startServer = async () => {
  try {
    assertProductionConfig();
    await connectDB();
    await initialiseEmptyDatabase();

    // Ensure SENIOR user accounts and senior directory records stay linked without creating duplicates
    const allSeniors = await dataService.getSeniors();
    for (const senior of allSeniors) {
      if (senior.linkedUserId) continue;
      try {
        const syncResult = await syncSeniorUserAccount({
          seniorName: senior.fullName || 'Senior',
          email: senior.email,
          phoneNumber: senior.phoneNumber || '',
          department: senior.department || 'Robotics Club',
          position: senior.position || 'Senior Coordinator'
        });
        if (syncResult.linkedUserId) {
          await dataService.updateSenior(senior._id || senior.id, {
            linkedUserId: syncResult.linkedUserId
          });
        }
      } catch (syncErr) {
        console.error(`Senior account sync failed for "${senior.fullName}":`, syncErr.message);
      }
    }

    // Run overdue & return-deadline reminder checks on startup and every 6 hours
    await processReturnReminders().catch(err => console.error('Reminder startup error:', err.message));
    setInterval(() => {
      processReturnReminders().catch(err => console.error('Reminder scheduler error:', err.message));
    }, 6 * 60 * 60 * 1000).unref();

    const server = app.listen(PORT, '0.0.0.0', () => {
      console.log(`====================================================`);
      console.log(`🤖 Robotics Club API Server running on port ${PORT}`);
      console.log(`📡 URL: http://localhost:${PORT}`);
      console.log(`💾 Database: ${isMongoConnected ? 'MongoDB Atlas' : 'Local File Persistence Engine'}`);
      console.log(`====================================================`);
    });
    server.on('error', (err) => {
      console.error('Server listen error:', err.message);
      process.exit(1);
    });

    const shutdown = () => server.close(() => process.exit(0));
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
};

process.on('unhandledRejection', (reason) => console.error('Unhandled promise rejection:', reason));

startServer();
