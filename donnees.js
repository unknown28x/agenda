// Les fiches : copie dans l'appareil, file d'attente hors connexion, puis serveur.
import { ADRESSE, CLE_PUBLIQUE } from './config.js';
import { createClient } from './supabase.js';
export const enLigne = !!(ADRESSE && CLE_PUBLIQUE);
export const sb = enLigne ? createClient(ADRESSE, CLE_PUBLIQUE, { auth: { flowType: 'implicit' } }) : null;
let fiches = {}, file = {}, depuis = '', cle = '', prevenir = () => {}, enCours = null, erreur = '';
const lire = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const garder = () => { try { localStorage.setItem(cle, JSON.stringify({ fiches, file, depuis })); } catch { erreur = 'Mémoire du téléphone pleine.'; } };
export const etat = () => ({ attente: Object.keys(file).length, erreur });
export function ouvrir(compte, suite) { cle = 'agenda:' + compte; const x = lire(cle, {}); fiches = x.fiches || {}; file = x.file || {}; depuis = x.depuis || ''; prevenir = suite; }
export function fermer() { localStorage.removeItem(cle); fiches = {}; file = {}; depuis = ''; }
export const tout = (f, archives = false) => Object.entries(fiches[f] || {}).filter(([, d]) => !!d.archive === archives).map(([id, d]) => ({ ...d, id }));
export const une = (f, id) => fiches[f]?.[id] ? { ...fiches[f][id], id } : null;
export function ecrire(f, id, champs) {
  const { id: _, ...reste } = champs;
  (fiches[f] ||= {})[id] = { ...fiches[f][id], ...reste };
  if (enLigne) file[f + '/' + id] = Date.now() + Math.random();
  garder(); prevenir(); if (enLigne) synchroniser();
  return id;
}
export const neuf = () => crypto.randomUUID();
export function synchroniser() { return enCours ||= faire().then(() => { erreur = ''; }, e => { erreur = navigator.onLine ? 'Pas encore enregistré en ligne.' : 'Hors connexion.'; console.warn(e?.message || e); }).finally(() => { enCours = null; prevenir(); }); }
async function faire() {
  if (!enLigne) return;
  while (Object.keys(file).length) {
    const lot = Object.entries(file).slice(0, 200);
    const { error } = await sb.from('fiches').upsert(lot.map(([k]) => { const i = k.indexOf('/'), famille = k.slice(0, i), id = k.slice(i + 1); return { famille, id, donnees: fiches[famille][id] }; }), { onConflict: 'compte,famille,id' });
    if (error) throw error;
    for (const [k, v] of lot) if (file[k] === v) delete file[k];
    garder();
  }
  // On relit les 30 dernières secondes : l'autre appareil a pu finir d'écrire un peu après.
  let des = depuis && new Date(Date.parse(depuis) - 30000).toISOString();
  for (;;) {
    let q = sb.from('fiches').select('famille,id,donnees,maj').order('maj').limit(500);
    if (des) q = q.gt('maj', des);
    const { data, error } = await q; if (error) throw error;
    for (const l of data) if (!file[l.famille + '/' + l.id]) (fiches[l.famille] ||= {})[l.id] = l.donnees;
    if (data.length) { des = depuis = data.at(-1).maj; garder(); }
    if (data.length < 500) break;
  }
}
export async function serveur(nom, corps) {
  const { data, error } = await sb.functions.invoke(nom, { body: corps });
  if (error) { let m = {}; try { m = await error.context.json(); } catch {} throw Object.assign(new Error(m.erreur || 'Le serveur ne répond pas.'), { code: m.code }); }
  return data;
}
