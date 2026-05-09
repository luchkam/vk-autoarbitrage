import express from 'express';
import multer from 'multer';
import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { nanoid } from 'nanoid';

import {
  initStorage,
  ensureSession,
  appendSessionFile,
  sessionFilesDir,
  readJob,
  readTourMeta,
} from './src/storage.js';
import { startJob, getProvider } from './src/processor.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_FILE_MB = Number(process.env.MAX_FILE_MB) || 500;

await initStorage();

const storage = multer.diskStorage({
  destination: async (req, _file, cb) => {
    try {
      const sessionId = req.params.sessionId;
      await ensureSession(sessionId);
      cb(null, sessionFilesDir(sessionId));
    } catch (err) {
      cb(err);
    }
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '';
    cb(null, `${Date.now()}-${nanoid(8)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_MB * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok =
      file.mimetype.startsWith('image/') ||
      file.mimetype.startsWith('video/');
    if (!ok) return cb(new Error('Поддерживаются только фото и видео'));
    cb(null, true);
  },
});

const app = express();
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Eagerly initialize provider so config errors surface at boot.
try {
  console.log('[provider]', getProvider().name);
} catch (err) {
  console.error('[provider] failed to init:', err.message);
  process.exit(1);
}

// Create a new upload session.
app.post('/api/sessions', async (_req, res) => {
  const sessionId = nanoid(12);
  const meta = await ensureSession(sessionId);
  res.json({ sessionId: meta.id });
});

// Upload a single file into a session (one request per file -> per-file XHR progress).
app.post('/api/sessions/:sessionId/files', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'no file' });
  const fileMeta = {
    id: nanoid(10),
    originalName: req.file.originalname,
    storedName: req.file.filename,
    mimeType: req.file.mimetype,
    size: req.file.size,
    path: req.file.path,
    uploadedAt: Date.now(),
  };
  await appendSessionFile(req.params.sessionId, fileMeta);
  res.json({ file: { id: fileMeta.id, name: fileMeta.originalName, size: fileMeta.size } });
});

// Kick off processing for a session.
app.post('/api/sessions/:sessionId/process', async (req, res) => {
  try {
    const job = await startJob(req.params.sessionId);
    res.json({ jobId: job.id, tourId: job.tourId });
  } catch (err) {
    res.status(400).json({ error: String(err.message || err) });
  }
});

// Poll job status.
app.get('/api/jobs/:jobId', async (req, res) => {
  try {
    const job = await readJob(req.params.jobId);
    const tourUrl = job.status === 'done'
      ? buildTourUrl(req, job.tourId)
      : null;
    res.json({
      id: job.id,
      status: job.status,
      progress: job.progress,
      message: job.message,
      error: job.error,
      tourId: job.tourId,
      tourUrl,
    });
  } catch {
    res.status(404).json({ error: 'job not found' });
  }
});

// Tour viewer page (served as static viewer.html with query param).
app.get('/tour/:tourId', async (req, res) => {
  try {
    await readTourMeta(req.params.tourId);
  } catch {
    return res.status(404).type('html').send('<h1>Тур не найден</h1>');
  }
  res.sendFile(path.join(__dirname, 'public', 'viewer.html'));
});

// JSON metadata for a tour, used by viewer.html to load the splat.
app.get('/api/tours/:tourId', async (req, res) => {
  try {
    const meta = await readTourMeta(req.params.tourId);
    res.json(meta);
  } catch {
    res.status(404).json({ error: 'tour not found' });
  }
});

app.get('/health', (_req, res) => res.json({ ok: true, provider: getProvider().name }));

// Multer / generic error handler.
app.use((err, _req, res, _next) => {
  console.error('[err]', err);
  res.status(400).json({ error: String(err.message || err) });
});

function buildTourUrl(req, tourId) {
  const base = (process.env.PUBLIC_ORIGIN || '').replace(/\/$/, '');
  if (base) return `${base}/tour/${tourId}`;
  const proto = req.headers['x-forwarded-proto'] || req.protocol;
  const host = req.headers['x-forwarded-host'] || req.get('host');
  return `${proto}://${host}/tour/${tourId}`;
}

app.listen(PORT, () => {
  console.log(`[tour3d] http://localhost:${PORT}`);
});
