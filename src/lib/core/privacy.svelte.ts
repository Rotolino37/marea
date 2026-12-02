// Modalità "nascondi importi": gli importi in valuta diventano puntini, percentuali e quantità restano.
class Privacy {
  on = $state(false);
  constructor() { try { this.on = localStorage.getItem('marea-privacy') === '1'; } catch { /* */ } }
  toggle() { this.on = !this.on; try { localStorage.setItem('marea-privacy', this.on ? '1' : '0'); } catch { /* */ } }
}
export const privacy = new Privacy();
