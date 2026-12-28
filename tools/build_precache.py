"""Writes precache.js for the app and the proof page. Run after changing any file in docs."""
import hashlib, json, pathlib
docs = pathlib.Path(__file__).resolve().parent.parent / 'docs'

def build(root, outside=()):
    files = {}
    for path in sorted(root.rglob('*')):
        name = path.relative_to(root).as_posix()
        if not path.is_file() or path.name.startswith('.') or name in {'precache.js', 'sw.js', 'icons/icon.svg'}:
            continue
        if any(name.startswith(folder) for folder in outside):
            continue
        files[name] = hashlib.sha256(path.read_bytes()).hexdigest()
    # sw.js is part of the version, so changing it also makes a new cache
    version = hashlib.sha256((json.dumps(files) + (root / 'sw.js').read_text()).encode()).hexdigest()[:10]
    (root / 'precache.js').write_text('self.PRECACHE = ' + json.dumps({'version': version, 'files': files}, indent=1) + ';\n')
    print(root.name, version, len(files), 'files')

build(docs, outside=('proof/',))
build(docs / 'proof')
