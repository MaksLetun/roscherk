import {test,expect} from '@playwright/test';
import {PDFDocument,PDFName,PDFDict} from 'pdf-lib';
import {readFile} from 'node:fs/promises';
async function open(page) {
 const pdf=await PDFDocument.create();pdf.addPage([600,800]);pdf.addPage([600,800]);await page.goto('/');
 await page.locator('#pdfInput').setInputFiles({name:'elements.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())});
 await expect(page.locator('#pageLabel')).toHaveText('СТРАНИЦА 1 ИЗ 2');
}
async function add(page,text) {
 await page.locator('#newText').click();await page.locator('#textInput').fill(text);await page.locator('#addText').click();
}
test('add separate text blocks, edit an older block from the list and delete only that block',async({page})=>{
 await open(page);await add(page,'Первый текст');await add(page,'Второй текст');
 await expect(page.locator('.placed')).toHaveCount(2);await expect(page.locator('.element-row')).toHaveCount(2);
 const a=await page.locator('.placed').first().boundingBox(),b=await page.locator('.placed').last().boundingBox();
 expect(a.x+a.width<=b.x || b.x+b.width<=a.x || a.y+a.height<=b.y || b.y+b.height<=a.y).toBe(true);
 await page.locator('.element-row').first().getByRole('button',{name:'Изменить текст 1',exact:true}).click();
 await expect(page.locator('#textInput')).toHaveValue('Первый текст');await page.locator('#textInput').fill('Первый — исправлен');await page.locator('#updateText').click();
 await expect(page.locator('.placed img').first()).toHaveAttribute('alt','Первый — исправлен');await expect(page.locator('.placed img').last()).toHaveAttribute('alt','Второй текст');
 await page.locator('.element-row').first().getByRole('button',{name:'Удалить элемент 1',exact:true}).click();
 await expect(page.locator('.placed')).toHaveCount(1);await expect(page.locator('.placed img')).toHaveAttribute('alt','Второй текст');
 await page.locator('#next').click();await expect(page.locator('#pageLabel')).toHaveText('СТРАНИЦА 2 ИЗ 2');await add(page,'Текст страницы 2');
 await page.locator('#prev').click();await expect(page.locator('#pageLabel')).toHaveText('СТРАНИЦА 1 ИЗ 2');await expect(page.locator('.placed img')).toHaveAttribute('alt','Второй текст');
});
test('physical pointer selection enables Delete and overlay deletion works',async({page})=>{
 await open(page);await add(page,'Один');await add(page,'Два');await add(page,'Три');
 await page.locator('.placed').first().click();await expect(page.locator('.placed.selected img')).toHaveAttribute('alt','Один');
 await page.keyboard.press('Delete');await expect(page.locator('.placed')).toHaveCount(2);await expect(page.locator('.placed img').first()).toHaveAttribute('alt','Два');
 await page.locator('.placed').first().click();await page.locator('.placed.selected').getByRole('button',{name:'Удалить выбранный элемент',exact:true}).click();
 await expect(page.locator('.placed')).toHaveCount(1);await expect(page.locator('.placed img')).toHaveAttribute('alt','Три');
 await page.locator('.placed').click();await page.locator('#deleteSelected').click();await expect(page.locator('.placed')).toHaveCount(0);
});
test('overlapping elements can be chosen from list and clicking selected text preserves pending edits',async({page})=>{
 await open(page);await add(page,'Одинаковый блок');await add(page,'Одинаковый блок');
 const a=await page.locator('.placed').first().boundingBox(),b=await page.locator('.placed').last().boundingBox();
 await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.up();
 await page.locator('.element-row').first().getByRole('button',{name:'Выбрать элемент 1',exact:true}).click();await expect(page.locator('.placed').first()).toHaveClass(/selected/);
 await page.locator('#textInput').fill('Правка ещё не сохранена');await page.locator('.placed').first().click();await expect(page.locator('#textInput')).toHaveValue('Правка ещё не сохранена');
 await page.locator('.element-row').last().getByRole('button',{name:'Удалить элемент 2',exact:true}).click();await expect(page.locator('#textInput')).toHaveValue('Правка ещё не сохранена');
 await page.locator('#updateText').click();await expect(page.locator('.placed img')).toHaveAttribute('alt','Правка ещё не сохранена');
 await page.locator('#textInput').focus();await page.keyboard.press('Backspace');await expect(page.locator('.placed')).toHaveCount(1);
});
test('PDF export includes the corrected block and excludes a deleted block',async({page})=>{
 await open(page);await add(page,'Сохранить этот');await add(page,'Удалить этот');
 await page.locator('.element-row').last().getByRole('button',{name:'Удалить элемент 2',exact:true}).click();
 await page.locator('.element-row').first().getByRole('button',{name:'Изменить текст 1',exact:true}).click();await page.locator('#textInput').fill('Исправленный текст');await page.locator('#updateText').click();
 const promise=page.waitForEvent('download');await page.locator('#download').click();const output=await readFile(await (await promise).path());const pdf=await PDFDocument.load(output);
 const images=pdf.getPage(0).node.Resources().lookup(PDFName.of('XObject'),PDFDict);expect(images.keys()).toHaveLength(1);
 await expect(page.locator('.placed img')).toHaveAttribute('alt','Исправленный текст');
});
test('touch users can add, edit and delete individual text blocks',async({browser,baseURL})=>{
 const context=await browser.newContext({baseURL,viewport:{width:390,height:844},hasTouch:true,isMobile:true});const page=await context.newPage();
 await open(page);await add(page,'С телефона');await add(page,'Ещё текст');
 await page.locator('.element-row').first().getByRole('button',{name:'Изменить текст 1',exact:true}).tap();await page.locator('#textInput').fill('Исправлено с телефона');await page.locator('#updateText').tap();
 await expect(page.locator('.placed img').first()).toHaveAttribute('alt','Исправлено с телефона');
 await page.locator('.element-row').last().getByRole('button',{name:'Удалить элемент 2',exact:true}).tap();await expect(page.locator('.placed')).toHaveCount(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await context.close();
});

test('overlapping signature images can be deleted individually without changing text',async({page})=>{
 await open(page);
 const image=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=200;c.height=60;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,200,60);x.strokeStyle='#213c87';x.lineWidth=4;x.beginPath();x.moveTo(10,45);x.bezierCurveTo(120,-10,50,80,190,20);x.stroke();return c.toDataURL();});
 await page.locator('#signatureInput').setInputFiles({name:'signature.png',mimeType:'image/png',buffer:Buffer.from(image.split(',')[1],'base64')});await page.locator('#add').click();await page.locator('#add').click();
 await add(page,'Не удалять текст');await expect(page.locator('.placed')).toHaveCount(3);
 await page.locator('.element-row').first().getByRole('button',{name:'Удалить элемент 1',exact:true}).click();
 await expect(page.locator('.placed[data-type="image"]')).toHaveCount(1);await expect(page.locator('.placed[data-type="text"] img')).toHaveAttribute('alt','Не удалять текст');
 await page.locator('.element-row').first().getByRole('button',{name:'Выбрать элемент 1',exact:true}).click();await page.keyboard.press('Delete');
 await expect(page.locator('.placed')).toHaveCount(1);await expect(page.locator('.placed img')).toHaveAttribute('alt','Не удалять текст');
 await page.screenshot({path:'test-results/element-controls.png',fullPage:true});
});
