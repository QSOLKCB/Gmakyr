# SPDX-License-Identifier: Apache-2.0
"""Compile, download, and play the actual single-file game offline."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from threading import Thread
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from serve import server
from browser import download


def game_test(browser,url,out):
    def cli(*args):
        subprocess.run(['bun','tools/gm.js',*args],check=True,stdout=subprocess.DEVNULL)
    errors=[]
    editor=browser.new_page()
    editor.on('pageerror',lambda e:errors.append(str(e)))
    editor.goto(url)
    expect(editor.locator('#report')).to_contain_text('Connected')
    editor.click('[data-tab=build]')
    editor.click('#compile')
    expect(editor.locator('#standalone')).to_be_enabled(timeout=15000)
    expect(editor.locator('#compute')).to_have_attribute('data-mode','worker')
    expect(editor.locator('#sectors')).to_have_text('12')
    manifest=json.loads(download(editor,'manifest'))
    editor.click('#preview')
    expect(editor.locator('#mode')).to_have_text('Baked preview')
    expect(editor.locator('#lighting')).to_be_visible()
    editor.uncheck('#culling')
    expect(editor.locator('#culled')).to_have_text('0 triangles skipped')
    editor.check('#culling')
    editor.select_option('#shadows','0')
    expect(editor.locator('#sun')).to_be_disabled()
    editor.select_option('#shadows','512')
    expect(editor.locator('#sun')).to_be_enabled()
    editor.locator('#sun').press('ArrowRight')
    editor.click('[data-tab=build]')
    game=out/'freight.html'
    game.write_bytes(download(editor,'standalone'))
    expect(editor.locator('#compute')).to_have_attribute('data-mode','worker')
    editor.click('[data-tab=scene]')
    editor.fill('#name','New revision')
    editor.locator('#name').press('Tab')
    editor.click('[data-tab=build]')
    expect(editor.locator('#standalone')).to_be_disabled()
    editor.close()

    base=out/'project.json'
    cli('new',base)
    cli('compile',base,out/'world.json')
    cli('build',base,out/'cli.html')
    cli('playtest',base,out/'pilot.json')
    assert json.loads((out/'world.json').read_bytes())['manifest']==manifest
    assert game.read_bytes()==(out/'cli.html').read_bytes(), 'Worker and CLI output differ'

    page=browser.new_page(offline=True,viewport={'width':800,'height':520})
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.on('request',lambda r:errors.append(r.url) if not r.url.startswith(('file:','blob:')) else None)
    page.goto(game.as_uri())
    expect(page.locator('#title')).to_have_text('Freight Exchange')
    for quality in ('low','baked','high'):
        page.click('#quality')
        expect(page.locator('#quality')).to_have_text('Shadows '+quality)
    page.click('#start')
    expect(page.locator('#hud')).to_be_visible()
    page.keyboard.down('w')
    expect(page.locator('#target')).not_to_contain_text('8.5 m')
    page.keyboard.up('w')
    page.keyboard.press('Escape')
    expect(page.locator('#label')).to_have_text('Paused')
    page.click('#start')
    expect(page.locator('#hud')).to_be_visible()
    page.click('#pause')
    page.click('#restart')
    expect(page.locator('#target')).to_contain_text('8.5 m')
    page.click('#pause')
    page.click('#demo')
    expect(page.locator('#label')).to_have_text('Extraction complete',timeout=90000)
    expect(page.locator('#brief')).to_contain_text('1000 pts')
    replay=download(page,'save')
    assert replay==(out/'pilot.json').read_bytes()
    print('PASS offline HTML',hashlib.sha256(game.read_bytes()).hexdigest(),
          'mesh',manifest['meshSha256'],'replay',hashlib.sha256(replay).hexdigest())
    page.close()
    assert not errors,errors


if __name__=='__main__':
    with server(0) as http,sync_playwright() as pw,tempfile.TemporaryDirectory() as tmp:
        Thread(target=http.serve_forever,daemon=True).start()
        b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--enable-unsafe-swiftshader'])
        try:
            from visibility import test as visibility_test
            visibility_test(b,f'http://127.0.0.1:{http.server_port}/')
            game_test(b,f'http://127.0.0.1:{http.server_port}/',Path(tmp))
        finally:
            b.close()
            http.shutdown()
