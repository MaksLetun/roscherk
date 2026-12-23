const clamp = (v, min = 0, max = 255) => Math.max(min, Math.min(max, v));
const luminance = (r,g,b) => r*.2126 + g*.7152 + b*.0722;

// Estimate the bright paper in each tile, ignoring ink. Interpolate the estimates
// so uneven lighting and shadows do not turn into rectangular tile boundaries.
function paperMap(data, width, height) {
  const tile = 64, cols = Math.ceil(width/tile), rows = Math.ceil(height/tile);
  const map = new Float32Array(cols*rows*3);
  for (let ty=0;ty<rows;ty++) for(let tx=0;tx<cols;tx++) {
    const histogram = new Uint32Array(256); let count=0;
    const x0=tx*tile,y0=ty*tile,x1=Math.min(width,x0+tile),y1=Math.min(height,y0+tile);
    for(let y=y0;y<y1;y+=2)for(let x=x0;x<x1;x+=2){const i=(y*width+x)*4;if(data[i+3]<240)continue;histogram[Math.round(luminance(data[i],data[i+1],data[i+2]))]++;count++;}
    let threshold=255, seen=0;for(;threshold>0;threshold--){seen+=histogram[threshold];if(seen>=count*.25)break;}
    let r=0,g=0,b=0,n=0;
    for(let y=y0;y<y1;y+=2)for(let x=x0;x<x1;x+=2){const i=(y*width+x)*4;if(data[i+3]<240 || luminance(data[i],data[i+1],data[i+2])<threshold)continue;r+=data[i];g+=data[i+1];b+=data[i+2];n++;}
    const k=(ty*cols+tx)*3;map[k]=n?r/n:255;map[k+1]=n?g/n:255;map[k+2]=n?b/n:255;
  }
  return {tile,cols,rows,map};
}
function backgroundAt(x,y,paper,out) {
  const {tile,cols,rows,map}=paper;
  const fx=clamp(x/tile-.5,0,cols-1),fy=clamp(y/tile-.5,0,rows-1);
  const x0=Math.floor(fx),y0=Math.floor(fy),x1=Math.min(cols-1,x0+1),y1=Math.min(rows-1,y0+1),dx=fx-x0,dy=fy-y0;
  for(let c=0;c<3;c++)out[c]=(map[(y0*cols+x0)*3+c]*(1-dx)+map[(y0*cols+x1)*3+c]*dx)*(1-dy)+(map[(y1*cols+x0)*3+c]*(1-dx)+map[(y1*cols+x1)*3+c]*dx)*dy;
}

export function cleanInk(imageData, {mode='auto', strength=50}={}) {
  const {data,width,height}=imageData;
  let transparent=0, visible=0;
  for(let i=3;i<data.length;i+=4){if(data[i]<16)transparent++;if(data[i]>240)visible++;}
  // Already prepared transparent PNGs need no paper reconstruction.
  if(transparent>width*height*.02 && transparent+visible>width*height*.8) return {mode:'transparent'};
  const original=new Uint8ClampedArray(data), paper=paperMap(original,width,height), bg=[255,255,255];
  const threshold=4+clamp(Number(strength)||0,0,100)*.16;
  let colored=0;
  if(mode==='auto'){
    for(let y=0;y<height;y+=2)for(let x=0;x<width;x+=2){const i=(y*width+x)*4;if(original[i+3]<16)continue;backgroundAt(x,y,paper,bg);const r=original[i]*255/Math.max(32,bg[0]),g=original[i+1]*255/Math.max(32,bg[1]),b=original[i+2]*255/Math.max(32,bg[2]);if(.7*(b-g)+.3*(b-r)>18 && luminance(r,g,b)<245)colored++;}
    mode=colored>=Math.max(6,width*height*.00002)?'blue':'dark';
  }
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4;if(!original[i+3])continue;
    backgroundAt(x,y,paper,bg);
    const r=clamp(original[i]*255/Math.max(32,bg[0])),g=clamp(original[i+1]*255/Math.max(32,bg[1])),b=clamp(original[i+2]*255/Math.max(32,bg[2]));
    const darkness=255-luminance(r,g,b);
    const score=mode==='blue'?.7*(b-g)+.3*(b-r):darkness;
    // Black printing can have blue JPEG fringes. Require meaningful blue chroma
    // relative to its darkness, while retaining genuinely dark blue pen strokes.
    const floor=mode==='blue'?Math.max(threshold,Math.min(darkness*.18,b*.4)):threshold;
    const coverage=mode==='blue'?clamp((score-floor)/10,0,1)*clamp((255-Math.min(r,g,b))/215,0,1):clamp((score-floor)/175,0,1);
    const alpha=Math.round(original[i+3]*coverage);
    data[i+3]=alpha<18?0:alpha;
    if(coverage){data[i]=clamp(255+(r-255)/coverage);data[i+1]=clamp(255+(g-255)/coverage);data[i+2]=clamp(255+(b-255)/coverage);}
  }
  return {mode};
}
