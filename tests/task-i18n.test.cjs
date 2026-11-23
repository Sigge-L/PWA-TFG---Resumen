const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const C=require('../task-based/core.js');
function locale(value='es') {
 const context=vm.createContext({module:{exports:{}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../task-based/i18n.js'),'utf8'),context);
 const L=context.module.exports,store={getItem(){return value},setItem(key,v){value=v}};
 L.init(store);return {L,store,get saved(){return value}};
}
test('language defaults to Spanish, restores only supported preferences and saves English',()=>{
 const x=locale('unknown');assert.equal(x.L.language,'es');x.L.setLanguage('en',x.store);assert.equal(x.saved,'en');assert.equal(x.L.t('Mi día de trabajo'),'My working day');assert.equal(x.L.setLanguage('sv',x.store),false);assert.equal(x.L.language,'en');
 assert.equal(locale('en').L.language,'en');
});
test('storage denial does not prevent choosing a language for the current visit',()=>{
 const {L}=locale();const bad={getItem(){throw Error('denied')},setItem(){throw Error('denied')}};L.init(bad);assert.equal(L.language,'es');assert.equal(L.setLanguage('en',bad),false);assert.equal(L.t('Guardar venta'),'Save sale');
});
test('HTML translation preserves identifiers, unit codes and interpolated user names',()=>{
 const {L}=locale('en');const name='Una venta <script>not markup here</script>';
 assert.equal(L.html`<option value="unidades">unidades</option><strong>${name}</strong>`,'<option value="unidades">units</option><strong>'+name+'</strong>');
 assert.equal(L.markup('<button data-task="production" aria-label="Cerrar">Registrar fabricación</button>'),'<button data-task="production" aria-label="Close">Record production</button>');
});
test('nested templates translate their literal text without re-translating inserted product names',()=>{
 const {L}=locale('en');const product='Materiales utilizados';
 const inner=L.html`<strong>${product}</strong>`;assert.equal(L.html`<article>${inner}<span>Unidades vendidas</span></article>`,'<article><strong>Materiales utilizados</strong><span>Units sold</span></article>');
});
test('translated parameter errors preserve user names and translate units and field labels',()=>{
 const {L}=locale('en');let s=C.empty();let r=C.apply(s,'product',{name:'Vela'});s=r.state;const id=r.result.id;r=C.apply(s,'purchase',{name:'Una venta',unit:'gramos',qty:1,payment:1});s=r.state;
 try{C.apply(s,'produce',{productId:id,qty:1,minutes:1,materials:[{materialId:r.result.materialId,qty:2}]});assert.fail('expected error')}catch(e){assert.equal(L.errorText(e),'Not enough Una venta: you have 1 gram.');}
 try{C.apply(s,'produce',{productId:id,qty:'',minutes:1,materials:[],noMaterials:true});assert.fail('expected error')}catch(e){assert.equal(L.errorText(e),'Enter a whole number of units.');}
});
test('quantity-dependent sale and production errors translate with their original semantics',()=>{
 const {L}=locale('en');let s=C.empty();let r=C.apply(s,'product',{name:'Vela'});s=r.state;const id=r.result.id;r=C.apply(s,'produce',{productId:id,qty:10,minutes:1,materials:[],noMaterials:true});s=r.state;const batch=r.result;s=C.apply(s,'sell',{productId:id,qty:8,minutes:0,payment:80}).state;
 try{C.apply(s,'editProduction',{id:batch.id,productId:id,qty:7,minutes:1,materials:[],noMaterials:true});assert.fail('expected error')}catch(e){assert.equal(L.errorText(e),'Units already sold from this production run: 8. Correct the sales first or enter at least that quantity.');L.setLanguage('es',{setItem(){}});assert.equal(L.errorText(e),e.message);}
});
test('all core error keys and numeric field labels have an English translation',()=>{
 const {L}=locale();const source=fs.readFileSync(path.join(__dirname,'../task-based/core.js'),'utf8');
 for(const match of source.matchAll(/fail\('([^']+)'/g)) assert.ok(L.entries[match[1]],match[1]);
 for(const match of source.matchAll(/(?:number|savedNumber)\([^,]+, '([^']+)'/g)) assert.ok(L.entries[match[1]],match[1]);
});
