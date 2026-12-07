async function request(action, data = {}) {
  if (typeof globalThis.fetchNui !== 'function') {
    return {ok:false, error:'ランキングはLB Tabletで利用できます。'};
  }
  try {
    return await globalThis.fetchNui(action, data);
  } catch {
    return undefined;
  }
}

export function mountRanking({pause}) {
  const button = document.getElementById('ranking-open');
  const dialog = document.getElementById('ranking-dialog');
  const rows = document.getElementById('ranking-rows');
  const status = document.getElementById('ranking-status');
  const saveStatus = document.getElementById('ranking-save-status');
  const format = new Intl.NumberFormat('ja-JP');
  let saving = Promise.resolve();
  let loading = false;

  async function load() {
    if (loading) return;
    loading = true;
    rows.replaceChildren();
    status.textContent = '読み込み中…';
    await saving;
    const result = await request('getLeaderboard');
    if (!result?.ok) {
      status.textContent = result?.error || 'ランキングを取得できませんでした。';
    } else {
      const entries = Array.isArray(result.rows) ? result.rows : [];
      status.textContent = entries.length ? '' : '記録がありません。';
      for (const [index, entry] of entries.entries()) {
        const row = rows.insertRow();
        for (const value of [index + 1, entry.name, format.format(entry.score), entry.level, entry.destroyed]) {
          row.insertCell().textContent = value;
        }
      }
    }
    loading = false;
  }

  button.hidden = false;
  button.addEventListener('click', () => {
    pause();
    dialog.showModal();
    void load();
  });
  dialog.addEventListener('keydown', event => event.stopPropagation());

  return function save(result) {
    if (typeof globalThis.fetchNui !== 'function') return;
    saving = saving.then(async () => {
      const response = await request('submitScore', result);
      saveStatus.textContent = response?.ok ? '' : response?.error || '記録を保存できませんでした。';
      saveStatus.hidden = Boolean(response?.ok);
    });
  };
}
