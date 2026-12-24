import test from 'node:test'; import assert from 'node:assert/strict';
import * as M from '../site/moteur.js';
const L = '2026-12-28', mnt = { jour: '2026-12-24', minute: 1200 }; // jeudi 20h
const projets = [{ id: 'a', nom: 'A', priorite: '1', statut: 'cours' }, { id: 'b', nom: 'B', priorite: '2', statut: 'bloque' }];
const taches = [{ id: 't1', titre: 'Écrire à un client', projetId: 'a', nature: 'vente', minutes: 60 }, { id: 't2', titre: 'Ranger', projetId: 'a', nature: 'autre', minutes: 120 }, { id: 't3', titre: 'Vendre B', projetId: 'b', nature: 'vente', minutes: 60 }, { id: 't4', titre: 'Faire vérifier B', projetId: 'b', nature: 'autre', minutes: 45, premierPas: 'Chercher un nom' }, { id: 't5', titre: 'Page du produit', projetId: 'a', nature: 'produit', minutes: 200 }];
const profil = { fixes: [{ titre: 'Travail', jours: [1, 2, 3, 4, 5], debut: 540, fin: 1020 }] };
const sain = (blocs, p = M.PROFIL, sauf = []) => { for (const x of blocs) { assert.ok(x.fin > x.debut); if (!['fixe', 'rdv', ...sauf].includes(x.type)) assert.ok(x.debut >= p.lever && x.fin <= p.coucher, 'sommeil ' + x.titre); for (const y of blocs) if (x !== y && x.jour === y.jour) assert.ok(x.fin <= y.debut || y.fin <= x.debut, `${x.titre}/${y.titre} ${x.jour}`); } assert.equal(new Set(blocs.map(b => b.id)).size, blocs.length); };
const s = M.construireSemaine({ lundi: L, profil, taches, projets });
test('semaine complète, sans chevauchement, sommeil gardé', () => {
  sain(s.blocs); const c = t => s.blocs.filter(b => b.type === t);
  assert.equal(c('repas').length, 16); /* 5 déjeuners pris au travail */ assert.deepEqual(s.alertes, []); assert.equal(c('sport').length, 3); assert.equal(c('formation').length, 3); assert.equal(c('repos').length, 7); assert.equal(c('loisir').length, 7); assert.equal(c('fixe').length > 0, true);
  assert.equal(new Set(s.blocs.map(b => b.jour)).size, 7);
});
test('la vente passe en premier et un projet bloqué ne vend jamais', () => { assert.equal(s.blocs.find(b => b.type === 'tache').tacheId, 't1'); assert.ok(!s.blocs.some(b => b.tacheId === 't3')); assert.ok(s.blocs.some(b => b.tacheId === 't4')); });
test('longue tâche découpée, durée totale respectée', () => { const x = s.blocs.filter(b => b.tacheId === 't5'); assert.ok(x.length > 1); assert.equal(x.reduce((q, b) => q + b.fin - b.debut, 0), 210); });
test('rendez-vous dans le travail : demande, puis coupe', () => {
  const bloc = { id: 'r', jour: '2026-12-29', debut: 840, fin: 900, type: 'rdv', titre: 'R' };
  const k = M.inserer({ blocs: s.blocs, bloc, profil }); assert.equal(k.ok, false); assert.equal(k.forcable, true);
  const r = M.inserer({ blocs: s.blocs, bloc, profil, forcer: true }); assert.ok(r.ok); sain(r.blocs); assert.ok(r.changements.some(c => c.coupe));
});
test('rendez-vous sur une tâche : déplacée et annoncée, rien de perdu', () => {
  const t = s.blocs.find(b => b.tacheId === 't1'), avant = JSON.stringify(s.blocs);
  const r = M.inserer({ blocs: s.blocs, bloc: { id: 'r', jour: t.jour, debut: t.debut, fin: t.debut + 60, type: 'rdv', titre: 'R' }, profil });
  assert.ok(r.ok); sain(r.blocs); assert.ok(r.changements.some(c => c.titre === t.titre && c.apres)); assert.equal(JSON.stringify(s.blocs), avant);
  assert.equal(r.blocs.filter(b => b.tacheId).length + r.nonPlacees.length, s.blocs.filter(b => b.tacheId).length);
});
test('deux rendez-vous à la même heure : refusé', () => { const b = { id: 'r', jour: L, debut: 1100, fin: 1130, type: 'rdv', titre: 'R' }; const r = M.inserer({ blocs: s.blocs, bloc: b, profil }); const k = M.inserer({ blocs: r.blocs, bloc: { ...b, id: 'q' }, profil, forcer: true }); assert.equal(k.ok, false); assert.equal(k.forcable, false); });
test('rien dans le passé', () => { const d = { jour: '2026-12-30', minute: 800 }; const x = M.construireSemaine({ lundi: L, profil, taches, projets, depuis: d }); for (const b of x.blocs) if (b.type !== 'fixe') assert.ok(b.jour > d.jour || (b.jour === d.jour && b.debut >= d.minute)); sain(x.blocs); });
test('travail de nuit et coucher après minuit', () => { const p = { ...M.PROFIL, lever: 600, coucher: 60, repas: [], fixes: [{ titre: 'Nuit', jours: [7, 1], debut: 1320, fin: 360 }] }; const x = M.construireSemaine({ lundi: L, profil: p, taches, projets }); assert.ok(x.blocs.some(b => b.jour === L && b.debut === 0 && b.fin === 360)); sain(x.blocs, { lever: 600, coucher: 1440 }); });
test('200 semaines au hasard : jamais de chevauchement', () => {
  let g = 7; const h = n => (g = (g * 16807) % 2147483647) % n;
  for (let i = 0; i < 200; i++) {
    const p = { ...M.PROFIL, lever: 300 + h(16) * 15, coucher: 1200 + h(16) * 15, travailMax: h(10) * 60, fixes: Array.from({ length: h(4) }, (_, k) => ({ titre: 'F' + k, jours: [1 + h(7), 1 + h(7)], debut: h(96) * 15, fin: h(96) * 15 })) };
    const T = Array.from({ length: h(20) }, (_, k) => ({ id: 'x' + k, titre: 'T' + k, projetId: 'a', nature: ['vente', 'offre', 'produit', 'autre'][h(4)], minutes: 15 + h(230) }));
    let x = M.construireSemaine({ lundi: L, profil: p, taches: T, projets, rdvs: [{ id: 'z', jour: L, debut: h(90) * 15, duree: 45, titre: 'Z' }] }); sain(x.blocs, p);
    for (let k = 0; k < 4; k++) { const d = h(90) * 15 + h(15); const r = M.inserer({ blocs: x.blocs, profil: p, forcer: true, bloc: { id: 'r' + k, type: 'rdv', titre: 'R', jour: M.plusJours(L, h(7)), debut: d, fin: d + 50 } }); if (r.ok) { sain(r.blocs, p); x = r; } }
  }
});
test('semaine refaite : ce qui est fait reste, identifiants uniques', () => { const g = s.blocs.filter(b => b.jour === L).map(b => ({ ...b, fait: true })); const x = M.construireSemaine({ lundi: L, profil, taches, projets, dejaFaits: g, depuis: { jour: '2026-12-29', minute: 0 } }); sain(x.blocs); for (const b of g) assert.ok(x.blocs.some(y => y.id === b.id && y.fait)); });
test('quoi faire : une seule tâche, adaptée', () => { const q = m => M.quoiFaire({ taches, projets, minutes: m, jour: L }); assert.equal(q(60).tache.id, 't1'); assert.equal(q(60).entier, true); assert.equal(q(30).minutes, 30); assert.equal(q(30).entier, false); assert.notEqual(M.quoiFaire({ taches, projets, minutes: 60, jour: L, passees: ['t1'] }).tache.id, 't1'); assert.equal(M.quoiFaire({ taches: [], projets, minutes: 60, jour: L }), null); });
test('phrases de rendez-vous', () => {
  const cas = [['rendez-vous mardi à 14h', '2026-12-29', 840, 60, 'Rendez-vous'], ['Rendez-vous chez le dentiste mardi à 14 h 30', '2026-12-29', 870, 60, 'Rendez-vous chez le dentiste'], ['rdv demain à 9 heures', '2026-12-25', 540, 60, 'Rendez-vous'], ["J'ai un rendez-vous banque le 5 janvier à 10h15 pendant 45 minutes", '2027-01-05', 615, 45, 'Rendez-vous banque'], ['appel fournisseur jeudi de 15h à 16h30', '2026-12-31', 900, 90, 'Appel fournisseur'], ['coiffeur après-demain à midi et demi', '2026-12-26', 750, 60, 'Coiffeur'], ['réunion lundi à 6h du soir', '2026-12-28', 1080, 60, 'Réunion'], ['dîner samedi 26 à 20h', '2026-12-26', 1200, 60, 'Dîner'], ['rdv le 28/12 à 8:30', '2026-12-28', 510, 60, 'Rendez-vous'], ['ce soir à 9h ciné', '2026-12-24', 1260, 60, 'Ciné'], ['Rendez-vous mardi à 14 heures et demie', '2026-12-29', 870, 60, 'Rendez-vous']];
  for (const [t, j, d, du, ti] of cas) { const r = M.lireRendezVous(t, mnt); assert.deepEqual([r.jour, r.debut, r.duree, r.titre, r.ok], [j, d, du, ti, true], t); }
  assert.deepEqual(M.lireRendezVous('rendez-vous mardi', mnt).manque, ['heure']); assert.deepEqual(M.lireRendezVous('rdv à 14h', mnt).manque, ['jour']); assert.equal(M.lireRendezVous("aujourd'hui à 10h", mnt).passe, true); assert.equal(M.lireRendezVous('le 31/02 à 10h', mnt).jour, null);
});
test('contrôle des idées de l’IA', () => { const r = M.nettoyer([{ titre: 'Vendre les sacs', projetId: 'b', nature: 'vente' }, { titre: 'Gains garantis', projetId: 'a' }, { titre: 'Bon', projetId: 'zzz', nature: 'x', minutes: 9999 }, { titre: 'bon' }], projets); assert.equal(r.gardees.length, 1); assert.deepEqual([r.gardees[0].projetId, r.gardees[0].nature, r.gardees[0].minutes], ['', 'autre', 240]); assert.equal(r.refusees.length, 2); assert.equal(M.nettoyer(null, []).gardees.length, 0); });
test('rappels', () => { const b = [{ id: '1', jour: L, debut: 1080, fin: 1110, type: 'loisir', titre: 'Réseaux' }, { id: '2', jour: L, debut: 1140, fin: 1185, type: 'repas', titre: 'Dîner' }, { id: '3', jour: L, debut: 900, fin: 960, type: 'rdv', titre: 'R' }]; const r = m => M.rappelsDus(b, { jour: L, minute: m }).map(x => x.cle); assert.deepEqual(r(1080), ['1-1080-d']); assert.deepEqual(r(1084), ['1-1080-d']); assert.deepEqual(r(1085), []); assert.deepEqual(r(1110), ['1-1110-f']); assert.match(M.rappelsDus(b, { jour: L, minute: 1110 })[0].texte, /Dîner/); assert.deepEqual(r(870), ['3-900-30']); assert.deepEqual(M.rappelsDus([], { jour: '2026-12-27', minute: 1022 }).map(x => x.cle), ['dimanche']); });
test('argent réel par projet', () => { const r = M.bilanProjets(projets, [{ projetId: 'a', montant: 100 }, { projetId: 'a', montant: 5, archive: true }], [{ blocs: [{ projetId: 'a', fait: true, debut: 0, fin: 120 }, { projetId: 'a', debut: 0, fin: 600 }] }]); assert.deepEqual(r[0], { id: 'a', gagne: 100, minutes: 120, parHeure: 50 }); assert.equal(r[1].parHeure, null); });
test('heure de Paris', () => { assert.deepEqual(M.maintenantA(new Date('2026-12-24T23:30:00Z')), { jour: '2026-12-25', minute: 30 }); assert.equal(M.lundiDe('2026-12-27'), '2026-12-21'); });
