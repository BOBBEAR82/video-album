"""Writes docs/proof/precache.js. Run after changing any file in docs/proof."""
import hashlib, json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent / 'docs' / 'proof'
skip = {'precache.js', 'sw.js', 'icons/icon.svg'}
files = {}
for path in sorted(root.rglob('*')):
    name = path.relative_to(root).as_posix()
    if path.is_file() and name not in skip and not path.name.startswith('.'):
        files[name] = hashlib.sha256(path.read_bytes()).hexdigest()
# sw.js is part of the version, so changing it also makes a new cache
version = hashlib.sha256((json.dumps(files) + (root / 'sw.js').read_text()).encode()).hexdigest()[:10]
(root / 'precache.js').write_text('self.PRECACHE = ' + json.dumps({'version': version, 'files': files}, indent=1) + ';\n')
print(version, len(files), 'files')
