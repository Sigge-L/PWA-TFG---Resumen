const {test}=require('node:test');
const assert=require('node:assert/strict');
const C=require('../task-based/core.js');
function fixture(){
 let s=C.empty();
 function act(type,input){const r=C.apply(s,type,input);s=r.state;return r.result;}
 const product=act('product',{name:'Vela'}),purchase=act('purchase',{name:'Cera',qty:3,unit:'kg',payment:300});
 const materialId=purchase.materialId;
 const make=(qty=30,used=3,minutes=180)=>act('produce',{productId:product.id,qty,minutes,materials:[{materialId,qty:used}]});
 const sell=(qty=8,payment=400,minutes=12)=>act('sell',{productId:product.id,qty,payment,minutes});
 return {get state(){return s;},act,product,purchase,materialId,make,sell};
}
function editBatch(f,b,changes={}) {return f.act('editProduction',{id:b.id,productId:b.productId,qty:b.qty,minutes:b.timeSeconds/60,materials:b.consumptions.map(c=>({materialId:c.materialId,qty:c.qty})),noMaterials:!b.consumptions.length,...changes});}
function editSale(f,s,changes={}) {return f.act('editSale',{id:s.id,productId:s.productId,qty:s.qty,payment:s.paymentCents/100,minutes:s.sellingSeconds/60,...changes});}
function conserved(s){C.validate(JSON.parse(JSON.stringify(s)));for(const b of s.batches.filter(b=>!b.cancelled)){const a=s.sales.filter(s=>!s.cancelled).flatMap(s=>s.allocations).filter(a=>a.batchId===b.id);assert.equal(a.reduce((x,a)=>x+a.costCents,0)+b.remainingCostCents,b.costCents);assert.equal(a.reduce((x,a)=>x+a.productionSeconds,0)+b.remainingTimeSeconds,b.timeSeconds);}}
test('sale amount edit keeps identity, date, allocations and other sales',()=>{
 const f=fixture();f.make();const a=f.sell(),b=f.sell(3,100,0);const before=JSON.stringify(f.state.sales[1]);
 const edited=editSale(f,a,{payment:450,minutes:20});
 assert.equal(edited.id,a.id);assert.equal(edited.createdAt,a.createdAt);assert.deepEqual(edited.allocations,a.allocations);assert.equal(f.state.sales.length,2);assert.equal(JSON.stringify(f.state.sales[1]),before);assert.equal(edited.revisions[0].before.paymentCents,40000);assert.equal(C.totals(f.state).incomingCents,55000);conserved(f.state);
});
test('sale quantity decrease and increase restore exact totals without changing later sales',()=>{
 const f=fixture();f.make(7,3,1);const a=f.sell(3),other=f.sell(2);const untouched=JSON.stringify(other);
 let e=editSale(f,a,{qty:1});assert.equal(C.stock(f.state,f.product.id),4);
 e=editSale(f,e,{qty:5});assert.equal(C.stock(f.state,f.product.id),0);assert.equal(JSON.stringify(f.state.sales[1]),untouched);
 f.act('cancelSale',{id:e.id});f.sell(5);conserved(f.state);assert.equal(f.state.batches[0].remainingCostCents,0);assert.equal(f.state.batches[0].remainingTimeSeconds,0);
});
test('sale edit cannot use a later manufacturing event and rejection is atomic',()=>{
 const f=fixture();f.make(2,1,1);const a=f.sell(1);f.make(8,2,1);const before=JSON.stringify(f.state);
 assert.throws(()=>editSale(f,a,{qty:3}),/anteriores/);assert.equal(JSON.stringify(f.state),before);
});
test('production edits with sold units recalculate attributed cost/time, not receipts',()=>{
 const f=fixture();const b=f.make();const a=f.sell();const e=editBatch(f,b,{qty:40,minutes:200,materials:[{materialId:f.materialId,qty:2}]});
 assert.equal(e.remainingQty,32);assert.equal(f.state.materials[0].qty,1);assert.equal(f.state.materials[0].valueCents,10000);
 const s=f.state.sales[0];assert.equal(s.id,a.id);assert.equal(s.paymentCents,40000);assert.equal(C.saleTotals(s).costCents,4000);assert.equal(C.saleTotals(s).productionSeconds,2400);assert.equal(C.totals(f.state).cashCents,10000);assert.equal(e.revisions.length,1);conserved(f.state);
});
test('cannot reduce production below sold quantity; no partial material or revision changes',()=>{
 const f=fixture();const b=f.make();f.sell();const before=JSON.stringify(f.state);
 assert.throws(()=>editBatch(f,b,{qty:7}),/vendida/);assert.equal(JSON.stringify(f.state),before);
});
test('time-only production correction keeps original costs after later purchases',()=>{
 const f=fixture();const b=f.make(30,1,180);const a=f.sell();f.act('purchase',{name:'Cera',qty:2,unit:'kg',payment:400});const e=editBatch(f,b,{minutes:90});
 assert.equal(e.costCents,b.costCents);assert.equal(C.saleTotals(f.state.sales[0]).costCents,C.saleTotals(a).costCents);assert.equal(C.saleTotals(f.state.sales[0]).productionSeconds,1440);conserved(f.state);
});
test('production correction values extra material at remaining value and preserves other batches',()=>{
 const f=fixture();const b=f.make(10,1,10);f.act('purchase',{name:'Cera',qty:2,unit:'kg',payment:400});f.make(10,1,20);const other=JSON.stringify(f.state.batches[1]);
 const e=editBatch(f,b,{materials:[{materialId:f.materialId,qty:2}]});assert.equal(e.costCents,25000);assert.equal(JSON.stringify(f.state.batches[1]),other);assert.equal(f.state.materials[0].qty,2);conserved(f.state);
});
test('production edit rounding conserves all cents and seconds across many sales',()=>{
 const f=fixture();const b=f.make(7,3,1);for(let i=0;i<7;i++)f.sell(1,1,0);
 editBatch(f,b,{minutes:2,materials:[{materialId:f.materialId,qty:.0001}]});conserved(f.state);assert.equal(f.state.batches[0].remainingTimeSeconds,0);assert.equal(f.state.batches[0].remainingCostCents,0);
});
test('edited production can be cancelled after its edited sale is cancelled',()=>{
 const f=fixture();const b=f.make();const a=f.sell();editBatch(f,b,{qty:40,minutes:200,materials:[{materialId:f.materialId,qty:2}]});editSale(f,f.state.sales[0],{qty:10});f.act('cancelSale',{id:a.id});f.act('cancelProduction',{id:b.id});
 assert.equal(f.state.materials[0].qty,3);assert.equal(f.state.materials[0].valueCents,30000);assert.equal(C.stock(f.state,f.product.id),0);conserved(f.state);
});
test('purchase editing updates raw inventory and cash before use, remains blocked after use',()=>{
 const f=fixture();const e=f.act('editPurchase',{id:f.purchase.id,qty:4,payment:360});assert.equal(e.id,f.purchase.id);assert.equal(f.state.materials[0].qty,4);assert.equal(C.totals(f.state).cashCents,-36000);f.make(30,3);const before=JSON.stringify(f.state);
 assert.throws(()=>f.act('editPurchase',{id:e.id,qty:5,payment:500}),/utilizó/);assert.equal(JSON.stringify(f.state),before);
});
test('editing an annulled sale or production is rejected',()=>{
 const f=fixture();const b=f.make();const a=f.sell();f.act('cancelSale',{id:a.id});assert.throws(()=>editSale(f,a),/activo/);f.act('cancelProduction',{id:b.id});assert.throws(()=>editBatch(f,b),/activo/);
});
test('repeated edits preserve chronological revision snapshots without recursive nesting',()=>{
 const f=fixture();f.make();let a=f.sell();a=editSale(f,a,{payment:450});a=editSale(f,a,{payment:460});assert.equal(a.revisions.length,2);assert.equal(a.revisions[0].before.paymentCents,40000);assert.equal(a.revisions[1].before.paymentCents,45000);assert.equal('revisions' in a.revisions[1].before,false);conserved(f.state);
});
test('production can change between materials and explicit no materials while keeping related sale coherent',()=>{
 const f=fixture();let b=f.make();f.sell();b=editBatch(f,b,{materials:[],noMaterials:true,minutes:0});assert.equal(b.costCents,0);assert.equal(f.state.materials[0].qty,3);assert.equal(C.saleTotals(f.state.sales[0]).productionSeconds,0);
 b=editBatch(f,b,{materials:[{materialId:f.materialId,qty:3}],noMaterials:false,minutes:180});assert.equal(b.costCents,30000);assert.equal(f.state.materials[0].qty,0);conserved(f.state);
});
test('changing production product with dependent sales is rejected atomically',()=>{
 let s=C.empty();let r=C.apply(s,'product',{name:'A'});s=r.state;const a=r.result.id;r=C.apply(s,'product',{name:'B'});s=r.state;const b=r.result.id;r=C.apply(s,'produce',{productId:a,qty:2,minutes:0,materials:[],noMaterials:true});s=r.state;const batch=r.result;s=C.apply(s,'sell',{productId:a,qty:1,payment:1,minutes:0}).state;const before=JSON.stringify(s);
 assert.throws(()=>C.apply(s,'editProduction',{id:batch.id,productId:b,qty:2,minutes:0,materials:[],noMaterials:true}),/producto/);assert.equal(JSON.stringify(s),before);
});
