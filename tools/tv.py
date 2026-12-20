"""Descarga la programación de fútbol en TV en España (futbolenlatv.es) y la guarda como JSON
para la app: rama tv-data -> tv.json"""
import json, os, re, sys, urllib.request, datetime
from bs4 import BeautifulSoup

out = sys.argv[1] if len(sys.argv) > 1 else 'out'
os.makedirs(out, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124 Mobile Safari/537.36'}
COMPS = {'la-liga', 'segunda-division-espana', 'liga-campeones', 'europa-league', 'uefa-europa-conference-league',
         'premier-league', 'ligue-1', 'bundesliga', 'calcio-serie-a', 'copa-del-rey', 'supercopa-espana',
         'fa-cup', 'football-league-cup', 'copa-italia', 'dfb-pokal', 'copa-francia', 'supercopa-italia',
         'mundial-de-clubes', 'supercopa-europa', 'copa-intercontinental'}
SKIP = re.compile(r'\bBar\b|Dispositivos|FootballClub|por confirmar|SIN TV|LaLiga TV M\d|\bHDR\b|UHD', re.I)

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return r.read().decode('utf-8', 'replace')

def clean(c):
    c = re.sub(r':\s*VER PARTIDO.*$', '', c, flags=re.I)
    c = re.sub(r'\((Ver|Acceder)[^)]*\)', '', c, flags=re.I)
    c = re.sub(r'\s+', ' ', c).strip()
    return c

def provider(c):
    u = c.upper()
    if u.startswith('M+') or 'MOVISTAR' in u or 'LALIGA TV HYPERMOTION' in u or 'PRIMERA FEDERACI' in u: return 'movistar'
    if 'DAZN' in u: return 'dazn'
    if 'ORANGE' in u: return 'orange'
    if 'TELEDEPORTE' in u or 'RTVE' in u or u.startswith('LA 1') or u == 'LA1': return 'rtve'
    if 'GOL' in u.split() or u.startswith('GOL'): return 'gol'
    if 'DISNEY' in u or 'ESPN' in u: return 'disney'
    return 'otro'

def parse(html):
  s = BeautifulSoup(html, 'html.parser')
  matches = []
  for td in s.select('td.canales'):
      tr = td.find_parent('tr')
      if tr is None: continue
      sd = td.select_one('meta[itemprop=startDate]')
      url = td.select_one('meta[itemprop=url]')
      h = tr.select_one('td.local span[title]')
      a = tr.select_one('td.visitante span[title]')
      if not (sd and h and a): continue
      comp = url['content'].rstrip('/').split('/')[-1] if url else ''
      if comp not in COMPS: continue
      raw = [li.get('title') or li.get_text(' ', strip=True) for li in td.select('ul.listaCanales li')]
      chans, seen = [], set()
      for c in raw:
          if not c or SKIP.search(c): continue
          c = clean(c)
          if c and c not in seen:
              seen.add(c); chans.append({'n': c, 'p': provider(c)})
      matches.append({'t': sd['content'] + 'Z', 'c': comp, 'h': h['title'], 'a': a['title'], 'ch': chans})

  return matches

# La web a veces devuelve una página sin la programación: se reintenta varias veces
import time
matches = []
for intento in range(4):
    try:
        matches = parse(get('https://www.futbolenlatv.es/'))
    except Exception as e:
        print('error', e)
    if len(matches) >= 5: break
    time.sleep(25)

# Se conservan los partidos aún pendientes de la versión anterior que no hayan salido ahora
try:
    prev = json.loads(get('https://raw.githubusercontent.com/Vleick/futbol-live/tv-data/tv.json?t=%d' % time.time())).get('matches', [])
except Exception:
    prev = []
now = datetime.datetime.now(datetime.timezone.utc)
keys = {(m['h'], m['a'], m['t'][:10]) for m in matches}
for m in prev:
    try:
        t = datetime.datetime.fromisoformat(m['t'].replace('Z', '+00:00'))
    except Exception:
        continue
    if t > now - datetime.timedelta(hours=3) and (m['h'], m['a'], m['t'][:10]) not in keys:
        matches.append(m)
matches.sort(key=lambda m: m['t'])

json.dump({'updated': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'matches': matches},
          open(os.path.join(out, 'tv.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(matches), 'partidos')
