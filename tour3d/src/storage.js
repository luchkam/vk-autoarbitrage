import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(process.cwd(), 'data');
const SESSIONS_DIR = path.join(ROOT, 'sessions');
const JOBS_DIR = path.join(ROOT, 'jobs');
const TOURS_DIR = path.join(ROOT, 'tours');

export async function initStorage() {
  for (const dir of [ROOT, SESSIONS_DIR, JOBS_DIR, TOURS_DIR]) {
    await fs.mkdir(dir, { recursive: true });
  }
}

export function sessionDir(sessionId) {
  return path.join(SESSIONS_DIR, sessionId);
}

export function sessionFilesDir(sessionId) {
  return path.join(sessionDir(sessionId), 'files');
}

export async function ensureSession(sessionId) {
  await fs.mkdir(sessionFilesDir(sessionId), { recursive: true });
  const metaPath = path.join(sessionDir(sessionId), 'session.json');
  try {
    const raw = await fs.readFile(metaPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    const meta = { id: sessionId, createdAt: Date.now(), files: [] };
    await fs.writeFile(metaPath, JSON.stringify(meta, null, 2));
    return meta;
  }
}

export async function readSession(sessionId) {
  const metaPath = path.join(sessionDir(sessionId), 'session.json');
  const raw = await fs.readFile(metaPath, 'utf8');
  return JSON.parse(raw);
}

export async function writeSession(meta) {
  const metaPath = path.join(sessionDir(meta.id), 'session.json');
  await fs.writeFile(metaPath, JSON.stringify(meta, null, 2));
}

export async function appendSessionFile(sessionId, fileMeta) {
  const meta = await readSession(sessionId);
  meta.files.push(fileMeta);
  await writeSession(meta);
  return meta;
}

export async function writeJob(job) {
  const p = path.join(JOBS_DIR, `${job.id}.json`);
  await fs.writeFile(p, JSON.stringify(job, null, 2));
}

export async function readJob(jobId) {
  const p = path.join(JOBS_DIR, `${jobId}.json`);
  const raw = await fs.readFile(p, 'utf8');
  return JSON.parse(raw);
}

export function tourDir(tourId) {
  return path.join(TOURS_DIR, tourId);
}

export async function ensureTour(tourId) {
  await fs.mkdir(tourDir(tourId), { recursive: true });
}

export async function writeTourMeta(tourId, meta) {
  await ensureTour(tourId);
  await fs.writeFile(path.join(tourDir(tourId), 'meta.json'), JSON.stringify(meta, null, 2));
}

export async function readTourMeta(tourId) {
  const raw = await fs.readFile(path.join(tourDir(tourId), 'meta.json'), 'utf8');
  return JSON.parse(raw);
}
