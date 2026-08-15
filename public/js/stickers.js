(() => {
  const trigger = document.querySelector('[data-editor-native-stickers]');
  const form = trigger?.closest('[data-editor-form]');
  const editor = form?.querySelector('[data-editor-input]');
  if (!trigger || !form || !editor) return;
  const csrfToken = document.querySelector('#csrf-token-carrier input[name="csrf_token"]')?.value || '';
  let picker;
  let activeTab = 'popular';
  let activeQuery = '';
  let page = 1;
  let loading = false;
  let searchTimer;

  const apiPost = async (url, values = {}) => {
    const body = new URLSearchParams(values);
    const response = await fetch(url, {
      method: 'POST', body,
      headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
    });
    const payload = await response.json().catch(() => ({ error: 'Action impossible.' }));
    if (!response.ok) throw new Error(payload.error || 'Action impossible.');
    return payload;
  };

  const insertSticker = (url) => {
    const point = editor.selectionStart;
    editor.setRangeText(`[sticker]${url}[/sticker]`, point, editor.selectionEnd, 'end');
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    closePicker();
    editor.focus();
  };

  const closePicker = () => {
    if (!picker) return;
    picker.hidden = true;
    document.documentElement.classList.remove('has-open-picker');
    trigger.focus();
  };

  const stickerCard = (sticker) => {
    const card = document.createElement('article');
    card.className = 'native-sticker-card';
    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'native-sticker-select';
    const image = document.createElement('img');
    image.src = `/media/${sticker.image_token}`;
    image.alt = sticker.label;
    image.loading = 'lazy';
    const label = document.createElement('span');
    label.textContent = sticker.label;
    select.append(image, label);
    select.addEventListener('click', () => insertSticker(image.src.replace(window.location.origin, '')));
    const actions = document.createElement('div');
    const favorite = document.createElement('button');
    favorite.type = 'button';
    favorite.className = sticker.is_favorite ? 'is-favorite' : '';
    favorite.textContent = sticker.is_favorite ? '★' : '☆';
    favorite.title = 'Favori';
    favorite.addEventListener('click', async () => {
      try {
        const result = await apiPost(`/api/stickers/${sticker.id}/favori`);
        favorite.classList.toggle('is-favorite', result.favorite);
        favorite.textContent = result.favorite ? '★' : '☆';
      } catch (_error) { /* le catalogue reste utilisable */ }
    });
    const report = document.createElement('button');
    report.type = 'button';
    report.textContent = '⚑';
    report.title = 'Signaler';
    report.addEventListener('click', async () => {
      const reason = window.prompt('Pourquoi signales-tu ce sticker ?');
      if (!reason) return;
      try { await apiPost(`/api/stickers/${sticker.id}/signaler`, { reason }); report.textContent = '✓'; }
      catch (error) { window.alert(error.message); }
    });
    actions.append(favorite, report);
    if (activeTab === 'mine') {
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.textContent = '✎';
      edit.title = 'Modifier le nom et les tags';
      edit.addEventListener('click', async () => {
        const labelValue = window.prompt('Nom du sticker :', sticker.label);
        if (!labelValue) return;
        const tagsValue = window.prompt('Tags séparés par des virgules :', (sticker.tags || []).join(', '));
        if (!tagsValue) return;
        try { await apiPost(`/api/stickers/${sticker.id}/modifier`, { label: labelValue, tags: tagsValue }); await loadCatalog(); }
        catch (error) { window.alert(error.message); }
      });
      const retire = document.createElement('button');
      retire.type = 'button';
      retire.textContent = '×';
      retire.title = 'Retirer du catalogue';
      retire.addEventListener('click', async () => {
        if (!window.confirm('Retirer ce sticker du catalogue ? Il restera visible dans les anciens messages.')) return;
        try { await apiPost(`/api/stickers/${sticker.id}/retirer`); card.remove(); }
        catch (error) { window.alert(error.message); }
      });
      actions.append(edit, retire);
    }
    card.append(select, actions);
    return card;
  };

  const loadCatalog = async ({ append = false } = {}) => {
    if (!picker || loading) return;
    loading = true;
    const grid = picker.querySelector('[data-native-sticker-grid]');
    const more = picker.querySelector('[data-native-sticker-more]');
    const status = picker.querySelector('[data-native-sticker-status]');
    status.textContent = 'Chargement…';
    try {
      const parameters = new URLSearchParams({ tab: activeTab, q: activeQuery, page: String(page) });
      const response = await fetch(`/api/stickers?${parameters}`, { headers: { Accept: 'application/json' }, cache: 'no-store' });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Catalogue indisponible.');
      if (!append) grid.replaceChildren();
      payload.stickers.forEach((sticker) => grid.appendChild(stickerCard(sticker)));
      status.textContent = grid.children.length ? '' : 'Aucun sticker trouvé.';
      more.hidden = !payload.hasMore;
    } catch (error) { status.textContent = error.message; }
    finally { loading = false; }
  };

  const ensurePicker = () => {
    if (picker) return picker;
    picker = document.createElement('section');
    picker.className = 'native-sticker-picker';
    picker.hidden = true;
    picker.setAttribute('role', 'dialog');
    picker.setAttribute('aria-modal', 'true');
    picker.setAttribute('aria-label', 'Stickers Alchimie');
    picker.innerHTML = `
      <div class="native-sticker-panel">
        <header><div><strong>Stickers Alchimie</strong><span>Catalogue de la communauté</span></div><button type="button" data-native-sticker-close aria-label="Fermer">×</button></header>
        <nav class="native-sticker-tabs" aria-label="Classement des stickers">
          <button type="button" data-sticker-tab="popular" class="active">Populaires</button><button type="button" data-sticker-tab="recent">Récents</button><button type="button" data-sticker-tab="favorites">Favoris</button><button type="button" data-sticker-tab="mine">Mes stickers</button>
        </nav>
        <div class="native-sticker-search"><input type="search" maxlength="50" placeholder="Rechercher par nom ou tag…" data-native-sticker-search><button type="button" data-native-upload-toggle>＋ Ajouter</button></div>
        <form class="native-sticker-upload" data-native-sticker-upload hidden>
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" required data-native-sticker-file>
          <input name="label" maxlength="50" minlength="2" placeholder="Nom du sticker" required>
          <input name="tags" maxlength="200" placeholder="Tags séparés par des virgules" required>
          <button type="submit">Publier</button><span data-native-upload-status></span>
        </form>
        <div class="native-sticker-grid" data-native-sticker-grid></div>
        <p class="native-sticker-status" data-native-sticker-status></p>
        <button type="button" class="native-sticker-more" data-native-sticker-more hidden>Afficher plus</button>
      </div>`;
    picker.querySelector('[data-native-sticker-close]').addEventListener('click', closePicker);
    picker.addEventListener('click', (event) => { if (event.target === picker) closePicker(); });
    picker.querySelectorAll('[data-sticker-tab]').forEach((button) => button.addEventListener('click', () => {
      activeTab = button.dataset.stickerTab;
      page = 1;
      picker.querySelectorAll('[data-sticker-tab]').forEach((item) => item.classList.toggle('active', item === button));
      loadCatalog();
    }));
    picker.querySelector('[data-native-sticker-search]').addEventListener('input', (event) => {
      window.clearTimeout(searchTimer);
      activeQuery = event.target.value.trim();
      page = 1;
      searchTimer = window.setTimeout(() => loadCatalog(), 220);
    });
    picker.querySelector('[data-native-sticker-more]').addEventListener('click', () => { page += 1; loadCatalog({ append: true }); });
    picker.querySelector('[data-native-upload-toggle]').addEventListener('click', () => {
      const upload = picker.querySelector('[data-native-sticker-upload]');
      upload.hidden = !upload.hidden;
    });
    picker.querySelector('[data-native-sticker-upload]').addEventListener('submit', async (event) => {
      event.preventDefault();
      const uploadForm = event.currentTarget;
      const file = uploadForm.querySelector('[data-native-sticker-file]').files?.[0];
      const status = uploadForm.querySelector('[data-native-upload-status]');
      if (!file || file.size > 5 * 1024 * 1024) { status.textContent = 'Image requise, 5 Mo maximum.'; return; }
      status.textContent = 'Traitement sécurisé…';
      try {
        const uploadResponse = await fetch('/api/images?scope=sticker', {
          method: 'POST', body: file,
          headers: { Accept: 'application/json', 'Content-Type': file.type, 'X-CSRF-Token': csrfToken, 'X-File-Name': encodeURIComponent(file.name) },
        });
        const uploaded = await uploadResponse.json();
        if (!uploadResponse.ok) throw new Error(uploaded.error || 'Upload impossible.');
        await apiPost('/api/stickers', {
          image_token: uploaded.url.split('/').pop(), label: uploadForm.elements.label.value, tags: uploadForm.elements.tags.value,
        });
        uploadForm.reset();
        uploadForm.hidden = true;
        activeTab = 'mine'; page = 1;
        picker.querySelectorAll('[data-sticker-tab]').forEach((item) => item.classList.toggle('active', item.dataset.stickerTab === 'mine'));
        await loadCatalog();
      } catch (error) { status.textContent = error.message; }
    });
    document.body.appendChild(picker);
    return picker;
  };

  trigger.addEventListener('click', () => {
    ensurePicker();
    picker.hidden = false;
    document.documentElement.classList.add('has-open-picker');
    page = 1;
    loadCatalog();
    picker.querySelector('[data-native-sticker-search]').focus();
  });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && picker && !picker.hidden) closePicker(); });
})();
