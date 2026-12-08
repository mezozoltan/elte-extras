(() => {
  'use strict';
  if (window.parent !== window) return;

  const stuki = location.pathname.startsWith('/stuki');
  const resource = stuki ? 'structograms' : 'specifications';
  const api = 'https://webprogramozas.inf.elte.hu';
  const accountURL = `${api}:3000/me`;
  const collectionURL = `${api}:3001/${resource}`;
  const nativeFetch = window.fetch.bind(window);
  const localPrefix = 'local-';
  // The sites require an access token before they will load a UUID. This value stays in the page.
  const localToken = 'elte-extras-local';
  const ownerKey = `elte-extras:${resource}:offline-owner`;
  const validId = id => typeof id === 'string' && /^[\w-]{1,128}$/.test(id);
  const isLocal = id => typeof id === 'string' && id.startsWith(localPrefix);
  const changedEvent = 'elte-extras-editor-history';
  const refreshEvent = 'elte-extras-editor-history-refresh';

  const enabled = new Promise(resolve => {
    const timer = setTimeout(() => resolve(false),2000);
    window.addEventListener('elte-extras-offline-setting',event => {
      clearTimeout(timer);
      resolve(event.detail === true);
    },{once:true});
  });
  let owner, token, database, remoteRows = [], listError = '', listRequest, publication = 0, sessionVersion = 0;
  try { owner = localStorage.getItem(ownerKey); } catch { /* Storage may be disabled. */ }

  function store(mode,operation) {
    database ??= new Promise((resolve,reject) => {
      const request = indexedDB.open('elte-extras-local-editors',1);
      request.onupgradeneeded = () => request.result.createObjectStore('documents',{keyPath:'key'});
      request.onsuccess = () => {
        request.result.onversionchange = () => { request.result.close(); database = null; };
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => { database = null; throw error; });
    return database.then(db => new Promise((resolve,reject) => {
      const tx = db.transaction('documents',mode);
      const request = operation(tx.objectStore('documents'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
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

  const key = (account,id) => `${resource}:${account}:${id}`;
  function read(account,id) {
    if (!account) return Promise.resolve(null);
    return store('readonly',table => table.get(key(account,id))).catch(() => null);
  }

  function cache(account,row) {
    const data = documentData(row?.data);
    if (!account || !data || !validId(row.uuid)) return Promise.resolve();
    return store('readwrite',table => {
      const documentKey = key(account,row.uuid);
      const existing = table.get(documentKey);
      existing.onsuccess = () => {
        const previous = existing.result;
        table.put({
          key:documentKey, resource, owner:account, uuid:row.uuid,
          id:row.id ?? previous?.id ?? row.uuid,
          prev_id:isLocal(previous?.prev_id) ? previous.prev_id : row.prev_id ?? previous?.prev_id ?? null,
          created_at:row.created_at ?? previous?.created_at,
          neptun:row.neptun ?? previous?.neptun, name:row.name ?? previous?.name,
          other_data:row.other_data ?? previous?.other_data, data
        });
      };
      return existing;
    });
  }

  function metadata(row) {
    const name = typeof row.name === 'string' && row.name.trim();
    const names = stuki && documentData(row.data)?.structograms
      .map(item => item?.name).filter(value => typeof value === 'string' && value.trim()).join(' · ');
    return {
      uuid:row.uuid, id:row.id, prev_id:row.prev_id, created_at:row.created_at,
      name:name || names || '', local:row.local === true
    };
  }

  async function publish() {
    const mine = ++publication;
    const account = owner;
    const rows = new Map(remoteRows.map(row => [row.uuid,metadata(row)]));
    let error = listError;
    try {
      if (account) {
        const prefix = key(account,'');
        const range = IDBKeyRange.bound(prefix,prefix + '\uffff');
        const copies = await store('readonly',table => table.getAll(range));
        for (const copy of copies) {
          if (copy.owner !== account || copy.resource !== resource || !validId(copy.uuid) || !documentData(copy.data)) continue;
          const remote = rows.get(copy.uuid);
          const local = metadata(copy);
          // v1.14 cached the UUID and data but did not keep version IDs or dates.
          rows.set(copy.uuid,remote ? {
            ...remote, name:remote.name || local.name, local:false,
            prev_id:isLocal(copy.prev_id) ? copy.prev_id : remote.prev_id
          } : {...local,local:true});
        }
      }
    } catch { error = 'A böngésző helyi mentései nem érhetők el.'; }
    if (mine !== publication || account !== owner) return;
    const entries = [...rows.values()];
    window.dispatchEvent(new CustomEvent(changedEvent,{detail:JSON.stringify({entries,error})}));
    if (!stuki) renderSpeci(entries,error);
  }

  function renderSpeci(entries,error) {
    const container = document.getElementById('specification-history');
    if (!container) return;
    const list = document.createElement('ul');
    list.className = 'divide-y divide-slate-500';
    const active = new URLSearchParams(location.search).get('uuid');
    entries.sort((a,b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));
    for (const row of entries) {
      const item = document.createElement('li');
      item.className = 'py-2';
      const link = document.createElement('a');
      link.className = 'underline break-words';
      const url = new URL(location.pathname,location.origin);
      url.searchParams.set('uuid',row.uuid);
      link.href = url;
      link.textContent = row.name || 'Specifikáció';
      if (row.uuid === active) link.setAttribute('aria-current','page');
      item.append(link);
      const date = row.created_at && new Date(row.created_at);
      const details = [date && !Number.isNaN(date.getTime()) ? date.toLocaleString('hu-HU') : '',
        row.local ? 'Helyi mentés' : ''].filter(Boolean);
      if (details.length) {
        const caption = document.createElement('small');
        caption.className = 'block';
        caption.textContent = details.join(' · ');
        item.append(caption);
      }
      list.append(item);
    }
    container.replaceChildren(list);
    if (error || !entries.length) {
      const status = document.createElement('p');
      status.setAttribute('role','status');
      status.textContent = error || 'Nincs megjeleníthető mentés.';
      container.prepend(status);
    }
  }

  function fetchTimed(input,init,ms = 10000) {
    const signal = init?.signal ?? (input instanceof Request ? input.signal : null);
    const timeout = AbortSignal.timeout(ms);
    return nativeFetch(input,{...init,signal:signal ? AbortSignal.any([signal,timeout]) : timeout});
  }

  function refreshHistory() {
    if (!token || listRequest) return publish();
    const account = owner;
    const accessToken = token;
    const headers = {Authorization:`Bearer ${accessToken}`,Accept:'application/json'};
    const contextMatches = () => account === owner && accessToken === token;
    const request = (async () => {
      let rows;
      try {
        const response = await fetchTimed(collectionURL,{headers,cache:'no-store'});
        if (!response.ok) throw new Error(`A szerver mentési előzményei nem érhetők el (HTTP ${response.status}).`);
        const payload = await response.json();
        rows = Array.isArray(payload) ? payload : [payload?.[resource],payload?.items,payload?.data].find(Array.isArray);
        if (!rows) throw new Error('A szerver válasza nem tartalmaz mentéslistát.');
        rows = rows.filter(row => validId(row?.uuid));
      } catch (error) {
        if (contextMatches()) {
          listError = error instanceof TypeError || error.name === 'TimeoutError'
            ? 'A szerver mentési előzményei nem érhetők el.' : error.message;
          await publish();
        }
        return;
      }
      if (!contextMatches()) return;
      remoteRows = rows;
      listError = '';
      await publish();
      for (const row of rows) {
        if (!contextMatches()) break;
        try {
          if (documentData(row.data)) await cache(account,row);
          else if (!await read(account,row.uuid)) {
            const response = await fetchTimed(`${collectionURL}/${row.uuid}`,{headers},5000);
            if (response.ok) await cache(account,{...row,...await response.json()});
            else if ([401,403,429].includes(response.status) || response.status >= 500) break;
          }
        } catch { break; }
      }
    })();
    listRequest = request;
    return request.finally(() => { if (listRequest === request) listRequest = null; });
  }

  function setSession(account,accessToken,persist = true) {
    if (account !== owner || accessToken !== token) {
      remoteRows = [];
      listRequest = null;
    }
    owner = account;
    token = accessToken;
    listError = token ? '' : 'A szerver mentési előzményei nem érhetők el.';
    if (persist) {
      try {
        if (owner) localStorage.setItem(ownerKey,owner);
        else localStorage.removeItem(ownerKey);
      } catch { /* Keep the current tab usable even when localStorage is blocked. */ }
    }
    void publish();
  }

  function saveStatus(message) {
    const anchor = stuki ? document.querySelector('#app header > nav') : document.getElementById('save')?.parentElement;
    if (!anchor) return;
    let status = document.getElementById('elte-extras-save-status');
    if (!status) {
      status = document.createElement('span');
      status.id = 'elte-extras-save-status';
      status.setAttribute('role','status');
      status.style.cssText = 'align-self:center;padding:0 .4em;font-size:.85em';
      if (stuki) anchor.append(status);
      else anchor.after(status);
    }
    status.textContent = message;
    status.hidden = !message;
  }

  async function save(input,init,account,authorization,signal) {
    let payload;
    try {
      const body = init?.body ?? (input instanceof Request ? await input.clone().text() : null);
      payload = JSON.parse(body);
    } catch { /* Leave unfamiliar request formats to the site. */ }
    if (!account || !documentData(payload?.data) || signal?.aborted) {
      if (authorization === `Bearer ${localToken}`) return new Response(null,{status:503});
      return nativeFetch(input,init);
    }

    const localSession = authorization === `Bearer ${localToken}`;
    if (!localSession && (!token || authorization !== `Bearer ${token}`)) {
      saveStatus('A munkamenet megváltozott. Töltsd újra az oldalt a mentés előtt.');
      return new Response(null,{status:401});
    }
    let response, failure;
    if (!localSession) {
      let requestInit = init;
      if (isLocal(payload.prev_id)) {
        let parent = payload.prev_id;
        const seen = new Set();
        while (isLocal(parent) && !seen.has(parent)) {
          seen.add(parent);
          parent = (await read(account,parent))?.prev_id ?? null;
        }
        requestInit = {...init,body:JSON.stringify({...payload,prev_id:isLocal(parent) ? null : parent})};
      }
      try {
        response = await fetchTimed(input,requestInit);
        if (response.ok) {
          const saved = await response.clone().json().catch(() => null);
          if (validId(saved?.uuid)) {
            const row = {...payload, ...saved, data:documentData(saved.data) || documentData(payload.data)};
            if (isLocal(payload.prev_id)) row.prev_id = payload.prev_id;
            await cache(account,row).catch(() => {});
            if (owner === account) {
              remoteRows = [row,...remoteRows.filter(entry => entry.uuid !== row.uuid)];
              saveStatus('');
              void publish();
            }
            return response;
          }
        } else if (![401,403,408,429].includes(response.status) && response.status < 500) {
          saveStatus(`A szerver elutasította a mentést (HTTP ${response.status}).`);
          return response;
        }
      } catch (error) { failure = error; }
    }
    if (signal?.aborted) throw signal.reason;
    if (account === owner) {
      const uuid = localPrefix + crypto.randomUUID();
      const saved = {...payload,id:uuid,uuid,neptun:account,created_at:new Date().toISOString()};
      try {
        await cache(account,saved);
        saveStatus('Helyben mentve');
        void publish();
        return Response.json(saved);
      } catch {
        saveStatus('A helyi mentés sikertelen. Ellenőrizd a böngésző tárhelyét.');
      }
    }
    if (failure) throw failure;
    return response && !response.ok ? response : new Response(null,{status:503});
  }

  window.fetch = async function(input,init) {
    const request = input instanceof Request ? input : null;
    const url = new URL(request ? request.url : input,location.href);
    const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
    const target = url.origin + url.pathname;
    const isAccount = method === 'GET' && target === accountURL;
    const isLogout = method === 'POST' && target === `${api}:3000/auth/logout`;
    const isSave = method === 'POST' && target === collectionURL;
    const isLog = !stuki && method === 'POST' && target === `${api}:3001/editor_logs`;
    const id = target.startsWith(collectionURL + '/') ? target.slice(collectionURL.length + 1) : null;
    const isDocument = method === 'GET' && validId(id);
    if ((!isAccount && !isLogout && !isSave && !isDocument && !isLog) || !await enabled) return nativeFetch(input,init);
    const authorization = new Headers(init?.headers ?? request?.headers).get('Authorization');
    const signal = init?.signal ?? request?.signal;
    const account = owner;
    const version = sessionVersion;

    if (isLogout) {
      sessionVersion++;
      setSession(null,null);
      try {
        return await fetchTimed(input,init);
      } catch {
        // Both editors clear their UI session only after the logout promise resolves.
        return new Response(null,{status:204});
      }
    }
    if (isLog) {
      let specification;
      try {
        const body = init?.body ?? (request && await request.clone().text());
        specification = JSON.parse(body)?.specification_id;
      } catch { /* Leave unfamiliar request formats to the site. */ }
      if (isLocal(specification) || authorization === `Bearer ${localToken}`) return new Response(null,{status:204});
      return fetchTimed(input,init);
    }
    if (isSave) return save(input,init,account,authorization,signal);

    if (isDocument && (isLocal(id) || authorization === `Bearer ${localToken}`)) {
      const copy = await read(account,id);
      return copy && account === owner ? copyResponse(copy) : new Response(null,{status:404});
    }

    let response, failure;
    try { response = await fetchTimed(input,init); }
    catch (error) { failure = error; }
    if (signal?.aborted) throw signal.reason;
    if (isAccount) {
      if (version !== sessionVersion) return new Response(null,{status:401});
      const session = response?.ok ? await response.clone().json().catch(() => null) : null;
      const identity = String(session?.user?.sub ?? session?.user?.neptun ?? '');
      if (identity && session.accessToken) {
        setSession(identity,session.accessToken);
        void refreshHistory();
        return response;
      }
      // A server-confirmed different identity must never inherit the previous account's copies.
      if (identity && identity !== owner) setSession(null,null);
      else if (account === owner && account && (failure || !response?.ok || !session?.accessToken)) {
        setSession(account,null);
        return Response.json({user:{sub:account,neptun:account},accessToken:localToken});
      }
    } else if (account && account === owner) {
      if (response?.ok) {
        const row = await response.clone().json().catch(() => null);
        if (documentData(row?.data)) {
          if (row.uuid === id) await cache(account,row).catch(() => {});
          return response;
        }
      }
      const copy = await read(account,id);
      if (copy && account === owner) return copyResponse(copy);
    }
    if (failure) throw failure;
    return response;
  };

  function copyResponse(row) {
    return Response.json({
      uuid:row.uuid, id:row.id ?? row.uuid, prev_id:row.prev_id ?? null, created_at:row.created_at,
      name:row.name ?? '', neptun:row.neptun ?? row.owner, other_data:row.other_data, data:row.data
    });
  }

  window.addEventListener(refreshEvent,async () => { if (await enabled) void refreshHistory(); });

  void enabled.then(on => {
    if (!on) return;
    document.addEventListener('change',event => {
      if (!stuki && event.target.id === 'show-history' && event.target.checked) void refreshHistory();
    });
    window.addEventListener('storage',event => {
      if (event.key === ownerKey && event.newValue !== owner) {
        sessionVersion++;
        setSession(null,null,false);
      }
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',() => void publish(),{once:true});
    else void publish();
  });
})();
