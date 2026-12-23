import { test, expect } from '@playwright/test';
import { PDFDocument, degrees } from 'pdf-lib';
import { readFile } from 'node:fs/promises';
test('sign rotated and cropped pages, preserve source and export placements', async ({page}) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  const original = await PDFDocument.create();
  for(const rotation of [0,90,180,270]) { const p=original.addPage([600,800]); p.setCropBox(30,40,500,700); p.setRotation(degrees(rotation)); }
  const input = Buffer.from(await original.save());
  await page.locator('#pdfInput').setInputFiles({name:'test.pdf',mimeType:'application/pdf',buffer:input});
  await expect(page.locator('#pageLabel')).toHaveText('СТРАНИЦА 1 ИЗ 4');
  const signature = await page.evaluate(() => { const c=document.createElement('canvas');c.width=200;c.height=80;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,200,80);x.strokeStyle='#163b67';x.lineWidth=4;x.beginPath();x.moveTo(10,60);x.bezierCurveTo(90,-30,30,110,180,20);x.stroke();return c.toDataURL(); });
  await page.locator('#signatureInput').setInputFiles({name:'signature.png',mimeType:'image/png',buffer:Buffer.from(signature.split(',')[1],'base64')});
  await expect(page.locator('#status')).toContainText('Фон подписи удалён');
  const transparentPixels = () => page.locator('#signaturePreview').evaluate(img => {
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
    const {data} = ctx.getImageData(0, 0, c.width, c.height);
    let transparent = 0, ink = 0;
    for (let i = 0; i < data.length; i += 4) { if (data[i+3] === 0) transparent++; if (data[i+3] > 200 && data[i+2] > data[i] + 25) ink++; }
    return {transparent, ink};
  });
  let pixels = await transparentPixels(); expect(pixels.transparent).toBeGreaterThan(100); expect(pixels.ink).toBeGreaterThan(100);
  await page.locator('#removeWhite').uncheck();
  expect((await transparentPixels()).transparent).toBe(0);
  // Each new upload automatically removes the background again.
  await page.locator('#signatureInput').setInputFiles({name:'signature.png',mimeType:'image/png',buffer:Buffer.from(signature.split(',')[1],'base64')});
  await expect(page.locator('#removeWhite')).toBeChecked();
  expect((await transparentPixels()).transparent).toBeGreaterThan(100);
  const placements = [];
  for(let n=1;n<=4;n++) {
    await page.locator('#add').click(); await expect(page.locator('.placed')).toHaveCount(1);
    await page.locator('#size').fill('30');
    const box=await page.locator('.placed').boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+20,box.y+box.height/2-20);await page.mouse.up();
    placements.push(await page.locator('.placed').evaluate(el => ({x:parseFloat(el.style.left)/100,y:parseFloat(el.style.top)/100,w:parseFloat(el.style.width)/100,h:parseFloat(el.style.height)/100})));
    if(n<4){await page.locator('#next').click();await expect(page.locator('#pageLabel')).toHaveText(`СТРАНИЦА ${n+1} ИЗ 4`);}
  }
  const downloadPromise=page.waitForEvent('download');await page.locator('#download').click(); const download=await downloadPromise;
  const output=await PDFDocument.load(await readFile(await download.path()));expect(output.getPageCount()).toBe(4);
  expect((await PDFDocument.load(input)).getPages().every(p=>!p.node.Resources().has('XObject'))).toBe(true);
  // Reopen exported file in the actual viewer, verifying its render pipeline.
  await page.locator('#pdfInput').setInputFiles({name:'signed.pdf',mimeType:'application/pdf',buffer:await readFile(await download.path())});
  await expect(page.locator('#pageLabel')).toHaveText('СТРАНИЦА 1 ИЗ 4');
  await expect(page.locator('#count')).toHaveText('0 подп. в документе');
  for(let n=1;n<=4;n++) {
    const bounds=await page.locator('#canvas').evaluate(c=>{
      const {data}=c.getContext('2d').getImageData(0,0,c.width,c.height); let left=c.width,top=c.height,right=-1,bottom=-1;
      for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const i=(y*c.width+x)*4;if(data[i+2]>data[i]+25 && data[i+2]>data[i+1]+15){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}}
      return {x:left/c.width,y:top/c.height,w:(right-left+1)/c.width,h:(bottom-top+1)/c.height};
    });
    for(const key of ['x','y','w','h']) expect(Math.abs(bounds[key]-placements[n-1][key])).toBeLessThan(.015);
    if(n<4){await page.locator('#next').click();await expect(page.locator('#pageLabel')).toHaveText(`СТРАНИЦА ${n+1} ИЗ 4`);}
  }
  expect(errors).toEqual([]);
  await page.screenshot({path:'test-results/service.png',fullPage:true});
});
test('reject invalid input and fit mobile screen',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');
 await page.locator('#pdfInput').setInputFiles({name:'bad.pdf',mimeType:'application/pdf',buffer:Buffer.from('not pdf')});
 await expect(page.locator('#status')).toContainText('Не удалось открыть');
 await expect(page.locator('#download')).toBeDisabled();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
