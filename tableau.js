// Le tableau de bord de Wassè : les chiffres viennent du serveur (/tableau-de-bord/donnees, avec la clé du tableau),
// la disponibilité du fichier disponibilite.csv que le robot GitHub remplit toutes les 15 minutes.
'use strict';

const SERVEUR = 'https://82-70-229-144.sslip.io';
const CLE_STOCKEE = 'wasse-cle-tableau';
const JOURS_GRAPHES = 30;
const couleurs = { lagune: '#0F6E6E', ocre: '#E39B36', vert: '#2F7A47', rouge: '#A63A2B', gris: '#5B6770' };
const graphes = {};

const $ = (id) => document.getElementById(id);
const nombre = (n) => (n ?? 0).toLocaleString('fr-FR');

// La clé reste dans sessionStorage : elle s'efface à la fermeture de l'onglet et n'est pas lisible par les autres
// pages de l'origine https://bill11715.github.io (localStorage l'était). Elle est redemandée à chaque nouvel onglet.
function effacerAncienneCle() {
  try { localStorage.removeItem(CLE_STOCKEE); } catch { /* rien */ }
}
function lireCle() {
  effacerAncienneCle();  // l'ancienne version la gardait dans localStorage : on l'efface au passage
  try { return sessionStorage.getItem(CLE_STOCKEE) || ''; } catch { return ''; }
}
function garderCle(cle) {
  effacerAncienneCle();
  try { sessionStorage.setItem(CLE_STOCKEE, cle); } catch { /* navigateur privé : la clé sera redemandée */ }
}
function oublierCle() {
  effacerAncienneCle();
  try { sessionStorage.removeItem(CLE_STOCKEE); } catch { /* rien */ }
}

/** Les 30 derniers jours, AAAA-MM-JJ, du plus ancien à aujourd'hui (UTC, comme le serveur). */
function derniersJours(n) {
  const jours = [];
  const aujourdhui = new Date();
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(aujourdhui.getUTCFullYear(), aujourdhui.getUTCMonth(), aujourdhui.getUTCDate() - i));
    jours.push(d.toISOString().slice(0, 10));
  }
  return jours;
}
const etiquette = (jour) => `${jour.slice(8, 10)}/${jour.slice(5, 7)}`;

function serie(lignes, jours, champJour, valeur) {
  const parJour = new Map();
  for (const l of lignes) parJour.set(l[champJour], (parJour.get(l[champJour]) || 0) + valeur(l));
  return jours.map((j) => parJour.get(j) || 0);
}

function dessiner(id, type, jours, jeux, options = {}) {
  if (!window.Chart) return;
  if (graphes[id]) graphes[id].destroy();
  graphes[id] = new window.Chart($(id), {
    type,
    data: { labels: jours.map(etiquette), datasets: jeux },
    options: {
      responsive: true, maintainAspectRatio: true, aspectRatio: 2,
      plugins: { legend: { display: jeux.length > 1, position: 'bottom' } },
      scales: { x: { stacked: options.empile, grid: { display: false }, ticks: { maxTicksLimit: 8 } },
        y: { stacked: options.empile, beginAtZero: true, ticks: { precision: options.decimales ? undefined : 0 } } },
      animation: false,
    },
  });
}

function li(texte, valeur, classe = '') {
  const el = document.createElement('li');
  const a = document.createElement('span');
  a.textContent = texte;
  const b = document.createElement('strong');
  b.textContent = valeur;
  if (classe) b.className = classe;
  el.append(a, b);
  return el;
}

function chiffre(titre, valeur, sous) {
  const carte = document.createElement('div');
  carte.className = 'carte chiffre';
  const h = document.createElement('h2');
  h.textContent = titre;
  const v = document.createElement('p');
  v.className = 'valeur';
  v.textContent = valeur;
  carte.append(h, v);
  if (sous) {
    const s = document.createElement('p');
    s.className = 'sous';
    s.textContent = sous;
    carte.append(s);
  }
  return carte;
}

// --- Disponibilité (robot GitHub) -----------------------------------------------------------------------

async function disponibilite() {
  let lignes = [];
  try {
    const texte = await (await fetch('../disponibilite.csv', { cache: 'no-store' })).text();
    lignes = texte.trim().split('\n').slice(1).map((l) => {
      const [quand, ok, ms] = l.split(',');
      return { quand: new Date(quand + (quand.endsWith('Z') || quand.includes('+') ? '' : 'Z')), ok: ok === '1', ms: +ms };
    }).filter((l) => !Number.isNaN(l.quand.getTime()));
  } catch { /* pas encore de fichier */ }
  const maintenant = Date.now();
  const part = (heures) => {
    const vues = lignes.filter((l) => maintenant - l.quand.getTime() <= heures * 3600e3);
    return vues.length ? vues.filter((l) => l.ok).length / vues.length : null;
  };
  const pc = (p) => (p === null ? 'pas encore de mesure' : `${(p * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`);
  $('dispo-30').textContent = pc(part(24 * 30));
  $('dispo-detail').textContent = `24 h : ${pc(part(24))} · 7 jours : ${pc(part(24 * 7))} · ${lignes.length} vérifications`;
  const bande = $('bande-dispo');
  bande.replaceChildren();
  for (let h = 7 * 24 - 6; h >= 0; h -= 6) { // 28 tranches de 6 heures
    const tranche = lignes.filter((l) => {
      const age = (maintenant - l.quand.getTime()) / 3600e3;
      return age <= h + 6 && age > h;
    });
    const s = document.createElement('span');
    if (tranche.length) {
      const p = tranche.filter((l) => l.ok).length / tranche.length;
      s.className = p === 1 ? 'ok' : p >= 0.75 ? 'moyen' : 'ko';
      s.title = `${Math.round(p * 100)} %`;
    }
    bande.append(s);
  }
}

// --- Chiffres du serveur ------------------------------------------------------------------------------------

function montrerServeur(d) {
  const sante = d.serveur?.sante;
  const pret = sante?.etat === 'pret';
  $('etat-serveur').innerHTML = '';
  const p = document.createElement('span');
  p.className = `pastille ${pret ? 'ok' : 'ko'}`;
  p.textContent = pret ? 'En marche' : 'En panne';
  $('etat-serveur').append(p);
  const depuis = d.serveur?.en_marche_depuis_s ?? 0;
  const jours = Math.floor(depuis / 86400);
  const heures = Math.floor((depuis % 86400) / 3600);
  $('detail-serveur').textContent = `Relancé il y a ${jours} j ${heures} h`
    + (sante?.problemes?.length ? ` · problèmes : ${sante.problemes.join(', ')}` : '');
  const modeles = $('modeles');
  modeles.replaceChildren();
  const noms = { reco_fon: 'Écoute du fon', reco_fr: 'Écoute du français', traducteur: 'Traduction',
    voix_fon: 'Voix fon', voix_fr: 'Voix française' };
  for (const [nom, etat] of Object.entries(sante?.modeles || {})) {
    modeles.append(li(noms[nom] || nom, etat === 'pret' ? 'prêt' : etat === 'en_panne' ? 'en panne' : 'pas encore vérifié',
      etat === 'pret' ? 'ok' : etat === 'en_panne' ? 'ko' : ''));
  }
  if (sante?.disque_libre_mo !== undefined) {
    modeles.append(li('Disque libre', `${nombre(Math.round(sante.disque_libre_mo / 1024))} Go`));
  }
}

function montrerChiffres(d) {
  const jours = derniersJours(JOURS_GRAPHES);
  const premier = jours[0];
  const tours = d.activite.filter((a) => a.compteur === 'tour');
  const tours30 = tours.filter((a) => a.jour >= premier);
  const reussis = tours30.reduce((s, a) => s + a.reussies, 0);
  const echecs = tours30.reduce((s, a) => s + a.echecs, 0);
  const aujourdhui = jours[jours.length - 1];
  const toursAujourdhui = tours.filter((a) => a.jour === aujourdhui).reduce((s, a) => s + a.reussies, 0);
  const sept = derniersJours(7)[0];
  const t7 = tours.filter((a) => a.jour >= sept);
  const tempsMoyen = t7.reduce((s, a) => s + a.reussies, 0)
    ? t7.reduce((s, a) => s + a.duree_ms, 0) / t7.reduce((s, a) => s + a.reussies, 0) / 1000 : null;
  const ev = (nom) => d.evenements.filter((e) => e.nom === nom && e.jour >= premier).reduce((s, e) => s + e.nombre, 0);
  const actifsAujourdhui = d.telephones_actifs.find((t) => t.jour === aujourdhui)?.telephones || 0;
  const comptes30 = (d.comptes?.par_jour || []).filter((c) => c.jour >= premier).reduce((s, c) => s + c.nombre, 0);

  const zone = $('chiffres');
  zone.replaceChildren(
    chiffre('Tours traduits (30 jours)', nombre(reussis), `${nombre(toursAujourdhui)} aujourd’hui`),
    chiffre('Temps moyen d’un tour', tempsMoyen === null ? '–' : `${tempsMoyen.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`, 'sur 7 jours'),
    chiffre('Tours en échec', reussis + echecs ? `${((echecs / (reussis + echecs)) * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %` : '–', `${nombre(echecs)} sur 30 jours`),
    chiffre('Comptes', nombre(d.comptes?.total), `+${nombre(comptes30)} en 30 jours`),
    chiffre('Installations suivies', nombre(d.installations_avec_accord), `${nombre(ev('accueil_termine'))} premières ouvertures en 30 jours`),
    chiffre('Téléphones actifs', nombre(actifsAujourdhui), 'aujourd’hui, avec accord statistiques'),
    chiffre('Conversations', nombre(ev('conversation_debut')), '30 jours, avec accord statistiques'),
    chiffre('Note de fin', d.note_fin.moyenne === null ? '–' : `${d.note_fin.moyenne.toLocaleString('fr-FR')} / 5`, `${nombre(d.note_fin.nombre)} notes en 90 jours`),
  );

  dessiner('g-tours', 'bar', jours, [
    { label: 'Réussis', data: serie(tours, jours, 'jour', (a) => a.reussies), backgroundColor: couleurs.lagune },
    { label: 'En échec', data: serie(tours, jours, 'jour', (a) => a.echecs), backgroundColor: couleurs.rouge },
  ], { empile: true });
  const duree = serie(tours, jours, 'jour', (a) => a.duree_ms);
  const nb = serie(tours, jours, 'jour', (a) => a.reussies);
  dessiner('g-temps', 'line', jours, [{ label: 'Secondes', data: duree.map((v, i) => (nb[i] ? +(v / nb[i] / 1000).toFixed(2) : null)),
    borderColor: couleurs.ocre, backgroundColor: couleurs.ocre, spanGaps: true }], { decimales: true });
  dessiner('g-actifs', 'line', jours, [{ label: 'Téléphones', data: serie(d.telephones_actifs, jours, 'jour', (t) => t.telephones),
    borderColor: couleurs.lagune, backgroundColor: couleurs.lagune }]);
  dessiner('g-comptes', 'bar', jours, [{ label: 'Comptes', data: serie(d.comptes?.par_jour || [], jours, 'jour', (c) => c.nombre),
    backgroundColor: couleurs.lagune }]);
  dessiner('g-notes', 'bar', jours, [
    { label: 'Juste', data: serie(d.notes, jours, 'jour', (n) => n.justes), backgroundColor: couleurs.vert },
    { label: 'Faux', data: serie(d.notes, jours, 'jour', (n) => n.faux), backgroundColor: couleurs.rouge },
  ], { empile: true });

  const voix = $('voix-resume');
  voix.replaceChildren();
  if (d.voix) {
    voix.append(
      li('Voix reçues', nombre(d.voix.voix_recues)),
      li('Validées', nombre(d.voix.voix_par_statut?.validee)),
      li('À écouter', nombre(d.voix.a_ecouter)),
      li('Phrases avec une voix vérifiée', `${nombre(d.voix.phrases?.verifiees)} / ${nombre(d.voix.phrases?.total)}`),
      li('Ambassadeurs actifs', nombre(d.voix.ambassadeurs_actifs)),
      li('Cadeaux en attente', nombre(d.voix.cadeaux_en_attente), d.voix.cadeaux_en_attente ? 'ko' : ''),
    );
  }
  const plateformes = $('plateformes');
  plateformes.replaceChildren();
  const noms = { android: 'Android', ios: 'iPhone', web: 'Web', inconnue: 'Inconnu' };
  const entrees = Object.entries(d.plateformes || {});
  if (!entrees.length) plateformes.append(li('Pas encore de données', ''));
  for (const [p, n] of entrees) plateformes.append(li(noms[p] || p, nombre(n)));

  const connexions = $('connexions');
  connexions.replaceChildren();
  if (!d.connexions) connexions.append(li('Mettez le serveur à jour pour voir ce chiffre', ''));
  else {
    const c = d.connexions;
    connexions.append(li('Google', nombre(c.google)), li('Apple', nombre(c.apple)), li('E-mail', nombre(c.email)),
      li('Pseudo seul', nombre(c.pseudo_seul)));
    if (c.avec_nom !== undefined) connexions.append(li('Avec un prénom', nombre(c.avec_nom)), li('Avec une photo', nombre(c.avec_photo)));
  }
  montrerVersionsEnUsage($('versions-usage'), d.versions_en_usage);

  montrerProblemes($('problemes'), d.problemes, noms);

  const corps = $('plantages');
  corps.replaceChildren();
  if (!d.plantages.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 4;
    td.textContent = 'Aucun plantage reçu.';
    tr.append(td);
    corps.append(tr);
  }
  for (const p of d.plantages) {
    const tr = document.createElement('tr');
    const quand = new Date(p.quand);
    for (const [texte, classe] of [[Number.isNaN(quand.getTime()) ? p.quand : quand.toLocaleString('fr-FR'), ''],
      [p.ecran || '–', ''], [p.message || '–', 'message'], [noms[p.plateforme] || p.plateforme || '–', '']]) {
      const td = document.createElement('td');
      td.textContent = texte;
      if (classe) td.className = classe;
      tr.append(td);
    }
    corps.append(tr);
  }
}

// Les problèmes regroupés : le nom lisible du type et, quand on le connaît, ce que veut dire le code.
const PROBLEMES = {
  connexion_google: 'Connexion Google', connexion_apple: 'Connexion Apple', voix_phrase: 'Voix d’une phrase',
  tour: 'Tour de conversation', phrase: 'Phrase demandée au serveur',
};
const CODES = {
  '10': '10 : empreinte SHA-1 ou identifiant Android pas reconnus par Google',
  '7': '7 : pas de réseau', '12500': '12500 : échec chez Google (services Google à jour ?)',
  '8': '8 : erreur interne de Google, réessayer', sans_services_google: 'téléphone sans services Google',
  sans_jeton: 'Google n’a pas donné de jeton', injoignable: 'serveur injoignable', serveur: 'erreur du serveur',
  lecture: 'le son reçu n’a pas pu être joué', inconnue: 'erreur inconnue',
};

function montrerProblemes(corps, problemes, noms) {
  corps.replaceChildren();
  if (!problemes) problemes = [];
  if (!problemes.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 6;
    td.textContent = 'Aucun problème reçu.';
    tr.append(td);
    corps.append(tr);
  }
  for (const p of problemes) {
    const tr = document.createElement('tr');
    const quand = new Date(p.dernier);
    for (const texte of [PROBLEMES[p.type] || p.type || '–', CODES[p.erreur] || p.erreur || '–',
      noms[p.plateforme] || p.plateforme || '–', nombre(p.fois), nombre(p.telephones),
      Number.isNaN(quand.getTime()) ? (p.dernier || '–') : quand.toLocaleString('fr-FR')]) {
      const td = document.createElement('td');
      td.textContent = texte;
      tr.append(td);
    }
    corps.append(tr);
  }
}

// --- Parcours : les chiffres pour décider, sur 30 jours (« parcours » de /tableau-de-bord/donnees) ----------------

const NOMS_MODES = { conversation: 'Conversation', traduire: 'Traduire', message: 'Message vocal', ecrire: 'Écrire' };
const NOMS_LANGUES = { fr: 'Français', fon: 'Fon', yor: 'Yoruba', ddn: 'Dendi', bba: 'Bariba', guw: 'Goun', ajg: 'Adja',
  gej: 'Mina', fuf: 'Peul', tbz: 'Ditammari', inconnue: 'Inconnue' };
const NOMS_ERREURS_TOUR = { injoignable: 'Serveur injoignable', rien_entendu: 'Rien entendu', audio_illisible: 'Audio illisible',
  trop_long: 'Trop long', serveur: 'Erreur du serveur', inconnue: 'Erreur inconnue', micro_refuse: 'Micro refusé',
  micro_indisponible: 'Micro indisponible', silence: 'Silence', annule: 'Annulé par la personne' };
const NOMS_ECRANS = { '/': 'Accueil', '/bienvenue': 'Bienvenue (premier accueil)', '/conversation': 'Conversation',
  '/traduire': 'Traduire', '/message': 'Message vocal', '/ecrire': 'Écrire', '/parler-ici': 'Parler',
  '/phrases': 'Phrases', '/contribuer': 'Contribuer', '/profil': 'Profil', '/mon-profil': 'Mon profil',
  '/langues': 'Langues', '/seance': 'Défi du jour', '/cadeaux': 'Cadeaux', '/ma-voix': 'Prêter sa voix',
  '/mes-voix': 'Mes voix', '/guide': 'Guide', '/aide': 'Aide', '/compte': 'Compte' };

const pourcent = (n, total) => (total ? `${Math.round((n / total) * 100)} %` : '–');
const secondes = (ms) => (ms === null || ms === undefined ? '–'
  : `${(ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`);

/** Une ligne de liste avec sa jauge : part de 0 à 1 par rapport à la plus grande valeur. */
function ligneJauge(texte, valeur, part) {
  const el = li(texte, valeur);
  const jauge = document.createElement('div');
  jauge.className = 'jauge';
  const plein = document.createElement('span');
  plein.style.width = `${Math.max(0, Math.min(1, part)) * 100}%`;
  jauge.append(plein);
  el.append(jauge);
  return el;
}

function listeJauges(liste, lignes, texte, valeur, detail) {
  liste.replaceChildren();
  if (!lignes.length) {
    liste.append(li('Pas encore de données', ''));
    return;
  }
  const max = Math.max(...lignes.map(valeur));
  for (const l of lignes) liste.append(ligneJauge(texte(l), `${nombre(valeur(l))}${detail ? ` · ${detail(l)}` : ''}`, max ? valeur(l) / max : 0));
}

function ligneTableau(corps, cellules) {
  const tr = document.createElement('tr');
  for (const texte of cellules) {
    const td = document.createElement('td');
    td.textContent = texte;
    tr.append(td);
  }
  corps.append(tr);
}

function montrerEntonnoir(e) {
  const zone = $('entonnoir');
  zone.replaceChildren();
  const marches = [['Ouvrent l’app pour la première fois', e.ouvrent, null],
    ['Terminent l’accueil', e.accueil, e.ouvrent], ['Réussissent une première traduction', e.traduction, e.accueil]];
  for (const [texte, n, avant] of marches) {
    const ligne = document.createElement('div');
    ligne.className = 'marche';
    const titre = document.createElement('span');
    titre.textContent = texte;
    const valeur = document.createElement('strong');
    valeur.textContent = nombre(n);
    const part = document.createElement('span');
    part.className = 'discret';
    part.textContent = avant === null ? 'téléphones' : `${pourcent(n, avant)} de la marche du dessus`;
    const jauge = document.createElement('div');
    jauge.className = 'jauge';
    const plein = document.createElement('span');
    plein.style.width = `${e.ouvrent ? (n / e.ouvrent) * 100 : 0}%`;
    jauge.append(plein);
    ligne.append(titre, valeur, part, jauge);
    zone.append(ligne);
  }
}

function montrerRetour(r) {
  $('retour-total').replaceChildren(
    chiffre('Revenus le lendemain (J1)', pourcent(r.j1.revenus, r.j1.mesurables),
      `${nombre(r.j1.revenus)} sur ${nombre(r.j1.mesurables)} téléphones`),
    chiffre('Revenus le 7e jour (J7)', pourcent(r.j7.revenus, r.j7.mesurables),
      `${nombre(r.j7.revenus)} sur ${nombre(r.j7.mesurables)} téléphones`),
  );
  const corps = $('retour');
  corps.replaceChildren();
  if (!r.cohortes.length) ligneTableau(corps, ['Aucun nouveau téléphone ces 30 jours.', '', '', '']);
  const revenus = (n, total) => (n === null ? '–' : `${nombre(n)} (${pourcent(n, total)})`);
  for (const c of [...r.cohortes].reverse()) {
    ligneTableau(corps, [etiquette(c.jour), nombre(c.nouveaux), revenus(c.j1, c.nouveaux), revenus(c.j7, c.nouveaux)]);
  }
}

function montrerTemps(t) {
  const tot = t.total;
  $('temps-total').replaceChildren(
    chiffre('Tout le tour, médiane', secondes(tot.duree_ms.mediane), `${nombre(tot.duree_ms.nombre)} tours mesurés`),
    chiffre('Tout le tour, 90e centile', secondes(tot.duree_ms.p90), '9 tours sur 10 plus rapides'),
    chiffre('Serveur, médiane', secondes(tot.temps_serveur_s.mediane === null ? null : tot.temps_serveur_s.mediane * 1000),
      `${nombre(tot.temps_serveur_s.nombre)} tours mesurés`),
    chiffre('Serveur, 90e centile', secondes(tot.temps_serveur_s.p90 === null ? null : tot.temps_serveur_s.p90 * 1000),
      '9 tours sur 10 plus rapides'),
  );
  const vide = !tot.duree_ms.nombre && !tot.temps_serveur_s.nombre;
  $('temps-vide').hidden = !vide;
  $('g-temps-tour').hidden = vide;
  if (vide) return;
  const jours = derniersJours(JOURS_GRAPHES);
  const parJour = new Map(t.par_jour.map((p) => [p.jour, p]));
  const valeur = (champ, cle, facteur) => jours.map((j) => {
    const v = parJour.get(j)?.[champ]?.[cle];
    return v === null || v === undefined ? null : +(v * facteur).toFixed(2);
  });
  const ligne = (label, data, couleur, pointille) => ({ label, data, borderColor: couleur, backgroundColor: couleur,
    borderDash: pointille ? [6, 4] : [], spanGaps: true });
  dessiner('g-temps-tour', 'line', jours, [
    ligne('Tout le tour, médiane', valeur('duree_ms', 'mediane', 1 / 1000), couleurs.lagune, false),
    ligne('Tout le tour, 90e centile', valeur('duree_ms', 'p90', 1 / 1000), couleurs.lagune, true),
    ligne('Serveur, médiane', valeur('temps_serveur_s', 'mediane', 1), couleurs.ocre, false),
    ligne('Serveur, 90e centile', valeur('temps_serveur_s', 'p90', 1), couleurs.ocre, true),
  ], { decimales: true });
}

function montrerParcours(p) {
  montrerEntonnoir(p.entonnoir);
  montrerRetour(p.retour);
  listeJauges($('modes'), p.modes, (m) => NOMS_MODES[m.origine] || m.origine, (m) => m.tours,
    (m) => `${nombre(m.telephones)} personnes`);
  listeJauges($('langues-tours'), p.langues, (l) => NOMS_LANGUES[l.langue] || l.langue, (l) => l.tours,
    (l) => `${nombre(l.telephones)} personnes`);
  montrerTemps(p.temps);
  const tours = p.modes.reduce((s, m) => s + m.tours, 0);
  const essais = tours + p.erreurs_tour.reduce((s, e) => s + e.fois, 0);
  const corps = $('erreurs-tour');
  corps.replaceChildren();
  if (!p.erreurs_tour.length) ligneTableau(corps, ['Aucune erreur de tour reçue.', '', '', '']);
  for (const e of p.erreurs_tour) {
    ligneTableau(corps, [NOMS_ERREURS_TOUR[e.type] || e.type, nombre(e.fois), nombre(e.telephones), pourcent(e.fois, essais)]);
  }
  listeJauges($('ecrans-vus'), p.ecrans.vus, (e) => NOMS_ECRANS[e.ecran] || e.ecran, (e) => e.vues,
    (e) => `${nombre(e.telephones)} personnes`);
  const sessions = p.ecrans.derniers.reduce((s, e) => s + e.sessions, 0);
  listeJauges($('ecrans-derniers'), p.ecrans.derniers, (e) => NOMS_ECRANS[e.ecran] || e.ecran, (e) => e.sessions,
    (e) => `${pourcent(e.sessions, sessions)} des sessions`);
}

/** Les clics sur le lien d'installation (/app/?src=<canal>), comptés par le serveur sous « lien:<canal>:<plateforme> ». */
function montrerLiens(activite) {
  const depuis = derniersJours(30)[0];
  const parCanal = new Map();
  for (const a of activite || []) {
    if (!a.compteur.startsWith('lien:') || a.jour < depuis) continue;
    const [, canal, plateforme] = a.compteur.split(':');
    const c = parCanal.get(canal) || { canal, total: 0, ios: 0, android: 0, autre: 0 };
    c.total += a.reussies;
    c[plateforme in c ? plateforme : 'autre'] += a.reussies;
    parCanal.set(canal, c);
  }
  const lignes = [...parCanal.values()].sort((x, y) => y.total - x.total);
  listeJauges($('liens-canaux'), lignes, (c) => c.canal, (c) => c.total,
    (c) => `${nombre(c.android)} Android · ${nombre(c.ios)} iPhone · ${nombre(c.autre)} ordinateur`);
}

async function chargerParcours() {
  const d = await appel('/tableau-de-bord/donnees');
  if (!d.parcours) {
    annoncer('Mettez le serveur à jour pour voir le parcours.', 'ko');
    return;
  }
  montrerParcours(d.parcours);
  montrerLiens(d.activite);
}

// --- Appels au serveur (avec la clé, qui donne aussi les droits d'admin) -------------------------------

class ErreurCle extends Error {}

async function appel(chemin, { methode = 'GET', corps = null, brut = false } = {}) {
  const entetes = { 'X-Cle-Tableau': lireCle() };
  if (corps !== null) entetes['Content-Type'] = 'application/json';
  const r = await fetch(`${SERVEUR}${chemin}`, { method: methode, headers: entetes, cache: 'no-store',
    body: corps === null ? undefined : JSON.stringify(corps) });
  if (r.status === 401 || r.status === 403) throw new ErreurCle('Clé refusée');
  if (!r.ok) {
    let detail = `réponse ${r.status}`;
    try { detail = (await r.json()).detail || detail; } catch { /* rien */ }
    const erreur = new Error(typeof detail === 'string' ? detail : JSON.stringify(detail));
    erreur.statut = r.status;
    throw erreur;
  }
  return brut ? r : r.json();
}

function annoncer(texte, ton = 'ok') {
  const m = $('message');
  m.textContent = texte;
  m.className = `message ${ton}`;
  m.hidden = false;
  clearTimeout(annoncer.minuteur);
  annoncer.minuteur = setTimeout(() => { m.hidden = true; }, 6000);
}

const quand = (iso) => {
  if (!iso) return '–';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
};
const jour = (iso) => (iso ? new Date(iso).toLocaleDateString('fr-FR') : '–');

function el(balise, attributs = {}, ...enfants) {
  const e = document.createElement(balise);
  for (const [k, v] of Object.entries(attributs)) {
    if (k === 'classe') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const x of enfants.flat()) if (x !== null && x !== undefined && x !== false) e.append(x instanceof Node ? x : String(x));
  return e;
}
const cellules = (...valeurs) => el('tr', {}, ...valeurs.map((v) => el('td', {}, v)));
const vide = (colonnes, texte) => el('tr', {}, el('td', { colspan: colonnes, classe: 'discret' }, texte));

const NOMS_ROLES = { admin: 'Administrateur', ambassadeur: 'Ambassadeur' };
const NOMS_STATUTS = { entrainement: 'Entraînement', en_ecoute: 'En écoute', essai: 'À l’essai', desaccord: 'Désaccord',
  a_trancher: 'À trancher', validee: 'Validée', variante: 'Variante', refusee: 'Refusée', retiree: 'Retirée',
  remplacee: 'Remplacée' };
const NOMS_ACTIONS = { voix_validee: 'Voix validée', voix_refusee: 'Voix refusée', voix_confirmee: 'Voix confirmée',
  texte_corrige: 'Texte fon corrigé', role_donne: 'Rôle donné', role_retire: 'Rôle retiré', pause: 'Mise en pause',
  reprise: 'Reprise', niveau: 'Niveau changé', code_cree: 'Code créé', decision_annulee: 'Décision annulée',
  decision_auto: 'Décision automatique', cadeau_valide: 'Cadeau validé', cadeau_refuse: 'Cadeau refusé',
  cadeau_envoye: 'Cadeau envoyé', cadeau_annule: 'Cadeau annulé', alerte_voix_admin_contestee: 'Voix de l’admin contestée' };

// --- Utilisateurs ------------------------------------------------------------------------------------------

let comptesCharges = [];
const etatComptes = { tri: 'cree_le', sens: -1, page: 0 };

const CONNEXIONS = { google: 'Google', apple: 'Apple', email: 'E-mail + mot de passe', secours: 'Code de secours seul' };
const ORDRE_CONNEXIONS = ['google', 'apple', 'email', 'secours'];
const ouiNon = (v) => (v === true ? 'oui' : v === false ? 'non' : '');
const nomDuRole = (c) => (c.role
  ? `${NOMS_ROLES[c.role] || c.role}${c.niveau ? ` (niv. ${c.niveau})` : ''}${c.en_pause ? ', en pause' : ''}` : '');
const connexionsDe = (c) => (c.connexions && c.connexions.length ? c.connexions : ['secours']);
const nomsConnexions = (c) => connexionsDe(c).map((f) => CONNEXIONS[f] || f).join(', ');

// Une colonne : son titre, la valeur qui sert au tri (et au CSV, sauf csv donné), et ce que la cellule montre.
// Aucune colonne ne porte quoi que ce soit du mot de passe : seulement s'il y en a un (a_mot_de_passe, oui ou non).
const COLONNES = [
  { cle: 'pseudo', titre: 'Pseudo', val: (c) => c.pseudo, vue: (c) => el('strong', {}, c.pseudo) },
  { cle: 'prenom', titre: 'Prénom', val: (c) => c.prenom || '' },
  { cle: 'nom', titre: 'Nom', val: (c) => c.nom || '' },
  { cle: 'email', titre: 'E-mail', val: (c) => c.email || '', classe: 'email' },
  { cle: 'connexions', titre: 'Connexion', val: nomsConnexions,
    vue: (c) => el('span', { classe: 'badges' }, connexionsDe(c).map((f) => el('span', { classe: `badge ${f}` }, CONNEXIONS[f] || f))) },
  { cle: 'a_mot_de_passe', titre: 'Mot de passe', val: (c) => (c.a_mot_de_passe ? 1 : 0), csv: (c) => ouiNon(!!c.a_mot_de_passe),
    vue: (c) => (c.a_mot_de_passe ? el('span', { classe: 'mdp', title: 'Un mot de passe existe (jamais affiché)' }, '•••••••') : '–') },
  { cle: 'email_verifie', titre: 'E-mail vérifié', val: (c) => (c.email_verifie === true ? 2 : c.email_verifie === false ? 1 : 0),
    csv: (c) => ouiNon(c.email_verifie),
    vue: (c) => (c.email_verifie === true ? el('span', { classe: 'ok' }, 'Oui') : c.email_verifie === false ? el('span', { classe: 'ko' }, 'Non') : '–') },
  { cle: 'commune', titre: 'Commune', val: (c) => c.commune || '' },
  { cle: 'cree_le', titre: 'Inscrit le', val: (c) => c.cree_le || '', vue: (c) => jour(c.cree_le), csv: (c) => c.cree_le || '' },
  { cle: 'derniere_activite', titre: 'Dernière activité', val: (c) => c.derniere_activite || '',
    vue: (c) => quand(c.derniere_activite), csv: (c) => c.derniere_activite || '' },
  { cle: 'role', titre: 'Rôle', val: nomDuRole, vue: (c) => nomDuRole(c) || '–' },
  { cle: 'points', titre: 'Points', val: (c) => c.points ?? -1, vue: (c) => nombre(c.points), csv: (c) => c.points ?? '', classe: 'nombre' },
  { cle: 'voix', titre: 'Voix', val: (c) => c.voix || 0, vue: (c) => nombre(c.voix), classe: 'nombre' },
  { cle: 'notes', titre: 'Notes', val: (c) => c.notes || 0, vue: (c) => nombre(c.notes), classe: 'nombre' },
  { cle: 'telephones', titre: 'Tél.', val: (c) => c.telephones || 0, vue: (c) => nombre(c.telephones), classe: 'nombre' },
];

function comparer(a, b) {
  const vide = (v) => v === '' || v === null || v === undefined;
  if (vide(a) && vide(b)) return 0;
  if (vide(a)) return 1;  // les cases vides restent en bas, dans les deux sens
  if (vide(b)) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'fr', { sensitivity: 'base', numeric: true });
}

function comptesFiltres() {
  const filtre = $('filtre-comptes').value.trim().toLowerCase();
  const connexion = $('filtre-connexion').value;
  const colonne = COLONNES.find((x) => x.cle === etatComptes.tri) || COLONNES[0];
  return comptesCharges
    .filter((c) => !filtre || [c.pseudo, c.prenom, c.nom, c.email, c.commune].join(' ').toLowerCase().includes(filtre))
    .filter((c) => !connexion || connexionsDe(c).includes(connexion))
    .map((c, i) => [c, i])
    .sort(([a, i], [b, j]) => {
      const va = colonne.val(a);
      const vb = colonne.val(b);
      const vide = (v) => v === '' || v === null || v === undefined;
      if (vide(va) !== vide(vb)) return comparer(va, vb);
      return comparer(va, vb) * etatComptes.sens || i - j;
    })
    .map(([c]) => c);
}

function montrerChiffresComptes() {
  const limite = Date.now() - 7 * 24 * 3600 * 1000;
  const nouveaux = comptesCharges.filter((c) => c.cree_le && new Date(c.cree_le).getTime() >= limite).length;
  const total = comptesCharges.length;
  const part = (n) => (total ? `${Math.round((n / total) * 100)} % des comptes` : '');
  const tuiles = [chiffre('Comptes', nombre(total), `${nombre(comptesCharges.filter((c) => c.a_mot_de_passe).length)} avec mot de passe`),
    chiffre('Nouveaux sur 7 jours', nombre(nouveaux), part(nouveaux))];
  for (const f of ORDRE_CONNEXIONS) {
    const n = comptesCharges.filter((c) => connexionsDe(c).includes(f)).length;
    tuiles.push(chiffre(CONNEXIONS[f], nombre(n), part(n)));
  }
  $('chiffres-comptes').replaceChildren(...tuiles);
}

function montrerEntetesComptes() {
  $('entetes-comptes').replaceChildren(
    ...COLONNES.map((col) => {
      const actif = etatComptes.tri === col.cle;
      return el('th', {
        classe: `triable${actif ? ' trie' : ''}${col.classe === 'nombre' ? ' nombre' : ''}`,
        scope: 'col', tabindex: 0, 'aria-sort': actif ? (etatComptes.sens > 0 ? 'ascending' : 'descending') : 'none',
        title: 'Trier', onclick: () => trierComptes(col.cle),
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); trierComptes(col.cle); } },
      }, col.titre, el('span', { classe: 'sens', 'aria-hidden': 'true' }, actif ? (etatComptes.sens > 0 ? '▲' : '▼') : ''));
    }),
    el('th', {}, ''));
}

function trierComptes(cle) {
  if (etatComptes.tri === cle) etatComptes.sens = -etatComptes.sens;
  else {
    etatComptes.tri = cle;
    // Dates, nombres et oui/non : du plus grand au plus petit d'abord ; textes : de A à Z.
    etatComptes.sens = ['cree_le', 'derniere_activite', 'points', 'voix', 'notes', 'telephones', 'a_mot_de_passe', 'email_verifie'].includes(cle) ? -1 : 1;
  }
  etatComptes.page = 0;
  montrerComptes();
}

function montrerComptes() {
  const liste = comptesFiltres();
  const parPage = Number($('par-page-comptes').value) || 20;
  const pages = Math.max(1, Math.ceil(liste.length / parPage));
  etatComptes.page = Math.min(Math.max(0, etatComptes.page), pages - 1);
  const debut = etatComptes.page * parPage;
  const morceau = liste.slice(debut, debut + parPage);
  $('nb-comptes').textContent = `${nombre(comptesCharges.length)}`;
  montrerEntetesComptes();
  const corps = $('comptes');
  corps.replaceChildren();
  const filtre = $('filtre-comptes').value.trim() || $('filtre-connexion').value;
  if (!morceau.length) corps.append(vide(COLONNES.length + 1, filtre ? 'Aucun compte ne correspond.' : 'Aucun compte pour l’instant.'));
  for (const c of morceau) {
    const bouton = c.role ? '' : el('button', { type: 'button', classe: 'petit secondaire', onclick: () => {
      location.hash = '#ambassadeurs';
      $('pseudo-ambassadeur').value = c.pseudo;
      $('pseudo-ambassadeur').focus();
    } }, 'Nommer ambassadeur');
    corps.append(el('tr', {}, ...COLONNES.map((col) => {
      const v = col.vue ? col.vue(c) : col.val(c);
      return el('td', { classe: col.classe }, v === '' || v === null || v === undefined ? '–' : v);
    }), el('td', {}, bouton)));
  }
  $('position-comptes').textContent = liste.length
    ? `${nombre(debut + 1)} à ${nombre(debut + morceau.length)} sur ${nombre(liste.length)}${liste.length !== comptesCharges.length ? ` (filtrés parmi ${nombre(comptesCharges.length)})` : ''}`
    : `0 sur ${nombre(comptesCharges.length)}`;
  $('precedent-comptes').disabled = etatComptes.page === 0;
  $('suivant-comptes').disabled = etatComptes.page >= pages - 1;
}

// CSV pour Excel : toutes les lignes filtrées et triées (pas seulement la page), point-virgule, UTF-8 avec BOM. Pour le
// mot de passe, seulement oui ou non.
function csvDesComptes() {
  const champ = (v) => {
    if (typeof v === 'number') return String(v);
    const t = String(v ?? '');
    return /[";\r\n]/.test(t) || /^[=+\-@]/.test(t) ? `"${(/^[=+\-@]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"` : t;
  };
  const lignes = [COLONNES.map((col) => champ(col.titre)).join(';')];
  for (const c of comptesFiltres()) lignes.push(COLONNES.map((col) => champ(col.csv ? col.csv(c) : col.val(c))).join(';'));
  return `\uFEFF${lignes.join('\r\n')}\r\n`;
}

function telechargerComptes() {
  const nom = `wasse-comptes-${new Date().toISOString().slice(0, 10)}.csv`;
  const lien = el('a', { href: URL.createObjectURL(new Blob([csvDesComptes()], { type: 'text/csv;charset=utf-8' })), download: nom });
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(lien.href), 60 * 1000);
  annoncer(`${nom} téléchargé (${nombre(comptesFiltres().length)} comptes).`);
}

async function chargerUtilisateurs() {
  comptesCharges = (await appel('/admin/comptes')).comptes;
  montrerChiffresComptes();
  montrerComptes();
}

// --- Voix ---------------------------------------------------------------------------------------------------

let lecteur = null;

async function ecouter(id, bouton) {
  try {
    bouton.disabled = true;
    bouton.textContent = 'Chargement…';
    const r = await appel(`/admin/voix/${encodeURIComponent(id)}/audio`, { brut: true });
    const url = URL.createObjectURL(await r.blob());
    if (lecteur) lecteur.pause();
    lecteur = new Audio(url);
    lecteur.addEventListener('ended', () => { bouton.textContent = '▶ Réécouter'; URL.revokeObjectURL(url); });
    await lecteur.play();
    bouton.textContent = '♪ Lecture…';
  } catch (e) {
    annoncer(`Écoute impossible : ${e.message}`, 'ko');
    bouton.textContent = '▶ Écouter';
  } finally {
    bouton.disabled = false;
  }
}

async function decider(id, decision) {
  let motif = '';
  if (decision === 'refuser') {
    motif = prompt('Pourquoi refuser cette voix ? (facultatif, visible au journal)', '') ;
    if (motif === null) return;
  } else if (!confirm('Valider cette voix ? Elle pourra devenir la voix de cette phrase.')) {
    return;
  }
  try {
    const r = await appel(`/admin/voix/${encodeURIComponent(id)}/decision`, { methode: 'POST', corps: { decision, motif } });
    annoncer(`Voix ${decision === 'valider' ? 'validée' : 'refusée'} (statut : ${NOMS_STATUTS[r.statut] || r.statut}).`);
    await chargerVoix();
  } catch (e) {
    annoncer(`Décision impossible : ${e.message}`, 'ko');
  }
}

async function chargerVoix() {
  const statut = $('filtre-voix').value;
  const d = await appel(`/admin/voix?limite=200${statut ? `&statut=${encodeURIComponent(statut)}` : ''}`);
  const zone = $('liste-voix');
  zone.replaceChildren();
  if (!d.voix.length) zone.append(el('p', { classe: 'carte discret' }, 'Aucune voix dans cette liste.'));
  for (const v of d.voix) {
    const bouton = el('button', { type: 'button', classe: 'secondaire' }, '▶ Écouter');
    bouton.addEventListener('click', () => void ecouter(v.id, bouton));
    const decidable = !['validee', 'variante', 'refusee', 'retiree', 'remplacee'].includes(v.statut);
    zone.append(el('article', { classe: 'carte voix' },
      el('div', { classe: 'voix-tete' },
        el('span', { classe: 'pastille' }, NOMS_STATUTS[v.statut] || v.statut),
        el('span', { classe: 'discret' }, `${v.phrase_id || ''} · ${v.auteur || 'sans compte'} · ${quand(v.recue_le)}${v.duree_s ? ` · ${v.duree_s.toLocaleString('fr-FR')} s` : ''}`)),
      el('p', { classe: 'phrase-fr' }, v.texte_fr || '–'),
      el('p', { classe: 'phrase-fon' }, v.texte_fon ? `Fon entendu : ${v.texte_fon}` : 'Fon : pas encore écrit'),
      el('div', { classe: 'boutons' }, bouton,
        decidable ? el('button', { type: 'button', onclick: () => void decider(v.id, 'valider') }, '✓ Valider') : null,
        decidable ? el('button', { type: 'button', classe: 'danger', onclick: () => void decider(v.id, 'refuser') }, '✕ Refuser') : null,
        v.officielle ? el('span', { classe: 'pastille ok' }, 'Voix de la phrase') : null)));
  }
}

// --- Ambassadeurs -------------------------------------------------------------------------------------------

async function agirPersonne(pseudo, action, libelle) {
  if (!confirm(`${libelle} pour ${pseudo} ?`)) return;
  try {
    await appel(`/admin/personnes/${encodeURIComponent(pseudo)}/${action}`, { methode: 'POST' });
    annoncer(`${libelle} : fait pour ${pseudo}.`);
    await chargerAmbassadeurs();
  } catch (e) {
    annoncer(`Impossible : ${e.message}`, 'ko');
  }
}

async function chargerAmbassadeurs() {
  const d = await appel('/admin/personnes');
  const corps = $('personnes');
  corps.replaceChildren();
  if (!d.personnes.length) corps.append(vide(8, 'Personne n’a encore de rôle.'));
  for (const p of d.personnes) {
    const actions = p.role === 'admin' ? el('span', { classe: 'discret' }, 'Se gère sur le PC') : el('div', { classe: 'boutons' },
      p.en_pause
        ? el('button', { type: 'button', classe: 'petit', onclick: () => void agirPersonne(p.pseudo, 'reprise', 'Reprise') }, 'Reprendre')
        : el('button', { type: 'button', classe: 'petit secondaire', onclick: () => void agirPersonne(p.pseudo, 'pause', 'Mise en pause') }, 'Pause'),
      el('button', { type: 'button', classe: 'petit secondaire', onclick: () => void agirPersonne(p.pseudo, p.niveau === 2 ? 'niveau-1' : 'niveau-2', p.niveau === 2 ? 'Passage au niveau 1' : 'Passage au niveau 2') }, p.niveau === 2 ? 'Niveau 1' : 'Niveau 2'),
      el('button', { type: 'button', classe: 'petit danger', onclick: () => void agirPersonne(p.pseudo, 'retirer', 'Retrait du rôle') }, 'Retirer'));
    corps.append(cellules(p.pseudo, p.commune || '–', `${NOMS_ROLES[p.role] || p.role}${p.niveau ? ` (niv. ${p.niveau})` : ''}`,
      p.en_pause ? 'En pause' : 'Actif', nombre(p.avis_donnes),
      p.taux_accord === null || p.taux_accord === undefined ? '–' : `${Math.round(p.taux_accord * 100)} %`,
      quand(p.derniere_activite), actions));
  }
}

async function nommerAmbassadeur(e) {
  e.preventDefault();
  const pseudo = $('pseudo-ambassadeur').value.trim();
  const niveau = Number($('niveau-ambassadeur').value);
  try {
    const r = await appel('/admin/ambassadeurs/inviter', { methode: 'POST', corps: { pseudo, niveau } });
    const zone = $('code-ambassadeur');
    zone.hidden = false;
    zone.replaceChildren(el('span', {}, `Code pour ${pseudo} : `), el('strong', {}, r.code),
      el('span', { classe: 'discret' }, ` (valable jusqu’au ${quand(r.expire_le)}). Envoyez-le-lui : il le tape dans l’app, Profil, appui long sur la version, « Activer mes droits ».`));
    annoncer(`Code créé pour ${pseudo}.`);
    await chargerAmbassadeurs();
  } catch (err) {
    annoncer(`Impossible de nommer ${pseudo} : ${err.message}`, 'ko');
  }
}

// --- Cadeaux ------------------------------------------------------------------------------------------------

async function agirCadeau(id, action) {
  const questions = { refuser: 'Motif du refus (visible par la personne) :', envoyer: 'Référence de la recharge envoyée (facultatif) :' };
  let texte = '';
  if (questions[action]) {
    texte = prompt(questions[action], '');
    if (texte === null) return;
  } else if (!confirm(`${action === 'valider' ? 'Valider' : 'Annuler'} cette demande ?`)) {
    return;
  }
  try {
    await appel(`/admin/cadeaux/${encodeURIComponent(id)}/${action}`, { methode: 'POST', corps: { texte } });
    annoncer('Demande mise à jour.');
    await chargerCadeaux();
  } catch (e) {
    annoncer(`Impossible : ${e.message}`, 'ko');
  }
}

async function chargerCadeaux() {
  const d = await appel('/admin/cadeaux');
  $('cadeaux-ouverts').checked = !!d.reglages.ouverts;
  $('budget').value = d.reglages.budget_mensuel ?? 0;
  $('depense').textContent = `Dépensé ce mois : ${nombre(d.reglages.depense_du_mois)} F sur ${nombre(d.reglages.budget_mensuel)} F.`;
  const zone = $('liste-cadeaux');
  zone.replaceChildren();
  if (!d.demandes.length) zone.append(el('p', { classe: 'carte discret' }, 'Aucune demande de cadeau.'));
  const ETATS = { en_attente: 'En attente', validee: 'Validée', envoyee: 'Envoyée', refusee: 'Refusée', annulee: 'Annulée' };
  for (const c of d.demandes) {
    const boutons = [];
    if (c.etat === 'en_attente') {
      boutons.push(el('button', { type: 'button', onclick: () => void agirCadeau(c.id, 'valider') }, 'Valider'),
        el('button', { type: 'button', classe: 'danger', onclick: () => void agirCadeau(c.id, 'refuser') }, 'Refuser'));
    }
    if (c.etat === 'validee') boutons.push(el('button', { type: 'button', onclick: () => void agirCadeau(c.id, 'envoyer') }, 'Marquer envoyé'));
    if (['validee', 'en_attente'].includes(c.etat)) boutons.push(el('button', { type: 'button', classe: 'secondaire', onclick: () => void agirCadeau(c.id, 'annuler') }, 'Annuler'));
    zone.append(el('article', { classe: 'carte voix' },
      el('div', { classe: 'voix-tete' }, el('span', { classe: 'pastille' }, ETATS[c.etat] || c.etat),
        el('span', { classe: 'discret' }, `${c.pseudo || '–'} · ${c.commune || ''} · demandé le ${quand(c.cree_le)}`)),
      el('p', {}, `${c.sorte === 'forfait' ? 'Forfait' : 'Crédit'} de ${nombre(c.montant)} F · ${c.reseau || ''} ${c.numero || ''}`),
      c.signaux && c.signaux.length ? el('p', { classe: 'erreur' }, `À vérifier : ${c.signaux.join(', ')}`) : null,
      c.motif ? el('p', { classe: 'discret' }, `Motif : ${c.motif}`) : null,
      el('div', { classe: 'boutons' }, boutons)));
  }
}

async function enregistrerReglages(e) {
  e.preventDefault();
  try {
    await appel('/admin/cadeaux/reglages', { methode: 'PATCH', corps: { ouverts: $('cadeaux-ouverts').checked, budget_mensuel: Number($('budget').value || 0) } });
    annoncer('Réglages des cadeaux enregistrés.');
    await chargerCadeaux();
  } catch (err) {
    annoncer(`Impossible : ${err.message}`, 'ko');
  }
}

// --- Journal ------------------------------------------------------------------------------------------------

async function annulerLigne(id) {
  if (!confirm('Annuler cette décision ? Les choses reviendront comme avant.')) return;
  try {
    await appel(`/admin/journal/${id}/annuler`, { methode: 'POST' });
    annoncer('Décision annulée.');
    await chargerJournal();
  } catch (e) {
    annoncer(`Impossible : ${e.message}`, 'ko');
  }
}

async function chargerJournal() {
  const d = await appel('/admin/journal?limite=200');
  const corps = $('journal');
  corps.replaceChildren();
  if (!d.lignes.length) corps.append(vide(5, 'Le journal est vide.'));
  for (const l of d.lignes) {
    const detail = l.details?.phrase_id ? `Phrase ${l.details.phrase_id}` : (l.details?.pseudo || '');
    corps.append(cellules(quand(l.quand), l.acteur || '–', `${NOMS_ACTIONS[l.action] || l.action}${l.annulee ? ' (annulée)' : ''}`,
      detail, l.annulable && !l.annulee ? el('button', { type: 'button', classe: 'petit secondaire', onclick: () => void annulerLigne(l.id) }, 'Annuler') : ''));
  }
}

// --- Messages (notifications) -------------------------------------------------------------------------------

const MOMENTS = { parti_sans_rien: 'Parti sans rien faire (3 h après)', absent_2: 'Absent depuis 2 jours',
  absent_5: 'Absent depuis 5 jours', absent_10: 'Absent depuis 10 jours', serie: 'Série en danger (20 h)',
  niveau: 'Près du niveau suivant', defi: 'Rappel du défi du jour' };

function filtreMessage() {
  const absents = $('msg-absents').value;
  return { groupe: $('msg-groupe').value, commune: $('msg-commune').value.trim() || null,
    absents_depuis_jours: absents ? Number(absents) : null, plateforme: $('msg-plateforme').value || null };
}

async function mettreAJourVises() {
  try {
    const r = await appel('/admin/notifications/apercu', { methode: 'POST', corps: { filtre: filtreMessage() } });
    $('msg-vises').textContent = nombre(r.visees);
    $('msg-vises').dataset.n = r.visees;
  } catch (err) {
    $('msg-vises').textContent = '?';
  }
}
function mettreAJourVisesBientot() {
  clearTimeout(mettreAJourVisesBientot.minuteur);
  mettreAJourVisesBientot.minuteur = setTimeout(() => void mettreAJourVises(), 300);
}

function mettreAJourApercu() {
  const titre = $('msg-titre').value;
  const texte = $('msg-texte').value;
  $('apercu-titre').textContent = titre || 'Titre';
  $('apercu-texte').textContent = texte || 'Texte du message';
  $('msg-compte-titre').textContent = `${titre.length}/60`;
  $('msg-compte-texte').textContent = `${texte.length}/180`;
}

function heureBenin() {
  const h = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' });
  $('heure-benin').textContent = `Il est ${h} au Bénin.`;
}

async function envoyerMessage(e) {
  e.preventDefault();
  const titre = $('msg-titre').value.trim();
  const texte = $('msg-texte').value.trim();
  if (`${titre}${texte}`.includes('—')) {
    annoncer('Pas de tiret « — » dans les messages.', 'ko');
    return;
  }
  await mettreAJourVises();
  const n = Number($('msg-vises').dataset.n || 0);
  if (n === 0) {
    annoncer('Personne ne recevrait ce message avec ces choix.', 'ko');
    return;
  }
  if (!confirm(`Envoyer « ${titre} » à ${nombre(n)} téléphone${n > 1 ? 's' : ''} ?`)) return;
  const bouton = document.querySelector('#formulaire-message button[type=submit]');
  bouton.disabled = true; // un seul envoi à la fois (le même message redemandé dans la minute ne repart pas)
  try {
    await appel('/admin/notifications/envoyer', { methode: 'POST',
      corps: { filtre: filtreMessage(), titre, texte, ecran: $('msg-ecran').value } });
    annoncer(`Message parti vers ${nombre(n)} téléphone${n > 1 ? 's' : ''}.`);
    $('msg-titre').value = '';
    $('msg-texte').value = '';
    mettreAJourApercu();
    setTimeout(() => void chargerMessages(), 3000);
  } catch (err) {
    annoncer(`Envoi impossible : ${err.message}`, 'ko');
  } finally {
    bouton.disabled = false;
  }
}

async function basculerPhrase(p) {
  try {
    await appel(`/admin/notifications/phrases/${encodeURIComponent(p.id)}`, { methode: 'PATCH',
      corps: { active: !p.active } });
    await chargerMessages();
  } catch (err) {
    annoncer(`Impossible : ${err.message}`, 'ko');
  }
}

async function modifierPhrase(p) {
  const titre = prompt('Titre :', p.titre);
  if (titre === null) return;
  const texte = prompt('Texte :', p.texte);
  if (texte === null) return;
  try {
    await appel(`/admin/notifications/phrases/${encodeURIComponent(p.id)}`, { methode: 'PATCH',
      corps: { titre: titre.trim(), texte: texte.trim() } });
    annoncer('Phrase modifiée.');
    await chargerMessages();
  } catch (err) {
    annoncer(`Impossible : ${err.message}`, 'ko');
  }
}

async function ajouterPhrase(e) {
  e.preventDefault();
  try {
    await appel('/admin/notifications/phrases', { methode: 'POST', corps: { categorie: $('phrase-categorie').value,
      titre: $('phrase-titre').value.trim(), texte: $('phrase-texte').value.trim() } });
    $('phrase-titre').value = '';
    $('phrase-texte').value = '';
    annoncer('Phrase ajoutée. Les téléphones la recevront à leur prochaine ouverture.');
    await chargerMessages();
  } catch (err) {
    annoncer(`Impossible d’ajouter : ${err.message}`, 'ko');
  }
}

/** Ce que montre la colonne « Envoyées » : le nombre une fois terminée, « interrompue » si le serveur a redémarré
 * pendant l'envoi (le serveur la marque ainsi au démarrage), sinon « en cours… ». */
function etatCampagne(c) {
  if (c.etat === 'terminee') return `${nombre(c.envoyees)}${c.erreurs ? ` (${c.erreurs} en échec)` : ''}`;
  if (c.etat === 'interrompue') return 'interrompue';
  return 'en cours…';
}

async function chargerMessages() {
  heureBenin();
  mettreAJourApercu();
  if (!$('phrase-categorie').options.length) {
    for (const [cle, nom] of Object.entries(MOMENTS)) $('phrase-categorie').append(el('option', { value: cle }, nom));
  }
  const [campagnes, phrases] = await Promise.all([appel('/admin/notifications/campagnes'),
    appel('/admin/notifications/phrases'), mettreAJourVises()]);
  const lignes = campagnes.campagnes.map((c) => cellules(quand(c.cree_le),
    el('span', {}, el('strong', {}, c.titre), el('br'), el('span', { classe: 'discret' }, c.texte)),
    nombre(c.visees), etatCampagne(c),
    nombre(c.ouvertes), c.envoyees ? `${Math.round((100 * c.ouvertes) / c.envoyees)} %` : '–'));
  $('campagnes').replaceChildren(...(lignes.length ? lignes : [vide(6, 'Aucun message envoyé pour l’instant.')]));
  const tri = [...phrases.phrases].sort((a, b) => Object.keys(MOMENTS).indexOf(a.categorie)
    - Object.keys(MOMENTS).indexOf(b.categorie));
  $('phrases-messages').replaceChildren(...tri.map((p) => {
    const ligne = cellules(MOMENTS[p.categorie] || p.categorie, p.titre, p.texte, nombre(p.ouvertures),
      el('div', { classe: 'boutons' },
        el('button', { type: 'button', classe: 'petit secondaire', onclick: () => void modifierPhrase(p) }, 'Modifier'),
        el('button', { type: 'button', classe: p.active ? 'petit danger' : 'petit',
          onclick: () => void basculerPhrase(p) }, p.active ? 'Désactiver' : 'Réactiver')));
    if (!p.active) ligne.classList.add('inactive');
    return ligne;
  }));
}

// --- Mises à jour de l'app (GET et PUT /admin/versions-app) --------------------------------------------------

const NOMS_PLATEFORMES = { android: 'Android', ios: 'iPhone', web: 'Web', inconnue: 'Inconnu' };
let versionsLues = null;

function montrerVersionsEnUsage(liste, versions) {
  liste.replaceChildren();
  if (!versions) {
    liste.append(li('Mettez le serveur à jour pour voir ce chiffre', ''));
    return;
  }
  const lignes = Object.entries(versions).flatMap(([p, vs]) => vs.map((v) => li(
    `${NOMS_PLATEFORMES[p] || p} : ${v.version === null ? 'version inconnue (avant la v3)' : `construction ${v.version}`}`,
    nombre(v.telephones))));
  liste.append(...(lignes.length ? lignes : [li('Pas encore de données', '')]));
}

async function chargerMisesAJour() {
  let versions;
  try {
    versions = await appel('/admin/versions-app');
  } catch (err) {
    if (err.statut === 404) {
      annoncer('Mettez le serveur à jour pour régler les versions d’ici.', 'ko');
      return;
    }
    throw err;
  }
  versionsLues = versions;
  for (const p of ['android', 'ios']) {
    $(`v-${p}-derniere`).value = versions[p].derniere;
    $(`v-${p}-minimum`).value = versions[p].minimum;
  }
  const d = await appel('/tableau-de-bord/donnees');
  montrerVersionsEnUsage($('versions-usage-maj'), d.versions_en_usage);
}

async function enregistrerVersions(e) {
  e.preventDefault();
  const corps = {};
  for (const p of ['android', 'ios']) {
    corps[p] = { derniere: Number($(`v-${p}-derniere`).value), minimum: Number($(`v-${p}-minimum`).value) };
  }
  const montes = ['android', 'ios'].filter((p) => versionsLues && corps[p].minimum > versionsLues[p].minimum);
  if (montes.length && !confirm(`La version minimale monte pour ${montes.map((p) => NOMS_PLATEFORMES[p]).join(' et ')}. `
    + 'Les téléphones plus anciens seront bloqués jusqu’à la mise à jour. Cette version est-elle bien publiée sur le store ?')) return;
  const bouton = document.querySelector('#formulaire-versions button[type=submit]');
  bouton.disabled = true;
  try {
    versionsLues = await appel('/admin/versions-app', { methode: 'PUT', corps });
    annoncer('Versions enregistrées. Les téléphones le verront à leur prochaine ouverture.');
    await chargerMisesAJour();
  } catch (err) {
    if (err instanceof ErreurCle) throw err;
    annoncer(`Impossible d’enregistrer : ${err.message}`, 'ko');
  } finally {
    bouton.disabled = false;
  }
}

// --- Données (exports pour réentraîner le traducteur) ---------------------------------------------------------

// Un serveur d'avant les exports (pas encore mis à jour) répond 404 : un message clair plutôt que « Not Found ».
const SERVEUR_A_METTRE_A_JOUR = 'Mettez le serveur à jour pour télécharger les données.';

async function chargerDonnees() {
  let r;
  try {
    r = await appel('/admin/export/resume');
  } catch (err) {
    if (err.statut !== 404) throw err;
    $('donnees-notes').textContent = '–';
    $('donnees-justes').textContent = SERVEUR_A_METTRE_A_JOUR;
    $('donnees-voix').textContent = '–';
    annoncer(SERVEUR_A_METTRE_A_JOUR, 'ko');
    return;
  }
  $('donnees-notes').textContent = `${nombre(r.notes)} lignes`;
  $('donnees-justes').textContent = `dont ${nombre(r.notes_justes)} « Juste »`;
  $('donnees-voix').textContent = `${nombre(r.voix)} lignes`;
}

async function telecharger(chemin, nom, bouton) {
  bouton.disabled = true;
  try {
    const reponse = await appel(chemin, { brut: true });
    const lien = el('a', { href: URL.createObjectURL(await reponse.blob()), download: nom });
    document.body.append(lien);
    lien.click();
    lien.remove();
    setTimeout(() => URL.revokeObjectURL(lien.href), 60 * 1000);
    annoncer(`${nom} téléchargé.`);
  } catch (err) {
    if (err instanceof ErreurCle) {
      oublierCle();
      demanderCle('Cette clé n’est pas la bonne.');
      return;
    }
    annoncer(err.statut === 404 ? SERVEUR_A_METTRE_A_JOUR : `Téléchargement impossible : ${err.message}`, 'ko');
  } finally {
    bouton.disabled = false;
  }
}

// --- Navigation et chargement -------------------------------------------------------------------------------

const PAGES = { vue: chargerVue, parcours: chargerParcours, utilisateurs: chargerUtilisateurs, voix: chargerVoix, ambassadeurs: chargerAmbassadeurs,
  messages: chargerMessages, 'mises-a-jour': chargerMisesAJour, cadeaux: chargerCadeaux, donnees: chargerDonnees, journal: chargerJournal };

function pageCourante() {
  const p = location.hash.replace('#', '');
  return PAGES[p] ? p : 'vue';
}

function demanderCle(message) {
  $('appli').hidden = true;
  $('ecran-cle').hidden = false;
  $('erreur-cle').hidden = !message;
  $('erreur-cle').textContent = message || '';
  $('cle').focus();
}

async function chargerVue() {
  void disponibilite();
  try {
    const d = await appel('/tableau-de-bord/donnees');
    montrerServeur(d);
    montrerChiffres(d);
  } catch (erreur) {
    if (erreur instanceof ErreurCle) throw erreur;
    $('etat-serveur').innerHTML = '<span class="pastille ko">Injoignable</span>';
    $('detail-serveur').textContent = 'Le serveur ne répond pas. Les chiffres reviendront quand il répondra.';
    throw erreur;
  }
}

async function charger() {
  if (!lireCle()) {
    demanderCle();
    return;
  }
  $('ecran-cle').hidden = true;
  $('appli').hidden = false;
  const page = pageCourante();
  for (const s of document.querySelectorAll('.page')) s.hidden = s.dataset.page !== page;
  for (const a of document.querySelectorAll('.menu a')) a.classList.toggle('actif', a.dataset.page === page);
  $('maj').textContent = 'Chargement…';
  try {
    await PAGES[page]();
    $('maj').textContent = `Mis à jour à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  } catch (erreur) {
    if (erreur instanceof ErreurCle) {
      oublierCle();
      demanderCle('Cette clé n’est pas la bonne.');
      return;
    }
    $('maj').textContent = `Échec du chargement (${erreur.message})`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  $('formulaire-cle').addEventListener('submit', (e) => {
    e.preventDefault();
    garderCle($('cle').value.trim());
    $('cle').value = '';
    void charger();
  });
  $('actualiser').addEventListener('click', () => void charger());
  $('oublier').addEventListener('click', () => {
    oublierCle();
    demanderCle();
  });
  $('filtre-comptes').addEventListener('input', () => { etatComptes.page = 0; montrerComptes(); });
  $('filtre-connexion').addEventListener('change', () => { etatComptes.page = 0; montrerComptes(); });
  $('par-page-comptes').addEventListener('change', () => { etatComptes.page = 0; montrerComptes(); });
  $('precedent-comptes').addEventListener('click', () => { etatComptes.page -= 1; montrerComptes(); });
  $('suivant-comptes').addEventListener('click', () => { etatComptes.page += 1; montrerComptes(); });
  $('telecharger-comptes').addEventListener('click', telechargerComptes);
  $('filtre-voix').addEventListener('change', () => void charger());
  $('formulaire-ambassadeur').addEventListener('submit', (e) => void nommerAmbassadeur(e));
  $('formulaire-reglages').addEventListener('submit', (e) => void enregistrerReglages(e));
  $('formulaire-message').addEventListener('submit', (e) => void envoyerMessage(e));
  $('formulaire-phrase').addEventListener('submit', (e) => void ajouterPhrase(e));
  $('formulaire-versions').addEventListener('submit', (e) => void enregistrerVersions(e));
  $('telecharger-notes').addEventListener('click', (e) => void telecharger('/admin/export/notes.csv',
    `wasse-notes-${new Date().toISOString().slice(0, 10)}.csv`, e.currentTarget));
  $('telecharger-voix').addEventListener('click', (e) => void telecharger('/admin/export/voix.csv',
    `wasse-voix-${new Date().toISOString().slice(0, 10)}.csv`, e.currentTarget));
  for (const id of ['msg-groupe', 'msg-commune', 'msg-absents', 'msg-plateforme']) {
    $(id).addEventListener('input', mettreAJourVisesBientot);
  }
  for (const id of ['msg-titre', 'msg-texte']) $(id).addEventListener('input', mettreAJourApercu);
  window.addEventListener('hashchange', () => void charger());
  void charger();
  setInterval(() => { if (lireCle() && !document.hidden && pageCourante() === 'vue') void charger(); }, 5 * 60 * 1000);
});
