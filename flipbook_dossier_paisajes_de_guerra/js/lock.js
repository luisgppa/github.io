// Pantalla de contraseña: deriva la clave (PBKDF2-SHA256) y descifra las páginas (AES-256-GCM).
// Las páginas viajan cifradas (pages/*.bin); sin la contraseña no se pueden ver.
(() => {
  'use strict';
  const C = window.DOSSIER_LOCK;
  const TOTAL = 37, V = '202612231104';
  const names = ['blank', ...Array.from({ length: TOTAL }, (_, i) => `page-${String(i + 1).padStart(2, '0')}`)];
  const lock = document.getElementById('lock');
  const form = document.getElementById('lockForm');
  const input = document.getElementById('lockInput');
  const button = document.getElementById('lockButton');
  const msg = document.getElementById('lockMsg');
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const SS = 'dossier-pdg-key-' + C.salt.slice(0, 8);

  async function decrypt(key, data) {
    const iv = data.slice(0, 12);
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data.slice(12));
  }
  async function deriveKey(pw) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(C.salt), iterations: C.iter, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
  }
  async function keyIsValid(key) {
    try { await decrypt(key, b64(C.check)); return true; } catch (_) { return false; }
  }
  async function openWith(key) {
    let done = 0;
    msg.classList.remove('error');
    msg.textContent = 'Abriendo el dossier… 0%';
    const PAGES = {};
    await Promise.all(names.map(async (n) => {
      const r = await fetch(`pages/${n}.bin?v=${V}`);
      if (!r.ok) throw new Error(`No se pudo cargar ${n}`);
      const plain = await decrypt(key, new Uint8Array(await r.arrayBuffer()));
      PAGES[n] = URL.createObjectURL(new Blob([plain], { type: 'image/webp' }));
      done += 1;
      msg.textContent = `Abriendo el dossier… ${Math.round(done / names.length * 100)}%`;
    }));
    document.querySelectorAll('img[data-page]').forEach((img) => { img.src = PAGES[img.dataset.page]; });
    lock.classList.add('hidden');
    window.__startFlipbook(PAGES);
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    button.disabled = true;
    msg.classList.remove('error');
    msg.textContent = 'Comprobando…';
    try {
      const key = await deriveKey(input.value);
      if (!(await keyIsValid(key))) {
        msg.textContent = 'Contraseña incorrecta';
        msg.classList.add('error');
        button.disabled = false;
        input.select();
        return;
      }
      // Recordar la clave solo en esta pestaña, para no pedirla al recargar.
      try { sessionStorage.setItem(SS, JSON.stringify(Array.from(new Uint8Array(await crypto.subtle.exportKey('raw', key))))); } catch (_) {}
      await openWith(key);
    } catch (error) {
      console.error(error);
      msg.textContent = 'No se ha podido abrir el dossier.';
      msg.classList.add('error');
      button.disabled = false;
    }
  });

  (async () => {
    const saved = sessionStorage.getItem(SS);
    if (saved) {
      try {
        const key = await crypto.subtle.importKey('raw', new Uint8Array(JSON.parse(saved)), 'AES-GCM', false, ['decrypt']);
        if (await keyIsValid(key)) { await openWith(key); return; }
      } catch (_) {}
      sessionStorage.removeItem(SS);
    }
    input.focus();
  })();
})();
