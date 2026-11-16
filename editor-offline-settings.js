(async () => {
  const {siteEnabled = {}} = await browser.storage.local.get('siteEnabled').catch(() => ({}));
  const site = location.pathname.startsWith('/stuki') ? 'stuki' : 'speci';
  window.dispatchEvent(new CustomEvent('elte-extras-offline-setting',{detail:siteEnabled[site] !== false}));
})();
