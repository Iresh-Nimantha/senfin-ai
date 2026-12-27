const {chromium}=require('playwright'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({channel:'msedge'});
try{
 const p=await b.newPage({viewport:{width:1440,height:960}});
 await p.route(/^https?:/,r=>r.abort());
 await p.goto(pathToFileURL(__dirname+'/Senfin-UI-gallery.html').href);
 const cards=p.locator('.card');assert.equal(await cards.count(),78);
 await p.locator('input').fill('English first name');assert.equal(await cards.count(),1);
 await cards.first().click();await p.locator('dialog img').evaluate(el=>el.decode());
 await p.getByText('Zoom',{exact:true}).click();await p.keyboard.press('Escape');
 await p.getByText('Reset',{exact:true}).click();await p.locator('select').selectOption('7');assert.equal(await cards.count(),8);
 await cards.first().click();await p.keyboard.press('ArrowRight');console.log(await p.locator('dialog b').innerText());
 await p.keyboard.press('Escape');await p.setViewportSize({width:390,height:844});
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));console.log('Passed');
}finally{await b.close()}
})();
