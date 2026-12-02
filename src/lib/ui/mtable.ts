// Tabelle sul telefono: ogni riga diventa una scheda con etichetta e valore.
// L'azione copia il testo delle intestazioni nelle celle (data-l); la disposizione è nel CSS (.cards-m).
export function mtable(table: HTMLTableElement) {
  table.classList.add('cards-m');
  const apply = () => {
    const heads = [...table.querySelectorAll('thead th')].map((th) => (th.querySelector('.sr') ? '' : (th.textContent || '').trim()));
    const title = heads.findIndex((h) => h);
    for (const tr of table.querySelectorAll('tbody tr')) {
      let i = 0, act = false;
      for (const td of tr.children as HTMLCollectionOf<HTMLTableCellElement>) {
        const span = td.colSpan || 1;
        td.classList.toggle('m-full', span > 1);
        if (span === 1) {
          const l = heads[i] ?? '';
          if (td.dataset.l !== l) td.dataset.l = l;
          td.classList.toggle('m-title', i === title);
          td.classList.toggle('m-act', !l);
          if (!l) act = true;
        }
        i += span;
      }
      tr.classList.toggle('m-hasact', act);
    }
  };
  apply();
  const mo = new MutationObserver(() => { mo.disconnect(); apply(); mo.observe(table, { childList: true, subtree: true }); });
  mo.observe(table, { childList: true, subtree: true });
  return { destroy: () => mo.disconnect() };
}
