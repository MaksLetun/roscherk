import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cleanInk} from '../image-cleanup.js';
function fixture(blue=true){
 const width=256,height=192,data=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4,v=150+x/5+y/8;data.set([v+2,v+5,v-3,255],i);}
 const paint=(x,y,r,g,b)=>data.set([r,g,b,255],(y*width+x)*4);
 for(let y=20;y<30;y++)for(let x=20;x<150;x++)paint(x,y,25,25,25);
 for(let y=80;y<100;y++)for(let x=65;x<185;x++)if(y===80 || y===99 || x===65 || x===184)paint(x,y,...(blue?[22,25,95]:[25,25,25]));
 return {data,width,height};
}
const alpha=(image,x,y)=>image.data[(y*image.width+x)*4+3];
test('auto keeps blue ink, removes gray shaded paper and black printed text',()=>{
 const image=fixture();assert.equal(cleanInk(image).mode,'blue');
 assert.ok(alpha(image,100,80)>240);assert.equal(alpha(image,50,25),0);
 for(const [x,y] of [[5,5],[200,100],[100,150],[250,180],[80,85]])assert.equal(alpha(image,x,y),0,`${x},${y}`);
});
test('black ink mode removes paper but honestly keeps both print and handwriting',()=>{
 const image=fixture(false);assert.equal(cleanInk(image).mode,'dark');
 assert.ok(alpha(image,100,80)>220);assert.ok(alpha(image,50,25)>220);assert.equal(alpha(image,200,100),0);
});
test('transparent PNG is not recolored or weakened',()=>{
 const image=fixture();for(let x=0;x<image.width;x++)image.data[x*4+3]=0;
 for(let y=1;y<100;y++)for(let x=0;x<image.width;x++)image.data[(y*image.width+x)*4+3]=0;
 const before=image.data.slice();assert.equal(cleanInk(image).mode,'transparent');assert.deepEqual(image.data,before);
});
test('cleanup strength removes weak color noise without deleting strong blue strokes',()=>{
 const low=fixture(),high=fixture();low.data.set([150,150,159,255],(150*low.width+120)*4);high.data.set([150,150,159,255],(150*high.width+120)*4);
 cleanInk(low,{mode:'blue',strength:0});cleanInk(high,{mode:'blue',strength:100});
 assert.ok(alpha(high,120,150)<alpha(low,120,150));assert.ok(alpha(high,100,80)>200);
});
