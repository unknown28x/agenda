// Le moteur : il place les heures. Aucun appel réseau, aucune IA : mêmes données, même résultat.
// Heures en minutes depuis minuit, jours en AAAA-MM-JJ, semaine du lundi (1) au dimanche (7).
export const PAS = 15;
export const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
export const NATURES = { vente: 'Contacter un client ou vendre', offre: 'Publier une offre', produit: 'Finir un produit', autre: 'Préparer ou vérifier' };
const POIDS = { vente: 100, offre: 70, produit: 45, autre: 15 };
export const PROFIL = {
  coucher: 1260, lever: 300,
  repas: [{ nom: 'Petit-déjeuner', debut: 330, duree: 30 }, { nom: 'Déjeuner', debut: 720, duree: 45 }, { nom: 'Dîner', debut: 1140, duree: 45 }],
  fixes: [], distractions: [{ nom: 'Réseaux sociaux', minutes: 30 }],
  sport: { fois: 3, duree: 45 }, formation: { fois: 3, duree: 45 }, repos: 45, travailMax: 240,
};

const versDate = j => new Date(j + 'T12:00:00Z');
export const plusJours = (j, n) => { const d = versDate(j); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const numeroJour = j => (versDate(j).getUTCDay() + 6) % 7 + 1;
export const lundiDe = j => plusJours(j, 1 - numeroJour(j));
export const heure = m => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`.replace(/h00$/, 'h');
export const enMinutes = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
export const enChamp = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const nomJour = j => `${JOURS[numeroJour(j) - 1]} ${versDate(j).getUTCDate()}`;
export function maintenantA(date = new Date(), zone = 'Europe/Paris') {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date).map(x => [x.type, x.value]));
  return { jour: `${p.year}-${p.month}-${p.day}`, minute: +p.hour * 60 + +p.minute };
}

const haut = m => Math.ceil(m / PAS) * PAS;
const croise = (a, b) => a.jour === b.jour && a.debut < b.fin && b.debut < a.fin;
const effort = t => t === 'tache' || t === 'formation';
export const eveil = p => ({ de: p.lever, a: p.coucher > p.lever ? p.coucher : 1440 });
const avant = (j, m, depuis) => depuis && (j < depuis.jour || (j === depuis.jour && m < depuis.minute));

// Cherche le début libre le plus proche de l'heure voulue.
function trouver(blocs, jour, duree, { de, a, voulu, type }, depuis) {
  const jourBlocs = blocs.filter(b => b.jour === jour);
  let mieux = null;
  for (let d = haut(de); d + duree <= a; d += PAS) {
    if (avant(jour, d, depuis)) continue;
    const essai = { jour, debut: d, fin: d + duree };
    if (jourBlocs.some(b => croise(b, essai) || (effort(type) && effort(b.type) && b.debut < essai.fin + PAS && essai.debut < b.fin + PAS))) continue;
    const ecart = Math.abs(d - voulu);
    if (mieux === null || ecart < mieux.ecart) mieux = { d, ecart };
  }
  return mieux && mieux.d;
}
const travail = (blocs, jour) => blocs.filter(b => b.jour === jour && b.type === 'tache').reduce((s, b) => s + b.fin - b.debut, 0);
const plafond = (p, jour) => numeroJour(jour) === 7 ? Math.round(p.travailMax / 2) : p.travailMax;

// Un projet bloqué n'a droit à aucune tâche de vente ni de publication.
export const permise = (t, projets) => { const p = projets.find(x => x.id === t.projetId); return !(p && p.statut === 'bloque' && (t.nature === 'vente' || t.nature === 'offre')); };

export function note(t, projets, aujourdhui, rendement = {}) {
  const p = projets.find(x => x.id === t.projetId);
  let n = POIDS[t.nature] ?? 15;
  if (p) n += { 1: 30, 2: 15 }[p.priorite] || 0;
  if (t.echeance) { const j = Math.round((versDate(t.echeance) - versDate(aujourdhui)) / 864e5); n += j <= 2 ? 25 : j <= 7 ? 12 : 0; }
  return n + Math.min(20, (rendement[t.projetId] || 0) / 2);
}
export const trier = (taches, projets, jour, rendement) => taches.filter(t => !t.fait && !t.archive && permise(t, projets))
  .map((t, i) => ({ t, i, n: note(t, projets, jour, rendement) })).sort((a, b) => b.n - a.n || a.i - b.i).map(x => x.t);

function repartir(n) { return { 0: [], 1: [3], 2: [2, 5], 3: [1, 3, 5], 4: [1, 3, 5, 6], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6] }[Math.min(n, 7)] || [1, 2, 3, 4, 5, 6, 7]; }

export function construireSemaine({ lundi, profil, taches = [], projets = [], rdvs = [], depuis = null, rendement = {}, dejaFaits = [] }) {
  const p = { ...PROFIL, ...profil }, { de, a } = eveil(p), alertes = [];
  const jours = Array.from({ length: 7 }, (_, i) => plusJours(lundi, i));
  const blocs = dejaFaits.map(b => ({ ...b }));
  let n = 0;
  const pris = new Set(blocs.map(b => b.id));
  const pose = b => { let id; do id = `${lundi}-${++n}-${b.type}`; while (pris.has(id)); blocs.push({ id, ...b }); return true; };

  for (const f of p.fixes) for (const j of [plusJours(lundi, -1), ...jours]) {
    if (!f.jours.includes(numeroJour(j))) continue;
    const morceaux = f.fin > f.debut ? [[j, f.debut, f.fin]] : [[j, f.debut, 1440], [plusJours(j, 1), 0, f.fin]];
    for (const [jour, debut, fin] of morceaux) if (jours.includes(jour) && fin > debut) {
      const b = { jour, debut, fin, type: 'fixe', titre: f.titre };
      if (blocs.some(x => croise(x, b))) { if (!blocs.some(x => x.titre === f.titre && croise(x, b))) alertes.push(`« ${f.titre} » en chevauche un autre ${nomJour(jour)}.`); } else pose(b);
    }
  }
  for (const r of rdvs) if (jours.includes(r.jour) && !blocs.some(b => b.rdvId === r.id)) {
    const b = { jour: r.jour, debut: r.debut, fin: Math.min(1440, r.debut + (r.duree || 60)), type: 'rdv', titre: r.titre, rdvId: r.id };
    if (blocs.some(x => x.type === 'rdv' && croise(x, b))) { alertes.push(`« ${r.titre} » tombe en même temps qu'un autre rendez-vous.`); continue; }
    ouvrir(blocs, b); pose(b);
  }
  for (const jour of jours) for (const r of p.repas) {
    let ok = false;
    for (const duree of [r.duree, PAS * 2, PAS]) {
      if (duree > r.duree) continue;
      const d = trouver(blocs, jour, duree, { de: Math.max(de, r.debut - 120), a: Math.min(a, r.debut + 120 + duree), voulu: r.debut, type: 'repas' }, depuis);
      if (d !== null) { ok = pose({ jour, debut: d, fin: d + duree, type: 'repas', titre: r.nom }); break; }
    }
    if (!ok && !avant(jour, r.debut + 120, depuis) && !blocs.some(b => b.jour === jour && (b.titre === r.nom || (b.type === 'fixe' && b.debut <= r.debut && b.fin > r.debut)))) alertes.push(`Pas de place pour « ${r.nom} » ${nomJour(jour)}.`);
  }
  // Le repos se garde en premier, le soir ; plus court si la soirée est prise.
  if (p.repos) for (const jour of jours) if (!blocs.some(b => b.jour === jour && b.type === 'repos')) for (const duree of [p.repos, 30, PAS]) {
    if (duree > p.repos) continue;
    const d = trouver(blocs, jour, duree, { de: Math.max(de, a - p.repos - 180), a, voulu: a - duree, type: 'repos' }, depuis);
    if (d !== null) { pose({ jour, debut: d, fin: d + duree, type: 'repos', titre: 'Repos, sans écran' }); break; }
  }
  const reparti = (type, titre, conf, voulu) => {
    let reste = conf.fois - blocs.filter(b => b.type === type).length;
    const ordre = [...repartir(conf.fois), 1, 2, 3, 4, 5, 6, 7].filter((x, i, l) => l.indexOf(x) === i);
    for (const k of ordre) {
      if (reste <= 0) break;
      const jour = jours[k - 1]; if (blocs.some(b => b.jour === jour && b.type === type)) continue;
      const d = trouver(blocs, jour, conf.duree, { de, a, voulu, type }, depuis);
      if (d !== null) { pose({ jour, debut: d, fin: d + conf.duree, type, titre }); reste--; }
    }
    if (reste > 0 && !depuis) alertes.push(`${titre} : ${reste} séance${reste > 1 ? 's' : ''} sans place.`);
  };
  if (p.sport.fois) reparti('sport', 'Sport', p.sport, 1020);
  if (p.formation.fois) reparti('formation', 'Formation', p.formation, 840);
  for (const jour of jours) {
    for (const x of p.distractions) if (x.minutes > 0 && !blocs.some(b => b.jour === jour && b.titre === x.nom)) {
      const d = trouver(blocs, jour, x.minutes, { de: Math.max(de, 720), a, voulu: 1080, type: 'loisir' }, depuis);
      if (d !== null) pose({ jour, debut: d, fin: d + x.minutes, type: 'loisir', titre: x.nom });
    }
  }
  const nonPlacees = [];
  for (const t of trier(taches, projets, depuis?.jour || lundi, rendement)) {
    let reste = Math.max(PAS, haut(t.minutes || 45)), tot = false;
    for (const jour of jours) {
      while (reste > 0) {
        const libre = plafond(p, jour) - travail(blocs, jour);
        let seance = Math.min(reste, 90); if (reste - seance > 0 && reste - seance < 30) seance = reste - 30;
        if (libre < seance) break;
        const d = trouver(blocs, jour, seance, { de: de + 60, a, voulu: de + 60, type: 'tache' }, depuis);
        if (d === null) break;
        pose({ jour, debut: d, fin: d + seance, type: 'tache', titre: t.titre, tacheId: t.id, projetId: t.projetId || '', nature: t.nature });
        reste -= seance; tot = true;
        if (t.echeance && jour > t.echeance) alertes.push(`« ${t.titre} » passe après son échéance.`);
      }
      if (reste <= 0) break;
    }
    if (reste > 0) nonPlacees.push({ id: t.id, titre: t.titre, minutes: reste, partie: tot });
  }
  return { blocs: ranger(blocs), nonPlacees, alertes };
}
export const ranger = blocs => [...blocs].sort((x, y) => x.jour.localeCompare(y.jour) || x.debut - y.debut);

// Fait de la place dans une plage fixe (travail, école…) quand un rendez-vous tombe dedans.
function ouvrir(blocs, r) {
  for (const b of blocs.filter(x => x.type === 'fixe' && croise(x, r))) {
    blocs.splice(blocs.indexOf(b), 1);
    if (b.debut < r.debut) blocs.push({ ...b, fin: r.debut });
    if (b.fin > r.fin) blocs.push({ ...b, id: `${b.id}-${r.fin}`, debut: r.fin });
  }
}

// Pose un bloc à une heure donnée et déplace ce qui gêne. Ne modifie pas la liste reçue.
export function inserer({ blocs, bloc, profil, depuis = null, forcer = false }) {
  const p = { ...PROFIL, ...profil }, { de, a } = eveil(p), dimanche = plusJours(lundiDe(bloc.jour), 6);
  const reste = blocs.filter(b => b.id !== bloc.id).map(b => ({ ...b }));
  const gene = reste.filter(b => croise(b, bloc)), alertes = [];
  const dur = gene.filter(b => b.type === 'rdv' || (b.type === 'fixe' && !forcer) || b.fait);
  if (dur.length) return { ok: false, conflits: dur, forcable: dur.every(b => b.type === 'fixe') };
  if (bloc.debut < de || bloc.fin > a) alertes.push('Ce créneau empiète sur ton sommeil.');
  ouvrir(reste, bloc);
  const bouges = gene.filter(b => b.type !== 'fixe'), fixes = reste.filter(b => !bouges.includes(b));
  fixes.push({ ...bloc });
  const ordre = { repas: 0, sport: 1, formation: 2, tache: 3, repos: 4, loisir: 5 }, changements = [], nonPlacees = [];
  for (const f of gene.filter(b => b.type === 'fixe')) changements.push({ titre: f.titre, type: 'fixe', coupe: true, avant: { jour: f.jour, debut: f.debut } });
  for (const b of bouges.sort((x, y) => ordre[x.type] - ordre[y.type])) {
    const duree = b.fin - b.debut, voyage = b.type === 'tache' || b.type === 'sport' || b.type === 'formation';
    let place = null;
    for (let j = b.jour; j <= dimanche; j = plusJours(j, 1)) {
      if (j !== b.jour && (!voyage || (b.type !== 'tache' && fixes.some(x => x.jour === j && x.type === b.type)))) continue;
      if (b.type === 'tache' && j !== b.jour && travail(fixes, j) + duree > plafond(p, j)) continue;
      const bornes = b.type === 'repas' ? { de: Math.max(de, b.debut - 150), a: Math.min(a, b.fin + 150) } : { de, a };
      const d = trouver(fixes, j, duree, { ...bornes, voulu: b.debut, type: b.type }, depuis);
      if (d !== null) { place = { ...b, jour: j, debut: d, fin: d + duree }; break; }
    }
    if (place) fixes.push(place); else if (b.type === 'tache') nonPlacees.push({ id: b.tacheId, titre: b.titre, minutes: duree });
    changements.push({ titre: b.titre, type: b.type, avant: { jour: b.jour, debut: b.debut }, apres: place && { jour: place.jour, debut: place.debut } });
  }
  return { ok: true, blocs: ranger(fixes), changements, alertes, nonPlacees };
}

// Une seule tâche, choisie pour le temps disponible.
export function quoiFaire({ taches, projets, minutes, jour, rendement = {}, passees = [] }) {
  const liste = trier(taches, projets, jour, rendement).filter(t => !passees.includes(t.id));
  if (!liste.length) return null;
  const v = t => note(t, projets, jour, rendement) + ((t.minutes || 45) <= minutes ? 20 : minutes < 30 && !t.premierPas ? -40 : 0);
  const t = liste.reduce((m, x) => v(x) > v(m) ? x : m), entier = (t.minutes || 45) <= minutes;
  return { tache: t, minutes: entier ? t.minutes || 45 : minutes, entier, premierPas: t.premierPas || '' };
}

export function bilanProjets(projets, revenus, semaines, seances = []) {
  return projets.map(p => {
    const gagne = revenus.filter(r => r.projetId === p.id && !r.archive).reduce((s, r) => s + (+r.montant || 0), 0);
    const minutes = semaines.flatMap(s => s.blocs || []).filter(b => b.fait && b.projetId === p.id).reduce((s, b) => s + b.fin - b.debut, 0)
      + seances.filter(x => x.projetId === p.id && !x.archive).reduce((s, x) => s + (+x.minutes || 0), 0);
    return { id: p.id, gagne, minutes, parHeure: minutes >= 60 ? gagne / (minutes / 60) : null };
  });
}

const devine = s => /\b(client|vendre|vente|relanc|prospect|devis|contacter|offres? à viser)/i.test(s) ? 'vente' : /\b(publier|annonce|en ligne|pub\b|publicit)/i.test(s) ? 'offre' : /\b(finir|tester|créer|préparer|logo|vidéo)/i.test(s) ? 'produit' : 'autre';
export const tachesDesProjets = projets => projets.filter(p => p.action && !p.archive).map(p => ({
  id: 'p-' + p.id, titre: p.action, projetId: p.id, minutes: 60, premierPas: '', echeance: p.echeance || '', nature: p.statut === 'bloque' ? 'autre' : devine(p.action) }));

// Contrôle de ce que l'IA propose : rien n'entre dans l'agenda sans passer ici.
export function nettoyer(liste, projets) {
  const vues = new Set(), gardees = [], refusees = [];
  for (const x of Array.isArray(liste) ? liste : []) {
    const t = { titre: String(x.titre || '').trim().slice(0, 140), projetId: projets.some(p => p.id === x.projetId) ? x.projetId : '', nature: POIDS[x.nature] ? x.nature : 'autre',
      minutes: Math.min(240, Math.max(PAS, haut(+x.minutes || 45))), premierPas: String(x.premierPas || '').trim().slice(0, 200), echeance: /^\d{4}-\d\d-\d\d$/.test(x.echeance || '') ? x.echeance : '' };
    const cle = t.titre.toLowerCase();
    if (!t.titre || vues.has(cle)) continue;
    vues.add(cle);
    (permise(t, projets) && !/gains? garanti|revenus? garanti|argent facile/i.test(t.titre + t.premierPas) ? gardees : refusees).push(t);
  }
  return { gardees, refusees };
}

const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
// Comprend « rendez-vous mardi à 14h » sans IA. Les accents sont retirés lettre à lettre : les positions restent les mêmes.
export function lireRendezVous(texte, mnt) {
  const brut = String(texte || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  let s = [...brut].map(c => { const x = c.normalize('NFD')[0].toLowerCase(); return x === '’' ? "'" : x; }).join('');
  const garde = brut.split(''); const ote = m => { for (let i = m.index; i < m.index + m[0].length; i++) garde[i] = ' '; s = s.slice(0, m.index) + ' '.repeat(m[0].length) + s.slice(m.index + m[0].length); return m; };
  const prend = re => { const m = re.exec(s); return m && ote(m); };
  let duree = 60, debut = null, jour = null, m;
  if (m = prend(/\b(?:pendant|duree|dure)\s+(?:(\d{1,2}) ?h(?:eures?)?(?: ?(\d{2}))?|(\d{1,3}) ?(?:min(?:utes?)?|mn))\b/)) duree = m[3] ? +m[3] : +m[1] * 60 + +(m[2] || 0);
  if (m = prend(/\bapres[- ]demain\b/)) jour = plusJours(mnt.jour, 2);
  else if (m = prend(/\bdemain\b/)) jour = plusJours(mnt.jour, 1);
  else if (m = prend(/\b(?:aujourd'?hui|ce soir|cet apres[- ]midi|ce matin|ce midi)\b/)) { jour = mnt.jour; if (/soir|apres/.test(m[0])) s += ' du soir'; if (/midi$/.test(m[0]) && !/apres/.test(m[0]) && !/\d ?h/.test(s)) debut = 720; }
  else if (m = prend(/\bdans (\d{1,2}) jours?\b/)) jour = plusJours(mnt.jour, +m[1]);
  else if (m = prend(/\b(?:le )?(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}))?\b/)) jour = dater(+m[1], +m[2], m[3], mnt);
  else if (m = prend(new RegExp(`\\b(?:${JOURS.join('|')})? ?(?:le )?(\\d{1,2})(?:er)? (${MOIS.join('|')})(?: (\\d{4}))?\\b`))) jour = dater(+m[1], MOIS.indexOf(m[2]) + 1, m[3], mnt);
  const jourDit = !jour && prend(new RegExp(`\\b(?:le |ce )?(${JOURS.join('|')})( prochain| qui vient)?(?: (\\d{1,2})(?! ?(?:h|:|\\d)))?\\b`));
  const H = "(\\d{1,2}) ?(?:h(?:eures?)?(?: ?(\\d{2}))?|:(\\d{2}))(?![a-z0-9])(?: et (demie?|quart))?";
  const lit = (h, mn, mn2, plus) => +h * 60 + +(mn || mn2 || 0) + (plus === 'quart' ? 15 : plus ? 30 : 0);
  if (m = prend(new RegExp(`(?:\\b(?:de|entre) )?${H} ?(?:a|et|-|jusqu'a) ?${H}`))) { debut = lit(...m.slice(1, 5)); const f = lit(...m.slice(5, 9)); if (f > debut) duree = f - debut; }
  else if (m = prend(new RegExp(`(?:\\b(?:a|vers|pour) )?${H}`))) debut = lit(...m.slice(1, 5));
  else if (m = prend(/(?:\b(?:a|vers) )?\bmidi\b(?: et (demie?|quart))?/)) debut = 720 + (m[1] ? (m[1] === 'quart' ? 15 : 30) : 0);
  if (prend(/\b(?:du soir|de l'apres[- ]midi)\b/) && debut !== null && debut < 720) debut += 720;
  prend(/\bdu matin\b/);
  if (debut !== null && debut >= 1440) debut = null;
  if (jourDit) {
    let ecart = (JOURS.indexOf(jourDit[1]) + 1 - numeroJour(mnt.jour) + 7) % 7;
    if (ecart === 0 && (jourDit[2] || (debut !== null && debut <= mnt.minute))) ecart = 7;
    jour = plusJours(mnt.jour, ecart);
    if (jourDit[3]) for (let k = 0; k < 6; k++) { const j = plusJours(jour, k * 7); if (versDate(j).getUTCDate() === +jourDit[3]) { jour = j; break; } }
  }
  let titre = garde.join('').replace(/\s+/g, ' ').trim();
  titre = titre.replace(/^(?:s'il te plait|stp|ajoute|ajouter|note|mets|j'ai|cale|prends)(?:[- ]moi)?\s+/i, '').replace(/^(?:un|une|le|mon)\s+/i, '').replace(/^(?:rdv|rendez[- ]vous)\b/i, 'Rendez-vous').replace(/[\s,.;:]+$/g, '').replace(/\s+(?:à|a|le|de|vers|pour|ce)$/i, '').trim();
  titre = titre ? titre[0].toUpperCase() + titre.slice(1) : 'Rendez-vous';
  const manque = [!jour && 'jour', debut === null && 'heure'].filter(Boolean);
  const passe = !manque.length && avant(jour, debut, mnt);
  return { ok: !manque.length && !passe, manque, passe, titre: titre.slice(0, 120), jour, debut, duree: Math.min(720, Math.max(PAS, duree)) };
}
function dater(j, mo, an, mnt) {
  if (mo < 1 || mo > 12 || j < 1 || j > 31) return null;
  const f = a => `${a}-${String(mo).padStart(2, '0')}-${String(j).padStart(2, '0')}`;
  let d = f(an || mnt.jour.slice(0, 4)); if (!an && d < mnt.jour) d = f(+mnt.jour.slice(0, 4) + 1);
  return Number.isNaN(+versDate(d)) || versDate(d).getUTCDate() !== j ? null : d;
}

// Les rappels à envoyer entre deux passages du serveur (fenêtre en minutes).
export function rappelsDus(blocs, mnt, fenetre = 5) {
  const dus = [], ici = m => m <= mnt.minute && m > mnt.minute - fenetre;
  const duJour = blocs.filter(b => b.jour === mnt.jour && !b.fait).sort((x, y) => x.debut - y.debut);
  for (const b of duJour) {
    if (b.type === 'rdv' && ici(b.debut - 30)) dus.push({ cle: `${b.id}-${b.debut}-30`, titre: `Dans 30 min : ${b.titre}`, texte: `À ${heure(b.debut)}.` });
    if (b.type !== 'fixe' && ici(b.debut)) dus.push({ cle: `${b.id}-${b.debut}-d`, titre: b.titre, texte: b.type === 'loisir' ? `Jusqu'à ${heure(b.fin)}, pas plus.` : `De ${heure(b.debut)} à ${heure(b.fin)}.` });
    if (b.type === 'loisir' && ici(b.fin)) { const s = duJour.find(x => x.debut >= b.fin); dus.push({ cle: `${b.id}-${b.fin}-f`, titre: `${b.titre} : c'est fini`, texte: s ? `Reviens à : ${s.titre} (${heure(s.debut)}).` : 'La journée est finie, repose-toi.' }); }
  }
  if (numeroJour(mnt.jour) === 7 && ici(1020)) dus.push({ cle: 'dimanche', titre: 'Tes 3 questions du dimanche', texte: 'Deux minutes pour préparer ta semaine.' });
  return dus;
}
