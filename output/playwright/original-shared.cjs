const fs=require('node:fs');
module.exports=function(page){
 const btn=name=>page.getByRole('button',{name,exact:true});
 const click=async name=>btn(name).first().click();
 async function snap(id){
  await page.mouse.move(1,1);
  await page.waitForTimeout(550);
  await page.screenshot({path:'docs/phase28/before-'+id+'.png',animations:'disabled'});
  fs.writeFileSync(__dirname+'/original-'+id+'.txt',await page.locator('body').ariaSnapshot());
  console.log(id);
 }
 return {snap,btn,click};
}