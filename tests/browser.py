# SPDX-License-Identifier: Apache-2.0
"""Launch the actual loopback editor with a fresh Chromium profile."""
import hashlib
import json
import os
from pathlib import Path
import sys
from threading import Thread
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from serve import server

def download(page,button):
    with page.expect_download() as result:
        page.click('#'+button)
    return result.value.path().read_bytes()

def test(browser,url):
    errors=[]
    page=browser.new_page(viewport={'width':1366,'height':830})
    page.set_default_timeout(8000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.on('request',lambda r:errors.append(r.url) if not r.url.startswith((url,'blob:')) else None)
    page.goto(url)
    expect(page.locator('#count')).to_have_text('20')
    expect(page.locator('#report')).to_contain_text('Connected')
    expect(page.locator('#compute')).to_have_attribute('data-mode','worker')
    assert page.request.get(url+'.git/config').status==404
    # A scene rename must leave unrelated controls and the canvas backing store intact.
    assert page.evaluate('''()=>{
      const before=['#tracker i','#env00','#palette button','#tree button'].map(s=>document.querySelector(s));
      const watch=new MutationObserver(()=>{});
      watch.observe(document.querySelector('#plan'),{attributes:true,attributeFilter:['width','height']});
      const name=document.querySelector('#name');
      for(const title of ['Dock','Freight Exchange']){
        name.value=title;name.dispatchEvent(new Event('change'));
      }
      document.querySelector('#tree button').click();
      const ok=!watch.takeRecords().length&&before.every(n=>n.isConnected);
      watch.disconnect();return ok;
    }''')
    original=download(page,'save')
    page.click('[data-asset=crate]')
    page.locator('#plan').click(position={'x':175,'y':180})
    expect(page.locator('#count')).to_have_text('21')
    page.click('#undo')
    assert download(page,'save')==original
    page.click('#redo')
    expect(page.locator('#count')).to_have_text('21')
    page.click('#undo')
    expect(page.locator('#report')).to_contain_text('60 boxes')
    page.click('#orbitMode')
    assert page.locator('#view').evaluate("el => !!el.getContext('webgl')")
    page.click('#planMode')
    page.click('[data-tab=agent]')
    page.click('#example')
    page.click('#review')
    expect(page.locator('#accept')).to_be_enabled()
    expect(page.locator('#title')).to_have_text('Freight Exchange')
    page.click('#accept')
    expect(page.locator('#title')).to_have_text('Night Freight')
    page.click('[data-tab=agent]')
    page.click('#review')
    expect(page.locator('#status')).to_contain_text('Stale')
    expect(page.locator('#accept')).to_be_disabled()
    page.click('#undo')
    page.click('[data-tab=events]')
    page.click('#addRule')
    page.click('#applyRules')
    assert len(json.loads(download(page,'save'))['events'])==8
    page.click('#undo')
    page.click('[data-tab=sound]')
    page.click('#listen')
    # Stop during a render. The following export still has to finish.
    page.click('#silence')
    page.click('#speak')
    track=hashlib.sha256(download(page,'wav')).hexdigest()
    voice=hashlib.sha256(download(page,'voiceWav')).hexdigest()
    expect(page.locator('#synthesis')).to_have_attribute('data-mode','worker')
    assert track=='c2e3738108d4be7e9ca6203c6e7d7019215a43527611e6259049743cdff6315f'
    assert voice=='b7cbcda5187511ceaeff30adf701ed6867a176151296ad3323d5670545d3339b'
    # Rapid exports reuse the workers. Stopping playback must leave exports intact.
    with page.expect_download() as pending:
        assert page.evaluate('''()=>{
          const button=document.querySelector('#wav');
          button.click();document.querySelector('#silence').click();
          return button.disabled;
        }''')
    assert hashlib.sha256(pending.value.path().read_bytes()).hexdigest()==track
    assert len(page.workers)==2
    page.fill('#env00','8')
    assert hashlib.sha256(download(page,'wav')).hexdigest()!=track
    page.click('[data-tab=scene]')
    if os.environ.get('FOUNDRY_FIXTURE'):
        fixture=Path(os.environ['FOUNDRY_FIXTURE'])
        page.click('summary')
        page.fill('#pin','da55e90a7b3181d85c8ec7ab9198298f47d9c6589e9aafaa4c283a456725e957')
        page.set_input_files('#package',[fixture/'manifest.json',fixture/'level-0.glb'])
        page.click('#verify')
        expect(page.locator('#item')).to_contain_text('NOT REVIEWED')
        page.click('#proxy')
        expect(page.locator('[data-asset=proxy-1]')).to_be_visible()
        print('Verified FOUNDRY synthetic fixture and box creation')
    sample=json.loads(original)
    sample['scene'].update(instances=[],spawn=[0,3],relays=[[0,2]],exit=[0,1.5])
    page.set_input_files('#file',{'name':'walk.json','mimeType':'application/json','buffer':json.dumps(sample).encode()})
    expect(page.locator('#count')).to_have_text('0')
    assert json.loads(download(page,'export'))==sample['scene']
    page.click('#play')
    expect(page.locator('#hud')).to_contain_text('0/1 relays')
    page.keyboard.press('e')
    expect(page.locator('#hud')).to_contain_text('250 pts')
    page.keyboard.press('e')
    expect(page.locator('#hud')).to_contain_text('extracted')
    expect(page.locator('#status')).to_contain_text('replay verified')
    page.keyboard.press('Escape')
    expect(page.locator('#plan')).to_be_visible()
    page.set_viewport_size({'width':390,'height':844})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    expect(page.locator('#compute')).to_have_attribute('data-mode','worker')
    assert not errors,errors
    print('PASS',browser.version,'edit / history / WebGL / proposals / events / WAV parity / play / replay / mobile width')
    page.close()

    fallback=browser.new_page()
    fallback.add_init_script('window.Worker=undefined')
    fallback.goto(url)
    expect(fallback.locator('#report')).to_contain_text('Connected')
    expect(fallback.locator('#compute')).to_have_attribute('data-mode','local')
    fallback.click('[data-tab=sound]')
    assert hashlib.sha256(download(fallback,'voiceWav')).hexdigest()==voice
    expect(fallback.locator('#synthesis')).to_have_attribute('data-mode','local')
    assert not fallback.workers
    fallback.close()
    print('PASS worker dispatch, cancellation, DOM reuse and local fallback')

if __name__=='__main__':
    with server(0) as http,sync_playwright() as pw:
        Thread(target=http.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--enable-unsafe-swiftshader'])
        try:
            test(browser,f'http://127.0.0.1:{http.server_port}/')
        finally:
            browser.close()
            http.shutdown()
