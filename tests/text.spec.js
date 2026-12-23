import { test, expect } from '@playwright/test';
import { PDFDocument, degrees } from 'pdf-lib';
import { readFile } from 'node:fs/promises';
async function openDocument(page, rotations = [0]) {
  const doc = await PDFDocument.create();
  for (const rotation of rotations) { const p = doc.addPage([600,800]); p.setCropBox(25,30,550,740); p.setRotation(degrees(rotation)); }
  await page.goto('/');
  await page.locator('#pdfInput').setInputFiles({name:'text.pdf',mimeType:'application/pdf',buffer:Buffer.from(await doc.save())});
  await expect(page.locator('#pageLabel')).toHaveText(`СТРАНИЦА 1 ИЗ ${rotations.length}`);
}
test('Cyrillic text exports with matching position in four styles and page rotations', async ({page, baseURL}) => {
  const errors=[], external=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()) && !r.url().startsWith(new URL(baseURL).origin)) external.push(r.url());});
  await openDocument(page,[0,90,180,270]);
  const expected=[];
  for(const [i,style] of ['script','handwritten','plain','italic'].entries()) {
    await page.locator('#textInput').fill('Согласовано. Ёж № 123\n23 декабря 2026 г.');
    await page.locator('#textStyle').selectOption(style); await page.locator('#textFontSize').fill('21');
    await page.locator('#addText').click(); await expect(page.locator('.placed[data-type="text"]')).toHaveCount(1);
    if(i===0){
      expect(await page.evaluate(()=>document.fonts.check('18px RoscherkScript'))).toBe(true);
      await page.locator('#textInput').fill('Согласовано. Ёж № 456\n24 декабря 2026 г.'); await page.locator('#updateText').click();
      await expect(page.locator('.placed img')).toHaveAttribute('alt','Согласовано. Ёж № 456\n24 декабря 2026 г.');
      await expect(page.locator('.placed')).toHaveCount(1);
    }
    if(i===0) await page.screenshot({path:'test-results/handwritten-text.png',fullPage:true});
    if(i===1) expect(await page.evaluate(()=>document.fonts.check('18px RoscherkHand'))).toBe(true);
    const box=await page.locator('.placed').boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
    await page.mouse.move(box.x+box.width/2+23,box.y+box.height/2-35);await page.mouse.up();
    expected.push(await page.locator('.placed').evaluate(async el=>{
      const img=el.querySelector('img');await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
      const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const {data}=ctx.getImageData(0,0,c.width,c.height);
      let left=c.width,top=c.height,right=-1,bottom=-1;
      for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(data[(y*c.width+x)*4+3]>100){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
      const x=parseFloat(el.style.left)/100,y=parseFloat(el.style.top)/100,w=parseFloat(el.style.width)/100,h=parseFloat(el.style.height)/100;
      return {x:x+w*left/c.width,y:y+h*top/c.height,w:w*(right-left+1)/c.width,h:h*(bottom-top+1)/c.height};
    }));
    if(i<3){await page.locator('#next').click();await expect(page.locator('#pageLabel')).toHaveText(`СТРАНИЦА ${i+2} ИЗ 4`);}
  }
  // Text alone can be exported without uploading a signature.
  const saving=page.waitForEvent('download');await page.locator('#download').click();const download=await saving;
  const saved=await readFile(await download.path());expect((await PDFDocument.load(saved)).getPageCount()).toBe(4);
  await page.screenshot({path:'test-results/text-service.png',fullPage:true});
  await page.locator('#pdfInput').setInputFiles({name:'export.pdf',mimeType:'application/pdf',buffer:saved});
  await expect(page.locator('#pageLabel')).toHaveText('СТРАНИЦА 1 ИЗ 4');
  for(let i=0;i<4;i++){
    const bounds=await page.locator('#canvas').evaluate(c=>{
      const {data}=c.getContext('2d').getImageData(0,0,c.width,c.height);let left=c.width,top=c.height,right=-1,bottom=-1;
      for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const k=(y*c.width+x)*4;if(data[k+2]>data[k]+25 && data[k+2]>data[k+1]+15){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}}
      return {x:left/c.width,y:top/c.height,w:(right-left+1)/c.width,h:(bottom-top+1)/c.height};
    });
    for(const key of ['x','y','w','h'])expect(Math.abs(bounds[key]-expected[i][key])).toBeLessThan(.008);
    if(i<3){await page.locator('#next').click();await expect(page.locator('#pageLabel')).toHaveText(`СТРАНИЦА ${i+2} ИЗ 4`);}
  }
  expect(errors).toEqual([]);expect(external).toEqual([]);
});
test('editing and deletion apply only to the selected text block',async({page})=>{
  await openDocument(page);
  await page.locator('#textInput').fill('Первый текст');await page.locator('#addText').click();
  await page.locator('#textInput').fill('Второй текст');await page.locator('#textStyle').selectOption('handwritten');
  await page.locator('#textColor').selectOption('#222222');await page.locator('#addText').click();await expect(page.locator('.placed')).toHaveCount(2);
  await page.locator('.placed').first().focus();await expect(page.locator('#textInput')).toHaveValue('Первый текст');
  await expect(page.locator('#textStyle')).toHaveValue('script');await expect(page.locator('#textColor')).toHaveValue('#213c87');
  await page.locator('#textInput').fill('Первый — исправлен');await page.locator('#updateText').click();
  await expect(page.locator('.placed img').first()).toHaveAttribute('alt','Первый — исправлен');
  await expect(page.locator('.placed img').last()).toHaveAttribute('alt','Второй текст');
  await page.locator('#remove').click();await expect(page.locator('.placed')).toHaveCount(1);
  await expect(page.locator('.placed img')).toHaveAttribute('alt','Второй текст');
  await page.locator('.placed').focus();await page.keyboard.press('Delete');await expect(page.locator('.placed')).toHaveCount(0);
  await expect(page.locator('#download')).toBeDisabled();
});
test('empty text, invalid size and too-tall text cannot create a block',async({page})=>{
  await page.setViewportSize({width:390,height:844});await openDocument(page);await expect(page.locator('#addText')).toBeDisabled();
  await page.locator('#textInput').fill('Проверка');await page.locator('#textFontSize').fill('0');
  await expect(page.locator('#textPlaceholder')).toContainText('от 8 до 60');await expect(page.locator('#addText')).toBeDisabled();
  await page.locator('#textFontSize').fill('60');await page.locator('#textInput').fill(Array(8).fill('Строка текста').join('\n'));
  await page.locator('#addText').click();await expect(page.locator('#status')).toContainText('не помещается');await expect(page.locator('.placed')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('thin pen narrows strokes and saves ink settings per text block',async({page})=>{
  await openDocument(page);
  await page.locator('#textInput').fill('Согласовано. Написано ручкой');
  await page.locator('#textInk').fill('100');await page.locator('#textStroke').selectOption('original');
  const measure=()=>page.locator('#textPreview').evaluate(async img=>{
    await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
    const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const {data}=ctx.getImageData(0,0,c.width,c.height);
    let coverage=0,maxAlpha=0;for(let i=3;i<data.length;i+=4){if(data[i]>100)coverage++;maxAlpha=Math.max(maxAlpha,data[i]);}
    return {coverage,maxAlpha};
  });
  await expect(page.locator('#addText')).toBeEnabled();const original=await measure();
  await page.locator('#textStroke').selectOption('thin');await page.locator('#textInk').fill('82');
  await expect(page.locator('#inkLabel')).toHaveText('82%');await expect(page.locator('#addText')).toBeEnabled();const thin=await measure();
  expect(thin.coverage).toBeLessThan(original.coverage*.97);expect(thin.maxAlpha).toBeLessThanOrEqual(210);expect(thin.maxAlpha).toBeGreaterThan(150);
  await page.locator('#addText').click();await page.locator('#textStroke').selectOption('original');await page.locator('#textInk').fill('100');
  await page.locator('#newText').click();await page.locator('.placed').focus();await expect(page.locator('#textStroke')).toHaveValue('thin');await expect(page.locator('#textInk')).toHaveValue('82');
});
