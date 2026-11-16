(() => {
  'use strict';
  // Runs before either editor starts its API requests, in the same network context.
  const stuki = location.pathname.startsWith('/stuki');
  if (window.parent !== window) {
    const prefix = '#elte-local-copy=';
    if (stuki && location.hash.startsWith(prefix)) {
      const url = new URL(location.href);
      const encoded = new URLSearchParams(url.hash.slice(1)).get('elte-local-copy');
      url.searchParams.set('data',encoded);
      url.hash = '';
      function preventReferrers() {
        if (!document.head) return false;
        const policy = document.createElement('meta');
        policy.name = 'referrer';
        policy.content = 'no-referrer';
        document.head.prepend(policy);
        return true;
      }
      if (!preventReferrers()) {
        const observer = new MutationObserver(()=>{ if (preventReferrers()) observer.disconnect(); });
        observer.observe(document,{childList:true,subtree:true});
      }
      history.replaceState(null,'',url);
    }
    return;
  }
  const resource = stuki ? 'structograms' : 'specifications';
  const api = 'https://webprogramozas.inf.elte.hu';
  const accountURL = `${api}:3000/me`;
  const collectionURL = `${api}:3001/${resource}`;
  const nativeFetch = window.fetch.bind(window);
  const enabled = new Promise(resolve=>{
    const timer = setTimeout(()=>resolve(false),2000);
    window.addEventListener('elte-extras-offline-setting',event=>{
      clearTimeout(timer);
      resolve(event.detail === true);
    },{once:true});
  });
  const uuid = new URLSearchParams(location.search).get('uuid');
  const sharedData = new URLSearchParams(location.search).get('data');
  const validId = id => typeof id === 'string' && /^[\w-]{1,128}$/.test(id);
  let database;
  let gallery;
  const ownerKey = `elte-extras:${resource}:offline-owner`;
  let owner;
  try { owner = localStorage.getItem(ownerKey); } catch { /* Storage may be disabled. */ }

  function store(mode,operation) {
    database ??= new Promise((resolve,reject)=>{
      const request = indexedDB.open('elte-extras-local-editors',1);
      request.onupgradeneeded = ()=>request.result.createObjectStore('documents',{keyPath:'key'});
      request.onsuccess = ()=>resolve(request.result);
      request.onerror = ()=>reject(request.error);
    });
    return database.then(db=>new Promise((resolve,reject)=>{
      const tx = db.transaction('documents',mode);
      const request = operation(tx.objectStore('documents'));
      tx.oncomplete = ()=>resolve(request.result);
      tx.onabort = ()=>reject(tx.error);
    }));
  }

  function documentData(data) {
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch { return null; }
    }
    if (stuki ? Array.isArray(data?.structograms) && data.nodes != null
              : typeof data?.specification === 'string' && Array.isArray(data.tests)) return data;
    return null;
  }

  function cache(rows, account = owner) {
    if (!account) return Promise.resolve();
    return store('readwrite',table=>{
      let request;
      for (const row of rows) {
        const data = documentData(row?.data);
        if (!data || !validId(row.uuid)) continue;
        request = table.put({key:`${resource}:${account}:${row.uuid}`, resource, owner:account,
          uuid:row.uuid, name:typeof row.name === 'string' ? row.name : '', data});
      }
      return request ?? table.count();
    });
  }

  async function localDocuments() {
    const rows = await store('readonly',table=>table.getAll());
    return rows.filter(row=>row.resource === resource && owner === row.owner);
  }

  async function syncCollection(token, account) {
    const headers = {Authorization:`Bearer ${token}`,Accept:'application/json'};
    const response = await nativeFetch(collectionURL,{headers,signal:AbortSignal.timeout(10000)});
    if (!response.ok) return;
    const payload = await response.json();
    const rows = Array.isArray(payload) ? payload : [payload?.[resource],payload?.items,payload?.data].find(Array.isArray);
    if (!rows) return;
    await cache(rows,account);
    const cached = new Set((await localDocuments()).map(row=>row.uuid));
    for (const row of rows) {
      if (owner !== account) break;
      if (!validId(row?.uuid) || cached.has(row.uuid)) continue;
      try {
        const response = await nativeFetch(`${collectionURL}/${row.uuid}`,{headers,signal:AbortSignal.timeout(5000)});
        if (response.ok) await cache([await response.json()],account);
        else if (response.status >= 500 || response.status === 401) break;
      } catch { break; }
    }
  }

  function showCopy(row) {
    if (!stuki) {
      const body = document.createElement('section');
      for (const [name,value] of [['Specifikáció',row.data.specification],
        ...row.data.tests.map((test,index)=>[test?.name || `Teszt ${index + 1}`,test?.data ?? ''])]) {
        const heading = document.createElement('h3');
        const text = document.createElement('pre');
        heading.textContent = name;
        text.textContent = String(value);
        body.append(heading,text);
      }
      return body;
    }
    const frame = document.createElement('iframe');
    frame.title = row.name || 'Struktogram';
    frame.referrerPolicy = 'no-referrer';
    frame.style.cssText = 'display:block;width:100%;height:70vh;border:0;background:white';
    frame.addEventListener('load',()=>{
      if (!frame.isConnected) return;
      const doc = frame.contentDocument;
      if (!doc?.head) return;
      const style = doc.createElement('style');
      style.textContent = '#app :is(header,.help,.menu), dialog { display:none!important; } #app { pointer-events:none; }';
      doc.head.append(style);
      const hideLogin = ()=>doc.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
      hideLogin();
      const observer = new MutationObserver(hideLogin);
      observer.observe(doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});
      frame.closest('dialog')?.addEventListener('close',()=>observer.disconnect(),{once:true});
      const app = doc.querySelector('#app');
      if (app) app.inert = true;
      doc.addEventListener('keydown',event=>event.stopImmediatePropagation(),true);
    });
    void (async()=>{
      const stream = new Blob([JSON.stringify(row.data)]).stream().pipeThrough(new CompressionStream('gzip'));
      const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      let binary = '';
      for (let index = 0; index < bytes.length; index += 8192) binary += String.fromCharCode(...bytes.subarray(index,index + 8192));
      const url = new URL(location.pathname,location.origin);
      url.hash = `elte-local-copy=${encodeURIComponent(btoa(binary))}`;
      frame.src = url;
    })().catch(()=>frame.replaceWith(document.createTextNode('A helyi struktogram nem nyitható meg.')));
    return frame;
  }

  function whenReady(callback) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',callback,{once:true});
    else callback();
  }

  async function openLocal(id, autoRetry = false) {
    const rows = await localDocuments();
    const selected = id ? rows.find(row=>row.uuid === id) : autoRetry && sharedData ? await readSharedCopy() : null;
    if (!selected && (id || !rows.length)) return false;
    whenReady(()=>{
      if (gallery?.open) return;
      gallery = document.createElement('dialog');
      gallery.setAttribute('aria-label','Helyi mentések');
      gallery.style.cssText = 'width:min(920px,90vw);max-height:90vh;padding:18px;background:Canvas;color:CanvasText;border:1px solid';
      const title = document.createElement('h2');
      title.textContent = selected ? selected.name || 'Helyi másolat' : 'Helyi mentések';
      const notice = document.createElement('p');
      notice.textContent = autoRetry ? 'Helyi, csak olvasható másolat. A szerver elérhetőségét újra ellenőrizzük.' : 'Helyi, csak olvasható másolatok.';
      const close = document.createElement('button');
      close.type = 'button';
      close.textContent = 'Bezárás';
      close.onclick = ()=>gallery.close();
      gallery.append(title,notice,close);
      if (selected) gallery.append(showCopy(selected));
      else {
        const list = document.createElement('ul');
        for (const row of rows) {
          const li = document.createElement('li');
          const link = document.createElement('a');
          const url = new URL(location.pathname,location.origin);
          url.searchParams.set('uuid',row.uuid);
          link.href = url;
          link.textContent = row.name || (stuki ? 'Main' : 'Specifikáció');
          li.append(link);
          list.append(li);
        }
        gallery.append(list);
      }
      const panel = gallery;
      let retrying = false;
      async function retry() {
        if (retrying || !panel.open || !autoRetry) return;
        retrying = true;
        try {
          const me = await nativeFetch(accountURL,{credentials:'include',cache:'no-store',signal:AbortSignal.timeout(5000)});
          if (!me.ok) return;
          const {accessToken,user} = await me.json();
          if (!accessToken) return;
          if (!selected?.uuid) { if (panel.open) location.reload(); return; }
          if (selected.owner !== String(user?.sub ?? user?.neptun ?? '')) return;
          const response = await nativeFetch(`${collectionURL}/${selected.uuid}`,{
            headers:{Authorization:`Bearer ${accessToken}`,Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(5000)
          });
          if (response.ok && documentData((await response.json()).data) && panel.open) location.reload();
        } catch { /* Keep the local copy visible until the saved document can be read. */ }
        finally { retrying = false; }
      }
      const timer = setInterval(retry,30000);
      window.addEventListener('online',retry);
      panel.addEventListener('close',()=>{
        clearInterval(timer);
        window.removeEventListener('online',retry);
        panel.remove();
        if (autoRetry && selected) location.assign(location.pathname);
      },{once:true});
      document.body.append(panel);
      panel.addEventListener('keydown',event=>event.stopPropagation());
      // The native login dialog may open after its authentication promise resolves.
      setTimeout(()=>{ if (panel.isConnected) panel.showModal(); },0);
    });
    return selected ?? true;
  }

  async function readSharedCopy() {
    try {
      const binary = atob(sharedData);
      const bytes = Uint8Array.from(binary,character=>character.charCodeAt(0));
      let data;
      if (bytes[0] === 31 && bytes[1] === 139) {
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        data = await new Response(stream).json();
      } else if (!stuki) data = JSON.parse(decodeURIComponent(binary));
      const valid = documentData(data);
      return valid ? {data:valid} : null;
    } catch { return null; }
  }

  let synced = false;
  window.fetch = async function(input,init) {
    const url = new URL(input instanceof Request ? input.url : input,location.href);
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const target = url.origin + url.pathname;
    const isAccount = method === 'GET' && target === accountURL;
    const isLogout = method === 'POST' && target === `${api}:3000/auth/logout`;
    const isSave = method === 'POST' && target === collectionURL;
    const id = target.startsWith(`${collectionURL}/`) ? url.pathname.split('/').pop() : null;
    const isDocument = method === 'GET' && validId(id);
    if ((!isAccount && !isSave && !isDocument && !isLogout) || !await enabled) return nativeFetch(input,init);
    if (isLogout) {
      const response = await nativeFetch(input,init);
      if (response.ok) {
        owner = undefined;
        synced = false;
        try { localStorage.removeItem(ownerKey); } catch { /* Storage may be disabled. */ }
      }
      return response;
    }
    const account = owner;
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    let response;
    try {
      const timeout = AbortSignal.timeout(10000);
      response = isSave ? await nativeFetch(input,init) : await nativeFetch(input,{...init,signal:signal ? AbortSignal.any([signal,timeout]) : timeout});
    } catch (error) {
      if (!signal?.aborted && (isAccount || isDocument)) {
        const found = await openLocal(isDocument ? id : uuid,true).catch(()=>false);
        if (found && isDocument) return localResponse(found);
      }
      throw error;
    }

    if (isAccount && response.ok) {
      const session = await response.clone().json().catch(()=>null);
      const account = String(session?.user?.sub ?? session?.user?.neptun ?? '');
      if (account && session?.accessToken) {
        owner = account;
        try { localStorage.setItem(ownerKey,account); } catch { /* Storage may be disabled. */ }
      }
      if (account && session?.accessToken && synced !== account) {
        synced = account;
        void syncCollection(session.accessToken,account).catch(()=>{});
      }
      if (!session?.accessToken) await openLocal(uuid,true).catch(()=>false);
    } else if (isAccount) await openLocal(uuid,true).catch(()=>false);
    if ((isDocument || isSave) && response.ok) {
      void response.clone().json().then(row=>cache([row],account)).catch(()=>{});
    } else if (isDocument) {
      const found = await openLocal(id,true).catch(()=>false);
      if (found) return localResponse(found);
    }
    return response;
  };

  function localResponse(row) {
    // Supply the saved data to keep Specifikáció from redirecting away from the UUID.
    return Response.json({uuid:row.uuid,name:row.name,data:row.data});
  }

  void enabled.then(on=>{
    if (!on) return;
    whenReady(()=>{
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Helyi mentések';
      button.style.cssText = 'position:fixed;bottom:12px;right:12px;z-index:1000;padding:6px 10px';
      button.onclick = async()=>{
        if (!await openLocal(null).catch(()=>false)) button.textContent = 'Nincs helyi mentés';
      };
      document.body.append(button);
    });
  });
})();
