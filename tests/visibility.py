# SPDX-License-Identifier: Apache-2.0
"""Compare actual WebGL frames from the same views, with and without portals."""
import json
import os
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
from browser import server


def test(browser, url):
    page = browser.new_page(viewport={'width': 960, 'height': 640})
    page.goto(url)
    results = page.evaluate("""async ops => {
      const {WorldView}=await import('./src/world-view.js');
      const {compileWorld}=await import('./src/compiler.js');
      const {orientation}=await import('./vendor/FPSJS/modules/sdk/index.js');
      const {starter}=await import('./src/starter.js');
      const {edit}=await import('./src/project.js');
      const p=edit(starter(true),ops),compiled=await compileWorld(p);
      const canvas=document.createElement('canvas');
      document.body.replaceChildren(canvas);
      const v=new WorldView(canvas,p.scene,compiled),gl=v.renderer.gl;
      const entry=[-3,1.59,7,0,0];
      function frame([x,y,z,yaw,pitch],ticks=0){
        v.draw([x,y,z],orientation(yaw,pitch),ticks);
        if(v.shadowError)throw Error(v.shadowError);
        const pixels=new Uint8Array(canvas.width*canvas.height*4);
        gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL draw failed');
        return pixels;
      }
      function changed(a,b){
        let n=0;
        for(let i=0;i<a.length;i+=4)if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2])n++;
        return n;
      }
      const views=[entry,[1,1.59,6,0,0],[-3,1.59,2.02,0,0],[-3,1.59,1.99,.7,-.3],
        [-3,1.59,2,Math.PI,0],[3,1.59,-3,Math.PI,-.2],[-10,1.59,-1,-1.5,.1],
        [0,1.59,-7,Math.PI,0],[6,1.59,5,1.1,.6],[2,9,8,.3,-.8],
        [-6,3.8,6,-.8,.14],[0,-1,7,0,.45],[14,8,0,1.57,-.55]];
      const rejected=[];
      function compare(pose){
        v.culling=false;
        const baseline=frame(pose);
        v.culling=true;
        const diff=changed(baseline,frame(pose));
        if(diff)throw Error('Portal mismatch at '+pose+' in '+diff+' pixels');
      }
      for(const pose of views){
        compare(pose);
        rejected.push(v.rejected);
      }
      // Low resolution amplifies subpixel differences at grazing edges.
      // Include elevated, inside, outside and below-floor viewing positions.
      canvas.style.width='400px';canvas.style.height='225px';
      for(const pose of views)compare(pose);
      let seed=7;
      const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
      for(let n=0;n<240;n++){
        compare([random()*26-13,n%2?1.59:random()*7,random()*20-10,random()*6.28,random()*2.4-1.2]);
      }
      if(!rejected[0]||!rejected[1])throw Error('No triangles rejected');
      if(v.shadows.updates!==1)throw Error('Camera motion rebuilt depth map');
      const start=frame(entry),later=frame(entry,900);
      const moving=changed(start,later);
      if(moving<500||changed(start,frame(entry,0)))throw Error('Sun movement or replay failed');
      v.shadowSize=512;
      frame(entry);
      if(v.shadows.size!==512)throw Error('Shadow resize failed');
      v.setRelays(1);
      frame(entry);
      if(v.shadows.updates!==5)throw Error('Caster change ignored');
      v.shadowSize=0;
      frame(entry);
      if(v.shadows.updates!==5)throw Error('Baked mode rendered a depth pass');
      v.dispose();
      // This suspended panel is completely behind the eye. Its projected
      // shadow crosses the centre of the floor as the light turns.
      const panel=edit(starter(true),[
        {op:'asset',asset:{id:'panel',boxes:[{center:[0,3,0],size:[3,.2,2],material:'steel'}],splats:[]}},
        {op:'place',instance:{id:'a',asset:'panel',at:[0,0,1.3],turn:0,scale:1}}
      ]);
      const back=new WorldView(canvas,panel.scene,await compileWorld(panel));
      const pixel=new Uint8Array(4);
      function brightness(angle){
        back.sun=angle;
        back.draw([0,1.59,0],orientation(0,-.54));
        gl.readPixels(200,112,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        return pixel[0]+pixel[1]+pixel[2];
      }
      const shaded=brightness(0),lit=brightness(180);
      if(lit-shaded<40)throw Error('Missing offscreen shadow '+shaded+' / '+lit);
      back.dispose();
      // Force a device without a usable shadow framebuffer. Its baked path
      // must still render with the original WebGL renderer.
      const other=new WorldView(canvas,p.scene,compiled);
      gl.checkFramebufferStatus=()=>gl.FRAMEBUFFER_UNSUPPORTED;
      other.draw(entry.slice(0,3),orientation(0,0));
      if(!other.shadowError||gl.getParameter(gl.FRAMEBUFFER_BINDING)!==null||gl.getError())
        throw Error('Baked fallback failed');
      other.dispose();
      return {views:views.length*2+240,rejected,moving,shaded,lit};
    }""", json.loads(Path('examples/lightwell.json').read_text()))
    print('PASS portal pixel parity and moving shadows', results)
    page.close()


if __name__ == '__main__':
    with server(0) as http, sync_playwright() as pw:
        Thread(target=http.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                     args=['--enable-unsafe-swiftshader'])
        try:
            test(browser, f'http://127.0.0.1:{http.server_port}/')
        finally:
            browser.close()
            http.shutdown()
