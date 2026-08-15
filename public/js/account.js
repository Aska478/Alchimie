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
  const acceptedTypes = new Set(['image/png', 'image/jpeg', 'image/gif']);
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
  const uploadAvatar = async (blob, fileName, position = 'centre') => {
    setUploading(true);
    setStatus('Envoi sécurisé en cours…');
    try {
      const response = await fetch(`/api/images?scope=avatar&position=${encodeURIComponent(position)}`, {
        method: 'POST',
        headers: {
          Accept: 'application/json', 'Content-Type': blob.type,
          'X-CSRF-Token': csrfToken, 'X-File-Name': encodeURIComponent(fileName),
        },
        body: blob,
      });
      const payload = await response.json().catch(() => ({ error: 'Upload impossible.' }));
      if (!response.ok) throw new Error(payload.error || 'Upload impossible.');
      avatarUrl.value = payload.url;
      preview.src = payload.url;
      setStatus('Photo recadrée et envoyée. Enregistre maintenant le profil.');
    } catch (error) { setStatus(error.message, true); }
    finally { setUploading(false); }
  };

  const openCropper = (file, { preserveAnimation = false } = {}) => new Promise((resolve) => {
    const overlay = document.createElement('section');
    overlay.className = 'avatar-cropper';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Recadrer la photo de profil');
    overlay.innerHTML = `
      <div class="avatar-cropper-panel"><header><div><strong>Recadrer la photo</strong><span>Déplace l’image dans le cadre carré${preserveAnimation ? ' - l’animation sera conservée' : ''}</span></div><button type="button" data-crop-cancel aria-label="Fermer">×</button></header>
      <div class="avatar-crop-stage"><canvas width="512" height="512"></canvas></div>
      <label>Zoom <input type="range" min="1" max="3" value="1" step="0.01" data-crop-zoom></label>
      <div class="avatar-crop-actions"><button type="button" class="btn btn-secondary" data-crop-cancel>Annuler</button><button type="button" class="btn" data-crop-apply>Utiliser cette photo</button></div></div>`;
    document.body.appendChild(overlay);
    document.documentElement.classList.add('has-open-picker');
    const canvas = overlay.querySelector('canvas');
    const context = canvas.getContext('2d');
    const zoomInput = overlay.querySelector('[data-crop-zoom]');
    const image = new Image();
    const objectUrl = URL.createObjectURL(file);
    let zoom = 1;
    let offsetX = 0;
    let offsetY = 0;
    let dragging = false;
    let pointerX = 0;
    let pointerY = 0;
    const close = (result = null) => {
      URL.revokeObjectURL(objectUrl);
      overlay.remove();
      document.documentElement.classList.remove('has-open-picker');
      resolve(result);
    };
    const dimensions = () => {
      const base = Math.max(512 / image.naturalWidth, 512 / image.naturalHeight);
      return { width: image.naturalWidth * base * zoom, height: image.naturalHeight * base * zoom };
    };
    const draw = () => {
      if (!image.naturalWidth) return;
      const size = dimensions();
      offsetX = Math.min((size.width - 512) / 2, Math.max(-(size.width - 512) / 2, offsetX));
      offsetY = Math.min((size.height - 512) / 2, Math.max(-(size.height - 512) / 2, offsetY));
      context.clearRect(0, 0, 512, 512);
      context.drawImage(image, 256 - size.width / 2 + offsetX, 256 - size.height / 2 + offsetY, size.width, size.height);
    };
    image.onload = draw;
    image.src = objectUrl;
    zoomInput.addEventListener('input', () => { zoom = Number(zoomInput.value); draw(); });
    canvas.addEventListener('pointerdown', (event) => {
      dragging = true; pointerX = event.clientX; pointerY = event.clientY; canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      const ratio = 512 / canvas.getBoundingClientRect().width;
      offsetX += (event.clientX - pointerX) * ratio;
      offsetY += (event.clientY - pointerY) * ratio;
      pointerX = event.clientX; pointerY = event.clientY; draw();
    });
    canvas.addEventListener('pointerup', () => { dragging = false; });
    overlay.querySelectorAll('[data-crop-cancel]').forEach((button) => button.addEventListener('click', () => close()));
    overlay.querySelector('[data-crop-apply]').addEventListener('click', () => {
      if (preserveAnimation) {
        const size = dimensions();
        const horizontalRange = Math.max(1, (size.width - 512) / 2);
        const verticalRange = Math.max(1, (size.height - 512) / 2);
        const horizontal = offsetX > horizontalRange * 0.34 ? 'west' : offsetX < -horizontalRange * 0.34 ? 'east' : '';
        const vertical = offsetY > verticalRange * 0.34 ? 'north' : offsetY < -verticalRange * 0.34 ? 'south' : '';
        const combined = `${vertical}${horizontal}` || 'centre';
        close({ blob: file, position: combined });
        return;
      }
      canvas.toBlob((blob) => close({ blob, position: 'centre' }), file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.92);
    });
  });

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
    if (!acceptedTypes.has(file.type)) return setStatus('Format refusé. Utilise PNG, JPEG/JPG ou GIF.', true);
    if (file.size > 2 * 1024 * 1024) return setStatus('La photo dépasse la limite de 2 Mo.', true);
    if (file.type === 'image/gif') {
      const cropped = await openCropper(file, { preserveAnimation: true });
      if (cropped?.blob) await uploadAvatar(cropped.blob, file.name, cropped.position);
      return;
    }
    const cropped = await openCropper(file);
    if (cropped?.blob) await uploadAvatar(cropped.blob, file.name, cropped.position);
  });
  form.addEventListener('submit', (event) => {
    if (!uploading) return;
    event.preventDefault();
    setStatus('Attends la fin de l’envoi avant d’enregistrer.', true);
  });
})();
