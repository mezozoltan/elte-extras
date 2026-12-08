// Integration test against a downloaded copy of the real Stuki client.
// Set STUKI_BUNDLE_PATH to that JavaScript bundle. Every API call is intercepted.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const repository = path.resolve(__dirname, '..');

(async () => {
  if (!process.env.STUKI_BUNDLE_PATH) throw new Error('Set STUKI_BUNDLE_PATH to a local Stuki JavaScript bundle.');
  const bundle = fs.readFileSync(process.env.STUKI_BUNDLE_PATH, 'utf8');
  const browser = await chromium.launch({headless:true,
    ...(process.env.TEST_BROWSER_PATH ? {executablePath:process.env.TEST_BROWSER_PATH} : {})});
  try {
    const page = await browser.newPage();
    const saves = [], errors = [];
    let lastSaved = null, failSave = false;
    let listStatus = 200, accountStatus = 200;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://progalap.elte.hu/**', route => {
      if (route.request().url().includes('/assets/app.js')) return route.fulfill({contentType:'application/javascript',body:bundle});
      return route.fulfill({contentType:'text/html; charset=utf-8', body:'<!doctype html><html><body><div id="root"></div><script type="module" src="/stuki/assets/app.js"></script></body></html>'});
    });
    await page.route('https://webprogramozas.inf.elte.hu:*/**', route => {
      const request = route.request();
      const headers = {'access-control-allow-origin':'https://progalap.elte.hu','access-control-allow-credentials':'true','access-control-allow-headers':'Authorization,Content-Type,Accept'};
      if (request.method() === 'OPTIONS') return route.fulfill({status:204, headers});
      if (request.url().endsWith('/me')) return route.fulfill({status:accountStatus,headers, json:{user:{sub:'offline-test',neptun:'TEST'},accessToken:'offline-token'}});
      if (request.method() === 'POST' && request.url().endsWith('/structograms')) {
        const payload = request.postDataJSON(); saves.push(payload);
        if (failSave) return route.fulfill({status:503,headers,json:{error:'Offline test failure'}});
        lastSaved = {...payload,id:saves.length,uuid:`test-save-${saves.length}`,neptun:'TEST'};
        return route.fulfill({headers,json:lastSaved});
      }
      if (request.url().endsWith('/structograms')) return route.fulfill({status:listStatus,headers,json:lastSaved?[lastSaved]:[]});
      if (request.url().includes('/structograms/test-save-') && lastSaved) return route.fulfill({status:listStatus,headers,json:lastSaved});
      return route.fulfill({status:404,headers,json:{error:'Unexpected intercepted request'}});
    });
    await page.addInitScript({path:path.join(repository,'editor-offline.js')});
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded',() =>
      window.dispatchEvent(new CustomEvent('elte-extras-offline-setting',{detail:true}))));
    async function load(url) {
      await page.goto(url);
      await page.locator('#app .structogram').first().waitFor();
      await page.evaluate(() => {
        const original = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function(options) {
          const root = original.call(this,options);
          if (this.id === 'stuki-history-extension') window.testShadow = root;
          return root;
        };
        window.browser = {storage:{local:{get:async()=>({}),set:async()=>{}}}};
      });
      for (const file of ['model.js','content.js']) await page.addScriptTag({path:path.join(repository,file)});
    }
    const saveButton = () => page.getByRole('button',{name:/^Save/});
    async function addStatement() {
      await page.locator('.structogram-editor .noop').first().click();
      await page.locator('.elements .element').first().getByRole('button',{name:'↑',exact:true}).click();
      await page.waitForFunction(() => ![...document.querySelectorAll('#app header button')].find(b => /^Save/.test(b.textContent)).disabled);
    }

    await load('https://progalap.elte.hu/stuki/');
    assert.equal(await saveButton().isDisabled(),true);
    await page.keyboard.press('Control+s');
    assert.equal(saves.length,0);
    await addStatement();
    await page.keyboard.press('Control+z');
    await page.waitForFunction(() => [...document.querySelectorAll('#app header button')].find(b => /^Save/.test(b.textContent)).disabled);
    await page.keyboard.press('Control+y');
    await page.waitForFunction(() => ![...document.querySelectorAll('#app header button')].find(b => /^Save/.test(b.textContent)).disabled);
    await page.getByRole('button',{name:'History',exact:true}).click();
    await page.getByRole('button',{name:'Help',exact:true}).click();
    const helpLayout = await page.locator('#app .help').evaluate(el => ({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right,width:innerWidth}));
    assert.ok(helpLayout.left >= 330);
    assert.ok(helpLayout.right <= helpLayout.width + 1);
    await page.getByRole('button',{name:'Help',exact:true}).click();
    await page.getByRole('button',{name:'History',exact:true}).click();
    await saveButton().click();
    await page.waitForURL('**/?uuid=test-save-1');
    assert.equal(saves.length,1);
    assert.equal(saves[0].data.structograms[0].name,'Main');
    assert.equal(saves[0].data.structograms[0].showHeader,false);
    assert.equal(saves[0].prev_id,null);
    await saveButton().click();
    await page.waitForURL('**/?uuid=test-save-2');
    assert.equal(saves.length,2);
    assert.equal(saves[1].prev_id,1);
    assert.equal(saves[1].data.structograms[0].name,'Main');
    // Loaded documents also bypass first-save naming, including Ctrl+S.
    await load('https://progalap.elte.hu/stuki/?uuid=test-save-2');
    await page.keyboard.press('Control+s');
    await page.waitForURL('**/?uuid=test-save-3');
    assert.equal(saves[2].prev_id,2);
    // The History panel keeps its cached rows when ELTE rejects list and save calls.
    listStatus = 403;
    failSave = true;
    await load('https://progalap.elte.hu/stuki/');
    await addStatement();
    await saveButton().click();
    await page.waitForURL(/uuid=local-/);
    const localURL = page.url();
    assert.equal(await page.locator('#elte-extras-save-status').textContent(),'Helyben mentve');
    await page.getByRole('button',{name:'History',exact:true}).click();
    await page.waitForFunction(search => Array.from(testShadow.querySelectorAll('#list a')).some(a => new URL(a.href).search === search),new URL(localURL).search);
    await page.waitForFunction(() => testShadow.getElementById('status').textContent.includes('HTTP 403'));
    assert.equal(await page.evaluate(() => testShadow.querySelector('dialog')),null);
    const attempted = saves.length;
    accountStatus = 503;
    await load(localURL);
    await page.locator('.structogram-editor .statement').first().waitFor();
    await page.keyboard.press('Control+s');
    await page.waitForURL(url => url.href !== localURL && url.search.includes('uuid=local-'));
    assert.equal(saves.length,attempted,'Local-only session must never send a placeholder token');
    assert.deepEqual(errors,[]);
    console.log('PASS: unnamed Stuki saves, Ctrl+S, undo/redo, layout, server versions, fallback saves in History, and reopening and saving during an outage');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
