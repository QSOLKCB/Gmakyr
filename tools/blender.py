# SPDX-License-Identifier: Apache-2.0
"""Build a new, editable Blender blockout from an admitted project."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

def build(source, destination):
    tools=Path(__file__).resolve().parent
    if destination.suffix!='.blend' or destination.exists():
        raise ValueError('Choose a fresh .blend file')
    with tempfile.TemporaryDirectory() as tmp:
        plan=Path(tmp)/'geometry.json'
        output=Path(tmp)/'level.blend'
        subprocess.run(['bun',tools/'gm.js','geometry',source,plan],check=True,timeout=30)
        subprocess.run(['blender','--background','--factory-startup','--disable-autoexec',
                        '--threads','2','--python-exit-code','1','--python',tools/'scene_worker.py',
                        '--',plan,output],check=True,timeout=120)
        if not 12<output.stat().st_size<=128*1024*1024:
            raise ValueError('Invalid Blender output size')
        data=output.read_bytes()
        if not data.startswith(b'BLENDER'):
            raise ValueError('Blender header missing')
        with destination.open('xb') as f:
            f.write(data)
        print(json.dumps({'project':json.loads(plan.read_bytes())['base'],
                          'blendSha256':hashlib.sha256(data).hexdigest()}))

if __name__=='__main__':
    build(Path(sys.argv[1]),Path(sys.argv[2]))
