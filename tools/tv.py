"""Descarga la programación de fútbol en TV en España (futbolenlatv.es) y la guarda como JSON."""
import json, os, re, sys, urllib.request, datetime

out = sys.argv[1] if len(sys.argv) > 1 else 'out'
os.makedirs(out, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124 Mobile Safari/537.36'}

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return r.read().decode('utf-8', 'replace')

html = get('https://www.futbolenlatv.es/')
open(os.path.join(out, 'raw.html'), 'w').write(html)
json.dump({'updated': datetime.datetime.utcnow().isoformat() + 'Z', 'matches': []}, open(os.path.join(out, 'tv.json'), 'w'))
