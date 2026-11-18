'use strict';

(() => {
  const api = window.pomodoro;
  const form = document.getElementById('form');
  const fields = {
    focus: document.getElementById('focus'),
    break: document.getElementById('break'),
    long: document.getElementById('long'),
  };

  api.getSettings().then((s) => {
    Object.keys(fields).forEach((key) => { fields[key].value = s[key]; });
    fields.focus.select();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }
    api.saveDurations({
      focus: Number(fields.focus.value),
      break: Number(fields.break.value),
      long: Number(fields.long.value),
    });
  });

  document.getElementById('cancel').addEventListener('click', () => api.closeSettings());
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') api.closeSettings();
  });
})();
