import { CHAR_TO_TERRAIN, MAPS } from '../data/maps';
import { TERRAIN } from '../core/grid';
import type { TerrainType } from '../core/types';

export function mountMapEditor(root: HTMLElement): void {
  function required<T extends Element>(selector: string): T {
    const element = root.querySelector<T>(selector);
    if (!element) throw new Error(`Missing editor element: ${selector}`);
    return element;
  }

  const mapSelect = required<HTMLSelectElement>('#maps');
  const overlay = required<HTMLInputElement>('#overlay');
  const palette = required<HTMLDivElement>('#palette');
  const canvas = required<HTMLCanvasElement>('#map');
  const pattern = required<HTMLTextAreaElement>('#pattern');
  const status = required<HTMLParagraphElement>('#status');
  const cell = required<HTMLParagraphElement>('#cell');
  const undo = required<HTMLButtonElement>('#undo');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D unavailable');
  const ctx = context;
  const tile = 44;
  const margin = 28;
  const colors: Record<TerrainType, string> = {
    plain: '#eeeeee', forest: '#22bb66', mountain: '#bd83ff', fort: '#ffdc38',
    wall: '#ef4444', house: '#f97373', road: '#cbd5e1', bridge: '#b47a3c',
    water: '#2389ff', cracked: '#ff9900',
  };
  const drafts = new Map<string, string>();
  const histories = new Map<string, string[]>();
  let selected = 'W';
  let image: HTMLImageElement | undefined;
  let imageRequest = 0;

  function notify(message: string, error = false): void {
    status.textContent = message;
    status.dataset.error = String(error);
  }

  function storageKey(id: string): string {
    return `project-fe.map-editor.${id}`;
  }

  for (const def of Object.values(MAPS)) {
    mapSelect.add(new Option(def.name, def.id));
    histories.set(def.id, []);
    let layout = def.layout;
    try {
      const stored = localStorage.getItem(storageKey(def.id));
      if (stored !== null) {
        const saved: unknown = JSON.parse(stored);
        if (typeof saved !== 'object' || saved === null ||
            !('base' in saved) || saved.base !== def.layout ||
            !('layout' in saved) || typeof saved.layout !== 'string') {
          throw new Error('Brouillon incompatible avec la carte source');
        }
        const rows = saved.layout.split('\n');
        const original = def.layout.split('\n');
        if (rows.length !== original.length || rows.some((row, y) =>
          row.length !== original[y].length || [...row].some((key) => !Object.prototype.hasOwnProperty.call(CHAR_TO_TERRAIN, key)))) {
          throw new Error('Dimensions ou terrains du brouillon invalides');
        }
        layout = saved.layout;
      }
    } catch (error) {
      notify(`${def.name} : lecture du brouillon impossible (${String(error)}). Source affichee.`, true);
    }
    drafts.set(def.id, layout);
  }

  function currentLayout(): string {
    const layout = drafts.get(mapSelect.value);
    if (layout === undefined) throw new Error(`Unknown map: ${mapSelect.value}`);
    return layout;
  }

  function history(): string[] {
    const entries = histories.get(mapSelect.value);
    if (!entries) throw new Error(`Missing history: ${mapSelect.value}`);
    return entries;
  }

  function save(layout: string): void {
    drafts.set(mapSelect.value, layout);
    try {
      localStorage.setItem(storageKey(mapSelect.value), JSON.stringify({
        base: MAPS[mapSelect.value].layout, layout,
      }));
      notify('Brouillon sauvegarde dans ce navigateur. Le jeu reste inchange.');
    } catch (error) {
      notify(`Sauvegarde impossible : ${String(error)}. Copie ou exporte avant de fermer.`, true);
    }
    draw();
  }

  function draw(): void {
    const layout = currentLayout();
    pattern.value = layout;
    undo.disabled = history().length === 0;
    const rows = layout.split('\n');
    const width = rows[0].length;
    canvas.width = margin + width * tile;
    canvas.height = margin + rows.length * tile;
    ctx.fillStyle = '#182033';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    if (image) ctx.drawImage(image, margin, margin, width * tile, rows.length * tile);
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'white';
    for (let x = 0; x < width; x++) ctx.fillText(String(x), margin + x * tile + tile / 2, 14);
    for (let y = 0; y < rows.length; y++) {
      ctx.fillStyle = 'white';
      ctx.fillText(String(y), 14, margin + y * tile + tile / 2);
      for (let x = 0; x < width; x++) {
        const key = rows[y][x];
        const color = colors[CHAR_TO_TERRAIN[key]];
        const px = margin + x * tile;
        const py = margin + y * tile;
        if (overlay.checked) {
          ctx.globalAlpha = key === 'P' ? 0.05 : 0.38;
          ctx.fillStyle = color;
          ctx.fillRect(px, py, tile, tile);
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#111827';
          ctx.fillRect(px + 2, py + 2, 17, 17);
          ctx.fillStyle = color;
          ctx.fillText(key, px + 10, py + 11);
        }
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.strokeRect(px, py, tile, tile);
      }
    }
  }

  async function loadImage(): Promise<void> {
    const request = ++imageRequest;
    image = undefined;
    draw();
    cell.textContent = 'Clique une case pour la modifier.';
    const next = new Image();
    next.src = `/sprites/${MAPS[mapSelect.value].image}.png`;
    try {
      await next.decode();
      if (request !== imageRequest) return;
      image = next;
      draw();
    } catch (error) {
      if (request === imageRequest) notify(`Image indisponible : ${String(error)}`, true);
    }
  }

  for (const [key, terrain] of Object.entries(CHAR_TO_TERRAIN)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${key} : ${TERRAIN[terrain].name}`;
    button.style.borderColor = colors[terrain];
    button.setAttribute('aria-pressed', String(key === selected));
    button.addEventListener('click', () => {
      selected = key;
      palette.querySelectorAll('button').forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
    });
    palette.append(button);
  }

  canvas.addEventListener('click', (event) => {
    const bounds = canvas.getBoundingClientRect();
    const x = Math.floor(((event.clientX - bounds.left) * canvas.width / bounds.width - margin) / tile);
    const y = Math.floor(((event.clientY - bounds.top) * canvas.height / bounds.height - margin) / tile);
    const layout = currentLayout();
    const rows = layout.split('\n');
    if (x < 0 || y < 0 || y >= rows.length || x >= rows[0].length) return;
    const before = rows[y][x];
    cell.textContent = `(${x}, ${y}) : ${before} → ${selected} (${TERRAIN[CHAR_TO_TERRAIN[selected]].name})`;
    if (before === selected) return;
    history().push(layout);
    rows[y] = rows[y].slice(0, x) + selected + rows[y].slice(x + 1);
    save(rows.join('\n'));
  });

  undo.addEventListener('click', () => {
    const previous = history().pop();
    if (previous !== undefined) save(previous);
  });
  required<HTMLButtonElement>('#reset').addEventListener('click', () => {
    if (!confirm('Retablir le pattern source de cette carte ?')) return;
    history().push(currentLayout());
    save(MAPS[mapSelect.value].layout);
  });
  required<HTMLButtonElement>('#copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(currentLayout());
      notify('Pattern copie. Indique aussi le nom de la carte en le partageant.');
    } catch (error) {
      pattern.focus();
      pattern.select();
      notify(`Copie automatique impossible : ${String(error)}. Utilise Ctrl+C sur le pattern selectionne.`, true);
    }
  });
  required<HTMLButtonElement>('#export').addEventListener('click', () => {
    const maps = Object.values(MAPS).map((def) => ({ id: def.id, layout: drafts.get(def.id), breakOpens: def.breakOpens }));
    const url = URL.createObjectURL(new Blob([JSON.stringify(maps, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'map-layouts.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  mapSelect.addEventListener('change', () => { void loadImage(); });
  overlay.addEventListener('change', draw);
  void loadImage();
}
