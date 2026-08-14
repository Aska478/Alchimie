(() => {
  const form = document.querySelector('[data-profile-form]');
  const uploader = form?.querySelector('[data-avatar-uploader]');
  if (!form || !uploader) return;

  const fileInput = uploader.querySelector('[data-avatar-file]');
  const avatarUrl = uploader.querySelector('[data-avatar-url]');
  const preview = uploader.querySelector('[data-avatar-preview]');
  const selectButton = uploader.querySelector('[data-avatar-select]');
  const removeButton = uploader.querySelector('[data-avatar-remove]');
  const status = uploader.querySelector('[data-avatar-status]');
  const saveButton = form.querySelector('[data-profile-save]');
  const csrfToken = document.querySelector('#csrf-token-carrier input[name="csrf_token"]')?.value || '';
  const acceptedTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
  let uploading = false;

  const setStatus = (message, isError = false) => {
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  };
  const setUploading = (active) => {
    uploading = active;
    selectButton.disabled = active;
    removeButton.disabled = active;
    saveButton.disabled = active;
  };

  selectButton.addEventListener('click', () => fileInput.click());
  removeButton.addEventListener('click', () => {
    avatarUrl.value = '';
    preview.src = '/images/default-avatar.jpeg';
    setStatus('L’avatar par défaut sera utilisé après enregistrement.');
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    if (!acceptedTypes.has(file.type)) {
      setStatus('Format refusé. Utilise PNG, JPEG, WebP ou GIF.', true);
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setStatus('La photo dépasse la limite de 2 Mo.', true);
      return;
    }

    setUploading(true);
    setStatus('Envoi sécurisé en cours…');
    try {
      const response = await fetch('/api/images?scope=avatar', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': file.type,
          'X-CSRF-Token': csrfToken,
          'X-File-Name': encodeURIComponent(file.name),
        },
        body: file,
      });
      const payload = await response.json().catch(() => ({ error: 'Upload impossible.' }));
      if (!response.ok) throw new Error(payload.error || 'Upload impossible.');
      avatarUrl.value = payload.url;
      preview.src = payload.url;
      setStatus('Photo envoyée. Enregistre maintenant le profil.');
    } catch (error) {
      setStatus(error.message, true);
    } finally {
      setUploading(false);
    }
  });

  form.addEventListener('submit', (event) => {
    if (!uploading) return;
    event.preventDefault();
    setStatus('Attends la fin de l’envoi avant d’enregistrer.', true);
  });
})();
