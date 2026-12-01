// Exercise real application event handlers without a browser layout engine.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'../dist');
class Element {
 constructor(){this.children=[];this.hidden=false;this.disabled=false;this.style={};this.dataset={};this.value='';this.className='';this.classList={toggle(){},add(){},remove(){}};}
 addEventListener(){} setAttribute(){} append(...items){for(const x of items){x.parent=this;this.children.push(x);}} remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
 querySelectorAll(selector){return this.children.flatMap(x=>[...(selector==='.stamp'&&x.className.split(' ').includes('stamp')?[x]:[]),...x.querySelectorAll(selector)]);}
 querySelector(){return null;} replaceChildren(){this.children=[];} focus(){}
}
test('minimal UI starts cleanly and supports placement, deletion, undo and another signature',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),nodes=new Map();
 for(const m of html.matchAll(/id="([^"]+)"/g)){assert.ok(!nodes.has(m[1]),'duplicate id '+m[1]);nodes.set(m[1],new Element());}
 const document={getElementById(id){assert.ok(nodes.has(id),'missing control '+id);return nodes.get(id);},addEventListener(){},createElement(){return new Element();}};
 const context={document,window:{addEventListener(){}},SignCore:require('../dist/core.js'),console,setTimeout,clearTimeout};
 const source=fs.readFileSync(path.join(root,'app.js'),'utf8').replace('  syncControls();\n})();','  globalThis.ui = {state, setMode, place, syncControls};\n  syncControls();\n})();');
 vm.runInNewContext(source,context);const {state,setMode,place,syncControls}=context.ui;
 assert.equal(nodes.get('exportBtn').disabled,true);assert.equal(nodes.get('placementPanel').hidden,true);assert.equal(nodes.get('editActions').hidden,true);
 const page={index:0,w:800,h:1000,overlay:new Element()};
 Object.assign(state,{doc:{type:'pdf',overflow:false},png:'data:image/png;base64,fixture',signature:{},processed:{width:300,height:100},pages:[page]});
 setMode(true);assert.equal(nodes.get('placementPanel').hidden,false);assert.equal(nodes.get('pageNav').hidden,true);
 place({x:100,y:200,w:150,h:50},page);assert.equal(state.stamps.length,1);assert.equal(nodes.get('exportBtn').disabled,false);assert.equal(nodes.get('editActions').hidden,false);
 nodes.get('deleteBtn').onclick();assert.equal(state.stamps.length,0);assert.equal(nodes.get('exportBtn').disabled,true);assert.equal(nodes.get('undoBtn').disabled,false);
 nodes.get('undoBtn').onclick();assert.equal(state.stamps.length,1);assert.equal(nodes.get('exportBtn').disabled,false);
 nodes.get('placeBtn').onclick();assert.equal(state.mode,true);assert.equal(state.selected,null);assert.equal(nodes.get('deleteBtn').disabled,true);
 state.doc.overflow=true;syncControls();assert.equal(nodes.get('exportBtn').disabled,true);assert.equal(nodes.get('placementPanel').hidden,true);
});
