/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// Browser regression test against the disposable Nextcloud 35 CI installation.
// No real account, production calendar, or health data is used.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');


(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    httpCredentials: { username: 'ci-admin', password: 'test-admin-only' },
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const base = 'http://127.0.0.1:18080';
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  try {
    const response = await page.goto(base + '/index.php/apps/headache/', {
      waitUntil: 'domcontentloaded',
      timeout: 45000,
    });
    assert.equal(response.status(), 200, 'App page or login must respond with HTTP 200');
    // Nextcloud accepts HTTP Basic for the API, but a browser page may redirect
    // to the interactive login form. Exercise the real login flow with CI credentials.
    if (page.url().includes('/login') || await page.locator('input[name="user"]').count()) {
      await page.locator('input[name="user"]').fill('ci-admin');
      await page.locator('input[name="password"]').fill('test-admin-only');
      await page.locator('button[type="submit"], input[type="submit"]').first().click();
    }
    await page.locator('#app:not([hidden])').waitFor({ timeout: 30000 });
    await page.waitForFunction(() => /^\d{4}-\d{2}-\d{2}$/.test(document.querySelector('#d')?.value || ''), null, { timeout: 30000 });
    assert.equal(await page.locator('#t-h').isVisible(), true, 'day tab visible');
    assert.equal(await page.locator('#t-a').isVisible(), false, 'attack tab initially hidden');
    page.setDefaultTimeout(15000);
    await page.locator('[data-t="e"]').click();
    page.on('dialog',async dialog=>{console.log(dialog.message().slice(0,160));await dialog.accept()});
    for(const created of [1,0]){
      await page.locator('#syncNow').click();
      await page.locator('#syncStatus').filter({hasText:created+' neu'}).waitFor();
    }
    await page.locator('#emotionTabEnabled').check();
    await page.locator('[data-t="m"]').waitFor({state:'visible'});
    for(const width of [1280,390]){
      await page.setViewportSize({width,height:820});
      for(const tab of ['h','a','s','m','e']){
        await page.locator('[data-t="'+tab+'"]').click();
        await page.locator('#t-'+tab).waitFor({state:'visible'});
      }
    }
    const downloading=page.waitForEvent('download');
    await page.locator('#backupAllJson').click();
    const file=await (await downloading).path();
    const data=JSON.parse(await fs.readFile(file,'utf8'));
    assert.equal(data.schema,'headache-complete-v1');
    assert.equal(data.diary.attacks.length,1);
    assert.equal(Object.keys(data.diary.days).length,1);
    const second=await browser.newContext({httpCredentials:{username:'ci-second',password:'test-second-only'},locale:'de-DE'});
    const target=await second.newPage();
    target.setDefaultTimeout(25000);
    await target.goto(base+'/index.php/apps/headache/');
    if(target.url().includes('/login')||await target.locator('input[name="user"]').count()){
      await target.locator('input[name="user"]').fill('ci-second');
      await target.locator('input[name="password"]').fill('test-second-only');
      await target.locator('button[type="submit"],input[type="submit"]').first().click();
    }
    await target.locator('#app:not([hidden])').waitFor();
    await target.locator('[data-t="e"]').click();
    target.on('dialog',dialog=>dialog.accept());
    await target.locator('#restoreAllFile').setInputFiles({name:'diary.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await target.locator('#restoreAllStatus').filter({hasText:'Import abgeschlossen'}).waitFor().catch(async err=>{
      console.error(await target.locator('#restoreAllStatus').textContent());
      throw err;
    });
    assert.deepEqual(errors,[]);
    console.log('Both layouts, five tabs, export and restore passed');
  } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
