// Stub provider: simulates 3D Gaussian Splat generation.
// Lets you test the full upload -> processing -> share-link UX
// before wiring a real generator (KIRI Engine, Polycam, self-hosted nerfstudio, ...).

const DEFAULT_DELAY_MS = 4000;

export function createStubProvider({ processMs } = {}) {
  const delay = Number.isFinite(processMs) ? processMs : DEFAULT_DELAY_MS;

  return {
    name: 'stub',
    async process(job, { onProgress, demoSplatUrl }) {
      const steps = [
        { progress: 10, message: 'Принимаем файлы' },
        { progress: 35, message: 'Извлекаем кадры' },
        { progress: 60, message: 'Считаем Gaussian Splats' },
        { progress: 85, message: 'Оптимизируем сцену' },
        { progress: 95, message: 'Публикуем тур' },
      ];

      const step = Math.max(200, Math.floor(delay / steps.length));
      for (const s of steps) {
        await sleep(step);
        await onProgress(s);
      }

      return {
        // Empty splatUrl -> viewer shows the demo placeholder.
        // Set STUB_DEMO_SPLAT_URL in .env to render an actual splat.
        splatUrl: demoSplatUrl || '',
        demo: true,
        note: 'Сгенерировано stub-провайдером. Подключите реальный API в src/providers/.',
      };
    },
  };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
