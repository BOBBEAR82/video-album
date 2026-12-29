#!/bin/zsh
# Tests the app in Safari on a booted iPhone simulator, from a temporary copy.
# Usage: tests/run.sh <simulator id> [big].  "big" makes one very large album instead.
# To run both at once, give the second its own simulator and port: PORT=8768 tests/run.sh <other id> big
# Exits non-zero unless every check passes.
set -u
ROOT=${0:A:h:h}; SIM=${1:?simulator id}; PART=${2:-flow}; PORT=${PORT:-8767}; T=$(mktemp -d)
cp -R $ROOT/docs/. $T/; cp $ROOT/tests/app-test.js $T/
python3 - $T <<'P'
import sys
p = sys.argv[1] + '/index.html'; s = open(p, encoding='utf-8').read()
open(sys.argv[1] + '/test.html', 'w', encoding='utf-8').write(s.replace('</body>', '<script type="module" src="app-test.js"></script></body>'))
open(sys.argv[1] + '/clear.html', 'w').write('''<!DOCTYPE html><script type=module>
for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
for (const k of await caches.keys()) await caches.delete(k);
await new Promise(r => { const q = indexedDB.deleteDatabase('video-album'); q.onsuccess = q.onerror = q.onblocked = r; });
location.replace('test.html?part=flow')</script>''')
P
python3 -m http.server $PORT --bind 127.0.0.1 --directory $T > $T/log 2>&1 & SERVER=$!
sed -i '' "s/part=flow/part=$PART/" $T/clear.html
trap "kill $SERVER; rm -rf $T" EXIT
for i in $(seq 30); do curl -s -o /dev/null localhost:$PORT/ && break; sleep .1; done
xcrun simctl terminate $SIM com.apple.mobilesafari 2>/dev/null
xcrun simctl openurl $SIM "http://localhost:$PORT/clear.html"
for i in $(seq $([ $PART = big ] && echo 800 || echo 600)); do grep -qE 'log\?(end|FAIL)' $T/log && break; sleep .5; done
python3 - $T/log <<'P'
import re, sys, urllib.parse
lines = [urllib.parse.unquote(m) for m in re.findall(r'log\?(\S+)', open(sys.argv[1]).read())]
print('\n'.join(lines))
bad = [l for l in lines if l.startswith(('BAD', 'FAIL'))]
ok = lines[-1:] == ['end'] and not bad
print(f"{'ALL PASSED' if ok else 'NOT PASSED'}: {sum(l.startswith('PASS') for l in lines)} passed, {len(bad)} failed")
sys.exit(not ok)
P
