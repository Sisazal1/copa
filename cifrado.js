// Datos de Garmin cifrados para la web publicada (Pulso y Copa en el iPhone, sin PC ni Tailscale).
// publicar.py sube datos.enc: AES-256-GCM con clave PBKDF2-SHA256 sacada de tu llave (.pulso-token).
// GitHub solo ve texto cifrado; la llave vive en este iPhone (localStorage) y nunca sale de él.
export const HOSTED = !!document.querySelector('meta[name="pulso-host"]');
const LK = 'pulso-llave';
export const getLlave = () => localStorage.getItem(LK) || '';
export const setLlave = (k) => localStorage.setItem(LK, String(k).trim());

const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function abrir(box, llave) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(llave), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(box.salt), iterations: box.it },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const plano = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(box.iv) }, key, bytes(box.ct));
  return JSON.parse(new TextDecoder().decode(plano));
}

let memo = null;
/** { estado: 'ok' | 'sin-llave' | 'llave-mala' | 'sin-datos', datos? } — sin red sirve la última copia guardada. */
export function datos(llave = getLlave()) {
  if (memo && memo.llave === llave) return memo.p;
  const p = (async () => {
    if (!llave) return { estado: 'sin-llave' };
    let box = null;
    try { const r = await fetch('datos.enc', { cache: 'no-store' }); if (r.ok) box = await r.json(); } catch { /* sin red y sin copia */ }
    if (!box) return { estado: 'sin-datos' };
    try { return { estado: 'ok', datos: await abrir(box, llave) }; } catch { return { estado: 'llave-mala' }; }
  })();
  memo = { llave, p };
  return p;
}
