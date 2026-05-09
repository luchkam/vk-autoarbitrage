// KIRI Engine API provider stub.
//
// KIRI Engine offers photogrammetry / 3D Gaussian Splatting from photos and video:
//   https://www.kiriengine.app/api
//
// Endpoints, request shape and field names below are placeholders -
// verify against the docs you receive with your developer key, and adjust.
//
// Required env:
//   KIRI_API_KEY  - developer key from kiriengine.app
//
// Public methods follow the same interface as the stub provider, so the rest
// of the app does not care which generator is plugged in.

import fs from 'node:fs';
import path from 'node:path';

const KIRI_BASE = process.env.KIRI_API_BASE || 'https://api.kiriengine.com';

export function createKiriProvider({ apiKey }) {
  if (!apiKey) {
    throw new Error('KIRI_API_KEY is required for the kiri provider');
  }

  return {
    name: 'kiri',
    async process(job, { onProgress }) {
      await onProgress({ progress: 5, message: 'Загрузка в KIRI Engine' });

      // 1) Upload photos / video to KIRI as multipart.
      const form = new FormData();
      form.append('modelType', '3DGS');
      for (const f of job.files) {
        const buf = await fs.promises.readFile(f.path);
        const blob = new Blob([buf], { type: f.mimeType || 'application/octet-stream' });
        form.append('files', blob, f.originalName || path.basename(f.path));
      }

      const uploadRes = await fetch(`${KIRI_BASE}/api/v1/open/photo/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      });
      if (!uploadRes.ok) {
        throw new Error(`KIRI upload failed: ${uploadRes.status} ${await uploadRes.text()}`);
      }
      const upload = await uploadRes.json();
      const serialize = upload.data?.serialize || upload.serialize;
      if (!serialize) {
        throw new Error('KIRI upload did not return a job id (serialize)');
      }

      await onProgress({ progress: 25, message: 'KIRI обрабатывает сцену' });

      // 2) Poll for status until done.
      const deadline = Date.now() + 30 * 60 * 1000; // 30 min cap
      let status = 'processing';
      let result;
      while (Date.now() < deadline) {
        await sleep(15000);
        const r = await fetch(`${KIRI_BASE}/api/v1/open/model/getStatus?serialize=${serialize}`, {
          headers: { Authorization: `Bearer ${apiKey}` },
        });
        if (!r.ok) continue;
        const j = await r.json();
        status = j.data?.status || j.status;
        if (status === 'success' || status === 'done' || status === 2) {
          result = j.data || j;
          break;
        }
        if (status === 'failed' || status === 'error' || status === 3) {
          throw new Error(`KIRI processing failed: ${JSON.stringify(j)}`);
        }
        await onProgress({ progress: Math.min(90, 25 + (Date.now() - job.startedAt) / 60000), message: 'KIRI обрабатывает сцену' });
      }

      if (!result) throw new Error('KIRI processing timed out');

      await onProgress({ progress: 95, message: 'Получаем splat' });

      // 3) Pull the .ply / .splat artifact and stash it locally so we can serve it.
      const downloadUrl = result.modelUrl || result.fileUrl || result.url;
      if (!downloadUrl) {
        throw new Error('KIRI response did not include a downloadable model URL');
      }

      return { splatUrl: downloadUrl, demo: false };
    },
  };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
