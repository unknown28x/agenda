import { createClient } from 'npm:@supabase/supabase-js@2';
import { connue, creerCles, pousser } from './push.js';
import { lundiDe, maintenantA, rappelsDus } from './moteur.js';

const SITE = Deno.env.get('SITE_ORIGINE') || '';
const cleServeur = () => { try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!).default; } catch { return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!; } };
const base = createClient(Deno.env.get('SUPABASE_URL')!, cleServeur(), { auth: { persistSession: false } });
const lireServeur = async (nom: string) => { const { data, error } = await base.from('serveur').select('valeur').eq('nom', nom).maybeSingle(); if (error) throw error; return data?.valeur; };
async function cles() {
  let v = await lireServeur('cles-push');
  if (!v) { await base.from('serveur').upsert({ nom: 'cles-push', valeur: JSON.stringify(await creerCles()) }, { onConflict: 'nom', ignoreDuplicates: true }); v = await lireServeur('cles-push'); }
  return JSON.parse(v!);
}
async function envoyer(compte: string, message: unknown) {
  const { data, error } = await base.from('appareils').select('*').eq('compte', compte); if (error) throw error;
  const k = await cles(); let ok = 0;
  await Promise.all(data.filter(a => connue(a.adresse)).map(async a => {
    try { const s = await pousser(a, message, k, SITE || Deno.env.get('SUPABASE_URL')!); if (s >= 200 && s < 300) ok++; else if (s === 404 || s === 410) await base.from('appareils').delete().eq('adresse', a.adresse); else console.error('notification', s); }
    catch (e) { console.error('notification', (e as Error).name); }
  }));
  return ok;
}

Deno.serve(async (req: Request) => {
  const tetes = { 'Access-Control-Allow-Origin': SITE || '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json' };
  const rep = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: tetes });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: tetes });
  try {
    const minuterie = req.headers.get('x-minuterie');
    if (!minuterie) { // demande venant du site : clé publique, ou notification d'essai
      const { data: { user } } = await base.auth.getUser((req.headers.get('authorization') || '').replace(/^Bearer /i, ''));
      if (!user) return rep({ erreur: 'Reconnecte-toi.' }, 401);
      const { essai } = await req.json().catch(() => ({}));
      if (!essai) return rep({ cle: (await cles()).publique });
      return rep({ envoyees: await envoyer(user.id, { titre: 'Ça marche', texte: 'Tes rappels arriveront ici.', cle: 'essai' }) });
    }
    if (minuterie !== await lireServeur('minuterie')) return rep({ erreur: 'Refusé.' }, 403);
    const { data: appareils, error } = await base.from('appareils').select('compte'); if (error) throw error;
    const mnt = maintenantA(); let envoyees = 0;
    for (const compte of new Set(appareils.map(a => a.compte))) {
      const { data } = await base.from('fiches').select('donnees').match({ compte, famille: 'semaines', id: lundiDe(mnt.jour) }).maybeSingle();
      const blocs = data?.donnees?.etat === 'validee' ? data.donnees.blocs || [] : [];
      for (const r of rappelsDus(blocs, mnt)) {
        const { error: deja } = await base.from('envois').insert({ compte, cle: `${mnt.jour} ${r.cle}` });
        if (!deja) envoyees += await envoyer(compte, r);
      }
    }
    return rep({ envoyees });
  } catch (e) { console.error('erreur', (e as Error).name); return rep({ erreur: 'Problème du serveur.' }, 500); }
});
