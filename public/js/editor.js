(() => {
  const form = document.querySelector('[data-editor-form]');
  if (!form) return;
  const input = form.querySelector('[data-editor-input]');
  const preview = form.querySelector('[data-editor-preview]');
  const previewContent = form.querySelector('[data-editor-preview-content]');

  const draftKey = form.dataset.draftKey ? `alchimie:draft:${form.dataset.draftKey}` : '';
  if (draftKey) {
    const draftStatus = form.querySelector('[data-draft-status]');
    const draftClear = form.querySelector('[data-draft-clear]');
    const markerKey = 'alchimie:draft:submitted';
    const lifetime = 30 * 24 * 60 * 60 * 1000;
    const draftFields = [...form.querySelectorAll('input[name], textarea[name]')]
      .filter((field) => field.type !== 'file' && field.name !== 'csrf_token');
    const meaningfulContent = () => draftFields.some((field) => (
      field.type === 'checkbox' ? field.checked : String(field.value || '').trim()
    ));
    const clearDraft = () => {
      try { localStorage.removeItem(draftKey); } catch (_error) { /* stockage privé indisponible */ }
      if (draftStatus) draftStatus.hidden = true;
      if (draftClear) draftClear.hidden = true;
    };
    try {
      Object.keys(localStorage).filter((key) => key.startsWith('alchimie:draft:')).forEach((key) => {
        if (key === markerKey) return;
        try {
          const saved = JSON.parse(localStorage.getItem(key));
          if (!saved?.savedAt || Date.now() - saved.savedAt > lifetime) localStorage.removeItem(key);
        } catch (_error) { localStorage.removeItem(key); }
      });
      const submitted = JSON.parse(sessionStorage.getItem(markerKey) || 'null');
      const successfulSubmission = submitted?.key === draftKey
        && document.querySelector('[data-toast][data-toast-type="success"]');
      if (successfulSubmission) {
        localStorage.removeItem(draftKey);
        sessionStorage.removeItem(markerKey);
      }
      if (submitted?.key && submitted.key !== draftKey) {
        localStorage.removeItem(submitted.key);
        sessionStorage.removeItem(markerKey);
      }
      const saved = JSON.parse(localStorage.getItem(draftKey) || 'null');
      if (!successfulSubmission && saved?.savedAt && Date.now() - saved.savedAt <= lifetime && !meaningfulContent()) {
        draftFields.forEach((field) => {
          if (!(field.name in saved.fields)) return;
          if (field.type === 'checkbox') field.checked = Boolean(saved.fields[field.name]);
          else field.value = String(saved.fields[field.name] ?? '');
        });
        if (draftStatus) { draftStatus.textContent = 'Brouillon restauré'; draftStatus.hidden = false; }
        if (draftClear) draftClear.hidden = false;
      }
      if (submitted?.key === draftKey) sessionStorage.removeItem(markerKey);
    } catch (_error) { /* la saisie reste entièrement fonctionnelle */ }
    let draftTimer;
    const saveDraft = () => {
      window.clearTimeout(draftTimer);
      draftTimer = window.setTimeout(() => {
        const fields = Object.fromEntries(draftFields.map((field) => [
          field.name, field.type === 'checkbox' ? field.checked : field.value,
        ]));
        try {
          if (meaningfulContent()) localStorage.setItem(draftKey, JSON.stringify({ savedAt: Date.now(), fields }));
          else clearDraft();
        } catch (_error) { /* un quota local ne bloque jamais l’envoi */ }
      }, 500);
    };
    form.addEventListener('input', saveDraft);
    form.addEventListener('change', saveDraft);
    form.addEventListener('submit', () => {
      try { sessionStorage.setItem(markerKey, JSON.stringify({ key: draftKey, at: Date.now() })); } catch (_error) { /* sans effet */ }
    });
    form.addEventListener('alchimie:draft-sent', () => {
      clearDraft();
      try { sessionStorage.removeItem(markerKey); } catch (_error) { /* sans effet */ }
    });
    draftClear?.addEventListener('click', () => {
      clearDraft();
      draftFields.forEach((field) => {
        if (field.type === 'checkbox') field.checked = false;
        else field.value = '';
      });
      input.focus();
    });
  }

  const mentionInput = input.matches('[data-mention-enabled]') ? input : null;
  if (mentionInput) {
    const suggestions = document.createElement('div');
    suggestions.className = 'mention-suggestions';
    suggestions.hidden = true;
    suggestions.setAttribute('role', 'listbox');
    suggestions.setAttribute('aria-label', 'Suggestions de membres');
    document.body.appendChild(suggestions);
    let mentionStart = -1;
    let activeIndex = 0;
    let requestController = null;
    let debounceTimer = null;

    const getCaretPosition = () => {
      const inputRect = mentionInput.getBoundingClientRect();
      const inputStyle = window.getComputedStyle(mentionInput);
      const mirror = document.createElement('div');
      const copiedProperties = [
        'boxSizing', 'fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'letterSpacing',
        'lineHeight', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
        'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
        'textAlign', 'textIndent', 'textTransform', 'wordBreak', 'wordSpacing', 'tabSize',
      ];
      mirror.style.position = 'fixed';
      mirror.style.top = '0';
      mirror.style.left = '-9999px';
      mirror.style.width = `${inputRect.width}px`;
      mirror.style.height = 'auto';
      mirror.style.visibility = 'hidden';
      mirror.style.pointerEvents = 'none';
      mirror.style.whiteSpace = 'pre-wrap';
      mirror.style.overflow = 'hidden';
      mirror.style.overflowWrap = 'break-word';
      copiedProperties.forEach((property) => {
        mirror.style[property] = inputStyle[property];
      });

      const beforeCaret = mentionInput.value.slice(0, mentionInput.selectionStart);
      mirror.textContent = beforeCaret.endsWith('\n') ? `${beforeCaret}\u200b` : beforeCaret;
      const marker = document.createElement('span');
      marker.textContent = '\u200b';
      mirror.appendChild(marker);
      document.body.appendChild(mirror);

      const lineHeight = Number.parseFloat(inputStyle.lineHeight)
        || Number.parseFloat(inputStyle.fontSize) * 1.55;
      const position = {
        left: inputRect.left + marker.offsetLeft - mentionInput.scrollLeft,
        top: inputRect.top + marker.offsetTop - mentionInput.scrollTop,
        height: lineHeight,
      };
      mirror.remove();
      return position;
    };

    const positionMentions = () => {
      if (suggestions.hidden) return;
      const viewportPadding = 8;
      const popupGap = 6;
      const inputRect = mentionInput.getBoundingClientRect();
      const caret = getCaretPosition();
      const popupWidth = Math.min(360, inputRect.width, window.innerWidth - (viewportPadding * 2));
      const popupLeft = Math.min(
        Math.max(viewportPadding, caret.left),
        window.innerWidth - popupWidth - viewportPadding,
      );

      suggestions.style.visibility = 'hidden';
      suggestions.style.width = `${popupWidth}px`;
      suggestions.style.left = `${popupLeft}px`;
      suggestions.style.top = '0';
      suggestions.style.maxHeight = '230px';

      const wantedHeight = Math.min(230, suggestions.scrollHeight);
      const belowTop = caret.top + caret.height + popupGap;
      const spaceBelow = window.innerHeight - belowTop - viewportPadding;
      const spaceAbove = caret.top - popupGap - viewportPadding;
      const minimumUsefulHeight = Math.min(96, wantedHeight);
      const placeBelow = spaceBelow >= minimumUsefulHeight || spaceBelow >= spaceAbove;
      const availableHeight = Math.max(42, placeBelow ? spaceBelow : spaceAbove);
      const renderedHeight = Math.min(wantedHeight, availableHeight);
      const popupTop = placeBelow
        ? Math.max(viewportPadding, belowTop)
        : Math.max(viewportPadding, caret.top - popupGap - renderedHeight);

      suggestions.style.top = `${popupTop}px`;
      suggestions.style.maxHeight = `${availableHeight}px`;
      suggestions.style.visibility = '';
      suggestions.classList.toggle('is-above-caret', !placeBelow);
    };

    const closeMentions = () => {
      suggestions.hidden = true;
      suggestions.replaceChildren();
      mentionStart = -1;
      activeIndex = 0;
    };
    const selectMention = (username) => {
      if (mentionStart < 0) return;
      mentionInput.setRangeText(`@${username} `, mentionStart, mentionInput.selectionStart, 'end');
      mentionInput.dispatchEvent(new Event('input', { bubbles: true }));
      closeMentions();
      mentionInput.focus();
    };
    const renderSuggestions = (users) => {
      suggestions.replaceChildren();
      users.forEach((user, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `mention-suggestion role-name-${user.role}`;
        button.setAttribute('role', 'option');
        button.setAttribute('aria-selected', String(index === activeIndex));
        const avatar = document.createElement('img');
        avatar.src = user.avatar_url || '/images/default-avatar.jpeg';
        avatar.alt = '';
        const label = document.createElement('span');
        label.textContent = `@${user.username}`;
        button.append(avatar, label);
        button.addEventListener('mousedown', (event) => event.preventDefault());
        button.addEventListener('click', () => selectMention(user.username));
        suggestions.appendChild(button);
      });
      suggestions.hidden = users.length === 0;
      if (!suggestions.hidden) positionMentions();
    };
    const updateMentions = () => {
      window.clearTimeout(debounceTimer);
      const beforeCursor = mentionInput.value.slice(0, mentionInput.selectionStart);
      const match = beforeCursor.match(/(^|\s)@([A-Za-z0-9_-]{1,20})$/);
      if (!match) { closeMentions(); return; }
      mentionStart = mentionInput.selectionStart - match[2].length - 1;
      const query = match[2];
      debounceTimer = window.setTimeout(async () => {
        requestController?.abort();
        requestController = new AbortController();
        try {
          const response = await fetch(`/api/utilisateurs/suggestions?q=${encodeURIComponent(query)}`, {
            headers: { Accept: 'application/json' }, signal: requestController.signal, cache: 'no-store',
          });
          if (!response.ok) return closeMentions();
          const payload = await response.json();
          activeIndex = 0;
          renderSuggestions(payload.users || []);
        } catch (error) { if (error.name !== 'AbortError') closeMentions(); }
      }, 160);
    };
    mentionInput.addEventListener('input', updateMentions);
    mentionInput.addEventListener('click', updateMentions);
    mentionInput.addEventListener('keydown', (event) => {
      if (suggestions.hidden) return;
      const buttons = [...suggestions.querySelectorAll('button')];
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        activeIndex = (activeIndex + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
        buttons.forEach((button, index) => button.setAttribute('aria-selected', String(index === activeIndex)));
      } else if (event.key === 'Enter' || event.key === 'Tab') {
        if (buttons[activeIndex]) { event.preventDefault(); buttons[activeIndex].click(); }
      } else if (event.key === 'Escape') closeMentions();
    });
    mentionInput.addEventListener('scroll', positionMentions);
    window.addEventListener('resize', positionMentions);
    window.addEventListener('scroll', positionMentions, true);
    mentionInput.addEventListener('blur', () => window.setTimeout(closeMentions, 120));
  }

  function replaceSelection(before, after = before) {
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const selected = input.value.slice(start, end) || 'texte';
    input.setRangeText(`${before}${selected}${after}`, start, end, 'end');
    input.focus();
  }

  form.querySelectorAll('[data-editor-wrap]').forEach((button) => {
    button.addEventListener('click', () => {
      const tag = button.dataset.editorWrap;
      replaceSelection(`[${tag}]`, `[/${tag}]`);
    });
  });
  form.querySelectorAll('[data-editor-insert]').forEach((button) => {
    button.addEventListener('click', () => {
      const point = input.selectionStart;
      input.setRangeText(button.dataset.editorInsert, point, input.selectionEnd, 'end');
      input.focus();
    });
  });
  form.querySelector('[data-editor-spoiler]').addEventListener('click', () => {
    replaceSelection('<spoiler>', '</spoiler>');
  });
  const colorPicker = form.querySelector('[data-editor-color-picker]');
  const colorToggle = colorPicker?.querySelector('[data-editor-color-toggle]');
  const colorPopover = colorPicker?.querySelector('[data-editor-color-popover]');
  const colorInput = colorPicker?.querySelector('[data-editor-color-input]');
  const colorOutput = colorPicker?.querySelector('[data-editor-color-output]');
  const colorIndicator = colorPicker?.querySelector('[data-editor-color-indicator]');

  function closeColorPicker() {
    if (!colorPopover || !colorToggle) return;
    colorPopover.hidden = true;
    colorToggle.setAttribute('aria-expanded', 'false');
  }

  function applyColor(rawColor) {
    const color = String(rawColor || '').toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(color)) return;
    replaceSelection(`[color=${color}]`, '[/color]');
    if (colorInput) colorInput.value = color.toLowerCase();
    if (colorOutput) colorOutput.textContent = color;
    if (colorIndicator) colorIndicator.style.textDecorationColor = color;
    closeColorPicker();
  }

  const emojiCategories = [
    { id: 'faces', label: 'Visages', icon: '😀', emojis: ['😀','😃','😄','😁','😆','😅','😂','🤣','😊','😇','🙂','🙃','😉','😌','😍','🥰','😘','😋','😛','😜','🤪','🤨','🧐','🤓','😎','🤩','🥳','😏','😒','😞','😔','😢','😭','😤','😡','🤬','🤯','😳','🥺','😱','🤗','🤔','🤭','🤫','😴','🤤','🤢','🤮','🤧'] },
    { id: 'gestures', label: 'Gestes', icon: '👋', emojis: ['👋','🤚','🖐️','✋','🖖','👌','🤌','🤏','✌️','🤞','🤟','🤘','🤙','👈','👉','👆','👇','☝️','👍','👎','✊','👊','🤛','🤜','👏','🙌','👐','🤲','🤝','🙏','💪','🦾','🖕'] },
    { id: 'hearts', label: 'Cœurs', icon: '❤️', emojis: ['❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','❣️','💕','💞','💓','💗','💖','💘','💝','💟','🫶','🫂','💋','💌','💐','🌹','🥀','🌷','🌸','🌺','🌻'] },
    { id: 'nature', label: 'Nature', icon: '🐱', emojis: ['🐶','🐱','🐭','🐹','🐰','🦊','🐻','🐼','🐨','🐯','🦁','🐮','🐷','🐸','🐵','🙈','🙉','🙊','🐔','🐧','🐦','🦄','🐝','🦋','🐌','🐞','🌲','🌳','🌴','🌵','🍀','🍁','🍂','🌍','🌙','⭐','☀️','🌈','🔥','❄️'] },
    { id: 'food', label: 'Nourriture', icon: '🍕', emojis: ['🍏','🍎','🍐','🍊','🍋','🍌','🍉','🍇','🍓','🫐','🍒','🍑','🥭','🍍','🥝','🍅','🥑','🍆','🥕','🌽','🥐','🥖','🧀','🍔','🍟','🍕','🌭','🥪','🌮','🍿','🍣','🍜','🍩','🍪','🎂','🍫','☕','🍺','🍷','🥤'] },
    { id: 'activities', label: 'Activités', icon: '⚽', emojis: ['⚽','🏀','🏈','⚾','🎾','🏐','🏉','🎱','🏓','🏸','🥅','⛳','🏹','🎣','🥊','🎽','🛹','⛸️','🎿','🏆','🥇','🎯','🎮','🕹️','🎲','♟️','🎭','🎨','🎬','🎤','🎧','🎸','🎹','🥁','🎺','📚','✈️','🚗','🚲','🚀'] },
    { id: 'objects', label: 'Objets', icon: '💡', emojis: ['⌚','📱','💻','⌨️','🖥️','🖨️','📷','📹','📺','📻','🎙️','⏰','💡','🔦','🕯️','🧭','🎁','🎈','🧸','🛒','✉️','📩','📦','📌','📍','📎','✂️','✏️','🔒','🔑','🔨','🧰','🧲','🧪','💊','🩹','🚪','🪑','🛏️','🚿'] },
    { id: 'symbols', label: 'Symboles', icon: '✅', emojis: ['✅','❌','⭕','🛑','⛔','⚠️','❗','❓','‼️','⁉️','💯','💢','💥','💫','💦','💨','💤','🎵','🎶','➕','➖','➗','✖️','♾️','✔️','☑️','🔴','🟠','🟡','🟢','🔵','🟣','⚫','⚪','🏳️','🏴','🏁','🚩','🇫🇷','🇪🇺'] },
  ];
  const emojiPicker = form.querySelector('[data-editor-emoji-picker]');
  const emojiToggle = emojiPicker?.querySelector('[data-editor-emoji-toggle]');
  const emojiPopover = emojiPicker?.querySelector('[data-editor-emoji-popover]');
  const emojiCategoryName = emojiPicker?.querySelector('[data-editor-emoji-category-name]');
  const emojiCategoryList = emojiPicker?.querySelector('[data-editor-emoji-categories]');
  const emojiGrid = emojiPicker?.querySelector('[data-editor-emoji-grid]');

  function insertEmoji(emoji) {
    const point = input.selectionStart;
    input.setRangeText(emoji, point, input.selectionEnd, 'end');
    input.focus();
  }

  function renderEmojiCategory(categoryId) {
    const category = emojiCategories.find((item) => item.id === categoryId) || emojiCategories[0];
    emojiCategoryName.textContent = category.label;
    emojiCategoryList.querySelectorAll('[data-emoji-category]').forEach((button) => {
      const selected = button.dataset.emojiCategory === category.id;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
    emojiGrid.replaceChildren();
    category.emojis.forEach((emoji) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = emoji;
      button.setAttribute('role', 'option');
      button.setAttribute('aria-label', `Insérer ${emoji}`);
      button.addEventListener('click', () => insertEmoji(emoji));
      emojiGrid.appendChild(button);
    });
  }

  function closeEmojiPicker() {
    if (!emojiPopover || !emojiToggle) return;
    emojiPopover.hidden = true;
    emojiToggle.setAttribute('aria-expanded', 'false');
  }

  if (emojiCategoryList && emojiGrid) {
    emojiCategories.forEach((category) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = category.icon;
      button.dataset.emojiCategory = category.id;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-label', category.label);
      button.title = category.label;
      button.addEventListener('click', () => renderEmojiCategory(category.id));
      emojiCategoryList.appendChild(button);
    });
    renderEmojiCategory(emojiCategories[0].id);
  }

  emojiToggle?.addEventListener('click', () => {
    const willOpen = emojiPopover.hidden;
    closeColorPicker();
    emojiPopover.hidden = !willOpen;
    emojiToggle.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) emojiGrid.querySelector('button')?.focus();
  });
  emojiPicker?.querySelector('[data-editor-emoji-close]')?.addEventListener('click', () => {
    closeEmojiPicker();
    emojiToggle.focus();
  });

  colorToggle?.addEventListener('click', () => {
    const willOpen = colorPopover.hidden;
    closeEmojiPicker();
    colorPopover.hidden = !willOpen;
    colorToggle.setAttribute('aria-expanded', String(willOpen));
  });
  colorPicker?.querySelectorAll('[data-editor-color-value]').forEach((button) => {
    button.addEventListener('click', () => applyColor(button.dataset.editorColorValue));
  });
  colorInput?.addEventListener('input', () => {
    const color = colorInput.value.toUpperCase();
    colorOutput.textContent = color;
    colorIndicator.style.textDecorationColor = color;
  });
  colorPicker?.querySelector('[data-editor-color-apply]')?.addEventListener('click', () => applyColor(colorInput.value));
  document.addEventListener('click', (event) => {
    if (colorPicker && !colorPicker.contains(event.target)) closeColorPicker();
    if (emojiPicker && !emojiPicker.contains(event.target)) closeEmojiPicker();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { closeColorPicker(); closeEmojiPicker(); }
  });
  form.querySelector('[data-editor-image]')?.addEventListener('click', () => {
    const url = window.prompt("Adresse HTTPS de l'image ou lien direct Imgur :", 'https://');
    if (url && /^https:\/\//i.test(url)) {
      const point = input.selectionStart;
      input.setRangeText(`[img]${url}[/img]`, point, input.selectionEnd, 'end');
      input.focus();
    }
  });

  const risiBankButton = form.querySelector('[data-editor-risibank]');
  const risiBankOrigin = 'https://risibank.fr';
  const risiBankIntegrationId = 617304;
  let risiBankPicker = null;
  let risiBankFrame = null;
  let risiBankPreviousFocus = null;

  function validatedRisiBankUrl(media) {
    if (!media || typeof media !== 'object' || typeof media.cache_url !== 'string') return null;
    try {
      const url = new URL(media.cache_url);
      if (url.origin !== risiBankOrigin) return null;
      if (!/^\/cache\/medias\/\d+\/\d+\/\d+\/\d+\/[a-z0-9_-]+\.(?:png|jpe?g|gif|webp)$/i.test(url.pathname)) return null;
      url.search = '';
      url.hash = '';
      return url.toString();
    } catch (_error) {
      return null;
    }
  }

  function insertSticker(url) {
    const point = input.selectionStart;
    input.setRangeText(`[sticker]${url}[/sticker]`, point, input.selectionEnd, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
    setUploadStatus('Sticker ajouté');
    window.setTimeout(() => setUploadStatus(''), 2500);
  }

  function closeRisiBankPicker({ restoreFocus = true } = {}) {
    if (!risiBankPicker || risiBankPicker.hidden) return;
    risiBankPicker.hidden = true;
    risiBankFrame?.remove();
    risiBankFrame = null;
    document.documentElement.classList.remove('has-open-picker');
    if (restoreFocus) (risiBankPreviousFocus || risiBankButton)?.focus();
  }

  function ensureRisiBankPicker() {
    if (risiBankPicker) return risiBankPicker;
    risiBankPicker = document.createElement('section');
    risiBankPicker.className = 'risibank-picker';
    risiBankPicker.hidden = true;
    risiBankPicker.setAttribute('role', 'dialog');
    risiBankPicker.setAttribute('aria-modal', 'true');
    risiBankPicker.setAttribute('aria-labelledby', 'risibank-picker-title');
    risiBankPicker.innerHTML = `
      <div class="risibank-picker-panel">
        <header class="risibank-picker-head">
          <div><strong id="risibank-picker-title">Stickers RisiBank</strong><span>La sélection reste isolée du contenu de ton message</span></div>
          <button type="button" class="risibank-picker-close" aria-label="Fermer RisiBank">×</button>
        </header>
        <div class="risibank-picker-body"><p class="risibank-picker-status">Chargement de RisiBank…</p></div>
      </div>`;
    risiBankPicker.querySelector('.risibank-picker-close').addEventListener('click', () => closeRisiBankPicker());
    risiBankPicker.addEventListener('click', (event) => {
      if (event.target === risiBankPicker) closeRisiBankPicker();
    });
    document.body.appendChild(risiBankPicker);
    return risiBankPicker;
  }

  function openRisiBankPicker() {
    const picker = ensureRisiBankPicker();
    const body = picker.querySelector('.risibank-picker-body');
    const status = picker.querySelector('.risibank-picker-status');
    risiBankPreviousFocus = document.activeElement;
    risiBankFrame?.remove();
    risiBankFrame = document.createElement('iframe');
    const parameters = new URLSearchParams({
      id: String(risiBankIntegrationId),
      theme: 'dark',
      allowUsernameSelection: 'false',
      showCopyButton: 'false',
      mediaSize: 'md',
      navbarSize: 'md',
      defaultTab: 'search',
      showNSFW: 'false',
      showCloseButton: 'false',
    });
    risiBankFrame.src = `${risiBankOrigin}/embed?${parameters}`;
    risiBankFrame.title = 'Sélecteur de stickers RisiBank';
    risiBankFrame.referrerPolicy = 'no-referrer';
    // RisiBank reste dans une iframe d’origine distincte : son JavaScript ne
    // peut donc pas lire le DOM, les champs ou les cookies d’Alchimie. Pas de
    // navigation du parent, de pop-up ni de permissions supplémentaires.
    risiBankFrame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
    risiBankFrame.addEventListener('load', () => { status.hidden = true; });
    status.hidden = false;
    body.appendChild(risiBankFrame);
    picker.hidden = false;
    document.documentElement.classList.add('has-open-picker');
    picker.querySelector('.risibank-picker-close').focus();
  }

  risiBankButton?.addEventListener('click', openRisiBankPicker);
  window.addEventListener('message', (event) => {
    // Triple verrou : origine exacte, fenêtre source exacte et identifiant
    // d’intégration. Le contenu du message n’est jamais transmis à RisiBank.
    if (!risiBankFrame || event.origin !== risiBankOrigin || event.source !== risiBankFrame.contentWindow) return;
    const payload = event.data;
    if (!payload || Number(payload.id) !== risiBankIntegrationId) return;
    if (payload.type === 'risibank-closed') {
      closeRisiBankPicker();
      return;
    }
    if (payload.type !== 'risibank-media-selected') return;
    const url = validatedRisiBankUrl(payload.media);
    if (!url) {
      setUploadStatus('Sticker refusé', true);
      return;
    }
    closeRisiBankPicker({ restoreFocus: false });
    insertSticker(url);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && risiBankPicker && !risiBankPicker.hidden) closeRisiBankPicker();
  });

  const uploadButton = form.querySelector('[data-editor-upload]');
  const uploadInput = form.querySelector('[data-editor-upload-input]');
  const uploadStatus = form.querySelector('[data-editor-upload-status]');
  const uploadCsrf = form.querySelector('[data-editor-upload-csrf]')?.value || '';
  const supportedImages = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

  function setUploadStatus(message, isError = false) {
    if (!uploadStatus) return;
    uploadStatus.textContent = message;
    uploadStatus.classList.toggle('is-error', isError);
  }

  uploadButton?.addEventListener('click', () => uploadInput?.click());
  uploadInput?.addEventListener('change', async () => {
    const file = uploadInput.files?.[0];
    uploadInput.value = '';
    if (!file) return;
    if (!supportedImages.includes(file.type)) {
      setUploadStatus('Format refusé', true);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadStatus('Maximum 5 Mo', true);
      return;
    }
    const privateComposer = form.dataset.uploadScope === 'private' || window.location.pathname.startsWith('/messages');
    const conversationId = form.dataset.uploadConversationId || window.location.pathname.match(/^\/messages\/(\d+)/)?.[1] || '';
    const parameters = new URLSearchParams({ scope: privateComposer ? 'private' : 'public' });
    if (privateComposer && conversationId) parameters.set('conversation_id', conversationId);
    uploadButton.disabled = true;
    setUploadStatus('Envoi…');
    try {
      const response = await fetch(`/api/images?${parameters}`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': file.type,
          'X-CSRF-Token': uploadCsrf,
          'X-File-Name': encodeURIComponent(file.name),
        },
        body: file,
      });
      const payload = await response.json().catch(() => ({ error: 'Upload impossible.' }));
      if (!response.ok) throw new Error(payload.error || 'Upload impossible.');
      const point = input.selectionStart;
      input.setRangeText(`[img]${payload.url}[/img]`, point, input.selectionEnd, 'end');
      input.focus();
      setUploadStatus('Image ajoutée');
      window.setTimeout(() => setUploadStatus(''), 2500);
    } catch (error) {
      setUploadStatus(error.message, true);
    } finally {
      uploadButton.disabled = false;
    }
  });

  function escapeHtml(value) {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function previewMedia(rawUrl) {
    let url;
    try { url = new URL(rawUrl); } catch (_error) { return escapeHtml(rawUrl); }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return escapeHtml(rawUrl);
    const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    const noelshackUrl = normalizedNoelshackUrl(url.toString());
    if (noelshackUrl) return `<img class="post-sticker-image" src="${escapeHtml(noelshackUrl)}" alt="Aperçu du sticker">`;
    let youtubeId = '';
    if (host === 'youtu.be') youtubeId = url.pathname.split('/').filter(Boolean)[0] || '';
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      youtubeId = url.pathname === '/watch'
        ? (url.searchParams.get('v') || '')
        : (url.pathname.match(/^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]+)/)?.[1] || '');
    }
    if (/^[a-zA-Z0-9_-]{6,20}$/.test(youtubeId)) {
      return `<iframe class="post-media-embed post-youtube-embed" src="https://www.youtube-nocookie.com/embed/${youtubeId}" title="Vidéo YouTube"></iframe>`;
    }
    const tiktokId = host === 'tiktok.com' ? url.pathname.match(/\/video\/(\d{10,30})(?:\/|$)/)?.[1] : '';
    if (tiktokId) return `<iframe class="post-media-embed post-tiktok-embed" src="https://www.tiktok.com/player/v1/${tiktokId}?autoplay=0&amp;description=1" title="Vidéo TikTok"></iframe>`;
    const vocarooId = host === 'vocaroo.com' ? url.pathname.match(/^\/([a-zA-Z0-9]{6,32})\/?$/)?.[1] : '';
    if (vocarooId) {
      return `<div class="post-vocaroo-embed" style="left:0;width:100%;height:60px;position:relative;"><iframe src="https://vocaroo.com/embed/${vocarooId}" style="top:0;left:0;width:100%;height:100%;position:absolute;border:0;" title="Enregistrement audio Vocaroo" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin" allowfullscreen></iframe></div>`;
    }
    const escaped = escapeHtml(url.toString());
    if (['i.imgur.com', 'imgur.com'].includes(host) && /\.(?:png|jpe?g|gif|webp)$/i.test(url.pathname)) {
      return `<img class="post-inline-image" src="${escaped}" alt="Aperçu de l’image">`;
    }
    return `<a class="post-auto-link" href="${escaped}" target="_blank" rel="noopener noreferrer">${escaped}</a>`;
  }
  function normalizedNoelshackUrl(rawUrl) {
    let url;
    try { url = new URL(rawUrl); } catch (_error) { return null; }
    const host = url.hostname.toLowerCase();
    const direct = url.pathname.match(/^\/(?:fichiers|minis)\/\d{4}\/\d{1,2}\/(?:\d\/)?[^/]+\.(?:png|jpe?g|gif|webp)$/i);
    if (host === 'image.noelshack.com' && direct) {
      url.protocol = 'https:';
      url.port = '';
      url.search = '';
      url.hash = '';
      return url.toString();
    }
    if (!['noelshack.com', 'www.noelshack.com'].includes(host)) return null;
    const currentViewer = url.pathname.match(/^\/(\d{4})-(\d{1,2})-([1-7])-(\d{8,}-.+\.(?:png|jpe?g|gif|webp))$/i);
    if (currentViewer) return `https://image.noelshack.com/fichiers/${currentViewer[1]}/${currentViewer[2].padStart(2, '0')}/${currentViewer[3]}/${currentViewer[4]}`;
    const legacyViewer = url.pathname.match(/^\/(\d{4})-(\d{1,2})-(\d{8,}-.+\.(?:png|jpe?g|gif|webp))$/i);
    if (!legacyViewer) return null;
    return `https://image.noelshack.com/fichiers/${legacyViewer[1]}/${legacyViewer[2].padStart(2, '0')}/${legacyViewer[3]}`;
  }
  function previewSticker(rawUrl) {
    const noelshackUrl = normalizedNoelshackUrl(rawUrl);
    let value = noelshackUrl;
    if (!value) {
      try {
        const url = new URL(rawUrl.trim());
        if (url.origin === risiBankOrigin && /^\/cache\/medias\/\d+\/\d+\/\d+\/\d+\/[a-z0-9_-]+\.(?:png|jpe?g|gif|webp)$/i.test(url.pathname)) value = url.toString();
      } catch (_error) { value = null; }
    }
    return value
      ? `<img class="post-sticker-image" src="${escapeHtml(value)}" alt="Aperçu du sticker">`
      : '<span class="markup-error">[sticker invalide]</span>';
  }
  function previewImage(rawUrl) {
    const value = rawUrl.trim();
    if (/^\/media\/[a-f0-9]{48}$/i.test(value)) return `<img class="post-inline-image" src="${value}" alt="Aperçu de l’image">`;
    const noelshackUrl = normalizedNoelshackUrl(value);
    if (noelshackUrl) return `<img class="post-sticker-image" src="${escapeHtml(noelshackUrl)}" alt="Aperçu du sticker">`;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password
        ? `<img class="post-inline-image" src="${escapeHtml(url.toString())}" alt="Aperçu de l’image">`
        : '<span class="markup-error">[image invalide]</span>';
    } catch (_error) { return '<span class="markup-error">[image invalide]</span>'; }
  }
  function renderPreview(value) {
    const media = [];
    const saveMedia = (markup) => {
      const token = `AVEBAREMBEDTOKEN${media.length}ENDTOKEN`;
      media.push([token, markup]);
      return token;
    };
    let protectedValue = value.replace(/\[sticker\]([\s\S]*?)\[\/sticker\]/gi, (_, url) => saveMedia(previewSticker(url)));
    protectedValue = protectedValue.replace(/\[img\]([\s\S]*?)\[\/img\]/gi, (_, url) => saveMedia(previewImage(url)));
    protectedValue = protectedValue.replace(/https?:\/\/[^\s<>\[\]]+/gi, (candidate) => {
      const trailing = candidate.match(/[),.!?;:'"]+$/)?.[0] || '';
      const url = trailing ? candidate.slice(0, -trailing.length) : candidate;
      return `${saveMedia(previewMedia(url))}${trailing}`;
    });
    let html = escapeHtml(protectedValue);
    [['b', 'strong'], ['i', 'em'], ['s', 's'], ['u', 'u']].forEach(([source, target]) => {
      html = html.replace(new RegExp(`\\[${source}\\]([\\s\\S]*?)\\[\\/${source}\\]`, 'gi'), `<${target}>$1</${target}>`);
    });
    html = html.replace(/\[color=(#[0-9a-f]{3,8})\]([\s\S]*?)\[\/color\]/gi, '<span style="color:$1">$2</span>');
    html = html.replace(/&lt;spoiler&gt;([\s\S]*?)&lt;\/spoiler&gt;/gi, '<details class="post-spoiler" open><summary>Spoiler</summary>$1</details>');
    html = html.replace(/\[spoiler\]([\s\S]*?)\[\/spoiler\]/gi, '<details class="post-spoiler" open><summary>Spoiler</summary>$1</details>');
    html = html.replace(/\[quote\]([\s\S]*?)\[\/quote\]/gi, '<blockquote>$1</blockquote>');
    html = html.replace(/\r?\n/g, '<br>');
    media.forEach(([token, markup]) => { html = html.replaceAll(token, markup); });
    return html;
  }
  form.querySelector('[data-editor-preview-toggle]').addEventListener('click', () => {
    preview.hidden = !preview.hidden;
    if (!preview.hidden) {
      previewContent.innerHTML = renderPreview(input.value || '<span class="muted">Le message est vide.</span>');
      preview.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });
})();
