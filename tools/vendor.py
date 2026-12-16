# SPDX-License-Identifier: Apache-2.0
"""Verify offline dependencies, optionally restore from pinned local checkouts."""
from pathlib import Path
import hashlib, json, re, subprocess, sys

ROOT = Path(__file__).resolve().parents[1]
VENDOR = ROOT/'vendor'
PINS = {
    "VANILLAJS": "65067e422c6646bc275405f45dafca6634e5b795",
    "FPSJS": "7416422c80a6f191c787ea2719b1db9302bd695adb513f71ffbd88508e785c7c",
    "FOUNDRY": "96b1f0d8cc7b38ad8051a9030cabc91837015e22"
}
ENTRIES = {
    'FPSJS': ['modules/sdk/index.js','LICENSE','NOTICE','vendor/vanillajs/LICENSE','vendor/vanillajs/NOTICE'],
    'VANILLAJS': ['modules/chunk-grid/index.js','modules/chip-audio/index.js','LICENSE','NOTICE'],
    'FOUNDRY': ['sdk/palette.js','LICENSE']
}

def run(parent=None):
    data = {}
    for name, commit in PINS.items():
        source = parent/name if parent else VENDOR/name
        if parent and subprocess.check_output(['git','-C',source,'rev-parse','HEAD'],text=True).strip()!=commit:
            raise ValueError(name+' commit mismatch')
        todo = list(ENTRIES[name])
        while todo:
            path = todo.pop()
            key = name+'/'+path
            if key in data:
                continue
            if parent:
                raw = subprocess.check_output(['git','-C',source,'show',commit+':'+path])
                (VENDOR/key).parent.mkdir(parents=True,exist_ok=True)
                (VENDOR/key).write_bytes(raw)
            raw = (VENDOR/key).read_bytes()
            data[key] = hashlib.sha256(raw).hexdigest()
            if path.endswith('.js'):
                for spec in re.findall(r"""(?:from|import)\s*['"]([^'"]+)['"]""",raw.decode()):
                    if not spec.startswith('.'):
                        raise ValueError(spec)
                    todo.append(str((source/path).parent.joinpath(spec).resolve().relative_to(source.resolve())))
    lock = {'commits':PINS,'sha256':data}
    output = VENDOR/'lock.json'
    if parent:
        output.write_text(json.dumps(lock,indent=2,sort_keys=True)+'\n')
    if lock != json.loads(output.read_text()) or set(data)!={str(p.relative_to(VENDOR)) for p in VENDOR.rglob('*') if p.is_file() and p!=output}:
        raise ValueError('Vendor inventory or digest mismatch')
    print('Verified',len(data),'pinned files')

if __name__ == '__main__':
    run(Path(sys.argv[1]) if len(sys.argv)>1 else None)
