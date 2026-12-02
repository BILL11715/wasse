"""Le robot de disponibilité : demande /sante au serveur de Wassè et ajoute une ligne à disponibilite.csv.

Lancé par GitHub Actions toutes les 15 minutes (.github/workflows/disponibilite.yml), sans rien installer.
Une ligne : l'heure (UTC), 1 si le serveur répond « prêt » (200) en moins de 20 s, sinon 0, et la durée en ms.
Seules les 40 dernières journées sont gardées.
"""
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

ADRESSE = 'https://82-70-229-144.sslip.io/sante'
FICHIER = 'disponibilite.csv'
JOURS_GARDES = 40


def verifier() -> tuple[int, int]:
    debut = time.perf_counter()
    try:
        with urllib.request.urlopen(urllib.request.Request(ADRESSE, headers={'User-Agent': 'wasse-disponibilite'}),
                                    timeout=20) as reponse:
            ok = int(reponse.status == 200)
    except (urllib.error.URLError, TimeoutError, OSError):
        ok = 0
    return ok, round((time.perf_counter() - debut) * 1000)


def main() -> None:
    maintenant = datetime.now(timezone.utc)
    ok, duree = verifier()
    if not ok:  # une seconde chance, pour ne pas compter une simple coupure du réseau de GitHub
        time.sleep(20)
        ok, duree = verifier()
    limite = (maintenant - timedelta(days=JOURS_GARDES)).isoformat(timespec='minutes')
    try:
        with open(FICHIER, encoding='utf-8') as f:
            lignes = f.read().splitlines()
    except FileNotFoundError:
        lignes = []
    entete = 'quand,ok,duree_ms'
    gardees = [l for l in lignes[1:] if l and l.split(',', 1)[0] >= limite]
    gardees.append(f"{maintenant.isoformat(timespec='minutes')},{ok},{duree}")
    with open(FICHIER, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join([entete, *gardees]) + '\n')
    print('serveur', 'prêt' if ok else 'INDISPONIBLE', duree, 'ms')


if __name__ == '__main__':
    main()
