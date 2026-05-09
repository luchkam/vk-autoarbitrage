// Lightweight 3D Gaussian Splat viewer.
// Loads @mkkellogg/gaussian-splats-3d from a CDN on demand so the page works
// without any build step. If no splat URL is available (stub provider with no
// STUB_DEMO_SPLAT_URL), shows a placeholder explaining how to plug a real one in.

const tourId = location.pathname.split('/').pop();
const placeholder = document.getElementById('placeholder');
const provLabel = document.getElementById('prov');
const badge = document.getElementById('badge');
const app = document.getElementById('app');

(async function init() {
  let meta;
  try {
    const r = await fetch(`/api/tours/${tourId}`);
    if (!r.ok) throw new Error('not found');
    meta = await r.json();
  } catch {
    showPlaceholder('stub', 'Тур не найден.');
    return;
  }

  if (meta.provider) provLabel.textContent = meta.provider;

  if (!meta.splatUrl) {
    showPlaceholder(meta.provider, meta.note);
    return;
  }

  showBadge(`Провайдер: ${meta.provider}${meta.demo ? ' (demo)' : ''}`);
  try {
    await renderSplat(meta.splatUrl);
  } catch (err) {
    console.error(err);
    showPlaceholder(meta.provider, `Не удалось загрузить splat: ${err.message || err}`);
  }
})();

function showPlaceholder(provider, note) {
  placeholder.hidden = false;
  if (provider) provLabel.textContent = provider;
  if (note) {
    const extra = document.createElement('p');
    extra.style.color = '#8b96a5';
    extra.style.fontSize = '13px';
    extra.style.marginTop = '8px';
    extra.textContent = note;
    placeholder.appendChild(extra);
  }
}

function showBadge(text) {
  badge.hidden = false;
  badge.textContent = text;
}

async function renderSplat(url) {
  // Dynamic ESM import via importmap-free CDN URL.
  const [{ default: SPLAT }, THREE] = await Promise.all([
    import('https://cdn.jsdelivr.net/npm/@mkkellogg/gaussian-splats-3d@0.4.4/build/gaussian-splats-3d.module.js')
      .then((m) => ({ default: m })),
    import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js'),
  ]);

  const viewer = new SPLAT.Viewer({
    rootElement: app,
    cameraUp: [0, -1, 0],
    initialCameraPosition: [0, 0, 5],
    initialCameraLookAt: [0, 0, 0],
    sharedMemoryForWorkers: false,
    threeScene: new THREE.Scene(),
  });

  await viewer.addSplatScene(url, {
    progressiveLoad: true,
    showLoadingUI: true,
  });
  viewer.start();
}
