import { api, isObject } from '../save/accountStorage';
import type { User } from '../save/accountStorage';
import './admin.css';

export async function openAdmin(user: User, onSandbox: () => void, onClose: () => void): Promise<void> {
  const overlay = document.createElement('section');
  overlay.id = 'admin-panel';
  overlay.setAttribute('aria-label', 'Administration');
  overlay.innerHTML = `
    <div class="admin-content">
      <header>
        <h1>Administration</h1>
        <button type="button" id="admin-close">Fermer et revenir au jeu</button>
      </header>
      <p>Outils de développement réservés aux administrateurs.</p>
      <p role="alert"></p>
      <div id="admin-menu" class="admin-toolbar" hidden>
        <button type="button" id="admin-sandbox">Ouvrir la sandbox</button>
        <button type="button" id="admin-editor">Éditeur de cartes</button>
      </div>
      <div id="admin-editor-view" hidden>
        <button type="button" id="admin-editor-back">← Retour aux outils</button>
        <div class="map-editor">
          <h2>Éditeur de terrains</h2>
          <p>Choisis un terrain puis clique les cases. Coordonnées (colonne, ligne), à partir de 0.</p>
          <div class="admin-toolbar">
            <label>Carte <select id="maps"></select></label>
            <label><input id="overlay" type="checkbox" checked /> Terrains</label>
            <button id="undo" type="button">Annuler la dernière case</button>
            <button id="reset" type="button">Rétablir cette carte</button>
          </div>
          <div id="palette" class="admin-toolbar" role="group" aria-label="Terrain à peindre"></div>
          <p id="cell">Clique une case pour la modifier.</p>
          <div id="viewport"><canvas id="map" aria-label="Carte éditable"></canvas></div>
          <p id="status" role="status" aria-live="polite"></p>
          <p>Les brouillons restent dans ce navigateur et ne modifient pas le jeu.
            Copie le pattern ou exporte les cartes pour intégrer les corrections au code.
            X rend une case cassable ; les passages ouverts à distance restent définis par <code>breakOpens</code>.</p>
          <div class="admin-toolbar">
            <button id="copy" type="button">Copier le pattern</button>
            <button id="export" type="button">Exporter toutes les cartes (JSON)</button>
          </div>
          <label for="pattern">Pattern de la carte sélectionnée</label><br />
          <textarea id="pattern" readonly spellcheck="false"></textarea>
        </div>
      </div>
    </div>`;
  const required = <T extends HTMLElement>(selector: string): T => {
    const element = overlay.querySelector<T>(selector);
    if (!element) throw new Error(`Missing admin element: ${selector}`);
    return element;
  };
  const error = required<HTMLParagraphElement>('[role="alert"]');
  const menu = required<HTMLDivElement>('#admin-menu');
  const editor = required<HTMLDivElement>('#admin-editor-view');
  const sandboxButton = required<HTMLButtonElement>('#admin-sandbox');
  const editorButton = required<HTMLButtonElement>('#admin-editor');
  let closed = false;
  let busy = false;
  let editorMounted = false;

  const close = (): void => {
    if (closed) return;
    closed = true;
    overlay.remove();
    onClose();
  };
  const authorize = async (requiredTool?: 'sandbox' | 'editor'): Promise<void> => {
    const response = await api('/api/admin/tools', { headers: { 'X-FE-Account': String(user.id) } });
    if (!isObject(response) || !Array.isArray(response.tools) ||
        response.tools.some((tool: unknown) => typeof tool !== 'string')) {
      throw new Error('Réponse administrateur invalide.');
    }
    if (requiredTool && !response.tools.includes(requiredTool)) {
      throw new Error('Cet outil n’est pas autorisé pour ce compte.');
    }
    sandboxButton.hidden = !response.tools.includes('sandbox');
    editorButton.hidden = !response.tools.includes('editor');
  };
  const run = async (action: () => Promise<void>, tool?: 'sandbox' | 'editor'): Promise<void> => {
    if (busy) return;
    busy = true;
    sandboxButton.disabled = editorButton.disabled = true;
    error.textContent = '';
    try {
      await authorize(tool);
      if (!closed) await action();
    } catch (reason) {
      if (!closed) error.textContent = reason instanceof Error ? reason.message : String(reason);
    } finally {
      busy = false;
      sandboxButton.disabled = editorButton.disabled = false;
    }
  };
  required<HTMLButtonElement>('#admin-close').addEventListener('click', close);
  required<HTMLButtonElement>('#admin-editor-back').addEventListener('click', () => {
    editor.hidden = true;
    menu.hidden = false;
  });
  sandboxButton.addEventListener('click', () => {
    void run(async () => {
      onSandbox();
      close();
    }, 'sandbox');
  });
  editorButton.addEventListener('click', () => {
    void run(async () => {
      if (!editorMounted) {
        const { mountMapEditor } = await import('../tools/mapEditor');
        if (closed) return;
        mountMapEditor(editor);
        editorMounted = true;
      }
      menu.hidden = true;
      editor.hidden = false;
    }, 'editor');
  });
  document.body.append(overlay);
  await run(async () => { menu.hidden = false; });
}
