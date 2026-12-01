/* Task-based UI. This variant never writes baseline or legacy browser records. */
(function () {
  'use strict';
  const Core = window.BatchCore;
  const I18n = window.TaskI18n;
  const Resumen = window.ResumenModule;
  const languageStorage={getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)};
  I18n.init(languageStorage);
  // Modal dialogs make the header inert, so each has its own language controls.
  document.querySelectorAll('dialog').forEach(dialog=>{
    const controls=document.querySelector('header .language-switch').cloneNode(true);
    controls.classList.add('dialog-language'); dialog.prepend(controls);
  });
  I18n.capture(document);
  const t = I18n.t, f = I18n.fragment, h = I18n.markup, html = I18n.html;
  const errors = new Map();
  let offlineMessage='Los registros se guardan solo en este navegador.';
  let detailRecord=null, resultSale=null, storageIssue=null;
  const STORAGE_KEY = 'pwa_tfg_tasks_v1';
  const $ = id => document.getElementById(id);
  const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const money = cents => '$' + (cents / 100).toFixed(2);
  const quantity = qty => qty.toLocaleString(I18n.language, {maximumFractionDigits:6});
  const duration = seconds => { const h=Math.floor(seconds/3600), m=Math.floor(seconds%3600/60), rest=seconds%60; return [h?h+' h':'',m?m+' min':'',rest?rest+' s':''].filter(Boolean).join(' ') || '0 min'; };
  const date = iso => new Date(iso).toLocaleString(I18n.language, {year:'numeric', day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit'});
  let state = Core.empty(), snapshot = null, blocked = false, activeView = 'home', busy = false, productReturn = null, pendingCancel = null, editing = null, pendingEdit = null, toastTimer;
  let resumenPeriod = 7, resumenMetric = 'hourly', resumenCacheKey = null;
  const cleanForms = new Map();
  let discardAction=null, purchaseChoice='', productionChoice='', productionSource=null, discardMessageKey='Puedes seguir editando o descartar estos cambios para continuar.';
  function records(kind) { return kind === 'batch' ? state.batches : kind === 'purchase' ? state.purchases : state.sales; }
  function load() {
    try { snapshot = localStorage.getItem(STORAGE_KEY); state = snapshot === null ? Core.empty() : Core.validate(JSON.parse(snapshot)); }
    catch (error) {
      blocked = true; storageIssue={key:'No se pueden leer los datos. No se ha borrado nada. No registres operaciones hasta resolver el almacenamiento.',error}; $('storage-error').hidden = false;
      $('storage-error').textContent = f('No se pueden leer los datos. No se ha borrado nada. No registres operaciones hasta resolver el almacenamiento. ') + I18n.errorText(error);
    }
  }
  function transact(command, input) {
    if (blocked) throw new Error(f('El almacenamiento no está disponible. No se ha cambiado nada.'));
    if (localStorage.getItem(STORAGE_KEY) !== snapshot) throw new Error(f('Los datos cambiaron en otra pestaña. Vuelve a abrir esta página antes de guardar.'));
    const change = Core.apply(state, command, input), nextSnapshot = JSON.stringify(change.state);
    try { localStorage.setItem(STORAGE_KEY, nextSnapshot); }
    catch (_) { throw new Error(f('No se pudo guardar. Revisa el espacio o los permisos del navegador. No se ha cambiado nada.')); }
    snapshot = nextSnapshot; state = change.state; render(); return change.result;
  }
  function toast(message) {
    $('toast').textContent = message; $('toast').hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 5500);
  }
  function syncStickyOffset() {
    const h = document.querySelector('header')?.offsetHeight || 64;
    document.documentElement.style.setProperty('--resumen-sticky-top', h + 'px');
  }
  function renderSummary(force = false) {
    if (activeView !== 'summary' || !Resumen) return;
    const key = [snapshot || '', I18n.language, resumenPeriod, resumenMetric].join('|');
    if (!force && key === resumenCacheKey) return;
    const model = Resumen.computeResumenModel(state, Core, {periodDays:resumenPeriod, metric:resumenMetric});
    $('resumen-root').innerHTML = Resumen.renderResumenHTML(model, I18n, {periodDays:resumenPeriod, metric:resumenMetric});
    resumenCacheKey = key;
  }
  function switchView(view) {
    if (!['home','inventory','production','purchase','cash','summary'].includes(view)) return;
    activeView = view;
    document.querySelectorAll('.view').forEach(el => { el.hidden = el.id !== 'view-' + view; });
    document.querySelectorAll('.navigation [data-view]').forEach(btn => {
      if (btn.dataset.view === view || (btn.dataset.view === 'home' && ['production','purchase'].includes(view))) btn.setAttribute('aria-current','page');
      else btn.removeAttribute('aria-current');
    });
    $('page-title').textContent = {home:f('Mi día de trabajo'),inventory:f('Mi inventario'),production:f('Registrar fabricación'),purchase:f('Registrar compra'),cash:f('Caja e historial'),summary:f('Resumen')}[view];
    if (view === 'summary') { syncStickyOffset(); renderSummary(); }
    window.scrollTo({top:0,behavior:'instant'}); $('page-title').focus({preventScroll:true});
  }
  function options() {
    const selected = $('production-product').value;
    $('production-product').innerHTML = h('<option value="">Elige un producto</option>') + state.products.map(p => html`<option value="${escape(p.id)}">${escape(p.name)}</option>`).join('');
    if (state.products.some(p => p.id === selected)) $('production-product').value = selected;
  }
  function renderProducts() {
    $('products-list').innerHTML = state.products.length ? state.products.map(p => {
      const qty = Core.stock(state,p.id);
      return html`<article class="item receta"><div class="item-fila product-head"><div><div class="item-nombre">${escape(p.name)}</div><div class="item-sub">Unidades listas para vender: ${quantity(qty)}</div></div></div><div class="item-acciones"><button class="btn btn-verde btn-sm" type="button" data-sell="${escape(p.id)}" ${!qty || blocked ? 'disabled' : ''}>Registrar venta</button><button class="btn-editar" type="button" data-produce="${escape(p.id)}">${t(Core.productionDraft(state,p.id)?.source==='production'?'Repetir fabricación':'Registrar fabricación')}</button></div></article>`;
    }).join('') : h('<div class="vacio"><p>Aún no has creado productos. Crea uno y registra su fabricación para añadir unidades.</p></div>');
    const ready = state.products.filter(p => Core.stock(state,p.id)>0);
    $('sale-options').innerHTML = ready.length ? ready.map(p => html`<button type="button" class="task-card" data-sell="${escape(p.id)}"><span><strong>${escape(p.name)}</strong><small>Unidades disponibles: ${quantity(Core.stock(state,p.id))}</small></span><span aria-hidden="true">→</span></button>`).join('') : h('<p>Aún no hay unidades disponibles. Registra una fabricación antes de añadir una venta.</p><button type="button" class="btn btn-verde" data-task="production">Registrar fabricación</button>');
  }
  function renderMaterials() {
    $('materials-list').innerHTML = state.materials.length ? state.materials.map(m => html`<article class="item"><div class="item-nombre">${escape(m.name)}</div><div class="item-sub">Disponible: ${quantity(m.qty)} ${escape(I18n.unitLabel(m.unit,m.qty))} · ${money(m.qty>0?m.valueCents/m.qty:0)} / ${escape(I18n.unitLabel(m.unit,1))}</div>${!m.qty?h('<span class="badge badge-agotado">Sin existencias</span>'):''}<div class="item-acciones"><button type="button" class="btn-editar" data-buy-again="${escape(m.id)}">Comprar de nuevo</button></div></article>`).join('') : h('<div class="vacio"><p>Aún no has registrado materiales. Añade una compra para empezar.</p></div>');
  }
  function title(e) { return e.kind === 'purchase' ? f('Compra: ')+state.materials.find(m=>m.id===e.materialId).name : (e.kind==='batch'?f('Fabricación: '):f('Venta: '))+e.productName; }
  function renderHistory() {
    const totals = Core.totals(state);
    $('cash-total').textContent = money(totals.cashCents); $('cash-in').textContent = money(totals.incomingCents); $('cash-out').textContent = money(totals.outgoingCents);
    const hourly = Core.hourlySummary(state);
    $('cash-hourly').textContent = hourly.hourlyCents === null ? t(hourly.incomplete?'Tiempo incompleto':'Sin duración registrada') : money(hourly.hourlyCents);
    $('hourly-warning').hidden=!hourly.incomplete;
    $('hourly-warning').textContent=t('Falta tiempo en {count} de {total} ventas. La cifra por hora no se muestra hasta completar el tiempo de fabricación y de venta.',{count:hourly.incomplete,total:hourly.count});
    const search = $('history-search').value.trim().toLocaleLowerCase(I18n.language);
    const entries = [...state.purchases.map(p=>({...p,kind:'purchase'})),...state.batches.map(b=>({...b,kind:'batch'})),...state.sales.map(s=>({...s,kind:'sale'}))].sort((a,b)=>b.sequence-a.sequence).filter(e=>title(e).toLocaleLowerCase(I18n.language).includes(search));
    $('history-list').innerHTML = entries.length ? entries.map(e=>html`<article class="item ${e.kind==='purchase'?'gasto':e.kind==='sale'?'ingreso':'receta'}"><div class="item-fila"><div><div class="item-nombre">${escape(title(e))}</div><div class="item-sub">${escape(date(e.createdAt))}${e.cancelled?f(' · ANULADO'):''}${e.editedAt?f(' · Editado'):''}</div></div><div class="item-monto">${e.kind==='batch'?quantity(e.qty)+f(' uds.'):(e.kind==='purchase'?'−':'+')+money(e.paymentCents)}</div></div><div class="item-acciones"><button class="btn-editar" type="button" data-detail="${escape(e.id)}" data-kind="${e.kind}">Ver detalle${e.cancelled?'':f(' o editar')}</button></div></article>`).join('') : h('<div class="vacio"><p>')+ (search?f('No hay registros con esa búsqueda.'):f('Todavía no hay movimientos.')) +h('</p></div>');
    $('home-cash').textContent=money(totals.cashCents);
    $('home-stock').textContent=quantity(state.products.reduce((sum,p)=>sum+Core.stock(state,p.id),0));
    $('start-guide').hidden = state.batches.some(b=>!b.cancelled);
    $('new-product-home').hidden = state.products.length>0;
  }
  function render() { options(); renderPurchaseOptions(); renderProducts(); renderMaterials(); renderHistory(); updateProductionSource(); I18n.applyStatic(document); renderSummary(); }
  function newProduct(origin) {
    productReturn=origin; $('product-form').reset(); $('product-error').textContent=''; $('product-dialog').showModal(); $('product-name').focus(); markClean('product-form');
  }
  function resetEditing() {
    editing=null;
    for (const prefix of ['purchase','production']) {
      $(prefix+'-form').reset(); $(prefix+'-error').textContent=''; $(prefix+'-edit-note').hidden=true; $(prefix+'-discard').hidden=true;
      $(prefix+'-heading').textContent=prefix==='purchase'?f('Registrar compra de material'):f('Registrar fabricación');
      $(prefix+'-form').querySelector('[type=submit]').textContent=prefix==='purchase'?f('Guardar compra'):f('Guardar fabricación');
    }
    for (const id of ['material-name','purchase-unit','production-product','new-product-production']) $(id).disabled=false;
    $('consumption-rows').replaceChildren(); $('consumption-rows').hidden=false; $('add-material').disabled=false;
    purchaseChoice=''; $('purchase-material').value=''; $('material-name-field').hidden=false; $('purchase-material-choice').hidden=false;
    productionChoice=''; productionSource=null; updateTimeField('production'); updateProductionSource();
    markClean('purchase-form'); markClean('production-form');
    $('sale-edit-note').hidden=true; $('sale-title').textContent=f('Registrar venta'); $('sale-form').querySelector('[type=submit]').textContent=f('Guardar venta');
  }
  function formSnapshot(form) {
    return JSON.stringify([...form.querySelectorAll('input,select')].map(el=>[el.type,el.type==='checkbox'?el.checked:el.id.endsWith('-minutes') && !el.value.trim() && !$(el.id.replace('-minutes','-time-unknown')).checked?'0':el.value]));
  }
  function markClean(id) { cleanForms.set(id,formSnapshot($(id))); }
  function formDirty(form) { return cleanForms.has(form.id) && formSnapshot(form)!==cleanForms.get(form.id); }
  function activeForm() { return ['purchase','production'].includes(activeView) ? activeView+'-form' : null; }
  function discardForm(id) {
    if (['purchase-form','production-form'].includes(id)) resetEditing();
    else { $(id).reset(); if(id==='cart-form') {$('cart-lines').replaceChildren();}  if(['sale-form','cart-form'].includes(id) && editing?.kind==='sale') editing=null; markClean(id); }
  }
  function guard(ids,action) {
    const dirty=ids.filter(id=>id && formDirty($(id)));
    if (!dirty.length) { action(); return; }
    discardMessageKey='Puedes seguir editando o descartar estos cambios para continuar.'; $('discard-description').textContent=t(discardMessageKey);
    discardAction=()=>{dirty.forEach(discardForm); action();};
    $('discard-dialog').showModal(); $('keep-draft').focus();
  }
  function startTask(task, productId, materialId) {
    guard([activeForm()],()=>{
      $('sale-picker').close();
      if (task==='sell') { openCart(); return; }
      resetEditing(); switchView(task);
      if (productId) fillProductionDraft(productId);
      if (materialId) choosePurchaseMaterial(materialId);
      updateProductionSource(); markClean(task+'-form');
    });
  }
  function renderPurchaseOptions() {
    const selected=$('purchase-material').value;
    $('purchase-material').innerHTML=h('<option value="">Nuevo material</option>')+state.materials.map(m=>html`<option value="${escape(m.id)}">${escape(m.name)} (${escape(t(m.unit))})</option>`).join('');
    $('purchase-material').value=selected;
  }
  function choosePurchaseMaterial(id) {
    purchaseChoice=id; $('purchase-material').value=id;
    const material=state.materials.find(m=>m.id===id);
    $('material-name-field').hidden=!!material; $('material-name').disabled=!!material; $('purchase-unit').disabled=!!material;
    if(material) {
      $('material-name').value=material.name; $('purchase-unit').value=material.unit;
      const last=state.purchases.filter(p=>p.materialId===id).sort((a,b)=>b.sequence-a.sequence)[0];
      $('purchase-qty').value=last?.qty??''; $('purchase-payment').value=last?(last.paymentCents/100).toFixed(2):'';
    } else { $('material-name').value=''; $('purchase-qty').value=''; $('purchase-payment').value=''; $('purchase-unit').value='kg'; }
    markClean('purchase-form');
  }
  function updateTimeField(prefix) {
    const unknown=$(prefix+'-time-unknown').checked;
    $(prefix+'-minutes').disabled=unknown; $(prefix+'-minutes').required=false;
  }
  function readMaterials(container) {
    return [...$(container).children].map(el=>{
      const materialId=el.querySelector('select').value,qty=el.querySelector('input').value;
      if(!materialId || qty==='') throw new Error(t('Completa o quita cada fila de material.'));
      return {materialId,qty};
    });
  }
  function updateProductionSource() {
    $('production-suggestion').hidden=!!editing || !productionSource;
    $('production-suggestion').textContent=t(productionSource==='production'
      ? 'Datos de la última fabricación. Revisa el número de unidades, las cantidades de materiales y el tiempo. Cambiar las unidades no cambia los materiales ni el tiempo automáticamente.'
      : 'Materiales guardados para este producto. Revisa las cantidades y registra el tiempo de esta fabricación. Cambiar las unidades no cambia las otras cantidades automáticamente.');
  }
  function fillProductionDraft(id) {
    productionChoice=id; $('production-product').value=id;
    const draft=id?Core.productionDraft(state,id):null;
    productionSource=draft?.source||null;
    $('production-error').textContent=''; errors.delete('production-error');
    $('consumption-rows').replaceChildren();
    $('production-qty').value=draft?.qty??'';
    $('production-minutes').value=draft?.minutes??'';
    $('production-time-unknown').checked=draft ? !draft.timeKnown : false;
    $('no-materials').checked=draft?.noMaterials??false;
    $('consumption-rows').hidden=$('no-materials').checked; $('add-material').disabled=$('no-materials').checked;
    draft?.materials.forEach(c=>addMaterialRow(c));
    updateTimeField('production'); updateProductionSource(); markClean('production-form');
  }
  function updateMaterialAvailability(el) {
    const m=state.materials.find(m=>m.id===el.querySelector('select').value);
    let available=m?.qty||0;
    if(m && editing?.kind==='batch') available+=state.batches.find(b=>b.id===editing.id).consumptions.filter(c=>c.materialId===m.id).reduce((sum,c)=>sum+c.qty,0);
    el.querySelector('[data-availability]').textContent=m?t('Disponible para esta fabricación: {qty} {unit}',{qty:quantity(available),unit:I18n.unitLabel(m.unit,available)}):'';
  }
  function addMaterialRow(consumption=null) {
    const available = state.materials.filter(m=>m.qty>0 || consumption?.materialId===m.id || (editing?.kind==='batch' && state.batches.find(b=>b.id===editing.id).consumptions.some(c=>c.materialId===m.id)));
    if (!available.length) { toast(f('Registra una compra antes de añadir materiales.')); return; }
    const el=document.createElement('div'); el.className='material-row'; const id='consumption-'+crypto.randomUUID();
    el.innerHTML=html`<div class="campo material-select"><label for="${id}" data-row-label="Material">Material</label><select id="${id}" class="consumption-material"><option value="">Elige material</option>${available.map(m=>html`<option value="${escape(m.id)}">${escape(m.name)} (${escape(t(m.unit))})</option>`).join('')}</select></div><div class="campo material-quantity"><label for="${id}-qty" data-row-label="Cantidad">Cantidad</label><input id="${id}-qty" type="number" min="0.000001" step="any" inputmode="decimal"></div><button class="btn-peligro remove-row" type="button" aria-label="Quitar fila de material" data-row-remove="true">×</button><span class="field-help material-availability" data-availability></span>`;
    el.querySelector('button').addEventListener('click',()=>el.remove()); $('consumption-rows').appendChild(el);
    if (consumption) { el.querySelector('select').value=consumption.materialId; el.querySelector('input').value=consumption.qty; }
    else el.querySelector('select').focus();
    el.querySelector('select').addEventListener('change',()=>updateMaterialAvailability(el)); updateMaterialAvailability(el);
  }
  function cartExisting() { return editing?.kind==='sale' ? state.sales.find(s=>s.id===editing.id && s.items) : null; }
  function cartAvailability(id) { return Core.saleAvailability(state,id,cartExisting()?.id); }
  function renderCartOptions() {
    const selected=$('cart-product').value;
    const products=state.products.filter(p=>cartAvailability(p.id)>0);
    $('cart-product').innerHTML=h('<option value="">Elige un producto</option>')+products.map(p=>html`<option value="${escape(p.id)}">${escape(p.name)} (${quantity(cartAvailability(p.id))})</option>`).join('');
    $('cart-product').value=selected;
    $('cart-add').disabled=blocked||!products.length; $('cart-product').disabled=!products.length;
    $('cart-no-stock').hidden=!!products.length; $('cart-production').hidden=!!products.length;
  }
  function updateCartLanguage() {
    renderCartOptions();
    $('cart-title').textContent=t(cartExisting()?'Editar venta':'Registrar venta');
    $('cart-submit').textContent=t(cartExisting()?'Revisar cambios':'Guardar venta');
    for(const el of $('cart-lines').children) {
      for(const label of el.querySelectorAll('[data-cart-label]')) label.textContent=t(label.dataset.cartLabel);
      for(const button of el.querySelectorAll('[data-cart-aria]')) button.setAttribute('aria-label',t(button.dataset.cartAria));
      el.querySelector('.cart-qty').max=cartAvailability(el.dataset.productId);
      showCartStockLimit(el,el.dataset.stockLimit==='true');
      el.querySelector('.cart-availability').textContent=t('Unidades disponibles: {qty}',{qty:quantity(cartAvailability(el.dataset.productId))});
    }
    updateCartTotals();
  }
  function historicalCartTotal(items) {
    const previous=cartExisting();
    if(!previous || previous.paymentCents===previous.subtotalCents || items.length!==previous.items.length)return null;
    return items.every(item=>{const old=previous.items.find(old=>old.productId===item.productId);return old && Number(item.qty)===old.qty && item.unitPrice!=='' && Math.round(Number(item.unitPrice)*100)===old.unitPriceCents;})?previous.paymentCents:null;
  }
  function updateCartTotals() {
    const rows=[...$('cart-lines').children];
    $('cart-empty').hidden=!!rows.length; $('cart-submit').disabled=blocked||!rows.length;
    let sum=0,complete=!!rows.length;
    for(const el of rows) {
      const qty=Number(el.querySelector('.cart-qty').value),priceText=el.querySelector('.cart-price').value,price=Number(priceText);
      const valid=Number.isInteger(qty)&&qty>0&&priceText!==''&&Number.isFinite(price)&&price>=0;
      const gross=valid?qty*Math.round((price+Number.EPSILON)*100):0;
      el.querySelector('.cart-line-total').textContent=valid?money(gross):'—'; sum+=gross;complete=complete&&valid;
    }
    const historical=historicalCartTotal(rows.map(el=>({productId:el.dataset.productId,qty:el.querySelector('.cart-qty').value,unitPrice:el.querySelector('.cart-price').value})));
    $('cart-historical-total').hidden=historical===null;
    $('cart-payment').value=complete&&sum>0?((historical??sum)/100).toFixed(2):'';
  }
  function showCartStockLimit(el,show) {
    el.dataset.stockLimit=String(show);
    const message=el.querySelector('.cart-stock-error');message.hidden=!show;
    message.textContent=show?t('No quedan más unidades. Máximo disponible para esta venta: {qty}.',{qty:quantity(cartAvailability(el.dataset.productId))}):'';
  }
  function changeCartQuantity(el,value) {
    const input=el.querySelector('.cart-qty'),limit=cartAvailability(el.dataset.productId);
    input.max=limit;
    const exceeds=value!=='' && Number(value)>limit;
    input.value=exceeds?limit:value;
    showCartStockLimit(el,exceeds);updateCartTotals();
  }
  function addCartRow(id,existing=null) {
    const p=state.products.find(p=>p.id===id); if(!p)return;
    const same=[...$('cart-lines').children].find(el=>el.dataset.productId===id);
    if(same) {changeCartQuantity(same,Number(same.querySelector('.cart-qty').value||0)+1);return;}
    const el=document.createElement('article'),key='cart-'+crypto.randomUUID();
    el.className='cart-line';el.dataset.productId=id;
    el.innerHTML=html`<div class="section-heading"><h3>${escape(p.name)}</h3><button type="button" class="btn-peligro" data-cart-aria="Quitar producto" aria-label="Quitar producto">×</button></div><p class="field-help cart-availability"></p><div class="cart-fields"><div class="campo"><label for="${key}-qty" data-cart-label="Cantidad">Cantidad</label><div class="cart-stepper"><button type="button" data-cart-aria="Reducir cantidad" aria-label="Reducir cantidad">−</button><input id="${key}-qty" class="cart-qty" type="number" inputmode="numeric" min="1" step="1" required><button type="button" data-cart-aria="Aumentar cantidad" aria-label="Aumentar cantidad">+</button></div></div><div class="campo"><label for="${key}-price" data-cart-label="Precio por unidad ($)">Precio por unidad ($)</label><input id="${key}-price" class="cart-price" type="number" inputmode="decimal" min="0" step="0.01" required></div></div><div class="detail-row"><span data-cart-label="Importe de esta línea">Importe de esta línea</span><strong class="cart-line-total"></strong></div><p class="form-error cart-stock-error" role="alert" hidden></p>`;
    const price=existing?existing.unitPriceCents:Core.priceSuggestion(state,id);
    el.querySelector('.cart-qty').value=existing?.qty??1; el.querySelector('.cart-price').value=price===null?'':(price/100).toFixed(2);
    const buttons=el.querySelectorAll('button');
    buttons[0].addEventListener('click',()=>{el.remove();updateCartTotals();});
    buttons[1].addEventListener('click',()=>changeCartQuantity(el,Math.max(1,Number(el.querySelector('.cart-qty').value||1)-1)));
    buttons[2].addEventListener('click',()=>changeCartQuantity(el,Number(el.querySelector('.cart-qty').value||0)+1));
    el.addEventListener('input',event=>{if(event.target.classList.contains('cart-qty')) changeCartQuantity(el,event.target.value);else updateCartTotals();}); $('cart-lines').appendChild(el);updateCartLanguage();
  }
  function openCart(id=null,existing=null) {
    $('sale-picker').close(); $('cart-form').reset(); $('cart-lines').replaceChildren(); $('cart-error').textContent=''; errors.delete('cart-error');
    editing=existing?{kind:'sale',id:existing.id}:null;
    if(existing) {
      existing.items.forEach(item=>addCartRow(item.productId,item));
      $('cart-minutes').value=existing.timeKnown===false?'':existing.sellingSeconds/60;
      $('cart-time-unknown').checked=existing.timeKnown===false;
    } else if(id) addCartRow(id);
    updateTimeField('cart'); updateCartLanguage(); markClean('cart-form');
    $('cart-dialog').showModal(); $('cart-product').focus();
  }
  function cartDetails(sale) {
    if(!sale.items)return '';
    return h('<div class="cart-receipt">')+sale.items.map(item=>row(quantity(item.qty)+' × '+item.productName+(item.paymentCents===item.grossCents?' · '+money(item.unitPriceCents):''),money(item.paymentCents))).join('')+h('</div><details><summary>Reparto del tiempo de venta</summary><p class="hint">El tiempo de venta se reparte según el valor de los productos y se cuenta una sola vez.</p></details>');
  }
  function openSale(id, existing=null) {
    const p=state.products.find(p=>p.id===id); if (!p) return;
    $('sale-picker').close(); $('sale-form').reset(); $('sale-error').textContent=''; $('sale-product-id').value=id;
    $('sale-product-name').textContent=p.name; $('sale-available').textContent=t(existing?'Inventario actual, incluida esta venta: {qty}':'Unidades disponibles: {qty}',{qty:quantity(Core.stock(state,id)+(existing?existing.qty:0))});
    $('sale-qty').removeAttribute('max'); $('sale-qty').value=existing?existing.qty:1; $('sale-minutes').value=existing?existing.sellingSeconds/60:'';
    $('sale-time-unknown').checked=existing?.timeKnown===false; updateTimeField('sale');
    if (existing) $('sale-payment').value=(existing.paymentCents/100).toFixed(2);
    $('sale-edit-note').hidden=!existing; $('sale-title').textContent=existing?f('Editar venta'):f('Registrar venta');
    $('sale-form').querySelector('[type=submit]').textContent=existing?f('Revisar cambios'):f('Guardar venta');
    editing=existing?{kind:'sale',id:existing.id}:null; $('sale-dialog').showModal(); $('sale-qty').focus(); markClean('sale-form');
  }
  function row(label,value) { return html`<div class="detail-row"><span>${escape(label)}</span><strong>${escape(value)}</strong></div>`; }
  function saleDetails(sale) {
    const t=Core.saleTotals(sale,state);
    return row(f('Materiales de esta venta'),money(t.costCents))+row(f('Tiempo de fabricación asignado'),sale.allocations.every(a=>Core.productionTimeKnown(state.batches.find(b=>b.id===a.batchId)))?duration(t.productionSeconds):f('Tiempo incompleto'))+row(f('Tiempo adicional de venta'),sale.timeKnown===false?f('Sin tiempo registrado'):duration(sale.sellingSeconds))+row(f('Después del coste de materiales'),money(t.netCents))+row(f('Por hora, después del coste de materiales'),t.hourlyCents===null?f(t.timeComplete?'Sin duración registrada':'Tiempo incompleto'):money(t.hourlyCents)+'/h')+h('<p class="hint">No incluye alquiler, transporte, impuestos ni otros gastos. El tiempo asignado puede proceder de días anteriores; no es todo el trabajo de hoy.</p><details><summary>Fabricaciones utilizadas</summary><p class="hint">Se utilizan primero las fabricaciones registradas más antiguas con unidades disponibles.</p><ul>')+sale.allocations.map(a=>h('<li>')+quantity(a.qty)+' '+I18n.unitLabel('unidades',a.qty)+' · '+escape(date(state.batches.find(b=>b.id===a.batchId).createdAt))+' · '+money(a.costCents)+h('</li>')).join('')+h('</ul></details>');
  }
  function showSaleResult(sale) {
    resultSale=sale.id;
    $('result-title').textContent=f('Venta registrada');
    $('result-content').innerHTML=h('<div class="result-block"><h3>')+escape(sale.productName)+h('</h3>')+row(f('Total recibido'),money(sale.paymentCents))+row(f('Unidades vendidas'),quantity(sale.qty))+h('</div>')+cartDetails(sale)+(sale.items?sale.items.map(item=>row(item.productName+' · '+t('Unidades disponibles'),quantity(Core.stock(state,item.productId)))).join(''):row(f('Unidades disponibles'),quantity(Core.stock(state,sale.productId))))+h('<details><summary>Cómo se calculan estas cifras</summary>')+saleDetails(sale)+h('</details>');
    if (!$('result-dialog').open) $('result-dialog').showModal();
  }
  function showDetail(kind,id) {
    detailRecord={kind,id};
    const e=records(kind).find(e=>e.id===id); if (!e) return;
    $('history-title').textContent=kind==='batch'?f('Fabricación'):kind==='purchase'?f('Compra de material'):f('Venta');
    const material=kind==='purchase'?state.materials.find(m=>m.id===e.materialId):null;
    let content=h('<h3>')+escape(material?material.name:e.productName)+h('</h3><p class="hint">')+escape(date(e.createdAt))+(e.cancelled?f(' · Anulado'):'')+h('</p>');
    if (kind==='batch') content+=row(f('Unidades fabricadas'),quantity(e.qty))+row(f('Unidades que quedan'),quantity(e.remainingQty))+row(f('Materiales utilizados'),money(e.costCents))+row(f('Tiempo total'),Core.productionTimeKnown(e)?duration(e.timeSeconds):f('Sin tiempo registrado'))+h('<ul>')+e.consumptions.map(c=>h('<li>')+escape(c.materialName)+': '+quantity(c.qty)+' '+escape(I18n.unitLabel(c.unit,c.qty))+h('</li>')).join('')+h('</ul>');
    else if (kind==='purchase') content+=row(f('Cantidad comprada'),quantity(e.qty)+' '+I18n.unitLabel(material.unit,e.qty))+row(f('Total pagado'),money(e.paymentCents));
    else content+=cartDetails(e)+row(f('Unidades vendidas'),quantity(e.qty))+row(f('Total recibido'),money(e.paymentCents))+saleDetails(e);
    const purchaseUsed = kind==='purchase' && state.batches.some(b=>!b.cancelled && b.consumptions.some(c=>c.materialId===e.materialId));
    if (purchaseUsed) content+=h('<p class="alerta-info">Este material ya se usó en una fabricación. La edición de esta compra está bloqueada para proteger los costes posteriores. Esta versión permite corregir las fabricaciones y ventas desde sus propios registros.</p>');
    else if (!e.cancelled) content+=html`<button type="button" class="btn btn-azul" data-edit="${escape(e.id)}" data-kind="${kind}">Editar registro</button>`;
    if (!e.cancelled && kind!=='purchase') content+=html`<details><summary>¿Registraste una operación que no ocurrió?</summary><button type="button" class="btn-peligro" data-cancel="${escape(e.id)}" data-kind="${kind}">Anular registro completo</button></details>`;
    if (e.revisions?.length) content+=h('<details><summary>Historial de cambios (')+e.revisions.length+h(')</summary><ol class="history-revisions">')+e.revisions.map(r=>h('<li>')+escape(date(r.changedAt))+f(' · Antes: ')+quantity(r.before.qty)+' '+(kind==='purchase'?escape(I18n.unitLabel(material.unit,r.before.qty)):I18n.unitLabel('unidades',r.before.qty))+(kind==='batch'?' · '+duration(r.before.timeSeconds)+f(' · materiales ')+money(r.before.costCents):' · '+money(r.before.paymentCents))+h('</li>')).join('')+h('</ol></details>');
    $('history-content').innerHTML=content; if (!$('history-dialog').open) $('history-dialog').showModal();
  }
  function openEdit(kind,id) {
    const e=records(kind).find(e=>e.id===id); if (!e || e.cancelled) return;
    $('history-dialog').close(); resetEditing(); editing={kind,id};
    if (kind==='sale') { if(e.items) openCart(null,e); else openSale(e.productId,e); return; }
    const prefix=kind==='batch'?'production':'purchase'; switchView(prefix);
    $(prefix+'-heading').textContent=kind==='batch'?f('Editar fabricación'):f('Editar compra');
    $(prefix+'-edit-note').hidden=false; $(prefix+'-discard').hidden=false;
    $(prefix+'-form').querySelector('[type=submit]').textContent=f('Revisar cambios');
    if (kind==='purchase') {
      const m=state.materials.find(m=>m.id===e.materialId);
      $('material-name').value=m.name; $('material-name').disabled=true; $('purchase-unit').value=m.unit; $('purchase-unit').disabled=true;
      $('purchase-material-choice').hidden=true; $('material-name-field').hidden=false;
      $('purchase-qty').value=e.qty; $('purchase-payment').value=(e.paymentCents/100).toFixed(2);
      $('purchase-edit-note').textContent=f('Corrige cantidad o importe. Si este material ya se usó en una fabricación, la corrección de la compra estará bloqueada en esta versión.');
    } else {
      const linked=state.sales.filter(s=>!s.cancelled && s.allocations.some(a=>a.batchId===id));
      $('production-product').value=e.productId; productionChoice=e.productId; productionSource=null; $('production-product').disabled=true; $('new-product-production').disabled=true;
      $('production-qty').value=e.qty; $('production-minutes').value=e.timeSeconds/60;
      $('production-time-unknown').checked=!Core.productionTimeKnown(e); updateTimeField('production');
      $('no-materials').checked=!e.consumptions.length; $('consumption-rows').hidden=!e.consumptions.length; $('add-material').disabled=!e.consumptions.length;
      e.consumptions.forEach(c=>addMaterialRow(c));
      $('production-edit-note').textContent=linked.length?f('Esta fabricación tiene ')+linked.length+(linked.length===1?f(' venta. No puedes'):f(' ventas. No puedes'))+f(' indicar menos unidades que las ya vendidas. Si cambias materiales o tiempo, se actualizarán sus costes y tiempos asignados.'):f('Corrige las unidades, los materiales o el tiempo sin borrar esta fabricación.');
    }
    markClean(prefix+'-form'); updateProductionSource();
  }
  function reviewEdit(command,input) {
    const change=Core.apply(state,command,input), before=records(editing.kind).find(e=>e.id===input.id), after=change.result;
    let content=row(f('Cantidad'),quantity(before.qty)+' → '+quantity(after.qty));
    if (editing.kind==='batch') {
      content+=row(f('Tiempo total'),(Core.productionTimeKnown(before)?duration(before.timeSeconds):t('Sin tiempo registrado'))+' → '+(Core.productionTimeKnown(after)?duration(after.timeSeconds):t('Sin tiempo registrado')))+row(f('Coste de materiales'),money(before.costCents)+' → '+money(after.costCents));
      const affected=state.sales.filter(s=>!s.cancelled && s.allocations.some(a=>a.batchId===before.id));
      content+=h('<p>Se actualizarán las unidades disponibles y los materiales restantes.</p>');
      if (affected.length) content+=h('<p class="alerta-info">También se recalcularán el coste y el tiempo de fabricación asignados a ')+affected.length+(affected.length===1?h(' venta. El importe cobrado no cambia.</p>'):h(' ventas. Sus importes cobrados no cambian.</p>'));
      content+=h('<p class="hint">El material que se mantiene conserva su coste registrado. Si añades consumo, la parte adicional usa el valor del material disponible ahora. Otras fabricaciones conservan sus costes.</p>');
    } else content+=row(editing.kind==='sale'?f('Total recibido'):f('Total pagado'),money(before.paymentCents)+' → '+money(after.paymentCents));
    if (editing.kind==='sale') content+=row(f('Tiempo adicional'),(before.timeKnown===false?t('Sin tiempo registrado'):duration(before.sellingSeconds))+' → '+(after.timeKnown===false?t('Sin tiempo registrado'):duration(after.sellingSeconds)))+h('<p>Se actualizarán el saldo y las unidades disponibles. Las demás ventas no cambiarán.</p>');
    if(after.items) content+=h('<h3>Antes</h3>')+cartDetails(before)+h('<h3>Después</h3>')+cartDetails(after);
    content+=row(f('Saldo registrado'),money(Core.totals(state).cashCents)+' → '+money(Core.totals(change.state).cashCents));
    pendingEdit={command,input,snapshot,kind:editing.kind,origin:editing.kind==='sale'?'sale-dialog':null};
    $('edit-summary').innerHTML=content; $('edit-confirm-error').textContent='';
    // Keep the editing form underneath so Back/Escape returns without losing input.
    if (!$('edit-confirm').open) $('edit-confirm').showModal();
  }
  function submit(formId,errorId,action) {
    $(formId).addEventListener('submit',event=>{
      event.preventDefault(); if (busy) return;
      $(errorId).textContent=''; errors.delete(errorId); busy=true;
      const button=$(formId).querySelector('[type=submit]'); button.disabled=true;
      try { action(); }
      catch (error) { errors.set(errorId,error); $(errorId).textContent=I18n.errorText(error); $(errorId).setAttribute('tabindex','-1'); $(errorId).focus(); }
      finally { busy=false; button.disabled=blocked||(formId==='cart-form'&&!$('cart-lines').children.length); }
    });
  }
  function refreshLanguage() {
    const focused=document.activeElement;
    render();
    $('page-title').textContent={home:f('Mi día de trabajo'),inventory:f('Mi inventario'),production:f('Registrar fabricación'),purchase:f('Registrar compra'),cash:f('Caja e historial'),summary:f('Resumen')}[activeView];
    syncStickyOffset();
    $('offline-status').textContent=t(offlineMessage);
    for (const prefix of ['purchase','production']) {
      const isEdit=editing?.kind===(prefix==='purchase'?'purchase':'batch');
      $(prefix+'-heading').textContent=isEdit?(prefix==='purchase'?t('Editar compra'):t('Editar fabricación')):(prefix==='purchase'?t('Registrar compra de material'):t('Registrar fabricación'));
      $(prefix+'-form').querySelector('[type=submit]').textContent=isEdit?t('Revisar cambios'):(prefix==='purchase'?t('Guardar compra'):t('Guardar fabricación'));
    }
    if (editing?.kind==='batch') {
      const linked=state.sales.filter(s=>!s.cancelled && s.allocations.some(a=>a.batchId===editing.id));
      $('production-edit-note').textContent=linked.length?f('Esta fabricación tiene ')+linked.length+f(linked.length===1?' venta. No puedes':' ventas. No puedes')+f(' indicar menos unidades que las ya vendidas. Si cambias materiales o tiempo, se actualizarán sus costes y tiempos asignados.'):t('Corrige las unidades, los materiales o el tiempo sin borrar esta fabricación.');
    }
    if (editing?.kind==='purchase') $('purchase-edit-note').textContent=t('Corrige cantidad o importe. Si este material ya se usó en una fabricación, la corrección de la compra estará bloqueada en esta versión.');
    // Change unit labels without replacing material rows or losing quantities.
    for (const select of document.querySelectorAll('.consumption-material')) {
      for (const option of select.options) {
        const material=state.materials.find(m=>m.id===option.value);
        option.textContent=material?material.name+' ('+t(material.unit)+')':t('Elige material');
      }
    }
    for (const el of $('consumption-rows').children) updateMaterialAvailability(el);
    for (const label of document.querySelectorAll('[data-row-label]')) label.textContent=t(label.dataset.rowLabel);
    for (const button of document.querySelectorAll('[data-row-remove]')) button.setAttribute('aria-label',t('Quitar fila de material'));
    if ($('sale-dialog').open) {
      const sale=editing?.kind==='sale'?state.sales.find(s=>s.id===editing.id):null;
      const id=$('sale-product-id').value;
      $('sale-title').textContent=sale?t('Editar venta'):t('Registrar venta');
      $('sale-form').querySelector('[type=submit]').textContent=sale?t('Revisar cambios'):t('Guardar venta');
      $('sale-available').textContent=t(sale?'Inventario actual, incluida esta venta: {qty}':'Unidades disponibles: {qty}',{qty:quantity(Core.stock(state,id)+(sale?sale.qty:0))});
    }
    if ($('cart-dialog').open) updateCartLanguage();
    if ($('history-dialog').open && detailRecord) showDetail(detailRecord.kind,detailRecord.id);
    if ($('result-dialog').open && resultSale) showSaleResult(state.sales.find(s=>s.id===resultSale));
    if ($('edit-confirm').open && pendingEdit) reviewEdit(pendingEdit.command,pendingEdit.input);
    if ($('cancel-dialog').open && pendingCancel) $('cancel-description').textContent=t(pendingCancel.kind==='batch'?'Se devolverán los materiales y se retirarán las unidades. Si hay ventas activas, corrígelas primero.':'Las unidades volverán al inventario y el importe de esta venta se restará del saldo registrado.');
    for (const [id,error] of errors) if ($(id).textContent) $(id).textContent=I18n.errorText(error);
    if (storageIssue) $('storage-error').textContent=t(storageIssue.key)+(storageIssue.error?' '+I18n.errorText(storageIssue.error):'');
    if($('discard-dialog').open) $('discard-description').textContent=t(discardMessageKey);
    $('toast').hidden=true;
    if (focused?.isConnected) focused.focus({preventScroll:true});
  }
  load(); render();
  ['purchase-form','production-form','sale-form','cart-form','product-form'].forEach(markClean);
  $('hourly-help').addEventListener('click',()=> $('hourly-help-dialog').showModal());
  document.addEventListener('click',event=>{
    const btn=event.target.closest('button'); if (!btn) return;
    if (btn.dataset.language) {
      const saved=I18n.setLanguage(btn.dataset.language,languageStorage);
      refreshLanguage();
      if (!saved) toast(t('Idioma cambiado. No se pudo guardar la preferencia en este navegador.'));
      return;
    }
    if (btn.dataset.view) {
      if(btn.dataset.view!==activeView) guard([activeForm()],()=>switchView(btn.dataset.view));
    }
    if (btn.dataset.close) {
      const dialog=$(btn.dataset.close), form=dialog.querySelector('form');
      guard(form && cleanForms.has(form.id)?[form.id]:[],()=>dialog.close());
    }
    if (btn.dataset.task) startTask(btn.dataset.task);
    if (btn.dataset.sell) openCart(btn.dataset.sell);
    if (btn.dataset.buyAgain) startTask('purchase',null,btn.dataset.buyAgain);
    if (btn.dataset.produce) startTask('production',btn.dataset.produce);
    if (btn.dataset.detail) showDetail(btn.dataset.kind,btn.dataset.detail);
    if (btn.dataset.edit) openEdit(btn.dataset.kind,btn.dataset.edit);
    if (btn.dataset.cancel) {
      pendingCancel={kind:btn.dataset.kind,id:btn.dataset.cancel};
      $('cancel-description').textContent=btn.dataset.kind==='batch'?f('Se devolverán los materiales y se retirarán las unidades. Si hay ventas activas, corrígelas primero.'):f('Las unidades volverán al inventario y el importe de esta venta se restará del saldo registrado.');
      $('cancel-error').textContent=''; $('history-dialog').close(); $('cancel-dialog').showModal();
    }
  });
  $('new-product').addEventListener('click',()=>newProduct('inventory'));
  $('new-product-home').addEventListener('click',()=>newProduct('home'));
  $('new-product-production').addEventListener('click',()=>newProduct('production'));
  $('add-material').addEventListener('click',()=>addMaterialRow());
  $('no-materials').addEventListener('change',()=>{const off=$('no-materials').checked; $('consumption-rows').hidden=off; $('add-material').disabled=off;});
  for (const prefix of ['purchase','production']) $(prefix+'-discard').addEventListener('click',()=>guard([prefix+'-form'],()=>{resetEditing(); switchView('cash');}));
  $('keep-draft').addEventListener('click',()=>{discardAction=null;$('discard-dialog').close();});
  $('discard-draft').addEventListener('click',()=>{const action=discardAction;discardAction=null;$('discard-dialog').close();action?.();});
  $('discard-dialog').addEventListener('cancel',()=>{discardAction=null;});
  for(const id of ['sale-dialog','cart-dialog','product-dialog']) $(id).addEventListener('cancel',event=>{
    event.preventDefault();const form=$(id).querySelector('form'); guard([form.id],()=>$(id).close());
  });
  $('purchase-material').addEventListener('change',()=>{
    const next=$('purchase-material').value; $('purchase-material').value=purchaseChoice;
    guard(['purchase-form'],()=>choosePurchaseMaterial(next));
  });
  for(const prefix of ['production','sale','cart']) {
    $(prefix+'-time-unknown').addEventListener('change',()=>updateTimeField(prefix));
    $(prefix+'-minutes').addEventListener('blur',()=>{if(!$(prefix+'-time-unknown').checked && $(prefix+'-minutes').value==='') $(prefix+'-minutes').value='0';});
  }
  $('production-product').addEventListener('change',()=>{
    const next=$('production-product').value; $('production-product').value=productionChoice;
    guard(['production-form'],()=>fillProductionDraft(next));
  });
  $('history-search').addEventListener('input',renderHistory);
  submit('product-form','product-error',()=>{
    const p=transact('product',{name:$('product-name').value}); markClean('product-form'); $('product-dialog').close();
    if (productReturn==='production') guard(['production-form'],()=>fillProductionDraft(p.id));
    toast(f('Producto creado. Registra su fabricación para añadir unidades.'));
  });
  submit('purchase-form','purchase-error',()=>{
    const input={qty:$('purchase-qty').value,payment:$('purchase-payment').value};
    if (editing?.kind==='purchase') { reviewEdit('editPurchase',{...input,id:editing.id}); return; }
    transact('purchase',{...input,materialId:$('purchase-material').value||undefined,name:$('material-name').value,unit:$('purchase-unit').value}); resetEditing(); switchView('home'); toast(f('Compra guardada. Materiales y caja actualizados.'));
  });
  submit('production-form','production-error',()=>{
    const noMaterials=$('no-materials').checked;
    const materials=noMaterials?[]:readMaterials('consumption-rows');
    const input={productId:$('production-product').value,qty:$('production-qty').value,minutes:$('production-minutes').value,timeKnown:!$('production-time-unknown').checked,materials,noMaterials};
    if (editing?.kind==='batch') { reviewEdit('editProduction',{...input,id:editing.id}); return; }
    const b=transact('produce',input); resetEditing(); switchView('home'); toast(t('Fabricación guardada: {qty} {unit} de {product}.',{qty:quantity(b.qty),unit:I18n.unitLabel('unidades',b.qty),product:b.productName}));
  });
  $('cart-production').addEventListener('click',()=>guard(['cart-form'],()=>{$('cart-dialog').close();startTask('production');}));
  $('cart-add').addEventListener('click',()=>{
    const id=$('cart-product').value;
    if(!id) {toast(t('Elige un producto para añadirlo.'));return;}
    addCartRow(id);$('cart-product').value='';
  });
  submit('cart-form','cart-error',()=>{
    const input={items:[...$('cart-lines').children].map(el=>({productId:el.dataset.productId,qty:el.querySelector('.cart-qty').value,unitPrice:el.querySelector('.cart-price').value})),minutes:$('cart-minutes').value,timeKnown:!$('cart-time-unknown').checked};
    const historical=historicalCartTotal(input.items); if(historical!==null)input.payment=historical/100;
    if(cartExisting()) {reviewEdit('editCart',{...input,id:editing.id});return;}
    const sale=transact('sellCart',input);markClean('cart-form');$('cart-dialog').close();switchView('home');showSaleResult(sale);
  });
  submit('sale-form','sale-error',()=>{
    const input={productId:$('sale-product-id').value,qty:$('sale-qty').value,payment:$('sale-payment').value,minutes:$('sale-minutes').value,timeKnown:!$('sale-time-unknown').checked};
    if (editing?.kind==='sale') { reviewEdit('editSale',{...input,id:editing.id}); return; }
    const sale=transact('sell',input); markClean('sale-form'); $('sale-dialog').close(); switchView('home'); showSaleResult(sale);
  });
  submit('edit-confirm-form','edit-confirm-error',()=>{
    if (!pendingEdit || pendingEdit.snapshot!==snapshot) throw new Error(f('Los datos cambiaron. Vuelve a abrir el registro antes de editarlo.'));
    const saved=transact(pendingEdit.command,pendingEdit.input),kind=pendingEdit.kind;
    markClean('sale-form'); markClean('cart-form'); $('edit-confirm').close(); $('sale-dialog').close(); $('cart-dialog').close(); pendingEdit=null; resetEditing(); switchView('cash'); showDetail(kind,saved.id); toast(f('Cambios guardados. No se ha duplicado el registro.'));
  });
  submit('cancel-form','cancel-error',()=>{
    if (!pendingCancel) throw new Error(f('Elige un registro.'));
    transact(pendingCancel.kind==='batch'?'cancelProduction':'cancelSale',{id:pendingCancel.id}); $('cancel-dialog').close(); pendingCancel=null; toast(f('Registro anulado. Inventario y caja actualizados.'));
  });
  window.addEventListener('storage',e=>{
    if (e.key===STORAGE_KEY || e.key===null) {
      blocked=true; storageIssue={key:'Los datos cambiaron en otra pestaña. Vuelve a abrir esta página antes de guardar.'}; $('storage-error').textContent=f('Los datos cambiaron en otra pestaña. Vuelve a abrir esta página antes de guardar.'); $('storage-error').hidden=false;
      document.querySelectorAll('form [type=submit]').forEach(b=>b.disabled=true);
    }
  });
  window.addEventListener('beforeunload',e=>{
    if ((activeForm() && formDirty($(activeForm()))) || ['sale-dialog','cart-dialog','product-dialog'].some(id=>$(id).open && formDirty($(id).querySelector('form')))) {e.preventDefault(); e.returnValue='';}
  });
  $('resumen-root').addEventListener('click',event=>{
    const btn=event.target.closest('button'); if (!btn) return;
    if (btn.dataset.resumenPeriod) { resumenPeriod=Number(btn.dataset.resumenPeriod)===30?30:7; renderSummary(true); }
    else if (btn.dataset.resumenMetric) { resumenMetric=btn.dataset.resumenMetric; renderSummary(true); }
    else if (btn.dataset.resumenNav) switchView(btn.dataset.resumenNav);
  });
  syncStickyOffset();
  window.addEventListener('resize',syncStickyOffset);
  if (blocked) document.querySelectorAll('form [type=submit]').forEach(b=>b.disabled=true);
  switchView(activeView);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{
    offlineMessage='Disponible sin conexión · registros guardados solo en este navegador.'; $('offline-status').textContent=t(offlineMessage);
  }).catch(()=>{offlineMessage='Registros locales · no se ha completado la preparación sin conexión.'; $('offline-status').textContent=t(offlineMessage);});
})();
