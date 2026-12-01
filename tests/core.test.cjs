const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../dist/core.js');
const { PDFDocument, degrees } = require('pdf-lib');
let pdfjs;
try { pdfjs = require('pdfjs-dist/build/pdf.js'); }
catch { pdfjs = require('../dist/vendor/pdf.min.js'); pdfjs.GlobalWorkerOptions.workerSrc = require.resolve('../dist/vendor/pdf.worker.min.js'); }

test('default corrections preserve dark ink and make white background transparent', () => {
  const result = C.processPixels(new Uint8ClampedArray([255,255,255,255, 0,0,0,255, 20,30,50,128]), 3, 1, {});
  assert.equal(result[3], 0);
  assert.equal(result[7], 255);
  assert.deepEqual([...result.slice(4,7)], [0,0,0]);
  assert.ok(result[11] <= 128, 'existing transparency is never increased');
});

test('sampled colored paper can be made transparent without changing opaque ink', () => {
  const result = C.processPixels(new Uint8ClampedArray([215,210,190,255, 0,0,0,255]), 2, 1,
    { background:[215,210,190], sharpness:0, brightness:0, contrast:0, ink:'blue' });
  assert.equal(result[3], 0);
  assert.equal(result[7], 255);
  assert.deepEqual([...result.slice(4,7)], [25,53,125]);
});

test('transparent pixels stay transparent and background removal can be disabled', () => {
  const input = new Uint8ClampedArray([255,255,255,255, 0,0,0,0]);
  const output = C.processPixels(input, 2, 1, { removeBackground:false });
  assert.equal(output[3],255); assert.equal(output[7],0);
});

test('alpha crop includes ink bounds plus padding and detects an empty signature', () => {
  const data = new Uint8ClampedArray(10*10*4); data[(4*10+5)*4+3] = 255;
  assert.deepEqual(C.alphaBounds(data,10,10,1), {x:4,y:3,w:3,h:3});
  assert.equal(C.alphaBounds(new Uint8ClampedArray(16),2,2),null);
});

test('signature fitting preserves aspect ratio and centers inside a user rectangle', () => {
  assert.deepEqual(C.fitSignature({x:10,y:20,w:200,h:100},4), {x:10,y:45,w:200,h:50});
  assert.deepEqual(C.fitSignature({x:0,y:0,w:100,h:50},1), {x:25,y:0,w:50,h:50});
});

test('moving and sizing at page edges never place any part outside the page', () => {
  const r = C.constrainRect({id:2,x:-20,y:500,w:400,h:200},200,300);
  assert.deepEqual(r, {id:2,x:0,y:200,w:200,h:100});
});

test('PDF placement maps image corners correctly for 0, 90, 180, 270 degrees and crop offsets', async () => {
  const doc = await PDFDocument.create();
  for (const rotation of [0,90,180,270]) {
    const p = doc.addPage([600,800]); p.setRotation(degrees(rotation)); p.setCropBox(30,40,520,700);
  }
  const pdf = await pdfjs.getDocument({data:await doc.save(),isEvalSupported:false}).promise;
  try {
    for (let i=1;i<=4;i++) {
      const page = await pdf.getPage(i), vp = page.getViewport({scale:4/3});
      const r = {x:80,y:170,w:200,h:60}, placement = C.pdfPlacement(vp,r), theta=placement.rotation*Math.PI/180;
      const cos=Math.cos(theta),sin=Math.sin(theta), x=placement.x,y=placement.y,w=placement.width,h=placement.height;
      const tl=vp.convertToViewportPoint(x-h*sin,y+h*cos), br=vp.convertToViewportPoint(x+w*cos,y+w*sin);
      for (const [actual,expected] of [[tl[0],r.x],[tl[1],r.y],[br[0],r.x+r.w],[br[1],r.y+r.h]]) assert.ok(Math.abs(actual-expected)<1e-7, `${placement.rotation}: ${actual} vs ${expected}`);
    }
  } finally { await pdf.destroy(); }
});

test('Word drawing follows its paragraph and table cell, above text without wrapping', () => {
  const xml=C.drawingXML({id:42,rid:'rIdSignTool1',x:96,y:12,w:192,h:48,inCell:true});
  assert.match(xml,/behindDoc="0"/); assert.match(xml,/layoutInCell="1"/); assert.match(xml,/locked="1"/); assert.match(xml,/<wp:wrapNone\/>/);
  assert.match(xml,/<wp:positionH relativeFrom="character"><wp:posOffset>914400<\/wp:posOffset>/);
  assert.match(xml,/<wp:positionV relativeFrom="paragraph"><wp:posOffset>114300<\/wp:posOffset>/);
  assert.doesNotMatch(xml,/relativeFrom="page"/);
  assert.match(xml,/<wp:extent cx="1828800" cy="457200"\/>/);
  assert.match(xml,/r:embed="rIdSignTool1"/);
});

test('Word anchor selects the signature cell rather than another column at the same height', () => {
 const cells=[{key:0,x:70,y:500,w:200,h:60},{key:1,x:270,y:500,w:400,h:60}];
 const anchors=cells.map((cell,i)=>({paragraph:i,x:cell.x+8,y:cell.y+6,left:cell.x+8,w:cell.w-16,h:16,cell}));
 // Put the left column later in the array to catch the old y-only selection rule.
 assert.deepEqual(C.wordAnchor({x:310,y:514,w:120,h:30},anchors.reverse()),{paragraph:1,x:32,y:8,inCell:true});
});

test('Word offsets survive a different page layout without a fixed corrective shift', () => {
 const a={paragraph:5,x:280,y:600,left:280,w:300,h:18,cell:{key:1,x:270,y:590,w:330,h:60}};
 const stamp={x:330,y:610,w:120,h:30};
 const b={...a,x:a.x+40,y:a.y-80,left:a.left+40,cell:{...a.cell,x:a.cell.x+40,y:a.cell.y-80}};
 assert.deepEqual(C.wordAnchor(stamp,[a]),C.wordAnchor({...stamp,x:stamp.x+40,y:stamp.y-80},[b]));
});

test('Body placement stays with the nearest body paragraph and supports signed offsets', () => {
 const anchors=[{paragraph:1,x:80,y:100,left:80,w:600,h:25,cell:null},{paragraph:2,x:80,y:300,left:80,w:600,h:25,cell:null}];
 assert.deepEqual(C.wordAnchor({x:150,y:290,w:120,h:30},anchors),{paragraph:2,x:70,y:-10,inCell:false});
});
