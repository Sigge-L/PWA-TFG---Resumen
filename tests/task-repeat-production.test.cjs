const {test}=require('node:test');
const assert=require('node:assert/strict');
const C=require('../task-based/core.js');
function model(){let state=C.empty();return {get state(){return state;},run(command,input){const change=C.apply(state,command,input);state=change.state;return change.result;}};}
function setup(){const m=model(),p=m.run('product',{name:'Candle'}),buy=m.run('purchase',{name:'Wax',qty:3,unit:'kg',payment:300});return {m,p,materialId:buy.materialId};}
test('production suggestion uses latest active run for selected product and returns independent fields',()=>{
 const {m,p,materialId}=setup();m.run('produce',{productId:p.id,qty:10,minutes:60,timeKnown:true,materials:[{materialId,qty:1}]});
 const latest=m.run('produce',{productId:p.id,qty:12,minutes:75,timeKnown:true,materials:[{materialId,qty:1}]});
 const other=m.run('product',{name:'Other'});m.run('produce',{productId:other.id,qty:9,minutes:90,materials:[],noMaterials:true});
 const cancelled=m.run('produce',{productId:p.id,qty:1,minutes:1,materials:[],noMaterials:true});m.run('cancelProduction',{id:cancelled.id});
 const before=JSON.stringify(m.state),draft=C.productionDraft(m.state,p.id);
 assert.equal(draft.sourceId,latest.id);assert.equal(draft.qty,12);assert.equal(draft.minutes,75);assert.deepEqual(draft.materials,[{materialId,qty:1}]);
 draft.materials[0].qty=0.5;draft.qty=20;assert.equal(JSON.stringify(m.state),before);
});
test('selecting or preparing a repeat does not create events or change stock, cash or time',()=>{
 const {m,p,materialId}=setup();m.run('produce',{productId:p.id,qty:10,minutes:60,materials:[{materialId,qty:1}]});
 const before=JSON.stringify(m.state);for(let i=0;i<3;i++)C.productionDraft(m.state,p.id);assert.equal(JSON.stringify(m.state),before);
});
test('repeat saves a new identity and values actual material at current inventory cost',()=>{
 const {m,p,materialId}=setup();const old=m.run('produce',{productId:p.id,qty:10,minutes:60,timeKnown:true,materials:[{materialId,qty:1}]});
 m.run('purchase',{name:'Wax',qty:1,unit:'kg',payment:400});
 const draft=C.productionDraft(m.state,p.id),cash=C.totals(m.state).cashCents;
 const next=m.run('produce',{productId:p.id,qty:draft.qty,minutes:draft.minutes,timeKnown:draft.timeKnown,materials:draft.materials,noMaterials:draft.noMaterials});
 assert.notEqual(next.id,old.id);assert.equal(old.costCents,10000);assert.equal(next.costCents,20000);assert.equal(C.stock(m.state,p.id),20);assert.equal(C.totals(m.state).cashCents,cash);assert.equal(m.state.batches[0].costCents,10000);
});
test('repeat suggests corrected values from latest run and allows independent actual quantities and time',()=>{
 const {m,p,materialId}=setup();const old=m.run('produce',{productId:p.id,qty:10,minutes:60,materials:[{materialId,qty:1}]});
 m.run('editProduction',{id:old.id,productId:p.id,qty:12,minutes:75,timeKnown:true,materials:[{materialId,qty:0.8}]});
 const draft=C.productionDraft(m.state,p.id);assert.equal(draft.qty,12);assert.equal(draft.minutes,75);assert.equal(draft.materials[0].qty,0.8);
 const next=m.run('produce',{productId:p.id,qty:20,minutes:90,timeKnown:true,materials:[{materialId,qty:1}]});assert.equal(next.qty,20);assert.equal(next.timeSeconds,5400);assert.equal(m.state.batches[0].qty,12);assert.equal(m.state.batches[0].consumptions[0].qty,0.8);
});
test('unknown and real zero time keep different meanings in repeated production',()=>{
 const {m,p}=setup();m.run('produce',{productId:p.id,qty:1,minutes:'',timeKnown:false,materials:[],noMaterials:true});let draft=C.productionDraft(m.state,p.id);assert.equal(draft.minutes,null);assert.equal(draft.timeKnown,false);
 m.run('produce',{productId:p.id,qty:1,minutes:0,timeKnown:true,materials:[],noMaterials:true});draft=C.productionDraft(m.state,p.id);assert.equal(draft.minutes,0);assert.equal(draft.timeKnown,true);assert.equal(draft.noMaterials,true);
});
test('previously saved material template is preserved as fallback without assuming production time',()=>{
 const {m,p,materialId}=setup();m.run('saveTemplate',{productId:p.id,qty:10,materials:[{materialId,qty:1}]});const draft=C.productionDraft(m.state,p.id);assert.equal(draft.source,'template');assert.equal(draft.qty,10);assert.equal(draft.minutes,null);assert.equal(draft.timeKnown,false);
 m.run('produce',{productId:p.id,qty:15,minutes:45,materials:[{materialId,qty:1.5}]});assert.equal(C.productionDraft(m.state,p.id).source,'production');assert.equal(C.productionDraft(m.state,p.id).qty,15);
});
test('first production stays blank; unavailable materials can be suggested but cannot be saved twice',()=>{
 const {m,p,materialId}=setup();assert.equal(C.productionDraft(m.state,p.id),null);assert.throws(()=>C.productionDraft(m.state,'missing'));
 m.run('produce',{productId:p.id,qty:30,minutes:180,materials:[{materialId,qty:3}]});const before=JSON.stringify(m.state),draft=C.productionDraft(m.state,p.id);
 assert.equal(draft.materials[0].qty,3);assert.throws(()=>m.run('produce',{productId:p.id,...draft}),/suficiente/);assert.equal(JSON.stringify(m.state),before);
});
