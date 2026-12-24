import * as M from './moteur.js';
import * as D from './donnees.js';
import { ANCIEN_QG } from './config.js';
import { etapesPour } from './guides.js';

const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
const H = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const eur = n => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
const long = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}`;
const maj1 = s => s[0].toUpperCase() + s.slice(1), pl = (n, s) => `${n} ${s}${n > 1 ? 's' : ''}`;
const page = $('#page'), dlg = $('#dlg'), STATUTS = { idee: 'Idée', cours: 'En cours', pause: 'En pause', bloque: 'Bloqué', ligne: 'En ligne' }, PRIO = { 1: 'Haute', 2: 'Moyenne', 3: 'Basse' };
let compte = null, vueJour = null, ecoute = null, brouillon = null, passees = [], recup = false, E = null;

const mnt = () => M.maintenantA();
const profil = () => ({ ...M.PROFIL, ...D.une('reglages', 'profil') });
const projets = () => D.tout('projets').sort((a, b) => (a.priorite || 3) - (b.priorite || 3) || a.nom.localeCompare(b.nom));
const nomProjet = id => D.une('projets', id)?.nom || '';
const taches = () => { const t = D.tout('taches'); return t.length || D.tout('taches', true).length ? t : M.tachesDesProjets(projets()); };
// Les tâches des projets choisis pour la semaine passent seules ; sinon, toutes.
const proposables = () => { const f = profil().focus, t = taches(), g = f ? t.filter(x => !x.projetId || f.includes(x.projetId)) : t; return g.some(x => !x.fait) ? g : t; };
const semaine = l => D.une('semaines', l);
const bilan = () => M.bilanProjets(projets(), D.tout('revenus'), D.tout('semaines'), D.tout('seances'));
const rendement = () => Object.fromEntries(bilan().map(b => [b.id, b.parHeure || 0]));
const noter = texte => D.ecrire('journal', D.neuf(), { le: Date.now(), texte });
let minuteur; const dire = t => { const e = $('#toast'); e.textContent = t; e.classList.add('vu'); clearTimeout(minuteur); minuteur = setTimeout(() => e.classList.remove('vu'), 3800); };
const ouvre = html => { arreterMicro(); dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); dlg.focus(); dlg.scrollTop = 0; };
const ferme = () => { arreterMicro(); dlg.close(); };
const MICRO = q => `<button type="button" class="micro" data-a="micro" data-pour="${q}" aria-label="Dicter"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg></button>`;
const zone = (id, titre, aide, v = '') => `<label for="${id}">${titre}${aide ? `<small>${aide}</small>` : ''}</label><div class="rang" style="flex-wrap:nowrap;align-items:flex-start"><textarea id="${id}">${H(v)}</textarea>${MICRO(id)}</div>`;
const choix = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${k}"${String(v) === k ? ' selected' : ''}>${t}</option>`).join('');

/* ---------- Agenda ---------- */
const blocActuel = () => { const m = mnt(), s = semaine(M.lundiDe(m.jour)); return (s?.blocs || []).find(b => b.jour === m.jour && b.debut <= m.minute && b.fin > m.minute) || null; };
const prochain = () => { const m = mnt(), s = semaine(M.lundiDe(m.jour)); return (s?.blocs || []).find(b => b.jour === m.jour && b.debut > m.minute) || null; };
const temps = b => b.type === 'tache' && b.projetId ? nomProjet(b.projetId) : '';
const boutonBloc = (b, extra = '') => { const m = mnt(), ici = b.jour === m.jour && b.debut <= m.minute && b.fin > m.minute; return `<button class="bloc t-${b.type}${ici ? ' encours' : ''}${b.fin - b.debut < 45 ? ' court' : ''}" data-a="bloc" data-id="${H(b.id)}" ${extra}><time>${M.heure(b.debut)}</time><span><span class="${b.fait ? 'fait' : ''}">${H(b.titre)}</span><small>${[M.heure(b.debut) + ' à ' + M.heure(b.fin), temps(b)].filter(Boolean).map(H).join(', ')}</small></span></button>`; };
const libreJusqua = () => { const m = mnt(), a = blocActuel(), p = prochain(); return Math.max(0, (a?.type === 'tache' && !a.fait ? a.fin : p ? p.debut : M.eveil(profil()).a) - m.minute); };
const suggestion = T => M.quoiFaire({ taches: proposables(), projets: projets(), minutes: T, jour: mnt().jour, rendement: rendement(), passees });
function carteMaintenant() {
  const m = mnt(), ev = M.eveil(profil()), a = blocActuel(), p = prochain(), carte = (haut, titre, bas, boutons, barre = '') => `<section class="mnt"><p>${haut}</p><b>${titre}</b>${bas ? `<p>${bas}</p>` : ''}${barre}${boutons ? `<div class="rang">${boutons}</div>` : ''}</section>`;
  if (!semaine(M.lundiDe(m.jour))) return carte('Bienvenue', 'On prépare ta semaine ?', 'Quelques questions rapides. Ensuite, je te dis quoi faire, heure par heure.', '<button data-a="preparer">Commencer</button>');
  if (m.minute < ev.de || m.minute >= ev.a) { const j = m.minute < ev.de ? m.jour : M.plusJours(m.jour, 1), d = semaine(M.lundiDe(j))?.blocs.find(b => b.jour === j && b.type === 'tache' && !b.fait); return carte(`Lever à ${M.heure(ev.de)}`, 'C\'est l\'heure de dormir', d ? `Ta première tâche ${j === m.jour ? 'aujourd\'hui' : 'demain'} : ${H(d.titre)}, à ${M.heure(d.debut)}.` : 'Pose ton téléphone, à demain.', ''); }
  if (a && !a.fait) {
    const t = a.tacheId && D.une('taches', a.tacheId), barre = `<div class="barre"><i style="width:${Math.round((m.minute - a.debut) / (a.fin - a.debut) * 100)}%"></i></div>`, fait = `<button data-a="fait" data-id="${H(a.id)}">C'est fait</button>`;
    if (a.type === 'tache') return carte(`Maintenant, encore ${long(a.fin - m.minute)}`, H(a.titre), [H(temps(a)), t?.premierPas && `Commence par ça : ${H(t.premierPas)}`].filter(Boolean).join('<br>'), `${fait}<button class="second" data-a="autre" data-id="${H(a.tacheId || '')}" data-m="${a.fin - m.minute}">Autre chose</button>`, barre);
    if (['loisir', 'repos'].includes(a.type)) return carte(`Maintenant, jusqu'à ${M.heure(a.fin)}`, H(a.titre), a.type === 'loisir' ? 'Profite, je te préviens quand c\'est fini.' : 'Tu l\'as mérité.', '<button class="second" data-a="quoi">Quoi faire d\'autre ?</button>', barre);
    return carte(`Maintenant, jusqu'à ${M.heure(a.fin)}`, H(a.titre), '', `${['sport', 'formation', 'repas'].includes(a.type) ? fait : ''}<button class="second" data-a="duree" data-m="30">J'ai du temps libre</button>`, barre);
  }
  const libre = libreJusqua(), T = Math.min(120, libre);
  if (libre < 10 && p) return carte(`À ${M.heure(p.debut)}`, H(p.titre), p.type === 'tache' ? H(temps(p)) : 'Petite pause en attendant.', p.type === 'tache' ? `<button data-a="go" data-id="${H(p.tacheId)}" data-m="${p.fin - m.minute}">Commencer maintenant</button><button class="second" data-a="autre" data-id="${H(p.tacheId)}" data-m="60">Autre chose</button>` : '');
  const q = suggestion(T); if (!q) return carte('Tu es libre', 'Tout est fait', 'Repose-toi, ou ajoute une tâche dans un projet.', '');
  return carte(`Tu as ${long(libre)} de libre. Fais ça :`, H(q.tache.titre), [H(nomProjet(q.tache.projetId)), q.premierPas && `Commence par ça : ${H(q.premierPas)}`].filter(Boolean).join('<br>'), `<button data-a="go" data-id="${H(q.tache.id)}" data-m="${q.minutes}">C'est parti, ${long(q.minutes)}</button><button class="second" data-a="autre" data-id="${H(q.tache.id)}" data-m="${T}">Autre chose</button>`);
}
function rAgenda() {
  const m = mnt(), s = semaine(M.lundiDe(m.jour)), suiv = M.plusJours(M.lundiDe(m.jour), 7), reste = (s?.blocs || []).filter(b => b.jour === m.jour && b.debut > m.minute).slice(!blocActuel() && libreJusqua() < 10 ? 1 : 0), dim = M.numeroJour(m.jour) === 7 && s && !semaine(suiv);
  const faites = (s?.blocs || []).filter(b => b.jour === m.jour && b.type === 'tache' && b.fait).length, tel = /iPhone|iPad|Android/.test(navigator.userAgent);
  let vu = false; try { vu = localStorage.getItem('agenda-astuce') === '1'; } catch {}
  page.innerHTML = `<div class="colonne"><header class="tete"><h1>${maj1(M.nomJour(m.jour))}</h1><small>${faites ? `${pl(faites, 'tâche')} faite${faites > 1 ? 's' : ''} aujourd'hui` : M.heure(m.minute)}</small></header>${carteMaintenant()}
  ${dim ? '<div class="note rang"><p style="flex:1 1 200px"><b>C\'est dimanche.</b> On prépare la semaine qui vient ?</p><button class="fort" data-a="preparer">Préparer</button></div>' : ''}
  ${s ? `<button class="ajout" data-a="ajout">+ Ajouter un rendez-vous</button>${reste.length ? `<h2 class="fin">Ensuite</h2><ul class="liste">${reste.slice(0, 3).map(b => `<li>${boutonBloc(b)}</li>`).join('')}</ul>${reste.length > 3 ? `<a class="suite" href="#semaine">Voir toute la journée</a>` : ''}` : ''}` : ''}
  ${s && D.enLigne && tel && !pose() && !vu ? '<div class="note ok"><p><b>Mets-moi sur ton écran d\'accueil</b> pour recevoir tes rappels.</p><div class="rang"><button data-a="installer">Comment faire</button><button class="lien" data-a="vu">Non merci</button></div></div>' : ''}</div>`;
}
function rSemaine() {
  const m = mnt(); vueJour ||= m.jour; const l = M.lundiDe(vueJour), s = semaine(l), jours = Array.from({ length: 7 }, (_, i) => M.plusJours(l, i));
  const blocs = s?.blocs || [], duJour = blocs.filter(b => b.jour === vueJour), pr = profil(), h0 = Math.floor(Math.min(M.eveil(pr).de, ...blocs.map(b => b.debut)) / 60) * 60, h1 = Math.max(M.eveil(pr).a, ...blocs.map(b => b.fin)), px = 1.15;
  page.innerHTML = `<header class="tete"><h1>${l === M.lundiDe(m.jour) ? 'Ma semaine' : `Semaine du ${M.nomJour(l).replace('lundi ', '')}`}</h1><div class="rang"><button data-a="semaine" data-n="-7" aria-label="Semaine d'avant">‹</button><button data-a="semaine" data-n="0">Aujourd'hui</button><button data-a="semaine" data-n="7" aria-label="Semaine d'après">›</button></div></header>
  ${!s ? `<div class="vide"><p>Cette semaine n'est pas encore prête.</p>${jours[6] >= m.jour ? `<button class="fort" data-a="preparer" data-l="${l}">La préparer</button>` : ''}</div>` : `
  <div class="jours seulTel">${jours.map(j => `<button data-a="jour" data-j="${j}" aria-pressed="${j === vueJour}" class="${j === m.jour ? 'ajd' : ''}" aria-label="${M.nomJour(j)}">${maj1(M.nomJour(j).slice(0, 3))}<b>${+j.slice(8)}</b></button>`).join('')}</div>
  <ul class="liste seulTel">${duJour.map(b => `<li>${boutonBloc(b)}</li>`).join('') || '<li class="vide">Rien ce jour-là.</li>'}</ul>
  <div class="semaine"><div></div>${jours.map(j => `<div class="colt${j === m.jour ? ' ajd' : ''}">${maj1(M.nomJour(j))}</div>`).join('')}
  <div class="col heures" style="height:${(h1 - h0) * px}px">${Array.from({ length: Math.floor((h1 - h0) / 60) }, (_, i) => i ? `<time style="top:${i * 60 * px}px">${h0 / 60 + i}h</time>` : '').join('')}</div>
  ${jours.map(j => `<div class="col" style="height:${(h1 - h0) * px}px;--h:${60 * px}px">${blocs.filter(b => b.jour === j).map(b => boutonBloc(b, `style="top:${(b.debut - h0) * px + 1}px;height:${(b.fin - b.debut) * px - 2}px" title="${H(`${M.heure(b.debut)} à ${M.heure(b.fin)} : ${b.titre}`)}"`)).join('')}${j === m.jour && m.minute > h0 && m.minute < h1 ? `<i class="ici" style="top:${(m.minute - h0) * px}px"></i>` : ''}</div>`).join('')}</div>`}
  <div class="rang fin"><button data-a="ajout">+ Ajouter un rendez-vous</button>${s && jours[6] >= m.jour ? `<button class="lien" data-a="preparer" data-l="${l}">Refaire cette semaine</button>` : ''}</div>`;
}
function fRdv() {
  const m = mnt();
  ouvre(`<h2 id="dt">Nouveau rendez-vous</h2><form data-f="rdv"><label for="rdv">C'est quoi ?<small>Écris ou dicte « dentiste mardi à 14h », je remplis le reste.</small></label><div class="rang" style="flex-wrap:nowrap"><input id="rdv" autocomplete="off" required>${MICRO('rdv')}</div><div class="rang"><div class="large"><label for="rj">Jour</label><input id="rj" type="date" min="${m.jour}" required></div><div class="large"><label for="rh">Heure</label><input id="rh" type="time" required></div></div><div class="rang fin"><button class="fort">Placer</button><button type="button" data-a="ferme">Annuler</button></div></form>`); $('#rdv').focus();
}
const trouve = id => { for (const s of D.tout('semaines')) { const b = (s.blocs || []).find(x => x.id === id); if (b) return { s, b }; } return null; };
function fBloc(id) {
  const x = trouve(id); if (!x) return; const { b, s } = x, autres = b.tacheId ? s.blocs.filter(y => y.tacheId === b.tacheId && !y.fait && y.id !== b.id).length : 0, t = b.tacheId && D.une('taches', b.tacheId);
  ouvre(`<h2 id="dt">${H(b.titre)}</h2><p>${maj1(M.nomJour(b.jour))}, de ${M.heure(b.debut)} à ${M.heure(b.fin)}${temps(b) ? ` (${H(temps(b))})` : ''}</p>${t?.premierPas ? `<p class="note ok">Pour démarrer : ${H(t.premierPas)}</p>` : ''}
  ${b.type === 'fixe' ? '<p class="doux">Horaire fixe : il se change dans Réglages, « Mes horaires ».</p>' : `
  <div class="rang">${b.fait ? `<button data-a="pasfait" data-id="${H(id)}">Pas encore fait</button>` : `<button class="fort" data-a="fait" data-id="${H(id)}">${autres ? 'Séance faite' : 'C\'est fait'}</button>${autres ? `<button data-a="fait" data-tout="1" data-id="${H(id)}">Toute la tâche est finie</button>` : ''}`}</div>
  ${b.fait ? '' : `<form data-f="deplacer" data-id="${H(id)}"><label>Déplacer</label><div class="rang"><input class="large" type="date" name="jour" value="${b.jour}" aria-label="Jour" required><input class="large" type="time" name="heure" value="${M.enChamp(b.debut)}" aria-label="Heure" required><button>Voir</button></div></form><p class="fin"><button class="lien rouge" data-a="enlever" data-id="${H(id)}">${b.type === 'rdv' ? 'Annuler ce rendez-vous' : 'Enlever de la semaine'}</button></p>`}`}
  <div class="rang fin"><button data-a="ferme">Fermer</button></div>`);
}
// Montre avant / après. Rien n'est enregistré tant que tu n'as pas accepté.
function fChangements(bloc, forcer = false, ancien = null) {
  const l = M.lundiDe(bloc.jour), s = semaine(l), r = M.inserer({ blocs: (s?.blocs || []), bloc, profil: profil(), depuis: mnt(), forcer });
  const quand = x => `${M.nomJour(x.jour)}, ${M.heure(x.debut)}`;
  if (!r.ok) return ouvre(`<h2 id="dt">Cette heure est prise</h2><p>${H(bloc.titre)}, ${quand(bloc)}, tombe sur :</p><ul>${r.conflits.map(c => `<li>${H(c.titre)}, ${M.heure(c.debut)} à ${M.heure(c.fin)}</li>`).join('')}</ul><div class="rang fin">${r.forcable ? '<button class="fort" data-a="forcer">Placer quand même</button>' : ''}<button data-a="ferme">Choisir une autre heure</button></div>`), brouillon = { bloc, ancien };
  brouillon = { bloc, ancien, r, l };
  ouvre(`<h2 id="dt">${H(bloc.titre)}</h2><p><b>${maj1(quand(bloc))}</b>, ${long(bloc.fin - bloc.debut)}</p>${r.alertes.map(a => `<p class="note">${H(a)}</p>`).join('')}
  ${r.changements.length ? `<h3>Ce qui change</h3><ul class="avap">${r.changements.map(c => `<li><b>${H(c.titre)}</b><br>${c.coupe ? 'coupé pour laisser la place' : `<s>${quand(c.avant)}</s><br>${c.apres ? quand(c.apres) : c.type === 'tache' ? 'plus de place cette semaine, la tâche reste dans ta liste' : 'enlevé ce jour-là'}`}</li>`).join('')}</ul>` : `<p class="note ok">Rien d'autre ne bouge.</p>`}
  <div class="rang fin"><button class="fort" data-a="accepter">Accepter</button><button data-a="ferme">Annuler</button></div>`);
}
function accepter() {
  const { bloc, ancien, r, l } = brouillon, s = semaine(l);
  if (bloc.type === 'rdv') D.ecrire('rendezvous', bloc.rdvId, { titre: bloc.titre, jour: bloc.jour, debut: bloc.debut, duree: bloc.fin - bloc.debut });
  if (ancien && M.lundiDe(ancien.jour) !== l) { const o = semaine(M.lundiDe(ancien.jour)); D.ecrire('semaines', o.id, { blocs: o.blocs.filter(b => b.id !== bloc.id) }); }
  if (s) D.ecrire('semaines', l, { blocs: r.blocs });
  noter(`${bloc.titre} : ${M.nomJour(bloc.jour)} à ${M.heure(bloc.debut)}. ${pl(r.changements.length, 'changement')}.`);
  vueJour = bloc.jour; brouillon = null; ferme(); rendre(); dire(s ? 'C\'est placé.' : 'Noté. Il sera dans le programme de cette semaine-là.');
}
function finir(id, tout) {
  const { s, b } = trouve(id), m = mnt(); let blocs = s.blocs.map(x => x.id === id ? { ...x, fait: true } : x);
  const encore = b.tacheId && blocs.some(x => x.tacheId === b.tacheId && !x.fait);
  if (tout) blocs = blocs.filter(x => x.tacheId !== b.tacheId || x.fait);
  D.ecrire('semaines', s.id, { blocs });
  if (b.tacheId && (tout || !encore)) finirTache(b.tacheId, m); ferme(); rendre(); dire('Bien joué.');
}
function finirTache(id) {
  const t = taches().find(x => x.id === id); if (!t) return;
  D.ecrire('taches', id, { ...t, fait: true, faitLe: mnt().jour }); noter(`Fait : ${t.titre}`);
  for (const s of D.tout('semaines')) if (s.blocs?.some(b => b.tacheId === id && !b.fait && b.jour >= mnt().jour)) D.ecrire('semaines', s.id, { blocs: s.blocs.filter(b => b.tacheId !== id || b.fait || b.jour < mnt().jour) });
}

/* ---------- Quoi faire ? ---------- */
function fQuoi(minutes) {
  const m = mnt(), a = blocActuel(), libre = libreJusqua();
  if (m.minute >= M.eveil(profil()).a || m.minute < M.eveil(profil()).de) return ouvre(`<h2 id="dt">C'est l'heure de dormir</h2><p>Le mieux pour demain, c'est de te reposer. Lever prévu à ${M.heure(profil().lever)}.</p><div class="rang fin"><button class="fort" data-a="ferme">D'accord</button></div>`);
  if (minutes === undefined && a && ['fixe', 'rdv', 'repas', 'sport', 'formation'].includes(a.type) && !a.fait) return ouvre(`<h2 id="dt">Reste sur : ${H(a.titre)}</h2><p>C'est prévu jusqu'à ${M.heure(a.fin)}.</p><div class="rang fin"><button class="fort" data-a="ferme">J'y retourne</button><button data-a="duree" data-m="30">J'ai quand même du temps</button></div>`);
  const T = minutes ?? Math.min(120, Math.max(10, libre)), actuelle = a?.type === 'tache' && !a.fait && !passees.includes(a.tacheId) && taches().find(t => t.id === a.tacheId && !t.fait);
  const q = actuelle ? { tache: actuelle, minutes: Math.min(T, a.fin - m.minute), entier: false, premierPas: actuelle.premierPas } : suggestion(T);
  ouvre(`<h2 id="dt">Tu as combien de temps ?</h2><div class="puces">${[15, 30, 60, 120].map(x => `<button data-a="duree" data-m="${x}" aria-pressed="${x === T}">${long(x)}</button>`).join('')}</div>
  ${q ? `<div class="une"><p>${q.entier ? `${long(q.minutes)} pour tout finir` : `Avance dessus pendant ${long(q.minutes)}`}</p><b>${H(q.tache.titre)}</b>${q.premierPas ? `<p>Pour démarrer : ${H(q.premierPas)}</p>` : ''}${q.tache.projetId ? `<p class="doux">${H(nomProjet(q.tache.projetId))}</p>` : ''}</div>
  <div class="rang"><button class="fort" data-a="go" data-id="${H(q.tache.id)}" data-m="${q.minutes}">J'y vais</button><button data-a="finiT" data-id="${H(q.tache.id)}">Déjà fait</button><button data-a="autre" data-id="${H(q.tache.id)}" data-m="${T}">Une autre</button></div>` : `<p class="vide">Plus aucune tâche en attente. Repose-toi, ou ajoute une tâche dans un projet.</p>${passees.length ? '<button data-a="revoir">Revoir les tâches passées</button>' : ''}`}
  <div class="rang fin"><button class="lien" data-a="ferme">Fermer</button></div>`);
}
function yAller(id, minutes) {
  const m = mnt(), l = M.lundiDe(m.jour), s = semaine(l), t = taches().find(x => x.id === id), a = blocActuel();
  const p = prochain();
  if (!a && p?.tacheId === id && p.debut - m.minute < 10) D.ecrire('semaines', l, { blocs: s.blocs.map(b => b.id === p.id ? { ...b, debut: m.minute } : b) });
  else if (s && !(a?.tacheId === id)) {
    const debut = m.minute, fin = Math.min(1439, debut + minutes), base = s.blocs.map(b => b !== a ? b : b.fait ? { ...b, fin: debut } : ['loisir', 'repos', 'tache'].includes(b.type) ? null : b).filter(b => b && b.fin > b.debut);
    const r = M.inserer({ blocs: base, profil: profil(), depuis: { jour: m.jour, minute: fin }, bloc: { id: D.neuf(), jour: m.jour, debut, fin, type: 'tache', titre: t.titre, tacheId: id, projetId: t.projetId, nature: t.nature } });
    if (r.ok) D.ecrire('semaines', l, { blocs: r.blocs });
  }
  if (!D.une('taches', id)) D.ecrire('taches', id, t);
  passees = []; vueJour = m.jour; ferme(); rendre(); dire(`C'est parti pour ${long(minutes)}. Pose ton téléphone.`);
}

/* ---------- Préparer la semaine ---------- */
const VOLEURS = ['TikTok', 'Instagram', 'YouTube', 'Jeux vidéo', 'Séries', 'Réseaux sociaux'], FREINS = ['Trop de distractions', 'Pas assez de temps', 'Tâches trop longues', 'Je ne savais pas par où commencer', 'J\'attends une réponse', 'La fatigue'];
const PREMIERES = ['sommeil', 'pris', 'voleurs', 'focus'], DIMANCHE = ['fait', 'frein', 'rdv', 'focus'];
function debuter(l) {
  const m = mnt(), cette = M.lundiDe(m.jour), pr = profil(); l ||= !semaine(cette) && M.numeroJour(m.jour) < 7 ? cette : M.plusJours(cette, 7); if (l < cette) l = cette;
  const P = projets(), noms = pr.distractions.flatMap(d => d.nom.split(', ')), auto = P.filter(p => p.statut !== 'bloque' && p.statut !== 'pause').slice(0, 3).map(p => p.id);
  E = { l, i: 0, etapes: pr.focus ? DIMANCHE : PREMIERES, v: { coucher: pr.coucher, lever: pr.lever, fixes: pr.fixes, voleurs: noms, limite: pr.distractions.reduce((n, d) => n + d.minutes, 0) || 30, focus: (pr.focus || auto).filter(id => P.some(p => p.id === id)), coches: [], freins: [], frein: '', fait: '', rdv: '' } };
  brouillon = null; if (dlg.open) ferme(); rEtape();
}
const aCocher = () => { const m = mnt(), vus = new Set(), P = D.tout('semaines').filter(s => s.id <= M.lundiDe(m.jour) && s.id >= M.plusJours(M.lundiDe(m.jour), -7)); return P.flatMap(s => s.blocs || []).filter(b => b.tacheId && !b.fait && b.jour <= m.jour && !vus.has(b.tacheId) && vus.add(b.tacheId) && D.une('taches', b.tacheId) && !D.une('taches', b.tacheId).fait); };
const puce = (v, actif, a = 'jx') => `<button type="button" data-a="${a}" data-v="${H(v)}" aria-pressed="${actif}">${a === 'un' ? long(+v) : H(v)}</button>`;
const ECRANS = {
  sommeil: v => ['Tu dors de quand à quand ?', 'Je ne mets jamais rien pendant ton sommeil.', `<div class="rang"><div class="large"><label for="co">Je me couche à</label><input id="co" type="time" value="${M.enChamp(v.coucher)}" required></div><div class="large"><label for="le">Je me lève à</label><input id="le" type="time" value="${M.enChamp(v.lever)}" required></div></div>`],
  pris: v => ['Quand es-tu déjà pris ?', 'Travail, cours, trajets : ce qui revient chaque semaine. Si tu n\'as rien, continue.', `<div id="fixe">${v.fixes.map(lFixe).join('')}</div><div class="puces fin">${['Travail', 'Cours', 'Trajet', 'Autre'].map(t => `<button type="button" data-a="pris" data-t="${t}">+ ${t}</button>`).join('')}</div>`],
  voleurs: v => ['Qu\'est-ce qui te vole du temps ?', 'Je ne l\'interdis pas : je lui donne un moment par jour, et je te préviens quand c\'est fini.', `<div class="puces gros" id="vo">${[...new Set([...VOLEURS, ...v.voleurs])].map(x => puce(x, v.voleurs.includes(x))).join('')}</div><label for="va">Autre chose ?</label><input id="va" maxlength="40" placeholder="Facultatif"><h3 class="fin">Combien de temps par jour, en tout ?</h3><div class="puces gros" id="li">${[...new Set([15, 30, 60, 120, v.limite])].sort((a, b) => a - b).map(x => puce(x, x === v.limite, 'un')).join('')}</div>`],
  focus: v => { const P = projets(); return ['Sur quoi tu avances cette semaine ?', 'Choisis 3 projets au maximum. Les autres attendent, ils ne sont pas perdus.', `<div id="fo">${P.map(p => `<label class="coche"><input type="checkbox" name="fo" value="${H(p.id)}"${v.focus.includes(p.id) ? ' checked' : ''}><span>${H(p.nom)}<small>${p.statut === 'bloque' ? 'Bloqué : seulement des vérifications' : H(p.action || 'Pas encore d\'étape')}</small></span></label>`).join('')}</div><details${P.length ? '' : ' open'}><summary>Ajouter un projet</summary><label for="nn">Son nom</label><input id="nn" maxlength="80"><label for="na">La prochaine chose à faire</label><input id="na" maxlength="200"></details>`]; },
  fait: v => { const L = aCocher(); return ['Qu\'as-tu fini cette semaine ?', L.length ? 'Coche ce qui est fait.' : 'Raconte en deux mots, ou passe.', `${L.map(b => `<label class="coche"><input type="checkbox" name="ch" value="${H(b.tacheId)}"${v.coches.includes(b.tacheId) ? ' checked' : ''}><span>${H(b.titre)}<small>${H(temps(b))}</small></span></label>`).join('')}${zone('q1', 'Autre chose ?', '', v.fait)}`]; },
  frein: v => ['Qu\'est-ce qui t\'a bloqué ?', 'Touche ce qui est vrai, ou passe.', `<div class="puces gros" id="fr">${FREINS.map(x => puce(x, v.freins.includes(x))).join('')}</div>${zone('q2', 'Autre chose ?', '', v.frein)}`],
  rdv: v => ['Tu as des rendez-vous ?', 'Un par ligne, avec le jour et l\'heure. Exemple : dentiste mardi à 14h.', zone('q3', 'Mes rendez-vous', '', v.rdv)],
};
function rEtape() {
  $('#menu').hidden = true; const n = E.etapes.length, [titre, aide, corps] = ECRANS[E.etapes[E.i]](E.v), fin = E.i === n - 1;
  page.innerHTML = `<div class="colonne etape"><div class="pas" role="img" aria-label="Question ${E.i + 1} sur ${n}">${E.etapes.map((_, i) => `<i class="${i <= E.i ? 'oui' : ''}"></i>`).join('')}</div><h1>${titre.replace(' ?', '\u00a0?')}</h1><p class="aide">${aide}</p><form data-f="etape">${corps}<div class="rang bas"><button class="fort">${fin ? 'Voir ma semaine' : 'Continuer'}</button>${E.i ? '<button type="button" class="lien" data-a="retour">Retour</button>' : D.une('reglages', 'profil') ? '<button type="button" class="lien" data-a="quitter">Plus tard</button>' : ''}</div></form></div>`; scrollTo(0, 0);
}
const presses = q => $$(`${q} [aria-pressed=true]`).map(b => b.dataset.v);
function retenir() {
  const v = E.v, x = i => $('#' + i)?.value.trim() || '';
  ({ sommeil: () => { v.coucher = hm(x('co'), v.coucher); v.lever = hm(x('le'), v.lever); }, pris: () => { v.fixes = lireFixes(page); },
    voleurs: () => { v.voleurs = [...presses('#vo'), ...(x('va') ? [x('va').replaceAll(',', ' ')] : [])]; v.limite = +presses('#li')[0] || 30; },
    focus: () => { v.focus = $$('[name=fo]:checked').map(c => c.value); if (x('nn')) { const id = D.neuf(); D.ecrire('projets', id, { nom: x('nn'), action: x('na'), statut: 'cours', priorite: '2' }); $('#nn').value = ''; v.focus.push(id); } },
    fait: () => { v.coches = $$('[name=ch]:checked').map(c => c.value); v.fait = x('q1'); }, frein: () => { v.freins = presses('#fr'); v.frein = x('q2'); }, rdv: () => { v.rdv = x('q3'); } })[E.etapes[E.i]]();
}
async function avancer() {
  retenir(); const v = E.v, e = E.etapes[E.i];
  if (e === 'sommeil' && v.coucher === v.lever) return dire('Le coucher et le lever sont à la même heure.');
  if (e === 'focus' && !v.focus.length) return dire('Choisis au moins un projet.');
  if (e === 'focus' && v.focus.length > 3) { rEtape(); return dire('3 projets maximum. Décoche-en un.'); }
  if (E.i < E.etapes.length - 1) { E.i++; return rEtape(); }
  if (E.etapes === PREMIERES) D.ecrire('reglages', 'profil', { ...(({ id, ...p }) => p)(profil()), coucher: v.coucher, lever: v.lever, fixes: v.fixes, distractions: v.voleurs.length ? [{ nom: v.voleurs.join(', '), minutes: v.limite }] : [], focus: v.focus }); else D.ecrire('reglages', 'profil', { focus: v.focus });
  const L = aCocher();
  await proposer(E.l, { coches: v.coches, freins: v.freins, fait: [...L.filter(b => v.coches.includes(b.tacheId)).map(b => b.titre), v.fait].filter(Boolean).join('\n'), bloque: [...v.freins, v.frein].filter(Boolean).join('. '), rdv: v.rdv });
}
// Les tâches de la semaine sans IA : ce qui reste, la prochaine étape de chaque projet choisi, puis son plan type.
function tachesLocales(l, rep, focus) {
  const T = D.tout('taches'), reste = T.filter(t => !t.fait && !rep.coches.includes(t.id) && (!t.projetId || focus.includes(t.projetId))), connus = new Set(reste.map(t => t.projetId + t.titre)), P = projets().filter(p => focus.includes(p.id));
  const faites = new Set(T.filter(t => t.fait || rep.coches.includes(t.id)).map(t => t.id + t.titre)), ids = new Set(T.map(t => t.id)), ajout = [];
  for (const t of [...M.tachesDesProjets(P), ...P.flatMap(p => etapesPour(p, l))]) { if (connus.has(t.projetId + t.titre) || faites.has(t.id + t.titre)) continue; connus.add(t.projetId + t.titre); ajout.push(ids.has(t.id) ? { ...t, id: D.neuf() } : t); }
  return [...reste, ...ajout].filter(t => M.permise(t, P)).map(t => rep.freins.includes('Tâches trop longues') ? { ...t, minutes: Math.min(30, t.minutes) } : t);
}
async function proposer(l, rep) {
  ouvre('<h2 id="dt">Je prépare ta semaine…</h2>');
  const m = mnt(), P = projets(), bi = bilan(), passee = semaine(M.plusJours(l, -7)) || semaine(M.lundiDe(m.jour));
  const focus = profil().focus || P.map(p => p.id); let base = tachesLocales(l, rep, focus), mot = '', aPreciser = [], nouvelles = [], refusees = [], sansIA = '';
  const rdvs = []; 
  for (const ligne of rep.rdv.split(/\n|;|(?<=\S)\.\s+/).map(x => x.trim()).filter(x => /\d|midi/.test(x))) { const r = M.lireRendezVous(ligne, m); if (r.ok) rdvs.push(r); else aPreciser.push(ligne); }
  if (D.enLigne) try {
    const r = (await D.serveur('ia', { sujet: 'semaine', donnees: {
      aujourdhui: `${M.nomJour(m.jour)} (${m.jour}), ${M.enChamp(m.minute)}`, semaineDu: l, jusquAu: M.plusJours(l, 6), prioritesDeLaSemaine: focus.map(nomProjet), reponses: { fait: rep.fait, bloque: rep.bloque, rendezVous: rep.rdv },
      projets: P.map(p => { const b = bi.find(x => x.id === p.id); return { id: p.id, nom: p.nom, type: p.type, statut: p.statut, priorite: PRIO[p.priorite], prochaineAction: p.action, echeance: p.echeance, blocage: p.blocage, risque: p.risque, interdit: p.interdit, note: p.note, vraimentGagneEuros: b.gagne, minutesPassees: b.minutes }; }),
      tachesEnAttente: base.map(t => ({ titre: t.titre, projetId: t.projetId, minutes: t.minutes })), faitDansLApplication: (passee?.blocs || []).filter(b => b.fait && b.type === 'tache').map(b => b.titre), pasFait: (passee?.blocs || []).filter(b => !b.fait && b.type === 'tache' && b.jour < m.jour).map(b => b.titre) } })).resultat;
    const n = M.nettoyer(r.taches, P); refusees = n.refusees; mot = r.mot;
    aPreciser = [...new Set([...aPreciser.filter(x => !(r.rendezVous || []).some(v => String(v.titre).toLowerCase().split(/\W+/).some(w => w.length > 3 && w !== 'rendez' && w !== 'vous' && x.toLowerCase().includes(w)))), ...(r.aPreciser || [])])];
    if (n.gardees.length) { nouvelles = n.gardees.map(t => ({ ...t, id: D.neuf() })); base = []; }
    for (const x of r.rendezVous || []) if (/^\d{4}-\d\d-\d\d$/.test(x.jour) && /^\d\d?:\d\d$/.test(x.debut) && !rdvs.some(y => y.jour === x.jour && Math.abs(y.debut - M.enMinutes(x.debut)) < 30)) rdvs.push({ titre: String(x.titre).slice(0, 120) || 'Rendez-vous', jour: x.jour, debut: M.enMinutes(x.debut), duree: Math.min(720, Math.max(15, +x.duree || 60)) });
  } catch (e) { if (e.code !== 'sans-ia') sansIA = e.message + ' J\'ai fait ta semaine sans IA.'; }
  const connus = D.tout('rendezvous'), neufs = rdvs.filter(r => r.jour >= m.jour && !connus.some(c => c.jour === r.jour && c.debut === r.debut)).map(r => ({ id: D.neuf(), titre: r.titre, jour: r.jour, debut: r.debut, duree: r.duree }));
  brouillon = { l, reponses: rep, liste: [...nouvelles, ...base], neufs, mot, aPreciser, refusees, sansIA, exclues: [] };
  fProposition();
}
function calcule() {
  const b = brouillon, m = mnt(), s = semaine(b.l), garde = (s?.blocs || []).filter(x => x.fait || (x.jour < m.jour && x.type !== 'fixe'));
  b.r = M.construireSemaine({ lundi: b.l, profil: profil(), projets: projets(), taches: b.liste.filter(t => !b.exclues.includes(t.id)), rdvs: [...D.tout('rendezvous'), ...b.neufs.filter(x => !b.exclues.includes(x.id))], depuis: m.jour >= b.l ? m : null, rendement: rendement(), dejaFaits: garde });
}
function fProposition(ouverts = []) {
  calcule(); const b = brouillon, m = mnt(), jours = Array.from({ length: 7 }, (_, i) => M.plusJours(b.l, i)).filter(j => b.r.blocs.some(x => x.jour === j && !x.fait && (j > m.jour || x.fin > m.minute))), quand = t => b.r.blocs.filter(x => x.tacheId === t.id && !x.fait).map(x => `${M.nomJour(x.jour)} à ${M.heure(x.debut)}`).join(' puis ');
  const coche = (x, detail) => `<label class="coche"><input type="checkbox" data-a="exclure" data-id="${H(x.id)}"${b.exclues.includes(x.id) ? '' : ' checked'}><span>${H(x.titre)}<small>${H(detail)}</small></span></label>`;
  const L = M.trier(b.liste, projets(), b.l, rendement()), debut = t => { const x = b.r.blocs.find(y => y.tacheId === t.id && !y.fait); return x ? x.jour + String(x.debut).padStart(4, '0') : 'z'; }, placees = L.filter(t => b.exclues.includes(t.id) || quand(t)).sort((x, y) => debut(x).localeCompare(debut(y))), attente = L.filter(t => !placees.includes(t)), manque = [...b.aPreciser, ...b.r.alertes];
  ouvre(`<h2 id="dt">Voici ta semaine</h2><p>${b.mot ? H(b.mot) : 'Ce qui peut te rapporter passe en premier. Décoche ce que tu ne veux pas.'}</p>${b.sansIA ? `<p class="note">${H(b.sansIA)}</p>` : ''}
  ${manque.length ? `<div class="note"><b>À vérifier</b>${manque.map(x => `<p>${H(x)}</p>`).join('')}</div>` : ''}${b.refusees.length ? `<p class="note">Enlevé, car le projet est bloqué : ${b.refusees.map(x => H(x.titre)).join(', ')}.</p>` : ''}
  ${b.neufs.length ? `<h3 class="fin">Tes rendez-vous</h3>${b.neufs.map(x => coche(x, `${M.nomJour(x.jour)} à ${M.heure(x.debut)}`)).join('')}` : ''}
  <h3 class="fin">Tes tâches</h3>${placees.map(t => coche(t, [nomProjet(t.projetId), b.exclues.includes(t.id) ? 'enlevée' : quand(t)].filter(Boolean).join(', '))).join('') || '<p class="vide">Aucune tâche.</p>'}${attente.length ? `<p class="doux">${attente.length > 1 ? `${attente.length} autres tâches attendent` : 'Une autre tâche attend'} dans ta liste, il n'y a plus de place.</p>` : ''}
  <h3 class="fin">Jour par jour</h3>${jours.map(j => `<details data-jour="${j}"${ouverts.includes(j) ? ' open' : ''}><summary>${maj1(M.nomJour(j))}</summary><ul class="liste">${b.r.blocs.filter(x => x.jour === j).map(x => `<li><div class="bloc plat t-${x.type}"><time>${M.heure(x.debut)}</time><span>${H(x.titre)}</span></div></li>`).join('')}</ul></details>`).join('')}
  <div class="rang bas"><button class="fort" data-a="valider">C'est bon pour moi</button><button class="lien" data-a="ferme">Retour</button></div>`);
}
function valider() {
  const b = brouillon, vus = new Set(b.liste.map(t => t.id)), focus = profil().focus || [];
  for (const id of b.reponses.coches) finirTache(id);
  if (b.neufs.length) for (const r of b.neufs) if (!b.exclues.includes(r.id)) D.ecrire('rendezvous', r.id, r);
  for (const t of D.tout('taches')) if (!t.fait && !vus.has(t.id) && focus.includes(t.projetId)) D.ecrire('taches', t.id, { archive: true });
  for (const t of b.liste) D.ecrire('taches', t.id, { ...t, fait: false, archive: b.exclues.includes(t.id) });
  D.ecrire('semaines', b.l, { etat: 'validee', blocs: b.r.blocs, reponses: b.reponses, le: Date.now() });
  noter(`Semaine du ${M.nomJour(b.l)} validée.`); const m = mnt(); vueJour = m.jour >= b.l ? m.jour : b.l; brouillon = null; E = null; ferme(); const h = m.jour >= b.l ? '#agenda' : '#semaine'; if (location.hash !== h) history.replaceState(null, '', h); rendre(); scrollTo(0, 0); dire('Ta semaine est prête.');
}

/* ---------- Mes journées ---------- */
function rDepart() {
  $('#menu').hidden = true;
  page.innerHTML = `<div style="max-width:640px;margin:auto"><h1>Raconte-moi tes journées</h1><p>Parle ou écris comme à un ami. Je remplis ta fiche, puis tu corriges.</p><form data-f="recit">${zone('recit', 'À dire si tu peux', 'Tes horaires fixes (travail, école, trajets), ton sommeil, ce qui te fait perdre du temps, tes projets.')}<div class="rang fin"><button class="fort">Continuer</button><button type="button" class="lien" data-a="fiche">Remplir la fiche moi-même</button></div></form></div>`;
}
const jx = (l, i) => `<div class="puces" style="grid-column:1/-1">${M.JOURS.map((n, k) => `<button type="button" data-a="jx" aria-pressed="${l.includes(k + 1)}" data-k="${k + 1}">${maj1(n.slice(0, 3))}</button>`).join('')}</div>`;
const lFixe = f => `<div class="ligne" data-l="fixe"><input name="titre" value="${H(f.titre)}" placeholder="Travail, école…" aria-label="Nom"><button type="button" data-a="moins" aria-label="Enlever cette ligne">✕</button><div class="rang"><input type="time" name="debut" value="${M.enChamp(f.debut)}" aria-label="Début"><input type="time" name="fin" value="${M.enChamp(f.fin)}" aria-label="Fin"></div>${jx(f.jours)}</div>`;
const lRepas = r => `<div class="ligne" data-l="repas"><input name="nom" value="${H(r.nom)}" aria-label="Repas"><button type="button" data-a="moins" aria-label="Enlever cette ligne">✕</button><div class="rang"><input type="time" name="debut" value="${M.enChamp(r.debut)}" aria-label="Heure"><input type="number" name="duree" min="15" max="180" step="15" value="${r.duree}" aria-label="Durée en minutes"></div></div>`;
const lDist = d => `<div class="ligne" data-l="dist"><input name="nom" value="${H(d.nom)}" placeholder="TikTok, jeux…" aria-label="Distraction"><button type="button" data-a="moins" aria-label="Enlever cette ligne">✕</button><div class="rang"><label style="margin:0;font-weight:400">Minutes par jour, au maximum</label><input type="number" name="minutes" min="0" max="240" step="15" value="${d.minutes}" aria-label="Minutes par jour"></div></div>`;
const LIGNES = { fixe: () => lFixe({ titre: '', debut: 540, fin: 1020, jours: [1, 2, 3, 4, 5] }), repas: () => lRepas({ nom: '', debut: 960, duree: 15 }), dist: () => lDist({ nom: '', minutes: 30 }) };
function rFiche(p = profil(), extra = {}) {
  brouillon = { projets: extra.projets || [] };
  page.innerHTML = `<div style="max-width:640px;margin:auto"><h1>Mes horaires</h1>${extra.resume ? `<p class="note ok">${H(extra.resume)}</p>` : ''}${extra.message ? `<p class="note">${H(extra.message)}</p>` : ''}${extra.aPreciser?.length ? `<div class="note"><b>À vérifier</b>${extra.aPreciser.map(x => `<p>${H(x)}</p>`).join('')}</div>` : ''}<p>Corrige ce qui n'est pas juste.</p>
  <form data-f="fiche"><section class="carte"><h2>Sommeil</h2><div class="rang"><div class="large"><label for="co">Coucher</label><input id="co" type="time" name="coucher" value="${M.enChamp(p.coucher)}" required></div><div class="large"><label for="le">Lever</label><input id="le" type="time" name="lever" value="${M.enChamp(p.lever)}" required></div></div></section>
  <section class="carte"><h2>Horaires fixes</h2><div id="fixe">${p.fixes.map(lFixe).join('')}</div><button type="button" data-a="plus1" data-q="fixe">Ajouter un horaire</button></section>
  <section class="carte"><h2>Distractions</h2><p class="doux">Elles ont un créneau par jour, pas plus.</p><div id="dist">${p.distractions.map(lDist).join('')}</div><button type="button" data-a="plus1" data-q="dist">Ajouter une distraction</button></section>
  <section class="carte"><h2>Repas</h2><div id="repas">${p.repas.map(lRepas).join('')}</div><button type="button" data-a="plus1" data-q="repas">Ajouter un repas</button></section>
  <section class="carte"><h2>Sport, formation, repos</h2><div class="rang">${[['sf', 'Sport, fois par semaine', p.sport.fois, 0, 7, 1], ['sd', 'Durée du sport (min)', p.sport.duree, 15, 180, 15], ['ff', 'Formation, fois par semaine', p.formation.fois, 0, 7, 1], ['fd', 'Durée de la formation (min)', p.formation.duree, 15, 180, 15], ['re', 'Repos chaque soir (min)', p.repos, 0, 240, 15], ['tm', 'Projets, heures par jour au maximum', p.travailMax / 60, 0, 12, .5]].map(([i, t, v, a, b, s]) => `<div class="large"><label for="${i}">${t}</label><input id="${i}" name="${i}" type="number" inputmode="decimal" min="${a}" max="${b}" step="${s}" value="${v}" required></div>`).join('')}</div></section>
  ${brouillon.projets.length ? `<section class="carte"><h2>Nouveaux projets</h2>${brouillon.projets.map((x, i) => `<label class="coche"><input type="checkbox" name="np" value="${i}" checked><span>${H(x.nom)}<small>${H(x.action)}</small></span></label>`).join('')}</section>` : ''}
  <div class="rang fin"><button class="fort">Enregistrer</button>${D.une('reglages', 'profil') ? '<a class="bouton" href="#plus">Annuler</a>' : ''}</div></form></div>`; scrollTo(0, 0);
}
const borne = (v, a, b, d) => Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d, hm = (s, d) => /^\d\d?:\d\d$/.test(s) && M.enMinutes(s) < 1440 ? M.enMinutes(s) : d;
async function comprendre(recit) {
  const P = M.PROFIL; let message = 'L\'IA n\'est pas branchée ici : remplis la fiche à la main.';
  if (recit && D.enLigne) {
    page.innerHTML = '<p class="vide">Je lis ce que tu as dit…</p>';
    try {
      const a = profil(), r = (await D.serveur('ia', { sujet: 'profil', donnees: { recit, projetsDejaLa: projets().map(p => p.nom), habitudesActuelles: { ...a, id: undefined, coucher: M.enChamp(a.coucher), lever: M.enChamp(a.lever), repas: a.repas.map(x => ({ ...x, debut: M.enChamp(x.debut) })), fixes: a.fixes.map(x => ({ ...x, debut: M.enChamp(x.debut), fin: M.enChamp(x.fin) })) } } })).resultat;
      return rFiche({ ...P, coucher: hm(r.coucher, P.coucher), lever: hm(r.lever, P.lever), repas: r.repas.map(x => ({ nom: x.nom, debut: hm(x.debut, 720), duree: borne(x.duree, 15, 180, 45) })), fixes: r.fixes.map(x => ({ titre: x.titre, debut: hm(x.debut, 540), fin: hm(x.fin, 1020), jours: x.jours.filter(j => j >= 1 && j <= 7) })), distractions: r.distractions.map(x => ({ nom: x.nom, minutes: borne(x.minutes, 0, 240, 30) })), sport: { fois: borne(r.sportFois, 0, 7, 3), duree: borne(r.sportDuree, 15, 180, 45) }, formation: { fois: borne(r.formationFois, 0, 7, 3), duree: borne(r.formationDuree, 15, 180, 45) } }, { resume: r.resume, aPreciser: r.aPreciser, projets: r.projets.filter(x => x.nom) });
    } catch (e) { message = e.message + ' Remplis la fiche à la main, tu pourras recommencer plus tard.'; }
  }
  rFiche(profil(), recit ? { message } : {});
}
const lireFixes = f => $$('[data-l=fixe]', f).map(e => { const c = n => $(`[name=${n}]`, e).value; return { titre: c('titre').trim() || 'Pris', debut: hm(c('debut'), 540), fin: hm(c('fin'), 1020), jours: $$('[data-k][aria-pressed=true]', e).map(b => +b.dataset.k) }; }).filter(x => x.jours.length && x.debut !== x.fin);
function garderFiche(f) {
  const v = n => f.elements[n].value, L = q => $$(`[data-l=${q}]`, f), c = (e, n) => $(`[name=${n}]`, e).value;
  const fixes = lireFixes(f);
  D.ecrire('reglages', 'profil', { coucher: hm(v('coucher'), 1260), lever: hm(v('lever'), 300), fixes, repas: L('repas').map(e => ({ nom: c(e, 'nom').trim(), debut: hm(c(e, 'debut'), 720), duree: borne(c(e, 'duree'), 15, 180, 45) })).filter(x => x.nom), distractions: L('dist').map(e => ({ nom: c(e, 'nom').trim(), minutes: borne(c(e, 'minutes'), 0, 240, 30) })).filter(x => x.nom), sport: { fois: +v('sf'), duree: +v('sd') }, formation: { fois: +v('ff'), duree: +v('fd') }, repos: +v('re'), travailMax: Math.round(+v('tm') * 60) });
  for (const x of $$('[name=np]:checked', f)) { const p = brouillon.projets[+x.value]; D.ecrire('projets', D.neuf(), { nom: p.nom.slice(0, 80), action: (p.action || '').slice(0, 200), statut: 'cours', priorite: '2' }); }
  brouillon = null; location.hash = '#agenda'; rendre(); const s = semaine(M.lundiDe(mnt().jour));
  if (s) dire('Enregistré. Pour l\'appliquer, touche « Refaire cette semaine ».'); else debuter();
}

/* ---------- Projets ---------- */
function rProjets() {
  const bi = bilan(), total = bi.reduce((s, b) => s + b.gagne, 0), P = projets(), f = profil().focus || [], ici = P.filter(p => f.includes(p.id)), autres = P.filter(p => !f.includes(p.id));
  const carte = p => { const b = bi.find(x => x.id === p.id); return `<article class="carte"><div class="rang" style="justify-content:space-between"><h2 style="margin:0">${H(p.nom)}</h2>${p.statut === 'bloque' ? '<span class="etiq bloque">Bloqué</span>' : ''}</div><div class="chiffres"><div><b>${eur(b.gagne)}</b><small>gagnés</small></div><div><b>${long(b.minutes)}</b><small>de travail</small></div></div>${p.action ? `<p>${H(p.action)}</p>` : ''}${p.interdit ? `<p class="doux">${H(p.interdit)}</p>` : ''}<div class="rang fin"><button data-a="argent" data-id="${H(p.id)}">J'ai reçu de l'argent</button><button class="lien" data-a="projet" data-id="${H(p.id)}">Ouvrir</button></div></article>`; };
  page.innerHTML = `<header class="tete"><div><h1>Projets</h1><p>${total ? `${eur(total)} vraiment gagnés en tout.` : 'Rien de gagné pour l\'instant. Note chaque euro reçu ici.'}</p></div><button data-a="projet">+ Ajouter un projet</button></header>
  ${ici.length ? `<h2>Cette semaine</h2><div class="grille">${ici.map(carte).join('')}</div>` : ''}${autres.length ? ici.length ? `<details class="fin"><summary>${autres.length > 1 ? `Les ${autres.length} autres` : 'L\'autre projet'}</summary><div class="grille">${autres.map(carte).join('')}</div></details>` : `<div class="grille">${autres.map(carte).join('')}</div>` : ''}${P.length ? '' : '<p class="vide">Aucun projet. Ajoutes-en un.</p>'}`;
}
function fProjet(id) {
  const p = id ? D.une('projets', id) : { statut: 'cours', priorite: '2' }, T = D.tout('taches').filter(t => t.projetId === id && !t.fait), R = D.tout('revenus').filter(r => r.projetId === id).sort((a, b) => b.jour.localeCompare(a.jour));
  ouvre(`<h2 id="dt">${id ? H(p.nom) : 'Nouveau projet'}</h2><form data-f="projet" data-id="${H(id || '')}"><label for="pn">Nom</label><input id="pn" name="nom" value="${H(p.nom)}" maxlength="80" required><label for="pa">Prochaine étape</label><input id="pa" name="action" value="${H(p.action)}" maxlength="200"><div class="rang"><div class="large"><label for="ps">État</label><select id="ps" name="statut">${choix(STATUTS, p.statut)}</select></div><div class="large"><label for="pp">Priorité</label><select id="pp" name="priorite">${choix(PRIO, p.priorite)}</select></div><div class="large"><label for="pe">Pour le</label><input id="pe" type="date" name="echeance" value="${H(p.echeance)}"></div></div><label for="pb">Ce qui bloque</label><input id="pb" name="blocage" value="${H(p.blocage)}" maxlength="300">${p.risque ? `<p class="note">À surveiller : ${H(p.risque)}</p>` : ''}${p.interdit ? `<p class="note">Règle : ${H(p.interdit)}</p>` : ''}<div class="rang fin"><button class="fort">Enregistrer</button>${id ? `<button type="button" class="lien rouge" data-a="archiver" data-f="projets" data-id="${H(id)}">Archiver</button>` : ''}</div></form>
  ${id ? `<h3 class="fin">Tâches en attente</h3>${T.map(t => `<label class="coche"><input type="checkbox" data-a="cocher" data-id="${H(t.id)}"><span>${H(t.titre)}<small>${long(t.minutes)}</small></span></label>`).join('') || '<p class="doux">Aucune.</p>'}<form data-f="tache" data-id="${H(id)}"><label for="tt">Ajouter une tâche</label><input id="tt" name="titre" maxlength="140" required placeholder="Un verbe, une action précise"><div class="rang" style="margin-top:8px"><select class="large" name="nature" aria-label="Genre de tâche">${choix(M.NATURES, 'vente')}</select><select class="large" name="minutes" aria-label="Durée">${choix({ 15: '15 min', 30: '30 min', 45: '45 min', 60: '1 h', 90: '1 h 30', 120: '2 h' }, 45)}</select><button>Ajouter</button></div></form>
  <h3 class="fin">Argent reçu</h3>${R.map(r => `<div class="ligne"><span>${eur(+r.montant)}<small style="display:block">${M.nomJour(r.jour)} ${r.jour.slice(0, 7).split('-').reverse().join('/')}${r.note ? ', ' + H(r.note) : ''}</small></span><button data-a="archiver" data-f="revenus" data-id="${H(r.id)}">Archiver</button></div>`).join('') || '<p class="doux">Rien pour l\'instant.</p>'}` : ''}<div class="rang fin"><button data-a="ferme">Fermer</button></div>`);
}
const fArgent = id => ouvre(`<h2 id="dt">Argent reçu pour ${H(nomProjet(id))}</h2><p class="doux">Seulement ce qui est arrivé, frais déduits. Pas de numéro de compte.</p><form data-f="argent" data-id="${H(id)}"><label for="am">Montant en euros</label><input id="am" name="montant" inputmode="decimal" required placeholder="35"><label for="aj">Reçu le</label><input id="aj" type="date" name="jour" value="${mnt().jour}" max="${mnt().jour}" required><label for="an">Note</label><input id="an" name="note" maxlength="120"><div class="rang fin"><button class="fort">Enregistrer</button><button type="button" data-a="ferme">Annuler</button></div></form>`);

/* ---------- Plus ---------- */
const pose = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let installer = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; });
function rPlus() {
  const e = D.etat(), l = (a, t, d) => `<li><button data-a="${a}"><span>${t}<small>${d}</small></span></button></li>`;
  page.innerHTML = `<div class="colonne"><h1 style="margin-bottom:16px">Réglages</h1><ul class="menu">${l('mesjours', 'Mes horaires', 'Sommeil, travail, repas, sport')}${l('notifs', 'Notifications', 'Pour savoir quand commencer et t\'arrêter')}${l('installer', 'Mettre sur l\'écran d\'accueil', pose() ? 'C\'est déjà fait' : 'iPhone, Android ou PC')}${D.enLigne ? l('sortir', 'Se déconnecter', H(compte?.email || '')) : ''}</ul><details class="fin"><summary>Le reste</summary><ul class="menu">${l('journal', 'Journal', 'Ce qui a été décidé et fait')}${l('archives', 'Archives', 'Rien n\'est effacé, tout se récupère')}${l('exporter', 'Télécharger une sauvegarde', 'Toutes tes données dans un fichier')}${l('importer', 'Importer', 'Une sauvegarde, ou les projets de ton QG')}${l('raconter', 'Raconter mes journées', 'Marche seulement si l\'IA est branchée')}${D.enLigne ? l('ia', 'Dépense de l\'IA', 'Ce mois-ci') : ''}<li><a class="bouton" href="${ANCIEN_QG}" target="_blank" rel="noopener"><span>Ouvrir mon QG<small>Articles, clips, comptes, messages, publications</small></span></a></li></ul></details><p class="doux fin">${D.enLigne ? e.attente ? `${pl(e.attente, 'changement')} en attente d'envoi. ${H(e.erreur)}` : H(e.erreur) || 'Tout est enregistré en ligne.' : 'Mode essai : les données restent dans ce navigateur.'}</p><input id="fichier" type="file" accept="application/json,.json" hidden></div>`;
}
async function fNotifs() {
  const iphone = /iPhone|iPad/.test(navigator.userAgent);
  if (!D.enLigne) return ouvre(`<h2 id="dt">Notifications</h2><p>Elles marcheront quand le site sera en ligne avec ton compte.</p><button data-a="ferme">Fermer</button>`);
  if (!('PushManager' in window) || !('serviceWorker' in navigator)) return ouvre(`<h2 id="dt">Notifications</h2><p>${iphone && !pose() ? 'Sur iPhone, mets d\'abord l\'agenda sur l\'écran d\'accueil, puis ouvre-le depuis son icône.' : 'Ce navigateur ne sait pas recevoir de notifications.'}</p><button data-a="ferme">Fermer</button>`);
  const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  ouvre(`<h2 id="dt">Notifications</h2><p>${s ? 'Activées sur cet appareil.' : 'Je te préviens au début de chaque activité, 30 min avant un rendez-vous, et à la fin de tes distractions.'}</p><div class="rang">${s ? '<button class="fort" data-a="essai">Envoyer un essai</button><button data-a="couper">Désactiver</button>' : '<button class="fort" data-a="activer">Activer</button>'}<button data-a="ferme">Fermer</button></div>`);
}
async function activer() {
  if (await Notification.requestPermission() !== 'granted') return dire('Refusé. Autorise les notifications dans les réglages de l\'appareil.');
  const { cle } = await D.serveur('rappels', {}), r = await navigator.serviceWorker.ready;
  const s = (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle })).toJSON();
  const { error } = await D.sb.from('appareils').upsert({ adresse: s.endpoint, cle: s.keys.p256dh, secret: s.keys.auth }); if (error) throw error; dire('Notifications activées.'); fNotifs();
}
const fInstaller = () => ouvre(`<h2 id="dt">Mettre sur l'écran d'accueil</h2>${installer ? '<button class="fort" data-a="installe">Installer</button>' : ''}<h3 class="fin">iPhone</h3><p>Dans Safari : bouton Partager, puis « Sur l'écran d'accueil ».</p><h3 class="fin">Android</h3><p>Dans Chrome : les trois points, puis « Installer l'application ».</p><h3 class="fin">PC</h3><p>Dans Chrome ou Edge : l'icône d'installation à droite de l'adresse.</p><div class="rang fin"><button data-a="ferme">Fermer</button></div>`);
const fJournal = () => ouvre(`<h2 id="dt">Journal</h2><ul class="avap">${D.tout('journal').sort((a, b) => b.le - a.le).slice(0, 200).map(j => `<li>${H(j.texte)}<br><small>${new Date(j.le).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}</small></li>`).join('') || '<li>Rien encore.</li>'}</ul><button data-a="ferme">Fermer</button>`);
const ARCH = { projets: 'nom', taches: 'titre', revenus: 'montant', rendezvous: 'titre' };
const fArchives = () => ouvre(`<h2 id="dt">Archives</h2>${Object.entries(ARCH).flatMap(([f, n]) => D.tout(f, true).map(x => `<div class="ligne"><span>${H(f === 'revenus' ? eur(+x.montant) + ' ' + nomProjet(x.projetId) : x[n])}</span><button data-a="remettre" data-f="${f}" data-id="${H(x.id)}">Récupérer</button></div>`)).slice(0, 300).join('') || '<p class="vide">Aucune archive.</p>'}<div class="rang fin"><button data-a="ferme">Fermer</button></div>`);
const FAMILLES = ['reglages', 'projets', 'taches', 'semaines', 'rendezvous', 'revenus', 'seances', 'journal'];
function exporter() {
  const o = Object.fromEntries(FAMILLES.map(f => [f, [...D.tout(f), ...D.tout(f, true)].map(({ id, ...data }) => ({ id, data }))]));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(o, null, 1)], { type: 'application/json' })); a.download = `agenda-${mnt().jour}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function importer(fichier) {
  let o; try { if (fichier.size > 5e6) throw 0; o = JSON.parse(await fichier.text()); } catch { return dire('Ce fichier n\'est pas une sauvegarde lisible.'); }
  const l = FAMILLES.flatMap(f => (Array.isArray(o?.[f]) ? o[f] : []).filter(x => typeof x?.id === 'string' && x.data && typeof x.data === 'object' && !(f === 'reglages' && x.id !== 'profil') && !(f === 'reglages' && !x.data.lever)).map(x => [f, x.id, f === 'journal' && !x.data.le ? { ...x.data, le: Date.parse(x.data.date) || 0 } : x.data])).filter(([f, id, d]) => !D.une(f, id) && (f !== 'projets' || typeof d.nom === 'string') && (f !== 'semaines' || Array.isArray(d.blocs)));
  if (!l.length) return dire('Rien de nouveau dans ce fichier.');
  brouillon = { importe: l }; ouvre(`<h2 id="dt">Importer ${pl(l.length, 'fiche')} ?</h2><p>${l.filter(x => x[0] === 'projets').length ? 'Projets : ' + l.filter(x => x[0] === 'projets').map(x => H(x[2].nom)).join(', ') + '.' : ''}</p><p class="doux">Ce que tu as déjà ici n'est pas remplacé.</p><div class="rang"><button class="fort" data-a="importeok">Importer</button><button data-a="ferme">Annuler</button></div>`);
}

/* ---------- Compte ---------- */
function rPorte(mode = 'entrer') {
  $('#menu').hidden = true; const n = mode === 'creer', o = mode === 'oubli', c = mode === 'changer';
  page.innerHTML = `<div class="porte"><img src="icone-192.png" alt=""><h1>${n ? 'Créer mon compte' : o ? 'Mot de passe oublié' : c ? 'Nouveau mot de passe' : 'Mon agenda'}</h1><form data-f="porte" data-m="${mode}">${c ? '' : '<label for="em">E-mail</label><input id="em" name="email" type="email" autocomplete="username" required>'}${o ? '' : `<label for="mp">Mot de passe${n || c ? '<small>12 caractères minimum, pas utilisé ailleurs</small>' : ''}</label><input id="mp" name="mdp" type="password" autocomplete="${n || c ? 'new-password' : 'current-password'}" ${n || c ? 'minlength="12"' : ''} required>`}<div class="rang fin"><button class="fort">${n ? 'Créer' : o ? 'Recevoir un lien' : c ? 'Enregistrer' : 'Entrer'}</button></div><p role="alert" id="err"></p></form>${c ? '' : `<p>${mode === 'entrer' ? '<button class="lien" data-a="porte" data-m="creer">Créer mon compte</button><button class="lien" data-a="porte" data-m="oubli">Mot de passe oublié</button>' : '<button class="lien" data-a="porte" data-m="entrer">J\'ai déjà un compte</button>'}</p>`}</div>`;
}
const ERR = { invalid_credentials: 'E-mail ou mot de passe incorrect.', email_not_confirmed: 'Ouvre d\'abord le lien reçu par e-mail.', weak_password: 'Mot de passe trop simple.', over_email_send_rate_limit: 'Trop d\'e-mails demandés. Attends un peu.', same_password: 'C\'est déjà ton mot de passe.' };
async function porte(f) {
  const v = Object.fromEntries(new FormData(f)), ici = location.origin + location.pathname, A = D.sb.auth, m = f.dataset.m, err = $('#err');
  const r = m === 'creer' ? await A.signUp({ email: v.email, password: v.mdp, options: { emailRedirectTo: ici } }) : m === 'oubli' ? await A.resetPasswordForEmail(v.email, { redirectTo: ici }) : m === 'changer' ? await A.updateUser({ password: v.mdp }) : await A.signInWithPassword({ email: v.email, password: v.mdp });
  if (r.error) return err.textContent = ERR[r.error.code] || (m === 'creer' ? 'Impossible de créer ce compte. Il existe peut-être déjà.' : 'Ça n\'a pas marché. Vérifie ta connexion et réessaie.');
  if (m === 'changer') { recup = false; dire('Mot de passe changé.'); return rendre(); }
  if (m === 'oubli' || (m === 'creer' && !r.data.session)) err.textContent = 'Regarde tes e-mails : un lien t\'attend.';
}

/* ---------- Voix ---------- */
function arreterMicro() { ecoute?.stop(); ecoute = null; $$('.micro.actif').forEach(b => b.classList.remove('actif')); }
function micro(b) {
  const actif = b.classList.contains('actif'); arreterMicro(); if (actif) return;
  const R = window.SpeechRecognition || window.webkitSpeechRecognition, z = document.getElementById(b.dataset.pour), secours = () => { z.focus(); dire('Touche le micro de ton clavier, puis parle.'); };
  if (!R || (pose() && /iPhone|iPad/.test(navigator.userAgent))) return secours();
  const r = new R(), avant = z.value ? z.value.trimEnd() + ' ' : ''; r.lang = 'fr-FR'; r.continuous = z.tagName === 'TEXTAREA'; r.interimResults = true;
  r.onresult = e => { z.value = avant + [...e.results].map(x => x[0].transcript.trim()).join(' '); z.dispatchEvent(new Event('input', { bubbles: true })); };
  r.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') secours(); }; r.onend = () => { if (ecoute === r) arreterMicro(); };
  try { r.start(); ecoute = r; b.classList.add('actif'); } catch { secours(); }
}

/* ---------- Actions ---------- */
const A = {
  ferme, micro, quoi: () => { passees = []; fQuoi(); }, duree: b => fQuoi(+b.dataset.m), autre: b => { passees.push(b.dataset.id); fQuoi(+b.dataset.m); }, revoir: () => { passees = []; fQuoi(); }, go: b => yAller(b.dataset.id, +b.dataset.m), finiT: b => { finirTache(b.dataset.id); rendre(); fQuoi(); },
  jour: b => { vueJour = b.dataset.j; rendre(); }, semaine: b => { const n = +b.dataset.n; vueJour = n ? M.plusJours(vueJour, n) : mnt().jour; rendre(); },
  bloc: b => fBloc(b.dataset.id), fait: b => finir(b.dataset.id, !!b.dataset.tout),
  pasfait: b => { const { s, b: x } = trouve(b.dataset.id); D.ecrire('semaines', s.id, { blocs: s.blocs.map(y => y.id === x.id ? { ...y, fait: false } : y) }); if (x.tacheId && D.une('taches', x.tacheId)) D.ecrire('taches', x.tacheId, { fait: false }); ferme(); rendre(); },
  enlever: b => { const { s, b: x } = trouve(b.dataset.id); D.ecrire('semaines', s.id, { blocs: s.blocs.filter(y => y.id !== x.id) }); if (x.rdvId) D.ecrire('rendezvous', x.rdvId, { archive: true }); noter(`Enlevé : ${x.titre}, ${M.nomJour(x.jour)}.`); ferme(); rendre(); dire(x.rdvId ? 'Annulé ici. Pense à prévenir la personne.' : 'Enlevé.'); },
  forcer: () => fChangements(brouillon.bloc, true, brouillon.ancien), accepter, preparer: b => debuter(b.dataset.l), valider, ajout: fRdv, retour: () => { retenir(); E.i--; rEtape(); }, quitter: () => { E = null; rendre(); }, vu: () => { try { localStorage.setItem('agenda-astuce', '1'); } catch {} rendre(); },
  un: b => { for (const x of b.parentElement.children) x.setAttribute('aria-pressed', x === b); }, pris: b => { const t = b.dataset.t; $('#fixe').insertAdjacentHTML('beforeend', lFixe({ titre: t === 'Autre' ? '' : t, debut: t === 'Trajet' ? 480 : 540, fin: t === 'Trajet' ? 540 : 1020, jours: [1, 2, 3, 4, 5] })); $('#fixe').lastElementChild.scrollIntoView({ block: 'center' }); },
  fiche: () => rFiche(), moins: b => b.closest('.ligne').remove(), plus1: b => { $('#' + b.dataset.q).insertAdjacentHTML('beforeend', LIGNES[b.dataset.q]()); $('#' + b.dataset.q).lastElementChild.querySelector('input').focus(); }, jx: b => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'),
  projet: b => fProjet(b.dataset.id), argent: b => fArgent(b.dataset.id), archiver: b => { D.ecrire(b.dataset.f, b.dataset.id, { archive: true }); noter(`Archivé : ${b.dataset.f}`); ferme(); rendre(); dire('Archivé. Tu peux le récupérer dans Réglages.'); }, remettre: b => { D.ecrire(b.dataset.f, b.dataset.id, { archive: false }); fArchives(); rendre(); },
  mesjours: () => rFiche(), raconter: () => rDepart(), notifs: fNotifs, activer, essai: async () => { const r = await D.serveur('rappels', { essai: true }); dire(r.envoyees ? 'Essai envoyé.' : 'Aucun appareil n\'a répondu.'); }, couper: async () => { const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (s) { await D.sb.from('appareils').delete().eq('adresse', s.endpoint); await s.unsubscribe(); } fNotifs(); },
  installer: fInstaller, installe: async () => { installer?.prompt(); installer = null; ferme(); }, journal: fJournal, archives: fArchives, exporter, importer: () => $('#fichier').click(), importeok: () => { for (const [f, id, d] of brouillon.importe) D.ecrire(f, id, d); dire(`${pl(brouillon.importe.length, 'fiche')} importée${brouillon.importe.length > 1 ? 's' : ''}.`); brouillon = null; ferme(); rendre(); },
  ia: async () => { const { data, error } = await D.sb.from('couts_ia').select('dollars').gte('le', mnt().jour.slice(0, 7) + '-01'); if (error) throw error; ouvre(`<h2 id="dt">Dépense de l'IA</h2><p><b>${data.reduce((s, x) => s + +x.dollars, 0).toFixed(2).replace('.', ',')} $</b> ce mois-ci, pour ${pl(data.length, 'demande')}.</p><p class="doux">Le serveur s'arrête tout seul à la limite du mois.</p><button data-a="ferme">Fermer</button>`); },
  sortir: async () => { await D.synchroniser(); if (D.etat().attente) return dire('Attends d\'avoir du réseau : des changements ne sont pas encore envoyés.'); await D.sb.auth.signOut({ scope: 'local' }); D.fermer(); compte = null; location.hash = ''; rPorte(); }, porte: b => rPorte(b.dataset.m),
};
const F = {
  etape: avancer, rdv: () => { const m = mnt(), t = $('#rdv').value.trim(), r = M.lireRendezVous(t, m), jour = $('#rj').value, debut = M.enMinutes($('#rh').value); if (jour < m.jour || (jour === m.jour && debut <= m.minute)) return dire('Cette heure est déjà passée.'); const id = D.neuf(); fChangements({ id, rdvId: id, jour, debut, fin: Math.min(1440, debut + (r.ok ? r.duree : 60)), type: 'rdv', titre: r.ok ? r.titre : t.slice(0, 120) }); },
  deplacer: f => { const { b } = trouve(f.dataset.id), d = hm(f.elements.heure.value, b.debut), j = f.elements.jour.value; if (j < mnt().jour || (j === mnt().jour && d < mnt().minute)) return dire('Cette heure est déjà passée.'); if (b.type !== 'rdv' && !semaine(M.lundiDe(j))) return dire('Cette semaine-là n\'est pas encore préparée.'); fChangements({ ...b, jour: j, debut: d, fin: Math.min(1440, d + b.fin - b.debut) }, false, b); },
  recit: () => comprendre($('#recit').value.trim()), fiche: garderFiche,
  projet: f => { const v = Object.fromEntries(new FormData(f)); D.ecrire('projets', f.dataset.id || D.neuf(), v); ferme(); rendre(); dire('Enregistré.'); },
  tache: f => { const v = Object.fromEntries(new FormData(f)), p = D.une('projets', f.dataset.id), t = { titre: v.titre.trim(), nature: v.nature, minutes: +v.minutes, projetId: p.id, premierPas: '', echeance: '', fait: false }; if (!M.permise(t, [p])) return dire('Projet bloqué : seulement des vérifications pour l\'instant.'); if (!D.tout('taches').length && !D.tout('taches', true).length) for (const x of M.tachesDesProjets(projets())) D.ecrire('taches', x.id, x); D.ecrire('taches', D.neuf(), t); fProjet(p.id); dire('Ajoutée.'); },
  argent: f => { const m = Number(f.elements.montant.value.replace(/\s|€/g, '').replace(',', '.')); if (!Number.isFinite(m) || !m || Math.abs(m) > 1e7) return dire('Écris un montant, par exemple 35 ou 12,50.'); const j = f.elements.jour.value; D.ecrire('revenus', D.neuf(), { projetId: f.dataset.id, montant: Math.round(m * 100) / 100, jour: j, note: f.elements.note.value.trim() }); noter(`${eur(m)} reçus pour ${nomProjet(f.dataset.id)}.`); ferme(); rendre(); dire('Noté.'); },
  porte,
};
const sur = async (f, x, b) => { if (b) b.disabled = true; try { await f(x); } catch (e) { console.error(e); dire(e.message?.length < 160 && e.message ? e.message : 'Ça n\'a pas marché. Réessaie.'); } finally { if (b?.isConnected) b.disabled = false; } };
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && b.type !== 'checkbox' && A[b.dataset.a]) sur(A[b.dataset.a], b); });
document.addEventListener('submit', e => { e.preventDefault(); const f = e.target; sur(F[f.dataset.f], f, $('button.fort', f)); });
document.addEventListener('change', e => { const x = e.target; if (x.dataset.a === 'cocher') { finirTache(x.dataset.id); rendre(); dire('Bien joué.'); } else if (x.dataset.a === 'exclure') { const b = brouillon, y = dlg.scrollTop; b.exclues = x.checked ? b.exclues.filter(i => i !== x.dataset.id) : [...b.exclues, x.dataset.id]; fProposition($$('details[open]', dlg).map(d => d.dataset.jour)); dlg.scrollTop = y; } else if (x.id === 'fichier' && x.files[0]) { sur(importer, x.files[0]); x.value = ''; } });
document.addEventListener('input', e => { if (e.target.id !== 'rdv') return; const r = M.lireRendezVous(e.target.value, mnt()); if (r.ok) { $('#rj').value = r.jour; $('#rh').value = M.enChamp(r.debut); } });
dlg.addEventListener('close', arreterMicro);

function rendre() {
  if (D.enLigne && !compte) return rPorte(); if (recup) return rPorte('changer');
  if (E) return rEtape(); if (!D.une('reglages', 'profil')) return debuter();
  const v = { '#semaine': rSemaine, '#projets': rProjets, '#plus': rPlus }[location.hash] || rAgenda; $('#menu').hidden = false;
  for (const a of $$('#menu a')) a.hash === (v === rAgenda ? '#agenda' : location.hash) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  v();
}
// Mise à jour venue de l'autre appareil : on ne touche pas à l'écran si tu es en train d'écrire.
const doux = () => { const x = document.activeElement; if (!dlg.open && !(x && /INPUT|TEXTAREA|SELECT/.test(x.tagName) && true) && !E && !$('[data-f=fiche],[data-f=recit],[data-f=porte]')) rendre(); };
addEventListener('hashchange', () => { E = null; if (location.hash === '#dimanche') { history.replaceState(null, '', '#agenda'); rendre(); if (compte || !D.enLigne) debuter(); return; } rendre(); scrollTo(0, 0); });
addEventListener('online', () => compte && D.synchroniser());
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (compte) D.synchroniser(); doux(); } });
setInterval(() => { if (document.hidden) return; if (compte) D.synchroniser(); if (!compte && !D.enLigne || $('.mnt')) doux(); }, 20000);
if ('serviceWorker' in navigator) { navigator.serviceWorker.register('sw.js').catch(() => {}); navigator.serviceWorker.addEventListener('message', e => { if (e.data?.aller) location.hash = e.data.aller; }); }

async function entrer(u) { if (compte?.id === u.id) return; compte = u; D.ouvrir(u.id, doux); if (!D.une('reglages', 'profil')) { page.innerHTML = '<p class="vide">Je récupère tes données…</p>'; await D.synchroniser(); } else D.synchroniser(); rendre(); if (location.hash === '#dimanche') dispatchEvent(new Event('hashchange')); }
if (D.enLigne) D.sb.auth.onAuthStateChange((ev, s) => setTimeout(() => { if (ev === 'PASSWORD_RECOVERY') recup = true; if (s?.user) entrer(s.user).then(() => recup && rendre()); else if (ev === 'INITIAL_SESSION' || ev === 'SIGNED_OUT') { compte = null; E = null; rPorte(); } }));
else { D.ouvrir('essai', () => {}); rendre(); }
