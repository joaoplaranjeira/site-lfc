(function () {
  'use strict';

  const apiBase = 'https://otw-clevvo-api-members-89a7e45743a6.herokuapp.com/api';
  const maxPhotoBytes = 10 * 1024 * 1024;
  const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
  const authorizationVersion = 'patinagem-2027-v1';
  const authorizationKeys = [
    'clubMediaAndBirthdayEmail',
    'federationHealthData',
    'federationBiometricData',
    'federationElectronicCommunications',
    'federationMediaCapture',
    'federationMediaPublication'
  ];

  function byId(id) { return document.getElementById(id); }
  function value(id) { return byId(id).value.trim(); }

  function showMessage(id, message) {
    const element = byId(id);
    element.textContent = message;
    element.classList.toggle('hidden', !message);
  }

  function apiError(body) {
    const message = (item) => typeof item === 'string' ? item : item?.message;
    const validation = Array.isArray(body) ? body : body?.validationMessages;
    const errors = Array.isArray(body?.errors) ? body.errors : Object.values(body?.errors || {}).flat();
    return [...(Array.isArray(validation) ? validation : []), ...errors].map(message).filter(Boolean).join(' ')
      || message(body) || body?.errorMessage || 'Não foi possível processar o pedido.';
  }

  async function request(path, data) {
    let response;
    try {
      response = await fetch(apiBase + path, data ? {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      } : undefined);
    } catch {
      throw new Error('Não foi possível contactar o serviço de inscrições. Tenta novamente mais tarde.');
    }

    const body = await response.json().catch(() => null);
    if (!response.ok || !body || body.success === false) {
      throw new Error(response.status >= 500 ? 'O serviço de inscrições está temporariamente indisponível.' : apiError(body));
    }
    return body.content;
  }

  function photoError(file) {
    if (!file) return '';
    if (!photoTypes.includes(file.type)) return 'Seleciona uma fotografia JPEG, PNG ou WebP.';
    if (!file.size || file.size > maxPhotoBytes) return 'Seleciona uma fotografia com conteúdo e até 10 MB.';
    if (file.name.length > 255) return 'O nome da fotografia não pode ter mais de 255 caracteres.';
    return '';
  }

  function readPhoto(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reader.onabort = () => reject(reader.error);
      reader.onload = () => {
        const contentBase64 = typeof reader.result === 'string' ? reader.result.split(',')[1] : '';
        if (!contentBase64) {
          reject(new Error('Fotografia sem conteúdo.'));
          return;
        }
        resolve({ type: 2, fileName: file.name, mimeType: file.type, contentBase64 });
      };
      reader.readAsDataURL(file);
    });
  }

  function guardian(index) {
    const email = value('guardianEmail' + index);
    const mobilePhone = value('guardianPhone' + index);
    return {
      fullName: value('guardianName' + index),
      ...(email && { email }),
      ...(mobilePhone && { mobilePhone })
    };
  }

  function registrationData(form, sportId) {
    const formData = new FormData(form);
    const authorizations = { version: authorizationVersion };
    for (const key of authorizationKeys) authorizations[key] = formData.get(key) === 'true';
    return {
      sportIds: [sportId],
      fullName: value('fullName'),
      citizenCardNumber: value('citizenCardNumber'),
      taxNumber: value('taxNumber'),
      birthDate: value('birthDate'),
      nationality: value('nationality'),
      birthplace: value('birthplace'),
      email: value('email'),
      address: value('address'),
      postalCode: value('postalCode'),
      locality: value('locality'),
      guardians: [guardian(1), guardian(2)],
      authorizations
    };
  }

  async function skatingSportId() {
    const sports = await request('/athletes/reference/sports');
    const matching = Array.isArray(sports) ? sports.filter((sport) => {
      const name = sport.name?.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return name === 'patinagem' || name === 'patinagem artistica';
    }) : [];
    if (matching.length !== 1 || !Number.isInteger(matching[0].id) || matching[0].id < 1) {
      throw new Error('A Patinagem Artística não está disponível para inscrição neste momento.');
    }
    return matching[0].id;
  }

  document.addEventListener('DOMContentLoaded', async function () {
    const form = byId('athlete-registration-form');
    const dialog = byId('otp-modal');
    const otpForm = byId('otp-form');
    const requestButton = byId('request-otp-btn');
    const confirmButton = byId('confirm-otp-btn');
    const closeButton = byId('close-otp-modal');
    const backButton = byId('back-to-registration');
    const photo = byId('athletePhoto');
    let preparedPhoto;
    let submission;
    let sportId;

    document.querySelectorAll('.form-input').forEach((input) => {
      input.classList.add('w-full', 'rounded-lg', 'border', 'border-gray-300', 'px-3', 'py-2', 'text-sm',
        'focus:outline-none', 'focus:ring-2', 'focus:ring-emerald-600', 'focus:border-emerald-600');
    });

    const birthDate = byId('birthDate');
    const today = new Date();
    birthDate.max = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
      .map((part) => String(part).padStart(2, '0')).join('-');

    const postalCode = byId('postalCode');
    postalCode.addEventListener('input', () => {
      const digits = postalCode.value.replace(/\D/g, '').slice(0, 7);
      postalCode.value = digits.length > 4 ? digits.slice(0, 4) + '-' + digits.slice(4) : digits;
    });

    function showPhotoError(message) {
      showMessage('photo-error', message);
      if (message) photo.setAttribute('aria-invalid', 'true');
      else photo.removeAttribute('aria-invalid');
    }

    photo.addEventListener('change', () => {
      preparedPhoto = null;
      const error = photoError(photo.files[0]);
      photo.setCustomValidity(error);
      showPhotoError(error);
      photo.reportValidity();
    });

    form.querySelectorAll('input[required][type="text"], input[required][type="tel"]').forEach((input) => {
      input.addEventListener('input', () => input.setCustomValidity(''));
    });

    dialog.addEventListener('cancel', (event) => {
      if (confirmButton.disabled) event.preventDefault();
    });
    dialog.addEventListener('close', () => {
      submission = null;
      otpForm.reset();
      if (!form.classList.contains('hidden')) requestButton.focus();
    });
    closeButton.addEventListener('click', () => dialog.close());
    backButton.addEventListener('click', () => dialog.close());

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!sportId || requestButton.disabled || dialog.open) return;
      showMessage('step1-error', '');
      form.querySelectorAll('input[required][type="text"], input[required][type="tel"]').forEach((input) => {
        input.setCustomValidity(input.value.trim() ? '' : 'Preenche este campo.');
      });
      const file = photo.files[0];
      const validationError = photoError(file);
      photo.setCustomValidity(validationError);
      showPhotoError(validationError);
      if (!form.reportValidity()) return;

      const data = registrationData(form, sportId);

      requestButton.disabled = true;
      requestButton.textContent = 'A enviar…';
      form.inert = true;
      let focusPhoto = false;
      try {
        if (preparedPhoto?.file !== file) {
          try {
            preparedPhoto = { file, attachment: await readPhoto(file) };
          } catch {
            showPhotoError('Não foi possível ler a fotografia selecionada. Seleciona-a novamente ou escolhe outro ficheiro.');
            focusPhoto = true;
            return;
          }
        }
        await request('/public/athlete-registration/request-otp', { email: data.email, recipientName: data.fullName });
        submission = { data, attachment: preparedPhoto.attachment };
        byId('otp-info').textContent = 'Enviámos um código de 6 dígitos para ' + data.email + '.';
        showMessage('step2-error', '');
        dialog.showModal();
      } catch (error) {
        showMessage('step1-error', error.message);
      } finally {
        form.inert = false;
        requestButton.disabled = false;
        requestButton.textContent = 'Pedir código de confirmação';
        if (focusPhoto) photo.focus();
      }
    });

    otpForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!submission || confirmButton.disabled) return;
      showMessage('step2-error', '');
      confirmButton.disabled = closeButton.disabled = backButton.disabled = true;
      confirmButton.textContent = 'A confirmar…';
      try {
        await request('/public/athlete-registration/confirm', {
          ...submission.data,
          otpEmail: submission.data.email,
          otp: value('otpCode'),
          documents: [submission.attachment]
        });
        form.reset();
        preparedPhoto = null;
        form.classList.add('hidden');
        dialog.close();
        const success = byId('registration-success');
        success.classList.remove('hidden');
        success.focus();
      } catch (error) {
        showMessage('step2-error', error.message);
      } finally {
        confirmButton.disabled = closeButton.disabled = backButton.disabled = false;
        confirmButton.textContent = 'Confirmar inscrição';
      }
    });

    try {
      sportId = await skatingSportId();
      form.classList.remove('hidden');
    } catch (error) {
      showMessage('registration-error', error.message);
    } finally {
      byId('registration-loading').classList.add('hidden');
    }
  });
})();
