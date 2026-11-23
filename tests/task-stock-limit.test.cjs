const {test}=require('node:test');
const assert=require('node:assert/strict');
const C=require('../task-based/core.js');
function setup(){let state=C.empty();const run=(command,input)=>{const r=C.apply(state,command,input);state=r.state;return r.result;};const p=run('product',{name:'Item'});run('produce',{productId:p.id,qty:10,minutes:60,materials:[],noMaterials:true});return {p,run,get state(){return state;}};}
test('new purchase limit is current available finished stock and respects other sales',()=>{
 const x=setup();assert.equal(C.saleAvailability(x.state,x.p.id),10);x.run('sell',{productId:x.p.id,qty:3,payment:30,minutes:0});assert.equal(C.saleAvailability(x.state,x.p.id),7);
});
test('editing limit includes original units but excludes later production and units reserved by other sales',()=>{
 const x=setup();const sale=x.run('sellCart',{items:[{productId:x.p.id,qty:3,unitPrice:10}],minutes:0});x.run('sell',{productId:x.p.id,qty:2,payment:20,minutes:0});x.run('produce',{productId:x.p.id,qty:20,minutes:0,materials:[],noMaterials:true});assert.equal(C.saleAvailability(x.state,x.p.id),25);assert.equal(C.saleAvailability(x.state,x.p.id,sale.id),8);
 const before=JSON.stringify(x.state);assert.throws(()=>x.run('editCart',{id:sale.id,items:[{productId:x.p.id,qty:9,unitPrice:10}],minutes:0}));assert.equal(JSON.stringify(x.state),before);x.run('editCart',{id:sale.id,items:[{productId:x.p.id,qty:8,unitPrice:10}],minutes:0});assert.equal(C.stock(x.state,x.p.id),20);
});
test('fully sold items remain editable up to the original quantity and cannot use future-only products',()=>{
 const x=setup(),sale=x.run('sellCart',{items:[{productId:x.p.id,qty:10,unitPrice:10}],minutes:0});assert.equal(C.saleAvailability(x.state,x.p.id),0);assert.equal(C.saleAvailability(x.state,x.p.id,sale.id),10);const later=x.run('product',{name:'Later'});x.run('produce',{productId:later.id,qty:5,minutes:0,materials:[],noMaterials:true});assert.equal(C.saleAvailability(x.state,later.id,sale.id),0);
});
test('annulling a sale restores new-sale availability; inactive edits rejected and reads never mutate',()=>{
 const x=setup(),sale=x.run('sellCart',{items:[{productId:x.p.id,qty:2,unitPrice:10}],minutes:0}),before=JSON.stringify(x.state);C.saleAvailability(x.state,x.p.id,sale.id);assert.equal(JSON.stringify(x.state),before);x.run('cancelSale',{id:sale.id});assert.equal(C.saleAvailability(x.state,x.p.id),10);assert.throws(()=>C.saleAvailability(x.state,x.p.id,sale.id));
});
