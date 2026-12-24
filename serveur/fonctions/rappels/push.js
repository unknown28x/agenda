// Web Push (RFC 8291 et 8292) avec les outils de chiffrement du navigateur, sans bibliothèque.
const te = new TextEncoder();
export const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
export const de64 = s => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const colle = (...l) => { const r = new Uint8Array(l.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of l) { r.set(x, i); i += x.length; } return r; };
const EC = { name: 'ECDSA', namedCurve: 'P-256' }, DH = { name: 'ECDH', namedCurve: 'P-256' };
const hkdf = async (sel, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sel, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));

export async function creerCles() { const k = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']); return { publique: b64(await crypto.subtle.exportKey('raw', k.publicKey)), privee: await crypto.subtle.exportKey('jwk', k.privateKey) }; }

export async function chiffrer(texte, cle, secret) {
  const eux = de64(cle), moi = await crypto.subtle.generateKey(DH, true, ['deriveBits']), pub = new Uint8Array(await crypto.subtle.exportKey('raw', moi.publicKey));
  const commun = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', eux, DH, false, []) }, moi.privateKey, 256));
  const ikm = await hkdf(de64(secret), commun, colle(te.encode('WebPush: info\0'), eux, pub), 32), sel = crypto.getRandomValues(new Uint8Array(16));
  const k = await crypto.subtle.importKey('raw', await hkdf(sel, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: await hkdf(sel, ikm, te.encode('Content-Encoding: nonce\0'), 12) }, k, colle(te.encode(texte), new Uint8Array([2]))));
  return colle(sel, new Uint8Array([0, 0, 16, 0, pub.length]), pub, c);
}
export async function jeton(adresse, cles, contact) {
  const p = b64(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))) + '.' + b64(te.encode(JSON.stringify({ aud: new URL(adresse).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: contact })));
  const k = await crypto.subtle.importKey('jwk', cles.privee, EC, false, ['sign']);
  return `vapid t=${p}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, te.encode(p)))}, k=${cles.publique}`;
}
// Seulement les vrais services de notification des navigateurs.
export const connue = a => { try { const u = new URL(a); return u.protocol === 'https:' && !u.port && (/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com)$/.test(u.hostname) || /\.(push\.apple\.com|notify\.windows\.com)$/.test(u.hostname)); } catch { return false; } };
export async function pousser(appareil, message, cles, contact, aller = fetch) {
  const r = await aller(appareil.adresse, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000), body: await chiffrer(JSON.stringify(message), appareil.cle, appareil.secret), headers: { Authorization: await jeton(appareil.adresse, cles, contact), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '1800', Urgency: 'high' } });
  await r.body?.cancel(); return r.status;
}
