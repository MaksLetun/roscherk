import {test,expect} from '@playwright/test';
import {PDFDocument} from 'pdf-lib';
async function sample(page) {
 return page.locator('#signaturePreview').evaluate(async img=>{await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const {data}=ctx.getImageData(0,0,c.width,c.height);let empty=0,ink=0;for(let i=3;i<data.length;i+=4){if(data[i]===0)empty++;if(data[i]>100)ink++;}return {width:c.width,height:c.height,empty:empty/(c.width*c.height),ink};});
}
async function photo(page){
 const value=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=500;c.height=400;const x=c.getContext('2d');const g=x.createLinearGradient(0,0,500,400);g.addColorStop(0,'#a6ada2');g.addColorStop(1,'#d7d7c7');x.fillStyle=g;x.fillRect(0,0,500,400);x.fillStyle='#252525';x.font='22px Arial';x.fillText('Printed document text',20,35);x.strokeStyle='#282574';x.lineWidth=4;x.beginPath();x.moveTo(60,130);x.bezierCurveTo(150,55,65,210,220,110);x.stroke();x.beginPath();x.arc(350,285,60,0,Math.PI*2);x.stroke();return c.toDataURL();});
 await page.locator('#signatureInput').setInputFiles({name:'gray-photo.png',mimeType:'image/png',buffer:Buffer.from(value.split(',')[1],'base64')});await expect(page.locator('#signaturePreview')).toBeVisible();
}
test('gray paper becomes transparent, crop isolates signature and updates placed image before export',async({page})=>{
 await page.goto('/');const doc=await PDFDocument.create();doc.addPage([600,800]);
 await page.locator('#pdfInput').setInputFiles({name:'document.pdf',mimeType:'application/pdf',buffer:Buffer.from(await doc.save())});await expect(page.locator('#pageLabel')).toHaveText('СТРАНИЦА 1 ИЗ 1');
 await photo(page);const cleaned=await sample(page);expect(cleaned.empty).toBeGreaterThan(.9);expect(cleaned.ink).toBeGreaterThan(300);
 await page.locator('#add').click();const previous=await page.locator('.placed img').getAttribute('src');
 await page.locator('#cropImage').click();const box=await page.locator('#cropSurface').boundingBox();
 await page.mouse.move(box.x+box.width*.08,box.y+box.height*.16);await page.mouse.down();await page.mouse.move(box.x+box.width*.49,box.y+box.height*.46);await page.mouse.up();await page.locator('#cropApply').click();
 const cropped=await sample(page);expect(cropped.width).toBeLessThan(230);expect(cropped.height).toBeLessThan(150);
 await expect(page.locator('.placed img')).toHaveAttribute('src',previous);
 await page.locator('#updateImage').click();expect(await page.locator('.placed img').getAttribute('src')).not.toBe(previous);
 const promise=page.waitForEvent('download');await page.locator('#download').click();expect((await promise).suggestedFilename()).toContain('подписано');
 await page.locator('#cropImage').click();await page.locator('#cropReset').click();await page.locator('#removeWhite').uncheck();expect((await sample(page)).empty).toBe(0);
 await page.locator('#removeWhite').check();expect((await sample(page)).empty).toBeGreaterThan(.9);
});
test('crop cancellation leaves preview unchanged and cleanup controls work',async({page})=>{
 await page.goto('/');await photo(page);const before=await page.locator('#signaturePreview').getAttribute('src');
 await page.locator('#cropImage').click();await page.getByRole('button',{name:'Закрыть',exact:true}).click();await expect(page.locator('#signaturePreview')).toHaveAttribute('src',before);
 await page.locator('#cleanupMode').selectOption('blue');expect((await sample(page)).empty).toBeGreaterThan(.9);
 await page.locator('#cleanupStrength').fill('85');await expect(page.locator('#cleanupLabel')).toHaveText('85%');expect((await sample(page)).ink).toBeGreaterThan(300);
});
