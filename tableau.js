// Le tableau de bord de Wassè : les chiffres viennent du serveur (/tableau-de-bord/donnees, avec la clé du tableau),
// la disponibilité du fichier disponibilite.csv que le robot GitHub remplit toutes les 15 minutes.
// Cinq entrées : Aujourd'hui (le résumé du jour), Croissance, Utilisateurs, Santé, Gérer (les outils d'administration).
'use strict';

const SERVEUR = 'https://82-70-229-144.sslip.io';
const LIEN_INSTALLATION = 'https://bill11715.github.io/wasse/app/';
const CLE_STOCKEE = 'wasse-cle-tableau';
const JOURS_GRAPHES = 30;
const FRAICHEUR_MS = 2 * 60 * 1000;  // les chiffres partagés entre les pages sont relus après 2 minutes
const couleurs = { lagune: '#0F6E6E', lagunePale: '#7FB7B7', ocre: '#E39B36', vert: '#2F7A47', rouge: '#A63A2B',
  gris: '#5B6770', grille: '#EFE9DD' };
const graphes = {};

const $ = (id) => document.getElementById(id);
const nombre = (n) => (n ?? 0).toLocaleString('fr-FR');
const pluriel = (n, un, plusieurs) => `${nombre(n)} ${n > 1 ? plusieurs : un}`;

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

/** Les n derniers jours, AAAA-MM-JJ, du plus ancien à aujourd'hui (UTC, comme le serveur). */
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
  for (const l of lignes || []) parJour.set(l[champJour], (parJour.get(l[champJour]) || 0) + valeur(l));
  return jours.map((j) => parJour.get(j) || 0);
}

// --- Petits morceaux de page ----------------------------------------------------------------------------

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
const SVG = 'http://www.w3.org/2000/svg';
/** Une ligne de tableau ; une valeur déjà <td> est gardée telle quelle (cellule d'actions, par exemple). */
const cellules = (...valeurs) => el('tr', {}, ...valeurs.map((v) => (v instanceof HTMLTableCellElement ? v : el('td', {}, v))));
const vide = (colonnes, texte) => el('tr', {}, el('td', { colspan: colonnes, classe: 'discret' }, texte));
/** Une cellule de nombre : alignée à droite sur ordinateur, quatre par ligne dans les cartes du téléphone. */
const nb = (v) => el('td', { classe: 'nombre' }, v);
const actions = (...boutons) => el('td', { classe: 'plein', 'data-label': '' }, el('div', { classe: 'boutons' }, ...boutons));

function li(texte, valeur, classe = '') {
  return el('li', {}, el('span', {}, texte), el('strong', { classe }, valeur));
}

/** Une tuile de chiffre simple (pages Croissance, Utilisateurs, Santé). */
function tuileSimple(nom, valeur, sous, classe = '') {
  return el('div', { classe: `tuile ${classe}` }, el('span', { classe: 'nom' }, nom), el('span', { classe: 'valeur' }, valeur),
    sous ? el('span', { classe: 'sous' }, sous) : null);
}

/** La mini-courbe d'une tuile : les valeurs de gauche (ancien) à droite (aujourd'hui). */
function etincelle(valeurs) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'etincelle');
  svg.setAttribute('viewBox', '0 0 100 30');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const max = Math.max(1, ...valeurs);
  const pas = valeurs.length > 1 ? 100 / (valeurs.length - 1) : 100;
  const points = valeurs.map((v, i) => `${(i * pas).toFixed(1)},${(28 - (v / max) * 26).toFixed(1)}`);
  const aire = document.createElementNS(SVG, 'polygon');
  aire.setAttribute('points', `0,30 ${points.join(' ')} 100,30`);
  const ligne = document.createElementNS(SVG, 'polyline');
  ligne.setAttribute('points', points.join(' '));
  svg.append(aire, ligne);
  return svg;
}

/** La tendance : les 7 derniers jours comparés aux 7 d'avant. */
function tendance(sept, avant) {
  if (!sept && !avant) return { texte: '= 7 j : 0', classe: '' };
  if (!avant) return { texte: '▲ nouveau', classe: 'monte' };
  const pc = Math.round(((sept - avant) / avant) * 100);
  if (pc === 0) return { texte: '= stable', classe: '' };
  return { texte: `${pc > 0 ? '▲' : '▼'} ${Math.abs(pc)} %`, classe: pc > 0 ? 'monte' : 'baisse' };
}

/** Une grande tuile du jour : aujourd'hui en grand, hier, les 7 jours et la flèche, la courbe de 14 jours. */
function tuileJour(nom, valeurs14, { vedette = false, moyenne = false, lien = null } = {}) {
  const auj = valeurs14[13];
  const hier = valeurs14[12];
  const sept = valeurs14.slice(7).reduce((s, v) => s + v, 0);
  const avant = valeurs14.slice(0, 7).reduce((s, v) => s + v, 0);
  const t = tendance(sept, avant);
  const septTexte = moyenne ? `${(sept / 7).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} par jour` : nombre(sept);
  return el(lien ? 'a' : 'div', { classe: `tuile${vedette ? ' vedette' : ''}`, href: lien },
    el('span', { classe: 'nom' }, nom),
    el('span', { classe: 'valeur' }, nombre(auj)),
    el('span', { classe: 'sous' }, `hier ${nombre(hier)} · 7 j : ${septTexte}`),
    el('span', { classe: `tendance ${t.classe}`, title: '7 derniers jours comparés aux 7 jours d’avant' }, t.texte),
    etincelle(valeurs14));
}

function ligneJauge(texte, valeur, part) {
  const ligne = li(texte, valeur);
  ligne.append(el('div', { classe: 'jauge' }, el('span', { style: `width:${Math.max(0, Math.min(1, part)) * 100}%` })));
  return ligne;
}

function listeJauges(liste, lignes, texte, valeur, detail) {
  liste.replaceChildren();
  if (!lignes || !lignes.length) {
    liste.append(li('Pas encore de données', ''));
    return;
  }
  const max = Math.max(...lignes.map(valeur));
  for (const l of lignes) liste.append(ligneJauge(texte(l), `${nombre(valeur(l))}${detail ? ` · ${detail(l)}` : ''}`, max ? valeur(l) / max : 0));
}

// Sur téléphone, chaque tableau devient une pile de cartes : chaque cellule reçoit le titre de sa colonne.
function etiqueter(table) {
  const titres = [...table.querySelectorAll('thead th')].map((th) => th.dataset.label ?? th.textContent.trim());
  for (const corps of table.tBodies) {
    for (const tr of corps.rows) {
      [...tr.cells].forEach((td, i) => { if (!td.hasAttribute('data-label')) td.dataset.label = titres[i] ?? ''; });
    }
  }
}
function etiqueterTout() {
  for (const t of document.querySelectorAll('table.table-cartes')) etiqueter(t);
}

// --- Graphes ---------------------------------------------------------------------------------------------

function dessiner(id, type, jours, jeux, options = {}) {
  if (!window.Chart) return;
  if (graphes[id]) graphes[id].destroy();
  const axeY = (extra = {}) => ({ stacked: options.empile, beginAtZero: true, border: { display: false },
    grid: { color: couleurs.grille }, ticks: { precision: options.decimales ? undefined : 0, maxTicksLimit: 5,
      color: couleurs.gris }, ...extra });
  const echelles = { x: { stacked: options.empile, grid: { display: false }, border: { display: false },
    ticks: { maxTicksLimit: 7, maxRotation: 0, color: couleurs.gris } }, y: axeY() };
  if (options.deuxAxes) echelles.y1 = axeY({ position: 'right', grid: { display: false } });
  graphes[id] = new window.Chart($(id), {
    type,
    data: { labels: jours.map(etiquette), datasets: jeux },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false } },
      scales: echelles,
    },
  });
}
const barres = (label, data, couleur, extra = {}) => ({ type: 'bar', label, data, backgroundColor: couleur,
  borderRadius: 4, maxBarThickness: 18, ...extra });
const courbe = (label, data, couleur, extra = {}) => ({ type: 'line', label, data, borderColor: couleur,
  backgroundColor: couleur, borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 4, tension: 0.3, spanGaps: true, ...extra });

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

// Les chiffres de /tableau-de-bord/donnees servent à Aujourd'hui, Croissance, Santé, Gérer et Mises à jour : lus une
// fois, gardés 2 minutes (« Actualiser » les relit tout de suite).
let memoire = null;
async function lesDonnees(forcer = false) {
  if (!forcer && memoire && Date.now() - memoire.quand < FRAICHEUR_MS) return memoire.d;
  const d = await appel('/tableau-de-bord/donnees');
  memoire = { d, quand: Date.now() };
  return d;
}
const oublierDonnees = () => { memoire = null; };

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
const ilYAMoinsDe = (iso, heures) => {
  const t = new Date(iso).getTime();
  return !Number.isNaN(t) && Date.now() - t <= heures * 3600e3;
};
/** « il y a 3 h », « il y a 5 j » ; au-delà d'un mois, la date. */
function ilYAQuand(iso) {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso || '–';
  const minutes = Math.max(0, Math.round((Date.now() - t) / 60e3));
  if (minutes < 2) return 'à l’instant';
  if (minutes < 60) return `il y a ${minutes} min`;
  if (minutes < 24 * 60) return `il y a ${Math.round(minutes / 60)} h`;
  if (minutes < 30 * 24 * 60) return `il y a ${Math.round(minutes / 1440)} j`;
  return jour(iso);
}
const pourcent = (n, total) => (total ? `${Math.round((n / total) * 100)} %` : '–');
const secondes = (ms) => (ms === null || ms === undefined ? '–'
  : `${(ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`);

// --- Disponibilité (robot GitHub) -----------------------------------------------------------------------

let dispoMemoire = null;
async function lireDisponibilite(forcer = false) {
  if (!forcer && dispoMemoire && Date.now() - dispoMemoire.quand < FRAICHEUR_MS) return dispoMemoire.lignes;
  let lignes = [];
  try {
    const texte = await (await fetch('../disponibilite.csv', { cache: 'no-store' })).text();
    lignes = texte.trim().split('\n').slice(1).map((l) => {
      const [q, ok, ms] = l.split(',');
      return { quand: new Date(q + (q.endsWith('Z') || q.includes('+') ? '' : 'Z')), ok: ok === '1', ms: +ms };
    }).filter((l) => !Number.isNaN(l.quand.getTime()));
  } catch { /* pas encore de fichier */ }
  dispoMemoire = { lignes, quand: Date.now() };
  return lignes;
}

/** La part des vérifications réussies sur les dernières heures ; null sans mesure. */
function partDispo(lignes, heures) {
  const vues = lignes.filter((l) => Date.now() - l.quand.getTime() <= heures * 3600e3);
  return vues.length ? vues.filter((l) => l.ok).length / vues.length : null;
}
const pcDispo = (p) => (p === null ? '–' : `${(p * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`);

function dessinerBande(lignes) {
  const bande = $('bande-dispo');
  bande.replaceChildren();
  const maintenant = Date.now();
  for (let h = 7 * 24 - 6; h >= 0; h -= 6) { // 28 tranches de 6 heures
    const tranche = lignes.filter((l) => {
      const age = (maintenant - l.quand.getTime()) / 3600e3;
      return age <= h + 6 && age > h;
    });
    const s = el('span');
    if (tranche.length) {
      const p = tranche.filter((l) => l.ok).length / tranche.length;
      s.className = p === 1 ? 'ok' : p >= 0.75 ? 'moyen' : 'ko';
      s.title = `il y a ${h} à ${h + 6} h : ${Math.round(p * 100)} %`;
    }
    bande.append(s);
  }
  $('dispo-detail').textContent = `24 h : ${pcDispo(partDispo(lignes, 24))} · 7 j : ${pcDispo(partDispo(lignes, 24 * 7))}`;
}

// --- Noms lisibles -------------------------------------------------------------------------------------------

const NOMS_PLATEFORMES = { android: 'Android', ios: 'iPhone', web: 'Web', inconnue: 'Inconnu' };
const NOMS_MODELES = { reco_fon: 'Écoute du fon', reco_fr: 'Écoute du français', traducteur: 'Traduction',
  voix_fon: 'Voix fon', voix_fr: 'Voix française' };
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
const NOMS_ROLES = { admin: 'Administrateur', ambassadeur: 'Ambassadeur' };
const NOMS_STATUTS = { entrainement: 'Entraînement', en_ecoute: 'En écoute', essai: 'À l’essai', desaccord: 'Désaccord',
  a_trancher: 'À trancher', validee: 'Validée', variante: 'Variante', refusee: 'Refusée', retiree: 'Retirée',
  remplacee: 'Remplacée' };
const NOMS_ACTIONS = { voix_validee: 'Voix validée', voix_refusee: 'Voix refusée', voix_confirmee: 'Voix confirmée', compte_supprime: 'Compte supprimé',
  texte_corrige: 'Texte fon corrigé', role_donne: 'Rôle donné', role_retire: 'Rôle retiré', pause: 'Mise en pause',
  reprise: 'Reprise', niveau: 'Niveau changé', niveau_change: 'Niveau changé', activation: 'Droits activés',
  telephone_retire: 'Téléphone retiré', invitation_annulee: 'Invitation annulée', code_cree: 'Code créé', decision_annulee: 'Décision annulée',
  decision_auto: 'Décision automatique', cadeau_valide: 'Cadeau validé', cadeau_refuse: 'Cadeau refusé',
  cadeau_envoye: 'Cadeau envoyé', cadeau_annule: 'Cadeau annulé', alerte_voix_admin_contestee: 'Voix de l’admin contestée' };

// --- Les séries du jour (partagées par Aujourd'hui et le compteur de Gérer) -------------------------------------

function seriesDuJour(d, jours) {
  const tours = (d.activite || []).filter((a) => a.compteur === 'tour');
  return {
    traductions: serie(tours, jours, 'jour', (a) => a.reussies),
    echecs: serie(tours, jours, 'jour', (a) => a.echecs),
    nouveaux: serie(d.parcours?.retour?.cohortes, jours, 'jour', (c) => c.nouveaux),
    comptes: serie(d.comptes?.par_jour, jours, 'jour', (c) => c.nombre),
    actifs: serie(d.telephones_actifs, jours, 'jour', (t) => t.telephones),
  };
}

const voixEnAttente = (d) => (d.voix ? (d.voix.a_ecouter || 0) + (d.voix.a_trancher || 0) : 0);
const cadeauxEnAttente = (d) => d.voix?.cadeaux_en_attente || 0;
const interpretesEnAttente = (d) => (d.relation?.a_valider || 0) + (d.relation?.sans_interprete || 0)
  + (d.relation?.suspendus_auto || 0) + (d.interpretes?.demandes || 0) + (d.interpretes?.candidatures || 0);

function majCompteurGerer(d) {
  const n = voixEnAttente(d) + cadeauxEnAttente(d) + interpretesEnAttente(d);
  $('nb-gerer').hidden = !n;
  $('nb-gerer').textContent = n > 99 ? '99+' : String(n);
}

/** Les choses à traiter, des plus urgentes aux autres. */
function choses(d, dispo) {
  const liste = [];
  const sante = d.serveur?.sante;
  if (sante && sante.etat !== 'pret') {
    liste.push({ urgent: true, nb: '!', texte: 'Le serveur ne va pas bien',
      detail: sante.problemes?.length ? sante.problemes.join(', ') : 'voir Santé', lien: '#sante' });
  }
  const enPanne = Object.entries(sante?.modeles || {}).filter(([, e]) => e === 'en_panne').map(([n]) => NOMS_MODELES[n] || n);
  if (enPanne.length) liste.push({ urgent: true, nb: enPanne.length, texte: enPanne.length > 1 ? 'Modèles en panne' : 'Modèle en panne', detail: enPanne.join(', '), lien: '#sante' });
  const p24 = partDispo(dispo, 24);
  if (p24 !== null && p24 < 1) liste.push({ urgent: p24 < 0.9, nb: '!', texte: 'Coupure du serveur ces dernières 24 h', detail: `disponible ${pcDispo(p24)} du temps`, lien: '#sante' });
  if (sante?.disque_libre_mo !== undefined && sante.disque_libre_mo < 5 * 1024) {
    liste.push({ urgent: true, nb: '!', texte: 'Disque du serveur presque plein', detail: `${nombre(Math.round(sante.disque_libre_mo / 1024))} Go libres`, lien: '#sante' });
  }
  const voix = voixEnAttente(d);
  if (voix) liste.push({ nb: voix, texte: voix > 1 ? 'Voix à écouter' : 'Voix à écouter', detail: d.voix.a_trancher ? `dont ${nombre(d.voix.a_trancher)} à trancher` : 'valider ou refuser', lien: '#voix' });
  const cadeaux = cadeauxEnAttente(d);
  if (cadeaux) liste.push({ nb: cadeaux, texte: cadeaux > 1 ? 'Demandes de cadeau en attente' : 'Demande de cadeau en attente', detail: 'valider, puis envoyer la recharge', lien: '#cadeaux' });
  const aValider = d.relation?.a_valider || 0;
  if (aValider) liste.push({ nb: aValider, texte: aValider > 1 ? 'Interprètes à valider' : 'Interprète à valider', detail: 'vérifier le profil, puis Valider', lien: '#interpretes' });
  const sansInterprete = d.relation?.sans_interprete || 0;
  if (sansInterprete) liste.push({ nb: sansInterprete, texte: sansInterprete > 1 ? 'Demandes sans interprète' : 'Demande sans interprète', detail: 'attribuer à la main, ou prévenir le client', lien: '#interpretes' });
  const suspendus = d.relation?.suspendus_auto || 0;
  if (suspendus) liste.push({ nb: suspendus, texte: suspendus > 1 ? 'Interprètes suspendus automatiquement' : 'Interprète suspendu automatiquement', detail: 'note moyenne sous 2,5', lien: '#interpretes' });
  const anciennes = (d.interpretes?.demandes || 0) + (d.interpretes?.candidatures || 0);
  if (anciennes) liste.push({ nb: anciennes, texte: anciennes > 1 ? 'Anciennes fiches d’interprète' : 'Ancienne fiche d’interprète', detail: 'envoyées avant la mise en relation automatique', lien: '#interpretes' });
  const plantages = (d.plantages || []).filter((p) => ilYAMoinsDe(p.quand, 24)).length;
  if (plantages) liste.push({ urgent: true, nb: plantages, texte: plantages > 1 ? 'Plantages de l’app en 24 h' : 'Plantage de l’app en 24 h', detail: 'écran et message dans Santé', lien: '#sante' });
  const problemes = (d.problemes || []).filter((p) => ilYAMoinsDe(p.dernier, 24));
  if (problemes.length) {
    liste.push({ nb: problemes.length, texte: problemes.length > 1 ? 'Sortes de problème vues en 24 h' : 'Sorte de problème vue en 24 h',
      detail: [...new Set(problemes.map((p) => PROBLEMES[p.type] || p.type))].slice(0, 3).join(', '), lien: '#sante' });
  }
  return liste;
}

// --- Aujourd'hui ---------------------------------------------------------------------------------------------

function phraseDuJour(s, aFaire) {
  const t = s.traductions;
  const parties = [
    el('strong', {}, pluriel(t[13], 'traduction', 'traductions')),
    `, `,
    el('strong', {}, pluriel(s.nouveaux[13], 'nouveau téléphone', 'nouveaux téléphones')),
    ' et ',
    el('strong', {}, pluriel(s.comptes[13], 'compte créé', 'comptes créés')),
    ' aujourd’hui. ',
  ];
  const sept = t.slice(7).reduce((a, b) => a + b, 0);
  const avant = t.slice(0, 7).reduce((a, b) => a + b, 0);
  if (avant && sept !== avant) {
    const pc = Math.round(((sept - avant) / avant) * 100);
    parties.push(`Sur 7 jours, les traductions ${pc > 0 ? 'montent' : 'baissent'} de ${Math.abs(pc)} %. `);
  }
  parties.push(aFaire ? `${pluriel(aFaire, 'chose', 'choses')} à regarder ci-dessous.` : 'Rien d’urgent.');
  return parties;
}

async function chargerAujourdhui(forcer) {
  const maintenant = new Date();
  let d;
  let dispo;
  try {
    [d, dispo] = await Promise.all([lesDonnees(forcer), lireDisponibilite(forcer)]);
  } catch (erreur) {
    if (erreur instanceof ErreurCle) throw erreur;
    $('resume-jour').textContent = 'Le serveur ne répond pas : les chiffres reviendront quand il répondra.';
    $('a-faire').replaceChildren(el('li', { classe: 'urgent' }, el('a', { href: '#sante' }, el('span', { classe: 'nb' }, '!'),
      el('span', { classe: 'texte' }, 'Serveur injoignable', el('small', {}, 'vérifier la machine sur Oracle Cloud')))));
    $('etat-court').replaceChildren(el('strong', {}, 'Serveur'), el('span', { classe: 'pastille ko' }, 'Injoignable'));
    throw erreur;
  }
  const heureBj = maintenant.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' });
  $('date-du-jour').textContent = `${maintenant.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} · ${heureBj} au Bénin`;
  $('titre-jour').textContent = maintenant.getHours() >= 18 ? 'Bonsoir' : 'Bonjour';

  const jours = derniersJours(14);
  const s = seriesDuJour(d, jours);
  $('tuiles-jour').replaceChildren(
    tuileJour('Traductions', s.traductions, { vedette: true, lien: '#sante' }),
    tuileJour('Nouveaux téléphones', s.nouveaux, { lien: '#croissance' }),
    tuileJour('Nouveaux comptes', s.comptes, { lien: '#utilisateurs' }),
    tuileJour('Téléphones actifs', s.actifs, { moyenne: true, lien: '#croissance' }),
  );

  const liste = choses(d, dispo);
  $('resume-jour').replaceChildren(...phraseDuJour(s, liste.length));
  $('a-faire').replaceChildren(...(liste.length ? liste.map((c) => el('li', { classe: c.urgent ? 'urgent' : '' },
    el('a', { href: c.lien }, el('span', { classe: 'nb' }, typeof c.nb === 'number' ? nombre(c.nb) : c.nb),
      el('span', { classe: 'texte' }, c.texte, el('small', {}, c.detail)), el('span', { classe: 'fleche', 'aria-hidden': 'true' }, '›'))))
    : [el('li', { classe: 'rien' }, '✓ Rien à traiter. Bonne journée !')]));
  majCompteurGerer(d);

  const jours30 = derniersJours(JOURS_GRAPHES);
  const s30 = seriesDuJour(d, jours30);
  dessiner('g-tendance', 'bar', jours30, [
    courbe('Nouveaux téléphones', s30.nouveaux, couleurs.ocre, { yAxisID: 'y1', order: 0 }),
    barres('Traductions', s30.traductions, couleurs.lagune, { order: 1 }),
  ], { deuxAxes: true });

  const sante = d.serveur?.sante;
  const pret = sante?.etat === 'pret';
  const mediane = d.parcours?.temps?.total?.duree_ms?.mediane;
  $('etat-court').replaceChildren(
    el('strong', {}, 'Serveur'),
    el('span', { classe: `pastille ${pret ? 'ok' : 'ko'}` }, pret ? 'En marche' : 'En panne'),
    el('span', { classe: 'discret' }, `Disponible ${pcDispo(partDispo(dispo, 24 * 7))} sur 7 jours`),
    mediane ? el('span', { classe: 'discret' }, `Une traduction : ${secondes(mediane)}`) : null,
    el('span', { classe: 'fleche', 'aria-hidden': 'true' }, '›'));
}

// --- Croissance ----------------------------------------------------------------------------------------------

function montrerEntonnoir(e) {
  const marches = [['Ouvrent l’app pour la première fois', e.ouvrent, null],
    ['Terminent l’accueil', e.accueil, e.ouvrent], ['Réussissent une traduction', e.traduction, e.accueil]];
  $('entonnoir').replaceChildren(...marches.map(([texte, n, avant]) => el('div', { classe: 'marche' },
    el('span', {}, texte), el('strong', {}, nombre(n)),
    el('span', { classe: 'discret' }, avant === null ? 'téléphones' : `${pourcent(n, avant)} de la marche du dessus`),
    el('div', { classe: 'jauge' }, el('span', { style: `width:${e.ouvrent ? (n / e.ouvrent) * 100 : 0}%` })))));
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
    (c) => `${nombre(c.android)} Android · ${nombre(c.ios)} iPhone · ${nombre(c.autre)} ordi`);
}

function creerLien(e) {
  e.preventDefault();
  const canal = $('canal').value.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  if (!canal) {
    annoncer('Donnez un nom au canal, par exemple tiktok.', 'ko');
    return;
  }
  const url = `${LIEN_INSTALLATION}?src=${canal}`;
  const bouton = el('button', { type: 'button', classe: 'petit', onclick: async () => {
    try {
      await navigator.clipboard.writeText(url);
      annoncer('Lien copié.');
    } catch {
      annoncer('Copie impossible : sélectionnez le lien à la main.', 'ko');
    }
  } }, 'Copier');
  $('lien-cree').replaceChildren(el('code', {}, url), bouton);
  $('lien-cree').hidden = false;
}

// Le défi des communes (Vodun Days) : état, classement complet et le texte du soir à copier sur la chaîne WhatsApp.
const MOIS_DEFI = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
function dateDefi(iso) {
  const [, m, j] = iso.split('-').map(Number);
  return `${j === 1 ? '1er' : j} ${MOIS_DEFI[m - 1]}`;
}
function montrerDefiCommunes(dc) {
  const zone = $('defi-communes');
  if (dc === undefined || dc === null) {
    zone.replaceChildren(el('p', { classe: 'aide' }, 'Mettez le serveur à jour pour voir le défi des communes.'));
    return;
  }
  if (!dc.defi) {
    zone.replaceChildren(el('p', { classe: 'aide' }, dc.prochain
      ? `Prochain défi : ${dc.prochain.titre}, du ${dateDefi(dc.prochain.debut)} au ${dateDefi(dc.prochain.fin)}. Il se montre dans l’app une semaine avant.`
      : 'Aucun défi prévu.'));
    return;
  }
  const d = dc.defi;
  const etat = d.etat === 'a_venir' ? `Commence dans ${pluriel(d.jours, 'jour', 'jours')}`
    : d.etat === 'en_cours' ? `En cours : encore ${pluriel(d.jours, 'jour', 'jours')}` : 'Terminé : classement final';
  const liste = el('ul', { classe: 'liste barres' });
  listeJauges(liste, dc.communes || [], (l) => `${l.rang}. ${l.commune}`, (l) => l.points,
    (l) => pluriel(l.contributeurs, 'contributeur', 'contributeurs'));
  const texte = dc.texte_whatsapp || '';
  const copier = el('button', { type: 'button', classe: 'secondaire petit', onclick: async () => {
    try {
      await navigator.clipboard.writeText(texte);
      annoncer('Texte copié : collez-le sur la chaîne WhatsApp.');
    } catch {
      annoncer('Copie impossible : sélectionnez le texte à la main.', 'ko');
    }
  } }, 'Copier pour WhatsApp');
  zone.replaceChildren(
    el('p', {}, el('strong', {}, d.titre), ` · du ${dateDefi(d.debut)} au ${dateDefi(d.fin)} · ${etat}`),
    d.etat === 'a_venir' ? null : liste,
    texte ? el('pre', { classe: 'texte-whatsapp' }, texte) : null,
    texte ? copier : null);
}

async function chargerCroissance(forcer) {
  const d = await lesDonnees(forcer);
  majCompteurGerer(d);
  const p = d.parcours;
  if (!p) {
    annoncer('Mettez le serveur à jour pour voir la croissance.', 'ko');
    return;
  }
  const premier = derniersJours(30)[0];
  const comptes30 = (d.comptes?.par_jour || []).filter((c) => c.jour >= premier).reduce((s, c) => s + c.nombre, 0);
  $('tuiles-croissance').replaceChildren(
    tuileSimple('Nouveaux téléphones', nombre(p.entonnoir.ouvrent), '30 jours'),
    tuileSimple('Nouveaux comptes', nombre(comptes30), `${nombre(d.comptes?.total)} en tout`),
    tuileSimple('Reviennent le lendemain', pourcent(p.retour.j1.revenus, p.retour.j1.mesurables), `${nombre(p.retour.j1.revenus)} sur ${nombre(p.retour.j1.mesurables)}`),
    tuileSimple('Reviennent le 7e jour', pourcent(p.retour.j7.revenus, p.retour.j7.mesurables), `${nombre(p.retour.j7.revenus)} sur ${nombre(p.retour.j7.mesurables)}`),
  );
  montrerDefiCommunes(d.defi_communes);
  montrerEntonnoir(p.entonnoir);
  montrerLiens(d.activite);
  montrerDecouverte(d.decouverte);
  listeJauges($('modes'), p.modes, (m) => NOMS_MODES[m.origine] || m.origine, (m) => m.tours,
    (m) => pluriel(m.telephones, 'personne', 'personnes'));
  listeJauges($('langues-tours'), p.langues, (l) => NOMS_LANGUES[l.langue] || l.langue, (l) => l.tours,
    (l) => pluriel(l.telephones, 'personne', 'personnes'));

  const entrees = Object.entries(d.plateformes || {});
  $('plateformes').replaceChildren(...(entrees.length ? entrees.map(([pl, n]) => li(NOMS_PLATEFORMES[pl] || pl, nombre(n)))
    : [li('Pas encore de données', '')]));
  const c = d.connexions;
  $('connexions').replaceChildren(...(c ? [li('Google', nombre(c.google)), li('Apple', nombre(c.apple)),
    li('E-mail', nombre(c.email)), li('Pseudo seul', nombre(c.pseudo_seul))] : [li('Mettez le serveur à jour', '')]));
  $('note-fin').textContent = d.note_fin?.moyenne === null || d.note_fin?.moyenne === undefined ? '–'
    : `${d.note_fin.moyenne.toLocaleString('fr-FR')} / 5`;
  $('note-fin-detail').textContent = `${pluriel(d.note_fin?.nombre || 0, 'note', 'notes')} en 90 jours`;

  const corps = $('retour');
  const revenus = (n, total) => (n === null ? '–' : `${nombre(n)} (${pourcent(n, total)})`);
  corps.replaceChildren(...(p.retour.cohortes.length
    ? [...p.retour.cohortes].reverse().map((co) => cellules(etiquette(co.jour), nb(nombre(co.nouveaux)), nb(revenus(co.j1, co.nouveaux)), nb(revenus(co.j7, co.nouveaux))))
    : [vide(4, 'Aucun nouveau téléphone ces 30 jours.')]));
  listeJauges($('ecrans-vus'), p.ecrans.vus, (e) => NOMS_ECRANS[e.ecran] || e.ecran, (e) => e.vues,
    (e) => pluriel(e.telephones, 'personne', 'personnes'));
  const sessions = p.ecrans.derniers.reduce((s, e) => s + e.sessions, 0);
  listeJauges($('ecrans-derniers'), p.ecrans.derniers, (e) => NOMS_ECRANS[e.ecran] || e.ecran, (e) => e.sessions,
    (e) => `${pourcent(e.sessions, sessions)} des sessions`);
}

const NOMS_BANDEAUX = { devenir_interprete: 'Deviens interprète', demande_interprete: 'Besoin d’un interprète',
  mes_traductions: 'Mes traductions', papier: 'Lire un papier', vocal_whatsapp: 'Vocal WhatsApp', partage: 'Partage à un proche' };
const NOMS_BOUTONS = { demande_interprete: 'Demander un interprète', devenir_interprete: 'Devenir interprète',
  partager: 'Partager Wassè', communaute: 'Communauté WhatsApp', lien: 'Ouvrir un lien' };

/** Les bandeaux « à découvrir » (vus, utilisés, fermés, partagés) et les actualités, sur 30 jours. */
function montrerDecouverte(dec) {
  if (!dec) {
    $('bandeaux').replaceChildren(li('Mettez le serveur à jour pour voir ce chiffre', ''));
    $('actualites-suivi').textContent = '';
    return;
  }
  listeJauges($('bandeaux'), dec.bandeaux, (b) => NOMS_BANDEAUX[b.bandeau] || b.bandeau, (b) => b.vu,
    (b) => `vus, ${nombre(b.utilise)} utilisés (${pourcent(b.utilise, b.vu)}), ${nombre(b.ferme)} fermés, ${nombre(b.partage)} partagés`);
  const a = dec.actualites || { vues: 0, telephones: 0, boutons: {} };
  const boutons = Object.entries(a.boutons || {}).map(([k, n]) => `${NOMS_BOUTONS[k] || k} ${nombre(n)}`).join(', ');
  $('actualites-suivi').textContent = `Actualités : ${pluriel(a.vues, 'vue', 'vues')} par ${pluriel(a.telephones, 'personne', 'personnes')}`
    + `${boutons ? ` · boutons touchés : ${boutons}` : ''}.`;
}

// --- Santé ---------------------------------------------------------------------------------------------------

async function chargerSante(forcer) {
  const [d, dispo] = await Promise.all([lesDonnees(forcer), lireDisponibilite(forcer)]);
  majCompteurGerer(d);
  const sante = d.serveur?.sante;
  const pret = sante?.etat === 'pret';
  const jours = derniersJours(JOURS_GRAPHES);
  const s = seriesDuJour(d, jours);
  const reussis = s.traductions.reduce((a, b) => a + b, 0);
  const echecs = s.echecs.reduce((a, b) => a + b, 0);
  const tot = d.parcours?.temps?.total;
  $('tuiles-sante').replaceChildren(
    tuileSimple('Serveur', pret ? 'En marche' : 'En panne', relance(d.serveur?.en_marche_depuis_s), pret ? 'ok' : 'ko'),
    tuileSimple('Disponibilité', pcDispo(partDispo(dispo, 24 * 30)), '30 jours'),
    tuileSimple('Une traduction', secondes(tot?.duree_ms?.mediane), 'médiane, réseau compris'),
    tuileSimple('Tours en échec', reussis + echecs ? pourcent(echecs, reussis + echecs) : '–', `${nombre(echecs)} en 30 jours`),
  );
  dessinerBande(dispo);

  const modeles = $('modeles');
  modeles.replaceChildren();
  for (const [nom, etat] of Object.entries(sante?.modeles || {})) {
    modeles.append(li(NOMS_MODELES[nom] || nom, etat === 'pret' ? 'prêt' : etat === 'en_panne' ? 'en panne' : 'pas vérifié',
      etat === 'pret' ? 'ok' : etat === 'en_panne' ? 'ko' : ''));
  }
  if (sante?.disque_libre_mo !== undefined) modeles.append(li('Disque libre', `${nombre(Math.round(sante.disque_libre_mo / 1024))} Go`));

  montrerTemps(d.parcours?.temps, jours);
  const p = d.parcours;
  const corps = $('erreurs-tour');
  if (p) {
    const tours = p.modes.reduce((n, m) => n + m.tours, 0);
    const essais = tours + p.erreurs_tour.reduce((n, e) => n + e.fois, 0);
    corps.replaceChildren(...(p.erreurs_tour.length
      ? p.erreurs_tour.map((e) => cellules(NOMS_ERREURS_TOUR[e.type] || e.type, nb(nombre(e.fois)), nb(nombre(e.telephones)), nb(pourcent(e.fois, essais))))
      : [vide(4, 'Aucune erreur de tour.')]));
  }
  dessiner('g-notes', 'bar', jours, [
    barres('Juste', serie(d.notes, jours, 'jour', (n) => n.justes), couleurs.vert),
    barres('Faux', serie(d.notes, jours, 'jour', (n) => n.faux), couleurs.rouge),
  ], { empile: true });

  $('problemes').replaceChildren(...((d.problemes || []).length ? d.problemes.map((pb) => cellules(
    PROBLEMES[pb.type] || pb.type || '–', CODES[pb.erreur] || pb.erreur || '–', NOMS_PLATEFORMES[pb.plateforme] || pb.plateforme || '–',
    nb(nombre(pb.fois)), nb(nombre(pb.telephones)), quand(pb.dernier))) : [vide(6, 'Aucun problème reçu.')]));
  $('plantages').replaceChildren(...((d.plantages || []).length ? d.plantages.map((pl) => el('tr', {},
    el('td', {}, quand(pl.quand)), el('td', {}, pl.ecran || '–'), el('td', { classe: 'trace plein' }, pl.message || '–'),
    el('td', {}, NOMS_PLATEFORMES[pl.plateforme] || pl.plateforme || '–'))) : [vide(4, 'Aucun plantage reçu.')]));
}

function relance(depuis) {
  if (depuis === undefined || depuis === null) return '';
  const j = Math.floor(depuis / 86400);
  const h = Math.floor((depuis % 86400) / 3600);
  return `relancé il y a ${j ? `${j} j ` : ''}${h} h`;
}

function montrerTemps(t, jours) {
  const vides = !t || (!t.total.duree_ms.nombre && !t.total.temps_serveur_s.nombre);
  $('temps-vide').hidden = !vides;
  $('g-temps-tour').parentElement.hidden = vides;
  if (vides) return;
  const parJour = new Map(t.par_jour.map((p) => [p.jour, p]));
  const valeur = (champ, cle, facteur) => jours.map((j) => {
    const v = parJour.get(j)?.[champ]?.[cle];
    return v === null || v === undefined ? null : +(v * facteur).toFixed(2);
  });
  dessiner('g-temps-tour', 'line', jours, [
    courbe('Tout le tour, médiane', valeur('duree_ms', 'mediane', 1 / 1000), couleurs.lagune),
    courbe('Tout le tour, 9 sur 10', valeur('duree_ms', 'p90', 1 / 1000), couleurs.lagune, { borderDash: [6, 4], borderWidth: 1.5 }),
    courbe('Serveur, médiane', valeur('temps_serveur_s', 'mediane', 1), couleurs.ocre),
    courbe('Serveur, 9 sur 10', valeur('temps_serveur_s', 'p90', 1), couleurs.ocre, { borderDash: [6, 4], borderWidth: 1.5 }),
  ], { decimales: true });
}

// --- Gérer ---------------------------------------------------------------------------------------------------

async function chargerGerer(forcer) {
  const d = await lesDonnees(forcer);
  majCompteurGerer(d);
  const outils = [
    ['voix', 'Voix à écouter', 'Valider ou refuser les voix prêtées', voixEnAttente(d), true],
    ['cadeaux', 'Cadeaux', 'Demandes et budget du mois', cadeauxEnAttente(d), true],
    ['interpretes', 'Interprètes', 'Demandes, validation des interprètes', interpretesEnAttente(d), true],
    ['ambassadeurs', 'Équipe', 'Administrateurs et ambassadeurs : nommer, mettre en pause, retirer', d.voix?.ambassadeurs_actifs, false],
    ['messages', 'Messages', 'Envoyer une notification', null, false],
    ['actualites', 'Actualités', 'La cloche de l’Accueil', null, false],
    ['mises-a-jour', 'Mises à jour', 'Version conseillée ou imposée', null, false],
    ['donnees', 'Données', 'Exports pour réentraîner le traducteur', null, false],
    ['journal', 'Journal', 'Toutes les décisions, annulables', null, false],
  ];
  $('outils').replaceChildren(...outils.map(([page, titre, sous, n, attente]) => el('a', { classe: 'outil', href: `#${page}` },
    el('strong', {}, titre), el('small', {}, sous),
    n === null || n === undefined ? null : el('span', { classe: `compte${attente && n ? ' attente' : ''}`,
      title: attente ? 'en attente' : 'actifs' }, nombre(n)))));
}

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
const nomComplet = (c) => [c.prenom, c.nom].filter(Boolean).join(' ');
// Dates, nombres et oui/non : du plus grand au plus petit d'abord ; textes : de A à Z.
const TRIS_DECROISSANTS = ['cree_le', 'derniere_activite', 'points', 'niveau_joueur', 'premier_cadeau_pourcent', 'voix', 'notes', 'telephones', 'a_mot_de_passe', 'email_verifie'];

// Toutes les colonnes (tri et CSV) : leur titre, la valeur qui sert au tri (et au CSV, sauf csv donné). Aucune ne porte
// quoi que ce soit du mot de passe : seulement s'il y en a un (oui ou non).
const COLONNES = [
  { cle: 'pseudo', titre: 'Pseudo', val: (c) => c.pseudo },
  { cle: 'prenom', titre: 'Prénom', val: (c) => c.prenom || '' },
  { cle: 'nom', titre: 'Nom', val: (c) => c.nom || '' },
  { cle: 'email', titre: 'E-mail', val: (c) => c.email || '' },
  { cle: 'connexions', titre: 'Connexion', val: nomsConnexions },
  { cle: 'a_mot_de_passe', titre: 'Mot de passe', val: (c) => (c.a_mot_de_passe ? 1 : 0), csv: (c) => ouiNon(!!c.a_mot_de_passe) },
  { cle: 'email_verifie', titre: 'E-mail vérifié', val: (c) => (c.email_verifie === true ? 2 : c.email_verifie === false ? 1 : 0),
    csv: (c) => ouiNon(c.email_verifie) },
  { cle: 'commune', titre: 'Commune', val: (c) => c.commune || '' },
  { cle: 'cree_le', titre: 'Inscrit le', val: (c) => c.cree_le || '' },
  { cle: 'derniere_activite', titre: 'Dernière activité', val: (c) => c.derniere_activite || '' },
  { cle: 'role', titre: 'Rôle', val: nomDuRole },
  { cle: 'points', titre: 'Points', val: (c) => c.points ?? -1, csv: (c) => c.points ?? '' },
  { cle: 'niveau_joueur', titre: 'Niveau', val: (c) => c.niveau_joueur ?? -1,
    csv: (c) => (c.niveau_joueur ? `${c.niveau_joueur} ${c.nom_niveau || ''}`.trim() : '') },
  { cle: 'premier_cadeau_pourcent', titre: '1er cadeau', val: (c) => c.premier_cadeau_pourcent ?? -1,
    csv: (c) => (c.premier_cadeau_pourcent ?? '') },
  { cle: 'voix', titre: 'Voix', val: (c) => c.voix || 0 },
  { cle: 'notes', titre: 'Notes', val: (c) => c.notes || 0 },
  { cle: 'telephones', titre: 'Tél.', val: (c) => c.telephones || 0 },
];

// Ce que montre le tableau (et la carte sur téléphone) : prénom et nom sous le pseudo, « vérifié » à côté de l'e-mail.
const MDP_CACHE = '•••••••';
const VUE_COMPTES = [
  { cle: 'pseudo', titre: 'Personne', vue: (c) => el('span', { classe: 'qui' }, el('strong', {}, c.pseudo), nomComplet(c) ? el('small', {}, nomComplet(c)) : null) },
  { cle: 'email', titre: 'E-mail', classe: 'email plein', vue: (c) => (c.email ? el('span', {}, c.email,
    c.email_verifie === true ? el('span', { classe: 'verifie', title: 'Adresse vérifiée' }, '✓ vérifié')
      : c.email_verifie === false ? el('span', { classe: 'non-verifie' }, 'non vérifié') : null) : '–') },
  { cle: 'connexions', titre: 'Connexion', vue: (c) => el('span', { classe: 'badges' }, connexionsDe(c).map((f) => el('span', { classe: `badge ${f}` }, CONNEXIONS[f] || f))) },
  { cle: 'a_mot_de_passe', titre: 'Mot de passe', vue: (c) => (c.a_mot_de_passe ? el('span', { classe: 'mdp', title: 'Un mot de passe existe (jamais affiché)' }, MDP_CACHE) : '–') },
  { cle: 'commune', titre: 'Commune', vue: (c) => c.commune || '–' },
  { cle: 'cree_le', titre: 'Inscrit le', classe: 'date', vue: (c) => jour(c.cree_le) },
  { cle: 'derniere_activite', titre: 'Dernière activité', classe: 'date',
    vue: (c) => (c.derniere_activite ? el('span', { title: quand(c.derniere_activite) }, ilYAQuand(c.derniere_activite)) : '–') },
  { cle: 'role', titre: 'Rôle', vue: (c) => nomDuRole(c) || '–' },
  { cle: 'points', titre: 'Points', classe: 'nombre', vue: (c) => nombre(c.points) },
  { cle: 'niveau_joueur', titre: 'Niveau', vue: (c) => (c.niveau_joueur
    ? el('span', { classe: 'qui' }, el('strong', {}, `Niv. ${c.niveau_joueur}`), el('small', {}, c.nom_niveau || '')) : '–') },
  // Le premier cadeau s'ouvre au niveau 10 (12 000 points) : la jauge et ce qu'il manque.
  { cle: 'premier_cadeau_pourcent', titre: '1er cadeau', vue: (c) => (c.premier_cadeau_pourcent === null || c.premier_cadeau_pourcent === undefined ? '–'
    : el('span', { classe: 'jauge-cadeau', title: c.avant_premier_cadeau ? `Encore ${nombre(c.avant_premier_cadeau)} points` : 'Niveau 10 atteint' },
      el('span', { classe: 'barre-cadeau', 'aria-hidden': 'true' }, el('span', { style: `width:${c.premier_cadeau_pourcent}%` })),
      el('small', {}, c.avant_premier_cadeau ? `${c.premier_cadeau_pourcent} % · encore ${nombre(c.avant_premier_cadeau)} pts` : 'Ouvert'))) },
  { cle: 'voix', titre: 'Voix', classe: 'nombre', vue: (c) => nombre(c.voix) },
  { cle: 'notes', titre: 'Notes', classe: 'nombre', vue: (c) => nombre(c.notes) },
  { cle: 'telephones', titre: 'Tél.', classe: 'nombre', vue: (c) => nombre(c.telephones) },
];

function comparer(a, b) {
  const estVide = (v) => v === '' || v === null || v === undefined;
  if (estVide(a) && estVide(b)) return 0;
  if (estVide(a)) return 1;  // les cases vides restent en bas, dans les deux sens
  if (estVide(b)) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'fr', { sensitivity: 'base', numeric: true });
}

function comptesFiltres() {
  const filtre = $('filtre-comptes').value.trim().toLowerCase();
  const connexion = $('filtre-connexion').value;
  const colonne = COLONNES.find((x) => x.cle === etatComptes.tri) || COLONNES[0];
  const estVide = (v) => v === '' || v === null || v === undefined;
  return comptesCharges
    .filter((c) => !filtre || [c.pseudo, c.prenom, c.nom, c.email, c.commune].join(' ').toLowerCase().includes(filtre))
    .filter((c) => !connexion || connexionsDe(c).includes(connexion))
    .map((c, i) => [c, i])
    .sort(([a, i], [b, j]) => {
      const va = colonne.val(a);
      const vb = colonne.val(b);
      if (estVide(va) !== estVide(vb)) return comparer(va, vb);
      return comparer(va, vb) * etatComptes.sens || i - j;
    })
    .map(([c]) => c);
}

function montrerChiffresComptes() {
  const total = comptesCharges.length;
  const depuis = (jours) => Date.now() - jours * 24 * 3600 * 1000;
  const nouveaux = comptesCharges.filter((c) => c.cree_le && new Date(c.cree_le).getTime() >= depuis(7)).length;
  const actifs = comptesCharges.filter((c) => c.derniere_activite && new Date(c.derniere_activite).getTime() >= depuis(7)).length;
  const avecRole = comptesCharges.filter((c) => c.role).length;
  $('chiffres-comptes').replaceChildren(
    tuileSimple('Comptes', nombre(total), `${nombre(comptesCharges.filter((c) => c.a_mot_de_passe).length)} avec mot de passe`),
    tuileSimple('Nouveaux', nombre(nouveaux), '7 derniers jours'),
    tuileSimple('Actifs', nombre(actifs), `7 jours · ${pourcent(actifs, total)}`),
    tuileSimple('Avec un rôle', nombre(avecRole), 'ambassadeurs et admin'),
    tuileSimple('Niveau le plus haut', nombre(Math.max(0, ...comptesCharges.map((c) => c.niveau_joueur || 0))),
      `${nombre(comptesCharges.filter((c) => (c.niveau_joueur || 0) >= 2).length)} au niveau 2 ou plus`),
  );
  // Combien de personnes à chaque niveau (1 à 10) : où les gens s'arrêtent sur le chemin du premier cadeau.
  const parNiveau = Array.from({ length: 10 }, (_, i) => comptesCharges.filter((c) => c.niveau_joueur === i + 1).length);
  const maxNiveau = Math.max(1, ...parNiveau);
  $('repartition-niveaux').replaceChildren(
    el('h2', {}, 'Niveaux'),
    el('p', { classe: 'aide' }, 'Le premier cadeau s’ouvre au niveau 10 (12 000 points).'),
    el('ul', { classe: 'liste barres' }, parNiveau.map((n, i) => (n || i === 0
      ? ligneJauge(`Niveau ${i + 1}`, pluriel(n, 'personne', 'personnes'), n / maxNiveau) : null)).filter(Boolean)));
  // La répartition des connexions en une barre ; un clic sur une façon filtre la liste.
  const parts = ORDRE_CONNEXIONS.map((f) => [f, comptesCharges.filter((c) => connexionsDe(c).includes(f)).length]);
  const somme = parts.reduce((s, [, n]) => s + n, 0);
  const choisi = $('filtre-connexion').value;
  $('repartition-connexions').replaceChildren(
    el('h2', {}, 'Comment on se connecte'),
    el('div', { classe: 'barre-empilee', 'aria-hidden': 'true' }, parts.filter(([, n]) => n).map(([f, n]) => el('span', { classe: `c-${f}`, style: `width:${(n / somme) * 100}%` }))),
    el('div', { classe: 'cles' }, parts.map(([f, n]) => el('button', { type: 'button', classe: choisi === f ? 'choisi' : '',
      'aria-pressed': choisi === f ? 'true' : 'false', onclick: () => {
        $('filtre-connexion').value = choisi === f ? '' : f;
        etatComptes.page = 0;
        montrerChiffresComptes();
        montrerComptes();
      } }, el('i', { classe: `c-${f}` }), `${CONNEXIONS[f]} ${nombre(n)} (${pourcent(n, total)})`))));
}

function montrerEntetesComptes() {
  $('entetes-comptes').replaceChildren(
    ...VUE_COMPTES.map((col) => {
      const actif = etatComptes.tri === col.cle;
      return el('th', {
        classe: `triable${actif ? ' trie' : ''}${col.classe?.includes('nombre') ? ' nombre' : ''}`, 'data-label': col.titre,
        scope: 'col', tabindex: 0, 'aria-sort': actif ? (etatComptes.sens > 0 ? 'ascending' : 'descending') : 'none',
        title: 'Trier', onclick: () => trierComptes(col.cle),
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); trierComptes(col.cle); } },
      }, col.titre, el('span', { classe: 'sens', 'aria-hidden': 'true' }, actif ? (etatComptes.sens > 0 ? '▲' : '▼') : ''));
    }),
    el('th', { 'data-label': '' }, ''));
  const tri = $('tri-comptes');
  if (!tri.options.length) {
    for (const col of COLONNES) tri.append(el('option', { value: col.cle }, `Trier par ${col.titre.toLowerCase()}`));
  }
  tri.value = etatComptes.tri;
  $('sens-comptes').textContent = etatComptes.sens > 0 ? '↑' : '↓';
}

function trierComptes(cle) {
  if (etatComptes.tri === cle) etatComptes.sens = -etatComptes.sens;
  else {
    etatComptes.tri = cle;
    etatComptes.sens = TRIS_DECROISSANTS.includes(cle) ? -1 : 1;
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
  montrerEntetesComptes();
  const corps = $('comptes');
  corps.replaceChildren();
  const filtre = $('filtre-comptes').value.trim() || $('filtre-connexion').value;
  if (!morceau.length) corps.append(vide(VUE_COMPTES.length + 1, filtre ? 'Aucun compte ne correspond.' : 'Aucun compte pour l’instant.'));
  for (const c of morceau) {
    const bouton = c.role ? null : el('button', { type: 'button', classe: 'petit secondaire', 'aria-label': `Donner un rôle à ${c.pseudo}`, onclick: () => {
      location.hash = '#ambassadeurs';
      $('pseudo-ambassadeur').value = c.pseudo;
      $('pseudo-ambassadeur').focus();
    }, title: 'Nommer ambassadeur ou administrateur' }, 'Nommer');
    const supprimer = el('button', { type: 'button', classe: 'petit danger', 'aria-label': `Supprimer le compte ${c.pseudo}`,
      title: 'Supprimer ce compte', onclick: () => demanderSuppression(c) }, 'Supprimer');
    corps.append(el('tr', {}, ...VUE_COMPTES.map((col) => {
      const v = col.vue(c);
      return el('td', { classe: col.classe }, v === '' || v === null || v === undefined ? '–' : v);
    }), actions(...[bouton, supprimer].filter(Boolean))));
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
  return `﻿${lignes.join('\r\n')}\r\n`;
}

function telechargerComptes() {
  const nom = `wasse-comptes-${new Date().toISOString().slice(0, 10)}.csv`;
  const lien = el('a', { href: URL.createObjectURL(new Blob([csvDesComptes()], { type: 'text/csv;charset=utf-8' })), download: nom });
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(lien.href), 60 * 1000);
  annoncer(`${nom} téléchargé (${pluriel(comptesFiltres().length, 'compte', 'comptes')}).`);
}

// Supprimer un compte : une fenêtre qui dit ce qui part, puis le pseudo à retaper (le serveur le revérifie).
const memePseudo = (a, b) => a.trim().toLocaleLowerCase('fr') === b.trim().toLocaleLowerCase('fr');

function demanderSuppression(c) {
  const fenetre = $('fenetre-suppression');
  const champ = $('confirmation-suppression');
  const valider = $('valider-suppression');
  $('pseudo-suppression').textContent = c.pseudo;
  $('qui-suppression').textContent = [c.pseudo, nomComplet(c), c.email].filter(Boolean).join(' · ');
  $('alerte-admin-suppression').hidden = c.role !== 'admin';
  champ.value = '';
  valider.disabled = true;
  valider.textContent = 'Supprimer définitivement';
  champ.oninput = () => { valider.disabled = !memePseudo(champ.value, c.pseudo); };
  $('annuler-suppression').onclick = () => fenetre.close();
  $('formulaire-suppression').onsubmit = async (e) => {
    e.preventDefault();
    if (!memePseudo(champ.value, c.pseudo)) return;
    valider.disabled = true;
    valider.textContent = 'Suppression…';
    try {
      await appel(`/admin/comptes/${encodeURIComponent(c.pseudo)}`, { methode: 'DELETE', corps: { confirmation: champ.value } });
      fenetre.close();
      annoncer(`Le compte ${c.pseudo} est supprimé.`);
      await chargerUtilisateurs();
    } catch (erreur) {
      valider.disabled = false;
      valider.textContent = 'Supprimer définitivement';
      annoncer(erreur instanceof ErreurCle ? 'Clé refusée : rechargez la page et entrez la clé.'
        : (erreur.message || 'La suppression a échoué.'), 'ko');
    }
  };
  fenetre.showModal();
  champ.focus();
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
    motif = prompt('Pourquoi refuser cette voix ? (facultatif, visible au journal)', '');
    if (motif === null) return;
  } else if (!confirm('Valider cette voix ? Elle pourra devenir la voix de cette phrase.')) {
    return;
  }
  try {
    const r = await appel(`/admin/voix/${encodeURIComponent(id)}/decision`, { methode: 'POST', corps: { decision, motif } });
    annoncer(`Voix ${decision === 'valider' ? 'validée' : 'refusée'} (statut : ${NOMS_STATUTS[r.statut] || r.statut}).`);
    oublierDonnees();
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
        el('span', { classe: 'discret' }, `${v.auteur || 'sans compte'} · ${quand(v.recue_le)}${v.duree_s ? ` · ${v.duree_s.toLocaleString('fr-FR')} s` : ''}`)),
      el('p', { classe: 'phrase-fr' }, v.texte_fr || '–'),
      el('p', { classe: 'phrase-fon' }, v.texte_fon ? `Fon entendu : ${v.texte_fon}` : 'Fon : pas encore écrit'),
      el('div', { classe: 'boutons' }, bouton,
        decidable ? el('button', { type: 'button', onclick: () => void decider(v.id, 'valider') }, '✓ Valider') : null,
        decidable ? el('button', { type: 'button', classe: 'danger', onclick: () => void decider(v.id, 'refuser') }, '✕ Refuser') : null,
        v.officielle ? el('span', { classe: 'pastille ok' }, 'Voix de la phrase') : null),
      v.phrase_id ? el('p', { classe: 'discret' }, `Phrase ${v.phrase_id}`) : null));
  }
}

// --- Équipe : administrateurs et ambassadeurs -------------------------------------------------------------------------------------------

/** Le code affiché ne se relit pas : il n'est caché que si c'est celui de cette personne. */
function cacherLeCodeDe(pseudo) {
  const zone = $('code-ambassadeur');
  if (zone.dataset.pseudo === pseudo) zone.hidden = true;
}

/** « nommé par Yao », pour voir ceux qu'un administrateur a nommés, même après son retrait. */
function parQuiNomme(p) {
  if (p.nomme_par === undefined || p.nomme_par === 'pc' || p.nomme_par === 'tableau') return '';
  return p.nomme_par ? `, nommé par ${p.nomme_par}` : ', nommé par une personne qui n’a plus de rôle';
}

async function agirPersonne(pseudo, action, libelle) {
  if (!confirm(`${libelle} pour ${pseudo} ?`)) return;
  try {
    await appel(`/admin/personnes/${encodeURIComponent(pseudo)}/${action}`, { methode: 'POST' });
    annoncer(`${libelle} : fait pour ${pseudo}.`);
    if (action === 'pause' || action === 'retirer') cacherLeCodeDe(pseudo); // le serveur a annulé son code
    oublierDonnees();
    await chargerAmbassadeurs();
  } catch (e) {
    annoncer(`Impossible : ${e.message}`, 'ko');
  }
}

async function chargerAmbassadeurs() {
  const d = await appel('/admin/personnes');
  montrerInvitations(d.invitations || []);
  const corps = $('personnes');
  corps.replaceChildren();
  if (!d.personnes.length) corps.append(vide(8, 'Personne n’a encore de rôle.'));
  for (const p of d.personnes) {
    // Le compte principal (le porteur) ne se gère pas d'ici ; un serveur plus ancien ne dit pas « principal ».
    const estAdmin = p.role === 'admin';
    const boutons = estAdmin && p.principal !== false ? el('td', { classe: 'plein', 'data-label': '' }, el('span', { classe: 'discret' }, 'Compte principal')) : actions(
      p.en_pause
        ? el('button', { type: 'button', classe: 'petit', onclick: () => void agirPersonne(p.pseudo, 'reprise', 'Reprise') }, 'Reprendre')
        : el('button', { type: 'button', classe: 'petit secondaire', onclick: () => void agirPersonne(p.pseudo, 'pause', 'Mise en pause') }, 'Pause'),
      estAdmin ? null : el('button', { type: 'button', classe: 'petit secondaire', onclick: () => void agirPersonne(p.pseudo, p.niveau === 2 ? 'niveau-1' : 'niveau-2', p.niveau === 2 ? 'Passage au niveau 1' : 'Passage au niveau 2') }, p.niveau === 2 ? 'Niveau 1' : 'Niveau 2'),
      el('button', { type: 'button', classe: 'petit danger', onclick: () => void agirPersonne(p.pseudo, 'retirer', 'Retrait du rôle') }, 'Retirer'));
    corps.append(cellules(p.pseudo, p.commune || '–', `${NOMS_ROLES[p.role] || p.role}${p.niveau && !estAdmin ? ` (niv. ${p.niveau})` : ''}${parQuiNomme(p)}`,
      p.en_pause ? 'En pause' : 'Actif', nb(nombre(p.avis_donnes)),
      nb(p.taux_accord === null || p.taux_accord === undefined ? '–' : `${Math.round(p.taux_accord * 100)} %`),
      quand(p.derniere_activite), boutons));
  }
}

async function annulerInvitation(pseudo) {
  if (!confirm(`Annuler le code envoyé à ${pseudo} ?`)) return;
  try {
    await appel(`/admin/invitations/${encodeURIComponent(pseudo)}/annuler`, { methode: 'POST' });
    annoncer(`Le code de ${pseudo} ne vaut plus rien.`);
    cacherLeCodeDe(pseudo);
    await chargerAmbassadeurs();
  } catch (e) {
    annoncer(`Impossible : ${e.message}`, 'ko');
  }
}

// Les codes envoyés et pas encore tapés : on peut changer d'avis avant.
function montrerInvitations(liste) {
  const boite = $('invitations-equipe');
  boite.hidden = !liste.length;
  boite.replaceChildren(...(liste.length ? [el('h2', {}, `Codes en attente (${liste.length})`),
    ...liste.map((i) => el('p', { classe: 'ligne-form' },
      el('span', {}, el('b', {}, i.pseudo), ` : ${NOMS_ROLES[i.role] || i.role}${i.role === 'ambassadeur' ? ` (niv. ${i.niveau})` : ''}, jusqu’au ${quand(i.expire_le)}${i.par ? `, créé par ${i.par}` : ''} `),
      el('button', { type: 'button', classe: 'petit danger', 'aria-label': `Annuler le code de ${i.pseudo}`, onclick: () => void annulerInvitation(i.pseudo) }, 'Annuler le code')))] : []));
}

async function nommerAmbassadeur(e) {
  e.preventDefault();
  const pseudo = $('pseudo-ambassadeur').value.trim();
  const choix = $('niveau-ambassadeur').value;
  const admin = choix === 'admin';
  if (admin && !confirm(`Nommer ${pseudo} administrateur ?\n\nCette personne pourra tout faire dans l’Espace admin de l’app : valider les voix, traiter les cadeaux, voir les chiffres et le journal, nommer des ambassadeurs. Elle ne pourra ni nommer un autre administrateur, ni toucher à votre compte, ni changer le budget des cadeaux, ni ouvrir ce tableau de bord.\n\nTant qu’elle est administrateur, elle ne peut pas demander de cadeau et ne compte pas dans les classements.`)) return;
  try {
    const r = admin
      ? await appel('/admin/administrateurs/inviter', { methode: 'POST', corps: { pseudo } })
      : await appel('/admin/ambassadeurs/inviter', { methode: 'POST', corps: { pseudo, niveau: Number(choix) } });
    const zone = $('code-ambassadeur');
    zone.hidden = false;
    zone.dataset.pseudo = pseudo;
    zone.replaceChildren(el('span', {}, `Code ${admin ? 'd’administrateur' : 'd’ambassadeur'} pour ${pseudo} : `), el('strong', {}, r.code),
      el('span', { classe: 'discret' }, ` (valable jusqu’au ${quand(r.expire_le)}). À taper dans l’app : Profil, appui long sur la version, « Activer mes droits ». Si cette ligne n’apparaît pas, fermer et rouvrir Wassè.`));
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
    oublierDonnees();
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
  const ORDRE = ['en_attente', 'validee'];  // ce qui attend une action d'abord
  const rang = (c) => (ORDRE.includes(c.etat) ? ORDRE.indexOf(c.etat) : ORDRE.length);
  for (const c of [...d.demandes].sort((a, b) => rang(a) - rang(b))) {
    const boutons = [];
    if (c.etat === 'en_attente') {
      boutons.push(el('button', { type: 'button', onclick: () => void agirCadeau(c.id, 'valider') }, 'Valider'),
        el('button', { type: 'button', classe: 'danger', onclick: () => void agirCadeau(c.id, 'refuser') }, 'Refuser'));
    }
    if (c.etat === 'validee') boutons.push(el('button', { type: 'button', onclick: () => void agirCadeau(c.id, 'envoyer') }, 'Marquer envoyé'));
    if (['validee', 'en_attente'].includes(c.etat)) boutons.push(el('button', { type: 'button', classe: 'secondaire', onclick: () => void agirCadeau(c.id, 'annuler') }, 'Annuler'));
    zone.append(el('article', { classe: 'carte voix' },
      el('div', { classe: 'voix-tete' }, el('span', { classe: `pastille${c.etat === 'envoyee' ? ' ok' : ''}` }, ETATS[c.etat] || c.etat),
        el('span', { classe: 'discret' }, `${c.pseudo || '–'}${c.commune ? ` · ${c.commune}` : ''} · ${quand(c.cree_le)}`)),
      el('p', { classe: 'phrase-fr' }, `${c.sorte === 'forfait' ? 'Forfait' : 'Crédit'} de ${nombre(c.montant)} F`),
      el('p', { classe: 'phrase-fon' }, `${c.reseau || ''} ${c.numero || ''}`.trim() || '–'),
      c.signaux && c.signaux.length ? el('p', { classe: 'erreur' }, `À vérifier : ${c.signaux.join(', ')}`) : null,
      c.motif ? el('p', { classe: 'discret' }, `Motif : ${c.motif}`) : null,
      boutons.length ? el('div', { classe: 'boutons' }, boutons) : null));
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
    oublierDonnees();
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
    const detail = l.details?.phrase_id ? `Phrase ${l.details.phrase_id}` : (l.details?.pseudo || (!l.voix_id && l.cible) || '–');
    corps.append(cellules(`${NOMS_ACTIONS[l.action] || l.action}${l.annulee ? ' (annulée)' : ''}`, quand(l.quand), l.acteur || '–',
      detail, l.annulable && !l.annulee ? actions(el('button', { type: 'button', classe: 'petit secondaire', onclick: () => void annulerLigne(l.id) }, 'Annuler'))
        : el('td', { 'data-label': '' })));
  }
}

// --- Messages (notifications) -------------------------------------------------------------------------------

// Les messages automatiques, dans l'ordre du parcours. absent_2, absent_5 et absent_10 gardent leur nom mais partent à
// J+3, J+7 et J+14 ; « retour » part du serveur (messages_auto.py), les autres sont préparés par le téléphone.
const MOMENTS = {
  bienvenue: { nom: 'Bienvenue', quand: 'Le lendemain de l’arrivée, à 19 h' },
  parti_sans_rien: { nom: 'Parti sans rien traduire', quand: '3 heures après, une fois par semaine au plus' },
  absent_2: { nom: 'Absent depuis 3 jours', quand: 'À 19 h' },
  absent_5: { nom: 'Absent depuis 7 jours', quand: 'À 19 h' },
  absent_10: { nom: 'Absent depuis 14 jours', quand: 'À 19 h' },
  retour: { nom: 'Absent depuis 3 semaines et plus', quand: 'À 21, 30, 45 et 58 jours, vers 19 h au Bénin' },
  mot_semaine: { nom: 'Le mot de la semaine', quand: 'Le dimanche à 18 h' },
  defi: { nom: 'Rappel du défi', quand: 'À l’heure choisie par la personne, de moins en moins souvent s’il est ignoré' },
  serie: { nom: 'Série à continuer', quand: 'À 20 h, si rien n’est fait ce jour-là' },
  niveau: { nom: 'Tout près du niveau suivant', quand: 'À 19 h, à moins de 100 points du niveau' },
};
const ECRANS_MESSAGE = { '/seance': 'le défi du jour', '/cadeaux': 'les cadeaux', '/actualites': 'les actualités',
  '/interprete': 'la demande d’interprète', '/mes-voix': 'les voix prêtées', '/demandes-pour-toi': 'les demandes',
  '/espace-interprete': 'l’espace interprète', '/mes-demandes': 'ses demandes', '/devenir-interprete': 'devenir interprète' };
const ETATS_PREVU = { prevu: ['Prévu', 'moyen'], parti: ['Parti', 'ok'], manque: ['Pas parti', 'ko'], coupe: ['Coupé', ''] };
/** Après 21 h et avant 7 h au Bénin, la plupart des gens dorment : l'envoi demande une confirmation de plus. */
const SOIR_BENIN = 21;
const MATIN_BENIN = 7;
const CLE_PSEUDO_ESSAI = 'wasse-pseudo-essai';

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
  } catch {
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
  $('msg-dire-champ').hidden = $('msg-ecran').value !== 'dire';
}

/** Où mène le message (« msg » : Écrire ; « auto » : la fenêtre des automatiques) : un écran, ou une phrase dite en fon. */
function destination(prefixe) {
  const choix = $(`${prefixe}-ecran`).value;
  const dire = $(`${prefixe}-dire`).value.trim();
  return choix === 'dire' ? { ecran: '/', dire } : { ecran: choix, dire: '' };
}
/** Ce qui ne va pas dans un message, ou null. */
function problemeMessage({ titre, texte, dire }, choix) {
  if (!titre || !texte) return 'Un titre et un texte, s’il vous plaît.';
  if (`${titre}${texte}`.includes('\u2014')) return 'Pas de tiret long dans les messages.';
  if (choix === 'dire' && !dire) return 'Écrivez la phrase en français que Wassè dira en fon.';
  return null;
}

function heureBeninNombre() {
  return Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Africa/Porto-Novo' }));
}

/** « M'envoyer un essai » : le message seulement aux téléphones du compte dont le pseudo est donné. */
async function envoyerEssai() {
  const titre = $('msg-titre').value.trim();
  const texte = $('msg-texte').value.trim();
  const pseudo = $('msg-pseudo-essai').value.trim();
  const probleme = problemeMessage({ titre, texte, ...destination('msg') }, $('msg-ecran').value);
  if (probleme) {
    annoncer(probleme, 'ko');
    return;
  }
  if (!pseudo) {
    annoncer('Indiquez le pseudo de votre compte dans Wassè pour recevoir l’essai.', 'ko');
    $('msg-pseudo-essai').focus();
    return;
  }
  localStorage.setItem(CLE_PSEUDO_ESSAI, pseudo);
  const bouton = $('msg-essai');
  bouton.disabled = true;
  try {
    const r = await appel('/admin/notifications/essai', { methode: 'POST',
      corps: { pseudo, titre, texte, ...destination('msg') } });
    annoncer(`Essai envoyé à ${pluriel(r.envoyees, 'téléphone', 'téléphones')} de ${pseudo}.`);
  } catch (err) {
    annoncer(`Essai impossible : ${err.message}`, 'ko');
  } finally {
    bouton.disabled = false;
  }
}

function heureBenin() {
  const h = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Porto-Novo' });
  $('heure-benin').textContent = `Il est ${h} au Bénin.`;
}

async function envoyerMessage(e) {
  e.preventDefault();
  const titre = $('msg-titre').value.trim();
  const texte = $('msg-texte').value.trim();
  const probleme = problemeMessage({ titre, texte, ...destination('msg') }, $('msg-ecran').value);
  if (probleme) {
    annoncer(probleme, 'ko');
    return;
  }
  await mettreAJourVises();
  const n = Number($('msg-vises').dataset.n || 0);
  if (n === 0) {
    annoncer('Personne ne recevrait ce message avec ces choix.', 'ko');
    return;
  }
  const h = heureBeninNombre();
  const nuit = h >= SOIR_BENIN || h < MATIN_BENIN
    ? `Attention : il est ${h} h au Bénin, la plupart des gens dorment et un message la nuit donne envie de couper `
      + 'les notifications. Mieux vaut envoyer entre 7 h et 21 h.\n\n' : '';
  if (!confirm(`${nuit}Envoyer « ${titre} » à ${pluriel(n, 'téléphone', 'téléphones')} ?`)) return;
  const bouton = document.querySelector('#formulaire-message button[type=submit]');
  bouton.disabled = true; // un seul envoi à la fois (le même message redemandé dans la minute ne repart pas)
  try {
    await appel('/admin/notifications/envoyer', { methode: 'POST',
      corps: { filtre: filtreMessage(), titre, texte, ...destination('msg'), actualite: $('msg-actualite').checked } });
    annoncer(`Message parti vers ${pluriel(n, 'téléphone', 'téléphones')}${$('msg-actualite').checked ? ', et ajouté aux actualités' : ''}.`);
    $('msg-titre').value = '';
    $('msg-texte').value = '';
    $('msg-dire').value = '';
    $('msg-actualite').checked = false;
    mettreAJourApercu();
    setTimeout(() => void chargerMessages(), 3000);
  } catch (err) {
    annoncer(`Envoi impossible : ${err.message}`, 'ko');
  } finally {
    bouton.disabled = false;
  }
}

/** Les trois volets de la page Messages. */
function choisirVoletMessages(nom) {
  for (const b of document.querySelectorAll('#onglets-messages [role=tab]')) {
    b.setAttribute('aria-selected', b.dataset.onglet === nom ? 'true' : 'false');
  }
  for (const p of document.querySelectorAll('[data-page=messages] [data-panneau]')) p.hidden = p.dataset.panneau !== nom;
}

// La fenêtre des messages automatiques : une phrase d'un moment, ou un message daté. { genre, id, categorie }.
let autoEnCours = null;
const cheminAuto = (genre, id = '') => `/admin/notifications/${genre === 'prevu' ? 'prevus' : 'phrases'}${id ? `/${encodeURIComponent(id)}` : ''}`;

function mettreAJourDialogue() {
  const titre = $('auto-titre').value;
  const texte = $('auto-texte').value;
  $('auto-compte-titre').textContent = `${titre.length}/60`;
  $('auto-compte-texte').textContent = `${texte.length}/180`;
  $('auto-apercu-titre').textContent = titre || 'Titre';
  $('auto-apercu-texte').textContent = texte || 'Texte du message';
  $('auto-dire-champ').hidden = $('auto-ecran').value !== 'dire';
}

/** Ouvre la fenêtre : m est la phrase ou le message daté à changer, ou null pour un nouveau. */
function ouvrirDialogueAuto(genre, m, categorie) {
  autoEnCours = { genre, id: m?.id || null, categorie, active: m ? m.active : true };
  const moment = MOMENTS[categorie];
  $('titre-dialogue-auto').textContent = genre === 'prevu' ? (m ? 'Message de fête' : 'Nouveau jour de fête') : moment.nom;
  $('auto-aide').textContent = genre === 'prevu' ? (m?.note || 'Il part tout seul ce jour-là, à tous les téléphones qui acceptent les messages.')
    : `${moment.quand}.${categorie === 'serie' ? ' {serie} devient le nombre de jours.' : ''}${categorie === 'niveau' ? ' {points} devient le nombre de points.' : ''}`;
  $('auto-quand').hidden = genre !== 'prevu';
  $('auto-jour').required = genre === 'prevu';
  $('auto-jour').value = m?.jour || '';
  $('auto-heure').value = String(m?.heure ?? 10);
  $('auto-titre').value = m?.titre || '';
  $('auto-texte').value = m?.texte || '';
  $('auto-ecran').value = m?.dire ? 'dire' : (m?.ecran || (['serie', 'niveau', 'defi'].includes(categorie) ? '/seance' : '/'));
  // Un écran que la liste ne connaît pas (choisi ailleurs) : l'accueil plutôt qu'un choix vide, que le serveur refuse.
  if ($('auto-ecran').selectedIndex < 0) $('auto-ecran').value = '/';
  // Le rappel du défi ouvre toujours la séance, dans l'app.
  if (categorie === 'defi') $('auto-ecran').value = '/seance';
  $('auto-ecran').disabled = categorie === 'defi';
  $('auto-dire').value = m?.dire || '';
  $('auto-supprimer').hidden = !m;
  $('auto-erreur').hidden = true;
  mettreAJourDialogue();
  $('dialogue-auto').showModal();
}

/** celui : le message dont le serveur vient de répondre ; un autre a pu être ouvert pendant l'attente. */
function fermerDialogue(celui) {
  if (autoEnCours === celui) $('dialogue-auto').close();
}

function erreurDialogue(texte, celui = autoEnCours) {
  if (!$('dialogue-auto').open || autoEnCours !== celui) {  // l'erreur se dit alors dans la page
    annoncer(texte, 'ko');
    return;
  }
  $('auto-erreur').textContent = texte;
  $('auto-erreur').hidden = false;
}

async function enregistrerAuto(e) {
  e.preventDefault();
  const celui = autoEnCours;
  const { genre, id, categorie, active } = celui;
  const corps = { titre: $('auto-titre').value.trim(), texte: $('auto-texte').value.trim(), ...destination('auto'),
    ...(genre === 'prevu' ? { jour: $('auto-jour').value, heure: Number($('auto-heure').value) } : id ? {} : { categorie }) };
  const probleme = problemeMessage(corps, $('auto-ecran').value);
  if (probleme) {
    erreurDialogue(probleme);
    return;
  }
  $('auto-enregistrer').disabled = true;
  try {
    await appel(cheminAuto(genre, id), { methode: id ? 'PATCH' : 'POST', corps });
  } catch (err) {
    erreurDialogue(`Impossible : ${err.message}`, celui);
    return;
  } finally {
    $('auto-enregistrer').disabled = false;
  }
  fermerDialogue(celui);
  annoncer(!active ? 'Enregistré, mais il est coupé : touchez « Remettre » pour qu’il parte.'
    : genre === 'prevu' ? 'Enregistré. Il partira tout seul ce jour-là.'
      : categorie === 'retour' ? 'Enregistré. Le serveur l’enverra aux prochains absents.'
        : 'Enregistré. Les téléphones le recevront à leur prochaine ouverture.');
  await relireMessages();
}

/** Relit la page après un changement réussi : si la lecture rate, le changement, lui, est bien fait. */
async function relireMessages() {
  try {
    await chargerMessages();
  } catch {
    annoncer('C’est fait, mais la liste n’a pas pu être relue : touchez Actualiser.', 'ko');
  }
}

async function supprimerAuto() {
  const celui = autoEnCours;
  const { genre, id } = celui;
  if (!confirm('Supprimer ce message pour de bon ? Pour l’arrêter seulement, choisissez plutôt « Couper ».')) return;
  try {
    await appel(cheminAuto(genre, id), { methode: 'DELETE' });
  } catch (err) {
    erreurDialogue(`Impossible : ${err.message}`, celui);
    return;
  }
  fermerDialogue(celui);
  annoncer('Message supprimé.');
  await relireMessages();
}

async function basculerAuto(genre, m) {
  try {
    await appel(cheminAuto(genre, m.id), { methode: 'PATCH', corps: { active: !m.active } });
  } catch (err) {
    annoncer(`Impossible : ${err.message}`, 'ko');
    return;
  }
  // Une phrase préparée par le téléphone peut déjà y être prévue : elle s'arrête à la prochaine ouverture de l'app.
  annoncer(!m.active ? 'Remis en marche.' : genre === 'phrase' && m.categorie !== 'retour'
    ? 'Coupé : les téléphones l’arrêteront à leur prochaine ouverture.' : 'Coupé : il ne partira plus.');
  await relireMessages();
}

/** Un message automatique : ce que le téléphone montre, où il mène, et de quoi le changer. */
function carteAuto(genre, m, categorie, ...infos) {
  const mene = m.dire ? `Fait entendre « ${m.dire} » en fon` : ECRANS_MESSAGE[m.ecran] ? `Ouvre ${ECRANS_MESSAGE[m.ecran]}` : null;
  const modifiable = genre !== 'prevu' || m.etat !== 'parti';
  return el('article', { classe: `msg-auto${m.active ? '' : ' inactive'}`, 'data-id': m.id },
    el('strong', {}, m.titre), el('p', {}, m.texte),
    el('p', { classe: 'discret' }, [...infos, mene].filter(Boolean).join(' · ')),
    modifiable ? el('div', { classe: 'boutons' },
      el('button', { type: 'button', classe: 'petit secondaire', onclick: () => ouvrirDialogueAuto(genre, m, categorie) }, 'Modifier'),
      el('button', { type: 'button', classe: `petit ${m.active ? 'danger' : ''}`, onclick: () => void basculerAuto(genre, m) },
        m.active ? 'Couper' : 'Remettre')) : null);
}

function carteMoment(cle, phrases, resume, ouverts) {
  const { nom, quand: regle } = MOMENTS[cle];
  const siennes = phrases.filter((p) => p.categorie === cle);
  const actives = siennes.filter((p) => p.active);
  const coupees = siennes.filter((p) => !p.active);
  const retours = siennes.reduce((n, p) => n + p.ouvertures, 0);
  const envois = resume?.moments.find((m) => m.categorie === cle)?.envois;
  const retoursDe = (p) => pluriel(p.ouvertures, 'retour', 'retours');
  const partis = envois === null || envois === undefined ? '' : `${pluriel(envois, 'envoi', 'envois')} · `;
  return el('details', { classe: 'moment', 'data-moment': cle, open: ouverts.has(cle) },
    el('summary', {}, el('span', {}, el('strong', {}, nom), el('small', {}, regle)),
      el('span', { classe: 'compte-moment' }, el('b', { classe: actives.length ? '' : 'ko' }, pluriel(actives.length, 'phrase', 'phrases')),
        el('small', {}, `${partis}${pluriel(retours, 'retour', 'retours')}`))),
    el('div', { classe: 'phrases-moment' }, ...actives.map((p) => carteAuto('phrase', p, cle, retoursDe(p))),
      actives.length ? null : el('p', { classe: 'discret' }, 'Rien ne part à ce moment : ajoutez une phrase.')),
    el('button', { type: 'button', classe: 'petit', onclick: () => ouvrirDialogueAuto('phrase', null, cle) }, '+ Ajouter une phrase'),
    coupees.length ? el('details', { classe: 'coupees', 'data-moment': `${cle}-coupees`, open: ouverts.has(`${cle}-coupees`) },
      el('summary', {}, `Phrases coupées (${coupees.length})`),
      el('div', { classe: 'phrases-moment' }, ...coupees.map((p) => carteAuto('phrase', p, cle, retoursDe(p))))) : null);
}

const jourLong = (jour) => new Date(`${jour}T12:00:00Z`).toLocaleDateString('fr-FR',
  { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function montrerAutomatiques(resume, phrases, campagnes) {
  const zone = $('auto-moments');
  const panneau = zone.closest('[data-panneau]');
  const ouverts = new Set([...panneau.querySelectorAll('details[data-moment][open]')].map((d) => d.dataset.moment));
  // Tout est refait : au clavier, le focus revient ensuite sur la carte qui l'avait.
  const carteActive = document.activeElement?.closest?.('.msg-auto')?.dataset.id;
  const rendreLeFocus = () => {
    const bouton = carteActive && panneau.querySelector(`.msg-auto[data-id="${CSS.escape(carteActive)}"] button`);
    if (!bouton) return;
    // « Couper » range la carte dans une liste repliée : elle s'ouvre, sinon le bouton ne peut pas avoir le focus.
    for (let d = bouton.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
    bouton.focus({ preventScroll: true });
  };
  // Un serveur pas encore à jour ignorerait « Une phrase dite en fon » sans le dire.
  for (const id of ['msg-ecran', 'auto-ecran']) $(id).querySelector('option[value=dire]').disabled = !resume;
  $('nouveau-prevu').disabled = !resume;
  zone.replaceChildren(...Object.keys(MOMENTS).map((cle) => carteMoment(cle, phrases, resume, ouverts)));
  const etat = $('auto-etat');
  if (!resume) {
    etat.textContent = 'Serveur à mettre à jour';
    etat.className = 'pastille moyen';
    $('auto-tuiles').replaceChildren();
    $('auto-prevus').replaceChildren(el('p', { classe: 'discret' }, 'Mettez le serveur à jour pour voir les jours de fête.'));
    rendreLeFocus();
    return;
  }
  etat.textContent = resume.actif ? 'En marche' : 'Coupés sur le serveur';
  etat.className = `pastille ${resume.actif ? 'ok' : 'ko'}`;
  const retours = phrases.reduce((n, p) => n + p.ouvertures, 0);
  $('auto-tuiles').replaceChildren(
    tuileSimple('Téléphones qui les reçoivent', nombre(resume.telephones), 'vus depuis moins de 60 jours'),
    tuileSimple('Absents depuis 3 semaines', nombre(resume.absents.plus_de_20), 'relancés par le serveur'),
    tuileSimple('Phrases en marche', nombre(phrases.filter((p) => p.active).length), 'elles changent à chaque fois'),
    tuileSimple('Retours en 30 jours', nombre(retours), 'messages touchés'));
  const carte = (m) => {
    const [mot, couleur] = ETATS_PREVU[m.etat];
    const c = m.campagne_id ? campagnes.find((x) => x.id === m.campagne_id) : null;
    return el('div', { classe: 'prevu' },
      el('div', { classe: 'prevu-tete' }, el('b', {}, `${jourLong(m.jour)}, ${m.heure} h`), el('span', { classe: `pastille ${couleur}` }, mot)),
      m.note && m.etat !== 'parti' ? el('p', { classe: 'note-prevu' }, m.note) : null,
      carteAuto('prevu', m, null, c ? `${pluriel(c.envoyees, 'téléphone', 'téléphones')}, ${pluriel(c.ouvertes, 'retour', 'retours')}` : null));
  };
  // Un jour coupé dont la date est passée ne peut plus partir : il rejoint les autres jours passés (heure du Bénin).
  const aujourdhui = new Date(Date.now() + 3600000).toISOString().slice(0, 10);
  const estPasse = (m) => ['parti', 'manque'].includes(m.etat) || m.jour < aujourdhui;
  const passes = resume.prevus.filter(estPasse).reverse();
  const futurs = resume.prevus.filter((m) => !estPasse(m));
  $('auto-prevus').replaceChildren(...(futurs.length ? futurs.map(carte) : [el('p', { classe: 'discret' }, 'Aucune fête à venir.')]),
    ...(passes.length ? [el('details', { classe: 'coupees', 'data-moment': 'passes', open: ouverts.has('passes') },
      el('summary', {}, `Déjà passés (${passes.length})`), ...passes.map(carte))] : []));
  rendreLeFocus();
}

/** Ce que montre la colonne « Envoyés » : le nombre une fois terminée, « interrompue » si le serveur a redémarré
 * pendant l'envoi (le serveur la marque ainsi au démarrage), sinon « en cours… ». */
function etatCampagne(c) {
  if (c.etat === 'terminee') return `${nombre(c.envoyees)}${c.erreurs ? ` (${c.erreurs} en échec)` : ''}`;
  if (c.etat === 'interrompue') return 'interrompue';
  return 'en cours…';
}

async function chargerMessages() {
  heureBenin();
  mettreAJourApercu();
  const [campagnes, phrases, resume] = await Promise.all([appel('/admin/notifications/campagnes'),
    appel('/admin/notifications/phrases'), appel('/admin/notifications/automatiques').catch((err) => {
      if (err.statut === 404) return null;  // serveur pas encore à jour : les phrases seules
      throw err;
    }), mettreAJourVises()]);
  const lignes = campagnes.campagnes.map((c) => cellules(quand(c.cree_le),
    el('td', { classe: 'plein' }, el('strong', {}, c.titre), el('br'), el('span', { classe: 'discret' }, c.texte)),
    nb(nombre(c.visees)), nb(etatCampagne(c)),
    nb(nombre(c.ouvertes)), nb(c.envoyees ? `${Math.round((100 * c.ouvertes) / c.envoyees)} %` : '–')));
  $('campagnes').replaceChildren(...(lignes.length ? lignes : [vide(6, 'Aucun message envoyé pour l’instant.')]));
  montrerAutomatiques(resume, phrases.phrases, campagnes.campagnes);
}

// --- Actualités (GET, POST, PATCH et DELETE /admin/actualites) ------------------------------------------------

const LIBELLES_BOUTON = { demande_interprete: 'Faire une demande', devenir_interprete: 'Devenir interprète',
  partager: 'Partager Wassè', communaute: 'Rejoindre la communauté', lien: 'En savoir plus' };
let actualitesChargees = [];
let actualiteModifiee = null;  // l'identifiant de l'actualité en cours de modification, null pour une nouvelle

/** La carte telle que le téléphone l'affichera (écran Actualités de l'app). */
function carteTelephone({ titre, texte, epinglee, bouton }) {
  return el('div', { classe: `carte-tel${epinglee ? ' epinglee' : ''}` },
    epinglee ? el('span', { classe: 'etiquette-tel' }, '📌 Épinglée') : null,
    el('strong', {}, titre || 'Titre de l’actualité'),
    el('p', {}, texte || 'Le texte, en deux phrases au plus.'),
    bouton ? el('span', { classe: 'bouton-tel' }, bouton.libelle || LIBELLES_BOUTON[bouton.action] || 'Ouvrir') : null);
}

function boutonDuFormulaire() {
  const action = $('act-action').value;
  if (!action) return null;
  return { action, libelle: $('act-libelle').value.trim() || LIBELLES_BOUTON[action],
    ...(action === 'lien' ? { url: $('act-url').value.trim() } : {}) };
}

function apercuActualite() {
  const action = $('act-action').value;
  $('act-libelle-champ').hidden = !action;
  $('act-url-champ').hidden = action !== 'lien';
  $('act-url').required = action === 'lien';
  $('act-libelle').placeholder = LIBELLES_BOUTON[action] || '';
  $('act-compte-titre').textContent = `${$('act-titre').value.length}/60`;
  $('act-compte-texte').textContent = `${$('act-texte').value.length}/280`;
  $('act-apercu').replaceChildren(carteTelephone({ titre: $('act-titre').value.trim(), texte: $('act-texte').value.trim(),
    epinglee: $('act-epinglee').checked, bouton: boutonDuFormulaire() }));
}

function ouvrirFormulaireActualite(a) {
  actualiteModifiee = a ? a.id : null;
  $('titre-form-actualite').textContent = a ? 'Modifier l’actualité' : 'Nouvelle actualité';
  $('act-enregistrer').textContent = a ? 'Enregistrer' : 'Publier';
  $('act-titre').value = a?.titre || '';
  $('act-texte').value = a?.texte || '';
  $('act-action').value = a?.bouton?.action || '';
  $('act-libelle').value = a?.bouton && a.bouton.libelle !== LIBELLES_BOUTON[a.bouton.action] ? a.bouton.libelle : '';
  $('act-url').value = a?.bouton?.url || '';
  $('act-epinglee').checked = !!a?.epinglee;
  $('carte-form-actualite').hidden = false;
  apercuActualite();
  $('carte-form-actualite').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('act-titre').focus({ preventScroll: true });
}

function fermerFormulaireActualite() {
  actualiteModifiee = null;
  $('formulaire-actualite').reset();
  $('carte-form-actualite').hidden = true;
}

async function enregistrerActualite(e) {
  e.preventDefault();
  const titre = $('act-titre').value.trim();
  const texte = $('act-texte').value.trim();
  if (!titre || !texte) {
    annoncer('Un titre et un texte, s’il vous plaît.', 'ko');
    return;
  }
  if (`${titre}${texte}${$('act-libelle').value}`.includes('\u2014')) {
    annoncer('Pas de tiret long dans les actualités.', 'ko');
    return;
  }
  const action = $('act-action').value || null;
  if (action === 'lien' && !/^https:\/\/\S+$/.test($('act-url').value.trim())) {
    annoncer('Le lien doit commencer par https://', 'ko');
    return;
  }
  const corps = { titre, texte, action, libelle: action ? $('act-libelle').value.trim() || null : null,
    url: action === 'lien' ? $('act-url').value.trim() : null, epinglee: $('act-epinglee').checked };
  const bouton = $('act-enregistrer');
  bouton.disabled = true;
  try {
    if (actualiteModifiee) {
      await appel(`/admin/actualites/${encodeURIComponent(actualiteModifiee)}`, { methode: 'PATCH', corps });
      annoncer('Actualité enregistrée.');
    } else {
      await appel('/admin/actualites', { methode: 'POST', corps });
      annoncer('Actualité publiée. Les téléphones la verront à leur prochain passage sur l’Accueil.');
    }
    fermerFormulaireActualite();
    await chargerActualites();
  } catch (err) {
    if (err instanceof ErreurCle) throw err;
    annoncer(err.statut === 404 ? 'Mettez le serveur à jour pour gérer les actualités.' : `Impossible : ${err.message}`, 'ko');
  } finally {
    bouton.disabled = false;
  }
}

async function changerActualite(a, changement, message) {
  try {
    await appel(`/admin/actualites/${encodeURIComponent(a.id)}`, { methode: 'PATCH', corps: changement });
    annoncer(message);
    await chargerActualites();
  } catch (err) {
    annoncer(`Impossible : ${err.message}`, 'ko');
  }
}

async function supprimerActualite(a) {
  if (!confirm(`Supprimer « ${a.titre} » ? Elle disparaîtra des téléphones. Pour la garder de côté, masquez-la plutôt.`)) return;
  try {
    await appel(`/admin/actualites/${encodeURIComponent(a.id)}`, { methode: 'DELETE' });
    annoncer('Actualité supprimée.');
    await chargerActualites();
  } catch (err) {
    annoncer(`Impossible : ${err.message}`, 'ko');
  }
}

async function chargerActualites() {
  let d;
  try {
    d = await appel('/admin/actualites');
  } catch (err) {
    if (err.statut === 404) {
      $('liste-actualites').replaceChildren(el('p', { classe: 'carte discret' }, 'Mettez le serveur à jour pour gérer les actualités.'));
      return;
    }
    throw err;
  }
  actualitesChargees = d.actualites;
  const zone = $('liste-actualites');
  zone.replaceChildren();
  if (!actualitesChargees.length) zone.append(el('p', { classe: 'carte discret' }, 'Aucune actualité. Touchez « Nouvelle actualité ».'));
  for (const a of actualitesChargees) {
    const lien = a.bouton?.url ? el('p', { classe: 'discret lien-actu' }, a.bouton.url) : null;
    zone.append(el('article', { classe: `carte actu${a.visible ? '' : ' inactive'}` },
      el('div', { classe: 'voix-tete' },
        a.epinglee ? el('span', { classe: 'pastille moyen' }, 'Épinglée') : null,
        a.visible ? el('span', { classe: 'pastille ok' }, 'Visible') : el('span', { classe: 'pastille' }, 'Masquée'),
        el('span', { classe: 'discret' }, quand(a.cree_le))),
      carteTelephone(a), lien,
      el('div', { classe: 'boutons' },
        el('button', { type: 'button', classe: 'petit secondaire', onclick: () => ouvrirFormulaireActualite(a) }, 'Modifier'),
        el('button', { type: 'button', classe: 'petit secondaire', onclick: () => void changerActualite(a, { epinglee: !a.epinglee },
          a.epinglee ? 'Actualité désépinglée.' : 'Actualité épinglée en haut.') }, a.epinglee ? 'Désépingler' : 'Épingler'),
        el('button', { type: 'button', classe: 'petit secondaire', onclick: () => void changerActualite(a, { visible: !a.visible },
          a.visible ? 'Actualité masquée.' : 'Actualité de nouveau visible.') }, a.visible ? 'Masquer' : 'Montrer'),
        el('button', { type: 'button', classe: 'petit danger', onclick: () => void supprimerActualite(a) }, 'Supprimer'))));
  }
}

// --- Interprètes : la mise en relation automatique (GET /admin/relation, POST /admin/relation/…) ---------------
// Trois onglets : les demandes des clients (état, interprète, historique des propositions, « Attribuer à… » pour celles
// sans interprète), les interprètes inscrits (Valider, Refuser, Suspendre, Réactiver) et les anciennes fiches, envoyées
// avant la mise en relation automatique (GET /admin/interpretes, PATCH /admin/interpretes/{sorte}/{id}).

const ETATS_DEMANDE = { en_recherche: 'En recherche', acceptee: 'Acceptée', sans_interprete: 'Sans interprète',
  annulee: 'Annulée', faite: 'Faite' };
const ETATS_PROFIL = { en_attente: 'En attente', valide: 'Validé', refuse: 'Refusé', suspendu: 'Suspendu' };
const REPONSES = { en_attente: 'sans réponse', acceptee: 'a accepté', refusee: 'a refusé', deja_prise: 'déjà prise',
  expiree: 'expirée', annulee: 'annulée', desiste: 's’est désisté' };
const LANGUES_INTERPRETES = { fon: 'fon', francais: 'français', anglais: 'anglais', yoruba: 'yoruba', goun: 'goun', mina: 'mina',
  adja: 'adja', bariba: 'bariba', dendi: 'dendi' };
const JOURS_COURTS = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];
const ETATS_INTERPRETES = { nouvelle: 'Nouvelle', en_cours: 'En cours', traitee: 'Traitée', refusee: 'Refusée' };
const DUREES = { demi_journee: 'Demi-journée', journee: 'Journée', plusieurs_jours: 'Plusieurs jours' };
const FILTRES_INTERPRETES = {
  demandes: [['a_suivre', 'À suivre'], ['sans_interprete', 'Sans interprète'], ['en_recherche', 'En recherche'],
    ['acceptee', 'Acceptées'], ['faite', 'Faites'], ['annulee', 'Annulées'], ['', 'Toutes']],
  interpretes: [['', 'Tous'], ['en_attente', 'En attente'], ['valide', 'Validés'], ['suspendu', 'Suspendus'],
    ['refuse', 'Refusés']],
  anciennes: [['a_traiter', 'Nouvelles et en cours'], ['traitee', 'Traitées'], ['refusee', 'Refusées'], ['', 'Toutes']],
};
let relation = { demandes: [], interpretes: [], compteurs: {} };
let fichesInterpretes = { demandes: [], candidatures: [] };
let ongletInterpretes = 'demandes';
const filtresInterpretes = { demandes: 'a_suivre', interpretes: '', anciennes: 'a_traiter' };

const languesEnMots = (codes, autre) => [...(codes || []).map((c) => LANGUES_INTERPRETES[c] || c), autre].filter(Boolean).join(', ');
const dateMission = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR',
  { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const quandMission = (d) => `${dateMission(d.date)} · ${d.duree === 'plusieurs_jours' ? `${d.nb_jours} jours` : DUREES[d.duree] || d.duree}`;
const fcfa = (n) => (n ? `${nombre(n)} FCFA` : null);
const lienWa = (lien, nom) => (lien
  ? el('a', { classe: 'bouton-wa', href: lien, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Ouvrir WhatsApp avec ${nom}` }, 'Ouvrir WhatsApp')
  : el('span', { classe: 'discret' }, 'Numéro sans indicatif : à composer à la main'));

function ligneFiche(titre, valeur) {
  return valeur ? el('p', { classe: 'ligne-fiche' }, el('span', { classe: 'discret' }, titre), el('span', {}, valeur)) : null;
}

async function actionRelation(chemin, corps, message) {
  try {
    await appel(chemin, { methode: 'POST', corps });
    annoncer(message);
    oublierDonnees();
    await chargerInterpretes();
    lesDonnees().then(majCompteurGerer).catch(() => {});
  } catch (err) {
    annoncer(`Impossible : ${err.message}`, 'ko');
  }
}

function attribuerA(d) {
  // Les interprètes validés, ceux de la même ville d'abord.
  const ville = (d.ville || '').toLowerCase();
  const valides = relation.interpretes.filter((p) => p.etat === 'valide')
    .sort((a, b) => (b.ville.toLowerCase() === ville) - (a.ville.toLowerCase() === ville) || a.prenom.localeCompare(b.prenom));
  if (!valides.length) return el('p', { classe: 'discret' }, 'Aucun interprète validé à qui l’attribuer.');
  const choix = el('select', { 'aria-label': `Interprète à qui attribuer la demande de ${d.prenom}` },
    valides.map((p) => el('option', { value: p.id }, `${p.prenom} ${p.nom} (${p.ville}${p.en_pause ? ', en pause' : ''})`)));
  return el('div', { classe: 'boutons' }, choix,
    el('button', { type: 'button', classe: 'petit', onclick: () => {
      const p = valides.find((x) => x.id === choix.value);
      void actionRelation(`/admin/relation/demandes/${encodeURIComponent(d.id)}/attribuer`, { interprete_id: choix.value },
        `Demande attribuée à ${p ? p.prenom : 'l’interprète'}.`);
    } }, 'Attribuer'));
}

function carteDemande(d) {
  const ton = d.etat === 'sans_interprete' ? ' ko' : d.etat === 'acceptee' || d.etat === 'faite' ? ' ok' : d.etat === 'en_recherche' ? ' moyen' : '';
  const historique = d.propositions.length
    ? el('details', { classe: 'plus historique' }, el('summary', {}, `Propositions (${d.propositions.length})`),
      el('ul', {}, d.propositions.map((p) => el('li', {},
        `${p.vague ? `Vague ${p.vague}` : 'À la main'} · ${p.prenom} · ${REPONSES[p.reponse] || p.reponse} · ${ilYAQuand(p.repondu_le || p.propose_le)}`))))
    : el('p', { classe: 'discret' }, 'Proposée à personne.');
  return el('article', { classe: `carte fiche${d.etat === 'sans_interprete' ? ' nouvelle' : ''}` },
    el('div', { classe: 'voix-tete' },
      el('span', { classe: `pastille${ton}` }, ETATS_DEMANDE[d.etat] || d.etat),
      el('span', { classe: 'discret' }, `${ilYAQuand(d.cree_le)}${d.avec_compte ? ' · avec un compte' : ''}`)),
    el('p', { classe: 'phrase-fr' }, `${d.ville} · ${quandMission(d)}`),
    ligneFiche('Langues', languesEnMots(d.langues, d.langue_autre)),
    ligneFiche('Besoin', d.besoin),
    ligneFiche('Client', `${[d.prenom, d.nom].filter(Boolean).join(' ')} · ${d.whatsapp}`),
    ligneFiche('Interprète', d.interprete ? `${d.interprete.prenom} ${d.interprete.nom}${d.attribuee_main ? ' (attribuée à la main)' : ''}` : null),
    ligneFiche('Annulée par', d.etat === 'annulee' ? (d.annulee_par === 'admin' ? 'l’équipe' : 'le client') : null),
    ligneFiche('Note', d.note ? `${d.note} sur 5${d.commentaire ? ` : « ${d.commentaire} »` : ''}` : null),
    historique,
    el('div', { classe: 'boutons' }, lienWa(d.lien_whatsapp, d.prenom)),
    d.etat === 'sans_interprete' || d.etat === 'en_recherche' ? attribuerA(d) : null);
}

const ACTIONS_PROFIL = {
  en_attente: [['valider', 'Valider', ''], ['refuser', 'Refuser', ' danger']],
  valide: [['suspendre', 'Suspendre', ' secondaire'], ['refuser', 'Refuser', ' danger']],
  suspendu: [['reactiver', 'Réactiver', ''], ['refuser', 'Refuser', ' danger']],
  refuse: [['valider', 'Valider', ' secondaire']],
};
const MESSAGES_PROFIL = { valider: 'Interprète validé : une notification lui est envoyée.', refuser: 'Interprète refusé.',
  suspendre: 'Interprète suspendu.', reactiver: 'Interprète réactivé.' };

function carteInterprete(p) {
  const nom = `${p.prenom} ${p.nom}`;
  const ton = p.etat === 'valide' ? ' ok' : p.etat === 'en_attente' ? ' moyen' : p.etat === 'suspendu' ? ' ko' : '';
  const etat = `${ETATS_PROFIL[p.etat] || p.etat}${p.etat === 'valide' && p.en_pause ? ', en pause' : ''}${p.suspendu_auto ? ' (note trop basse)' : ''}`;
  const tarifs = [fcfa(p.tarif_journee) && `${fcfa(p.tarif_journee)} la journée`, fcfa(p.tarif_demi) && `${fcfa(p.tarif_demi)} la demi-journée`].filter(Boolean).join(', ');
  return el('article', { classe: `carte fiche${p.etat === 'en_attente' || p.suspendu_auto ? ' nouvelle' : ''}` },
    el('div', { classe: 'voix-tete' },
      el('span', { classe: `pastille${ton}` }, etat),
      el('span', { classe: 'discret' }, `inscrit ${ilYAQuand(p.cree_le)}`)),
    el('p', { classe: 'phrase-fr' }, nom),
    el('p', { classe: 'numero' }, p.whatsapp),
    ligneFiche('Ville', p.ville),
    ligneFiche('Langues', languesEnMots(p.langues, p.langue_autre)),
    ligneFiche('Disponible', p.jours.length === 7 ? 'tous les jours' : p.jours.map((j) => JOURS_COURTS[j]).join(', ')),
    ligneFiche('Tarif', tarifs),
    ligneFiche('Présentation', p.presentation),
    ligneFiche('Missions', nombre(p.missions)),
    ligneFiche('Note', p.moyenne !== null ? `${p.moyenne.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} sur 5 (${pluriel(p.nb_notes, 'note', 'notes')})` : 'pas encore notée'),
    el('div', { classe: 'boutons' }, lienWa(p.lien_whatsapp, nom),
      ...(ACTIONS_PROFIL[p.etat] || []).map(([action, texte, classe]) => el('button', { type: 'button', classe: `petit${classe}`,
        'aria-label': `${texte} ${nom}`,
        onclick: () => void actionRelation(`/admin/relation/interpretes/${encodeURIComponent(p.id)}/${action}`, null, MESSAGES_PROFIL[action]) }, texte))));
}

async function changerFiche(sorte, fiche, changement, message) {
  try {
    await appel(`/admin/interpretes/${sorte}/${encodeURIComponent(fiche.id)}`, { methode: 'PATCH', corps: changement });
    Object.assign(fiche, changement);
    annoncer(message);
    oublierDonnees();
    montrerInterpretes();
    lesDonnees().then(majCompteurGerer).catch(() => {});
  } catch (err) {
    annoncer(`Impossible : ${err.message}`, 'ko');
  }
}

/** Une fiche envoyée avant la mise en relation automatique (lecture, état et note, comme avant). */
function carteFiche(sorte, f) {
  const nom = sorte === 'demandes' ? f.prenom : `${f.prenom} ${f.nom}`;
  const etat = el('select', { 'aria-label': `État de la fiche de ${nom}`,
    onchange: (e) => void changerFiche(sorte, f, { etat: e.target.value }, `État : ${ETATS_INTERPRETES[e.target.value]}.`) },
  Object.entries(ETATS_INTERPRETES).map(([cle, texte]) => el('option', { value: cle, selected: f.etat === cle }, texte)));
  const note = el('textarea', { rows: 2, maxlength: 500, placeholder: 'Note (visible ici seulement)', 'aria-label': `Note sur ${nom}` });
  note.value = f.note || '';
  const details = sorte === 'demandes'
    ? [ligneFiche('Lieu', f.lieu), ligneFiche('Quand', `${f.dates} · ${DUREES[f.duree] || f.duree}`),
      ligneFiche('Langues', f.langues), ligneFiche('Besoin', f.besoin)]
    : [ligneFiche('Ville', f.ville), ligneFiche('Langues', f.langues), ligneFiche('Disponible', f.disponibilites),
      ligneFiche('Présentation', f.presentation)];
  return el('article', { classe: `carte fiche${f.etat === 'nouvelle' ? ' nouvelle' : ''}` },
    el('div', { classe: 'voix-tete' },
      el('span', { classe: `pastille${f.etat === 'traitee' ? ' ok' : f.etat === 'nouvelle' ? ' moyen' : ''}` },
        `${sorte === 'demandes' ? 'Demande' : 'Candidature'} · ${ETATS_INTERPRETES[f.etat] || f.etat}`),
      el('span', { classe: 'discret' }, `${ilYAQuand(f.cree_le)}${f.avec_compte ? ' · avec un compte' : ''}`)),
    el('p', { classe: 'phrase-fr' }, nom),
    el('p', { classe: 'numero' }, f.whatsapp),
    ...details,
    el('div', { classe: 'boutons' }, lienWa(f.lien_whatsapp, nom), etat),
    el('div', { classe: 'note-fiche' }, note,
      el('button', { type: 'button', classe: 'petit secondaire', onclick: () => void changerFiche(sorte, f, { note: note.value.trim() }, 'Note enregistrée.') }, 'Enregistrer la note')));
}

function montrerCompteursRelation() {
  const c = relation.compteurs || {};
  $('compteurs-relation').replaceChildren(
    tuileSimple('Demandes du mois', nombre(c.demandes_du_mois)),
    tuileSimple('Taux d’acceptation', c.taux_acceptation === null || c.taux_acceptation === undefined ? '–' : `${Math.round(c.taux_acceptation * 100)} %`,
      'acceptées parmi celles qui ont une issue'),
    tuileSimple('Délai d’acceptation', c.delai_moyen_min === null || c.delai_moyen_min === undefined ? '–'
      : c.delai_moyen_min < 60 ? `${c.delai_moyen_min} min` : `${(c.delai_moyen_min / 60).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} h`,
    'en moyenne, ce mois-ci'));
}

// Les signalements (audit du 22/12/2026, règle 1.2 d'Apple) : un interprète signale une demande, un client son
// interprète. Le porteur regarde, puis suspend l'interprète ou supprime le compte si besoin.
function montrerSignalements() {
  const liste = relation.signalements || [];
  const boite = $('signalements-relation');
  boite.hidden = liste.length === 0;
  if (!liste.length) {
    boite.replaceChildren();
    return;
  }
  const demandes = new Map(relation.demandes.map((d) => [d.id, d]));
  boite.replaceChildren(
    el('h2', {}, `Signalements (${liste.length})`),
    el('ul', { classe: 'liste-simple' }, ...liste.map((s) => {
      const d = demandes.get(s.demande_id);
      const quoi = d ? `${d.ville}, demande de ${d.prenom}${d.interprete ? `, interprète ${d.interprete.prenom}` : ''}` : 'demande effacée';
      return el('li', {},
        el('b', {}, s.sens === 'par_client' ? 'Un client signale son interprète' : 'Un interprète signale une demande'),
        el('span', {}, ` : « ${s.raison} »`),
        el('span', { classe: 'discret' }, ` · ${quoi} · ${quand(s.cree_le)}`));
    })));
}

function montrerInterpretes() {
  const enAttente = {
    demandes: relation.demandes.filter((d) => d.etat === 'sans_interprete').length,
    interpretes: relation.interpretes.filter((p) => p.etat === 'en_attente' || p.suspendu_auto).length,
    anciennes: [...fichesInterpretes.demandes, ...fichesInterpretes.candidatures].filter((f) => f.etat === 'nouvelle').length,
  };
  for (const b of document.querySelectorAll('#onglets-interpretes [role=tab]')) {
    const choisi = b.dataset.onglet === ongletInterpretes;
    b.setAttribute('aria-selected', choisi ? 'true' : 'false');
    const pastille = b.querySelector('.nb-onglet');
    const n = enAttente[b.dataset.onglet];
    pastille.hidden = !n;
    pastille.textContent = String(n);
  }
  const filtre = $('filtre-interpretes');
  filtre.replaceChildren(...FILTRES_INTERPRETES[ongletInterpretes].map(([valeur, texte]) =>
    el('option', { value: valeur, selected: filtresInterpretes[ongletInterpretes] === valeur }, texte)));
  const choix = filtresInterpretes[ongletInterpretes];
  let cartes;
  if (ongletInterpretes === 'demandes') {
    const garder = (d) => (choix === 'a_suivre' ? ['sans_interprete', 'en_recherche', 'acceptee'].includes(d.etat) : !choix || d.etat === choix);
    cartes = relation.demandes.filter(garder).map(carteDemande);
  } else if (ongletInterpretes === 'interpretes') {
    cartes = relation.interpretes.filter((p) => !choix || p.etat === choix).map(carteInterprete);
  } else {
    const garder = (f) => (choix === 'a_traiter' ? ['nouvelle', 'en_cours'].includes(f.etat) : !choix || f.etat === choix);
    cartes = [...fichesInterpretes.demandes.filter(garder).map((f) => carteFiche('demandes', f)),
      ...fichesInterpretes.candidatures.filter(garder).map((f) => carteFiche('candidatures', f))];
  }
  const vides = { demandes: 'Aucune demande dans cette liste.', interpretes: 'Aucun interprète dans cette liste.',
    anciennes: 'Aucune ancienne fiche dans cette liste.' };
  $('liste-interpretes').replaceChildren(...(cartes.length ? cartes : [el('p', { classe: 'carte discret' }, vides[ongletInterpretes])]));
}

async function chargerInterpretes() {
  const [lu, anciennes] = await Promise.all([
    appel('/admin/relation').catch((err) => { if (err.statut === 404) return null; throw err; }),
    appel('/admin/interpretes').catch((err) => { if (err.statut === 404) return { demandes: [], candidatures: [] }; throw err; }),
  ]);
  if (!lu) {
    $('liste-interpretes').replaceChildren(el('p', { classe: 'carte discret' }, 'Mettez le serveur à jour pour voir la mise en relation.'));
    return;
  }
  relation = lu;
  fichesInterpretes = anciennes;
  montrerCompteursRelation();
  montrerSignalements();
  montrerInterpretes();
}

// --- Mises à jour de l'app (GET et PUT /admin/versions-app) --------------------------------------------------

let versionsLues = null;

function montrerVersionsEnUsage(liste, versions) {
  liste.replaceChildren();
  if (!versions) {
    liste.append(li('Mettez le serveur à jour pour voir ce chiffre', ''));
    return;
  }
  const lignes = Object.entries(versions).flatMap(([p, vs]) => vs.map((v) => li(
    `${NOMS_PLATEFORMES[p] || p} : ${v.version === null ? 'version inconnue (avant la v3)' : `construction ${v.version}`}`,
    pluriel(v.telephones, 'téléphone', 'téléphones'))));
  liste.append(...(lignes.length ? lignes : [li('Pas encore de données', '')]));
}

async function chargerMisesAJour(forcer) {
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
  const d = await lesDonnees(forcer);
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

async function chargerExports() {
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
  $('donnees-notes').textContent = pluriel(r.notes, 'ligne', 'lignes');
  $('donnees-justes').textContent = `dont ${nombre(r.notes_justes)} « Juste »`;
  $('donnees-voix').textContent = pluriel(r.voix, 'ligne', 'lignes');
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

const PAGES = { aujourdhui: chargerAujourdhui, croissance: chargerCroissance, utilisateurs: chargerUtilisateurs,
  sante: chargerSante, gerer: chargerGerer, voix: chargerVoix, cadeaux: chargerCadeaux, ambassadeurs: chargerAmbassadeurs,
  messages: chargerMessages, 'mises-a-jour': chargerMisesAJour, donnees: chargerExports, journal: chargerJournal,
  actualites: chargerActualites, interpretes: chargerInterpretes };
const OUTILS_GERER = ['voix', 'cadeaux', 'interpretes', 'ambassadeurs', 'messages', 'actualites', 'mises-a-jour', 'donnees',
  'journal'];
// Les anciennes adresses (favoris du porteur) mènent aux nouvelles pages.
const ANCIENNES = { vue: 'aujourdhui', parcours: 'croissance' };

function pageCourante() {
  const p = location.hash.replace('#', '');
  if (ANCIENNES[p]) return ANCIENNES[p];
  return PAGES[p] ? p : 'aujourdhui';
}

function demanderCle(message) {
  $('appli').hidden = true;
  $('ecran-cle').hidden = false;
  $('erreur-cle').hidden = !message;
  $('erreur-cle').textContent = message || '';
  $('cle').focus();
}

async function charger(forcer = false) {
  if (!lireCle()) {
    demanderCle();
    return;
  }
  $('ecran-cle').hidden = true;
  $('appli').hidden = false;
  const page = pageCourante();
  const changeDePage = charger.derniere !== page;
  charger.derniere = page;
  // La fenêtre d'un message automatique ne survit pas à sa page : invisible, elle bloquerait tout le tableau.
  if (changeDePage && $('dialogue-auto').open) $('dialogue-auto').close();
  for (const s of document.querySelectorAll('.page')) s.hidden = s.dataset.page !== page;
  const parent = OUTILS_GERER.includes(page) ? 'gerer' : page;
  for (const a of document.querySelectorAll('.menu > a')) {
    a.classList.toggle('actif', a.dataset.page === parent);
    if (a.dataset.page === parent) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  for (const a of document.querySelectorAll('.sous-menu a')) a.classList.toggle('actif', a.dataset.page === page);
  if (changeDePage) window.scrollTo(0, 0);
  $('maj').textContent = 'Chargement…';
  try {
    await PAGES[page](forcer);
    $('maj').textContent = `À jour à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
    // Le compteur de Gérer reste juste sur toutes les pages.
    if (!['aujourdhui', 'croissance', 'sante', 'gerer'].includes(page)) lesDonnees().then(majCompteurGerer).catch(() => {});
  } catch (erreur) {
    if (erreur instanceof ErreurCle) {
      oublierCle();
      demanderCle('Cette clé n’est pas la bonne.');
      return;
    }
    $('maj').textContent = 'Serveur injoignable';
    annoncer(`Chargement impossible : ${erreur.message}`, 'ko');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (window.Chart) {
    window.Chart.defaults.font.family = '"Noto Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    window.Chart.defaults.color = couleurs.gris;
  }
  new MutationObserver(() => {
    cancelAnimationFrame(etiqueterTout.image);
    etiqueterTout.image = requestAnimationFrame(etiqueterTout);
  }).observe($('contenu'), { childList: true, subtree: true });

  $('formulaire-cle').addEventListener('submit', (e) => {
    e.preventDefault();
    garderCle($('cle').value.trim());
    $('cle').value = '';
    void charger(true);
  });
  $('actualiser').addEventListener('click', () => void charger(true));
  for (const id of ['oublier', 'oublier-2']) {
    $(id).addEventListener('click', () => {
      oublierCle();
      oublierDonnees();
      demanderCle();
    });
  }
  const revoirComptes = () => { etatComptes.page = 0; montrerChiffresComptes(); montrerComptes(); };
  $('filtre-comptes').addEventListener('input', () => { etatComptes.page = 0; montrerComptes(); });
  $('filtre-connexion').addEventListener('change', revoirComptes);
  $('par-page-comptes').addEventListener('change', () => { etatComptes.page = 0; montrerComptes(); });
  $('tri-comptes').addEventListener('change', (e) => {
    etatComptes.tri = e.target.value;
    etatComptes.sens = TRIS_DECROISSANTS.includes(etatComptes.tri) ? -1 : 1;
    etatComptes.page = 0;
    montrerComptes();
  });
  $('sens-comptes').addEventListener('click', () => { etatComptes.sens = -etatComptes.sens; etatComptes.page = 0; montrerComptes(); });
  $('precedent-comptes').addEventListener('click', () => { etatComptes.page -= 1; montrerComptes(); });
  $('suivant-comptes').addEventListener('click', () => { etatComptes.page += 1; montrerComptes(); });
  $('telecharger-comptes').addEventListener('click', telechargerComptes);
  $('filtre-voix').addEventListener('change', () => void charger());
  $('formulaire-lien').addEventListener('submit', creerLien);
  $('formulaire-ambassadeur').addEventListener('submit', (e) => void nommerAmbassadeur(e));
  $('formulaire-reglages').addEventListener('submit', (e) => void enregistrerReglages(e));
  $('formulaire-message').addEventListener('submit', (e) => void envoyerMessage(e));
  $('msg-essai').addEventListener('click', () => void envoyerEssai());
  $('msg-pseudo-essai').value = localStorage.getItem(CLE_PSEUDO_ESSAI) || '';
  for (const b of document.querySelectorAll('#onglets-messages [role=tab]')) {
    b.addEventListener('click', () => choisirVoletMessages(b.dataset.onglet));
  }
  for (let h = MATIN_BENIN; h <= SOIR_BENIN; h += 1) $('auto-heure').append(el('option', { value: h }, `${h} h`));
  $('formulaire-auto').addEventListener('submit', (e) => void enregistrerAuto(e));
  $('formulaire-auto').addEventListener('input', mettreAJourDialogue);
  $('auto-annuler').addEventListener('click', () => $('dialogue-auto').close());
  $('auto-supprimer').addEventListener('click', () => void supprimerAuto());
  $('nouveau-prevu').addEventListener('click', () => ouvrirDialogueAuto('prevu', null, null));
  $('msg-ecran').addEventListener('change', mettreAJourApercu);
  $('formulaire-versions').addEventListener('submit', (e) => void enregistrerVersions(e));
  $('telecharger-notes').addEventListener('click', (e) => void telecharger('/admin/export/notes.csv',
    `wasse-notes-${new Date().toISOString().slice(0, 10)}.csv`, e.currentTarget));
  $('telecharger-voix').addEventListener('click', (e) => void telecharger('/admin/export/voix.csv',
    `wasse-voix-${new Date().toISOString().slice(0, 10)}.csv`, e.currentTarget));
  for (const id of ['msg-groupe', 'msg-commune', 'msg-absents', 'msg-plateforme']) {
    $(id).addEventListener('input', mettreAJourVisesBientot);
  }
  for (const id of ['msg-titre', 'msg-texte']) $(id).addEventListener('input', mettreAJourApercu);
  $('nouvelle-actualite').addEventListener('click', () => ouvrirFormulaireActualite(null));
  $('act-annuler').addEventListener('click', fermerFormulaireActualite);
  $('formulaire-actualite').addEventListener('submit', (e) => void enregistrerActualite(e));
  for (const id of ['act-titre', 'act-texte', 'act-action', 'act-libelle', 'act-url', 'act-epinglee']) {
    $(id).addEventListener('input', apercuActualite);
  }
  for (const b of document.querySelectorAll('#onglets-interpretes [role=tab]')) {
    b.addEventListener('click', () => { ongletInterpretes = b.dataset.onglet; montrerInterpretes(); });
  }
  $('filtre-interpretes').addEventListener('change', (e) => { filtresInterpretes[ongletInterpretes] = e.target.value; montrerInterpretes(); });
  window.addEventListener('hashchange', () => void charger());
  void charger();
  setInterval(() => { if (lireCle() && !document.hidden && pageCourante() === 'aujourdhui') void charger(true); }, 5 * 60 * 1000);
});
