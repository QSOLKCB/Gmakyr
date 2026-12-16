# SPDX-License-Identifier: Apache-2.0
"""Run from the checkout being measured. Report timings, never gate on machine speed."""
import hashlib
import json
import os
from pathlib import Path
from statistics import median
import sys
from threading import Thread

from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, str(Path.cwd() / 'tools'))
from serve import server


def measure(browser, url):
    page = browser.new_page(viewport={'width': 1366, 'height': 830})
    page.goto(url)
    expect(page.locator('#report')).to_contain_text('Connected')
    cdp = page.context.new_cdp_session(page)
    events = []
    cdp.on('Tracing.dataCollected', lambda batch: events.extend(batch['value']))
    cdp.send('Tracing.start', {'categories': 'devtools.timeline,v8',
                               'transferMode': 'ReportEvents'})
    samples = []
    for n in range(5):
        page.click('[data-tab=scene]')
        sample = page.evaluate("""() => {
          const watch = new MutationObserver(()=>{});
          watch.observe(document.body,{subtree:true,childList:true});
          const items = document.querySelectorAll('#tree button');
          const start = performance.now();
          for(let i=0;i<50;i++) items[i%items.length].click();
          const middle = performance.now();
          for(let i=0;i<12;i++){
            const name = document.querySelector('#name');
            name.value = 'Freight '+i;
            name.dispatchEvent(new Event('change'));
          }
          const end = performance.now();
          const nodes = watch.takeRecords().reduce((n,r)=>n+r.addedNodes.length,0);
          watch.disconnect();
          return {selectionMs:middle-start,renameMs:end-middle,addedNodes:nodes};
        }""")
        page.click('[data-tab=sound]')
        with page.expect_download() as dl:
            sample['exportDispatchMs'] = page.evaluate("""()=>{
              const start=performance.now();
              document.querySelector('#wav').click();
              return performance.now()-start;
            }""")
        data = dl.value.path().read_bytes()
        assert hashlib.sha256(data).hexdigest() == 'c2e3738108d4be7e9ca6203c6e7d7019215a43527611e6259049743cdff6315f'
        samples.append(sample)
    done = []
    cdp.on('Tracing.tracingComplete', lambda info: done.append(info))
    cdp.send('Tracing.end')
    for _ in range(200):
        if done:
            break
        page.wait_for_timeout(25)
    assert done, 'Trace did not finish'
    # Exclude worker, browser and concurrent helper threads.
    renderers = {(e['pid'], e['tid']) for e in events
                 if e['name']=='thread_name' and e['args']['name']=='CrRendererMain'}
    collections = [e for e in events if (e['pid'], e['tid']) in renderers
                   and e['name'] in ('MinorGC','MajorGC') and e['ph']=='X']
    print(json.dumps({
        'chromium': browser.version, 'rounds': len(samples), 'workersAtEnd': len(page.workers),
        'median': {k: round(median(r[k] for r in samples), 2) for k in samples[0]},
        'rendererGCEvents': len(collections) if renderers else None,
        'rendererGCEventMs': round(sum(e['dur'] for e in collections)/1000, 2) if renderers else None
    }, indent=2))
    page.close()


if __name__ == '__main__':
    with server(0) as http, sync_playwright() as pw:
        Thread(target=http.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--enable-unsafe-swiftshader'])
        try:
            measure(browser,f'http://127.0.0.1:{http.server_port}/')
        finally:
            browser.close()
            http.shutdown()
