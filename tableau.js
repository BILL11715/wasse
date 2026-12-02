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

function lireCle() {
  try { return localStorage.getItem(CLE_STOCKEE) || ''; } catch { return ''; }
}
function garderCle(cle) {
  try { localStorage.setItem(CLE_STOCKEE, cle); } catch { /* navigateur privé : la clé sera redemandée */ }
}
function oublierCle() {
  try { localStorage.removeItem(CLE_STOCKEE); } catch { /* rien */ }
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

  const voix = $('voix');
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

// --- Chargement --------------------------------------------------------------------------------------------

function demanderCle(message) {
  $('tableau').hidden = true;
  $('ecran-cle').hidden = false;
  $('erreur-cle').hidden = !message;
  $('erreur-cle').textContent = message || '';
  $('cle').focus();
}

async function charger() {
  const cle = lireCle();
  if (!cle) {
    demanderCle();
    return;
  }
  $('ecran-cle').hidden = true;
  $('tableau').hidden = false;
  $('maj').textContent = 'Chargement…';
  void disponibilite();
  try {
    const reponse = await fetch(`${SERVEUR}/tableau-de-bord/donnees`, { headers: { 'X-Cle-Tableau': cle }, cache: 'no-store' });
    if (reponse.status === 401) {
      oublierCle();
      demanderCle('Cette clé n’est pas la bonne.');
      return;
    }
    if (!reponse.ok) throw new Error(`réponse ${reponse.status}`);
    const d = await reponse.json();
    montrerServeur(d);
    montrerChiffres(d);
    $('maj').textContent = `Mis à jour à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  } catch (erreur) {
    $('etat-serveur').innerHTML = '<span class="pastille ko">Injoignable</span>';
    $('detail-serveur').textContent = 'Le serveur ne répond pas. Les chiffres reviendront quand il répondra.';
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
  void charger();
  setInterval(() => { if (lireCle() && !document.hidden) void charger(); }, 5 * 60 * 1000);
});
