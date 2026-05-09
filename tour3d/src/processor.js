import { nanoid } from 'nanoid';
import { readSession, writeJob, readJob, writeTourMeta } from './storage.js';
import { createStubProvider } from './providers/stub.js';
import { createKiriProvider } from './providers/kiri.js';

let provider;

export function getProvider() {
  if (provider) return provider;
  const name = (process.env.PROVIDER || 'stub').toLowerCase();
  if (name === 'kiri') {
    provider = createKiriProvider({ apiKey: process.env.KIRI_API_KEY });
  } else {
    provider = createStubProvider({
      processMs: Number(process.env.STUB_PROCESS_MS) || undefined,
    });
  }
  return provider;
}

export async function startJob(sessionId) {
  const session = await readSession(sessionId);
  if (!session.files.length) {
    throw new Error('В сессии нет загруженных файлов');
  }

  const jobId = nanoid(12);
  const tourId = nanoid(10);
  const job = {
    id: jobId,
    sessionId,
    tourId,
    status: 'queued',
    progress: 0,
    message: 'В очереди',
    createdAt: Date.now(),
    startedAt: null,
    finishedAt: null,
    files: session.files,
    error: null,
    result: null,
  };
  await writeJob(job);

  // Fire-and-forget: process asynchronously, the client polls status.
  setImmediate(() => runJob(jobId).catch((err) => console.error('[job]', jobId, err)));

  return job;
}

async function runJob(jobId) {
  const job = await readJob(jobId);
  job.status = 'processing';
  job.startedAt = Date.now();
  job.progress = 1;
  job.message = 'Старт обработки';
  await writeJob(job);

  const onProgress = async ({ progress, message }) => {
    const fresh = await readJob(jobId);
    fresh.progress = Math.max(fresh.progress, Math.round(progress));
    if (message) fresh.message = message;
    await writeJob(fresh);
  };

  try {
    const result = await getProvider().process(job, {
      onProgress,
      demoSplatUrl: process.env.STUB_DEMO_SPLAT_URL || '',
    });

    const tourMeta = {
      id: job.tourId,
      jobId,
      sessionId: job.sessionId,
      createdAt: Date.now(),
      provider: getProvider().name,
      splatUrl: result.splatUrl || '',
      demo: !!result.demo,
      note: result.note || null,
    };
    await writeTourMeta(job.tourId, tourMeta);

    const fresh = await readJob(jobId);
    fresh.status = 'done';
    fresh.progress = 100;
    fresh.message = 'Готово';
    fresh.finishedAt = Date.now();
    fresh.result = tourMeta;
    await writeJob(fresh);
  } catch (err) {
    const fresh = await readJob(jobId);
    fresh.status = 'failed';
    fresh.error = String(err?.message || err);
    fresh.finishedAt = Date.now();
    await writeJob(fresh);
  }
}
