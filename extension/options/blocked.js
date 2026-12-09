/* The "Blocked" section: muted words, blocked channels, categories and hidden
   videos (shared/blocklist.js). */
(() => {
  'use strict';

  const blocklist = globalThis.JustTubeBlocklist;
  const { t } = globalThis.JustTubeI18n;
  const $ = (id) => document.getElementById(id);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  /** One row per entry, each with a button that takes it off the list. */
  function renderList(box, entries, describe, action, emptyText, remove) {
    box.replaceChildren(
      ...entries.map((entry) => {
        const row = el('div', 'block-row');
        const text = el('span', 'block-text');
        text.append(...describe(entry));
        const button = el('button', 'text-button', action);
        button.type = 'button';
        button.addEventListener('click', () => blocklist.edit((d) => remove(d, entry)));
        row.append(text, button);
        return row;
      }),
    );
    if (!entries.length) box.append(el('p', 'row-desc block-empty', emptyText));
  }

  function link(href, text) {
    const a = el('a', '', text);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  }

  function render(data) {
    renderList($('muted-words'), data.words, (w) => [el('span', '', w)], t('Remove'), t('No muted words. Videos with a muted word in the title are hidden.'), (d, word) => {
      d.words = d.words.filter((w) => w !== word);
    });
    renderList(
      $('blocked-channels'),
      data.channels,
      (c) => (c.path ? [link(`https://www.youtube.com${c.path}`, c.name), el('span', 'row-desc', c.path.slice(1))] : [el('span', '', c.name)]),
      t('Unblock'),
      t('No blocked channels. You can also block one from a video’s ⋮ menu.'),
      (d, channel) => {
        d.channels = d.channels.filter((c) => c.path !== channel.path || c.name !== channel.name);
      },
    );
    renderList($('hidden-videos'), data.videos, (v) => [link(`https://www.youtube.com/watch?v=${v.id}`, v.title || v.id)], t('Undo'), t('No hidden videos.'), (d, video) => {
      d.videos = d.videos.filter((v) => v.id !== video.id);
    });
    for (const chip of $('blocked-categories').children) chip.setAttribute('aria-pressed', String(data.categories.includes(chip.dataset.category)));
  }

  for (const name of blocklist.CATEGORIES) {
    const chip = el('button', 'fmap-chip', t(name));
    chip.type = 'button';
    chip.dataset.category = name;
    chip.addEventListener('click', () =>
      blocklist.edit((d) => {
        d.categories = d.categories.includes(name) ? d.categories.filter((c) => c !== name) : [...d.categories, name];
      }),
    );
    $('blocked-categories').append(chip);
  }

  /** "@name", a channel's address, or else its name. */
  function parseChannel(text) {
    let path = text.startsWith('@') ? `/${text}` : null;
    if (!path) {
      try {
        const url = new URL(text.includes('://') ? text : `https://${text}`);
        if (/(^|\.)youtube\.com$/.test(url.hostname)) path = url.pathname.match(/^\/(@[^/]+|channel\/[\w-]+|c\/[^/]+|user\/[^/]+)/)?.[0] ?? null;
      } catch {
        /* A name. */
      }
    }
    return path ? { path, name: decodeURIComponent(path.slice(1)).replace(/^(@|channel\/|c\/|user\/)/, '') } : { path: '', name: text };
  }

  function onAdd(formId, inputId, add) {
    $(formId).addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $(inputId);
      const value = input.value.trim().replace(/\s+/g, ' ');
      if (!value) return;
      input.value = '';
      blocklist.edit((d) => add(d, value));
    });
  }

  onAdd('add-word', 'word-input', (d, word) => {
    d.words = [word, ...d.words.filter((w) => blocklist.fold(w) !== blocklist.fold(word))];
  });
  onAdd('add-channel', 'channel-input', (d, text) => {
    const channel = parseChannel(text);
    d.channels = [channel, ...d.channels.filter((c) => c.path !== channel.path || c.name !== channel.name)];
  });

  blocklist.load().then(render);
  blocklist.onChange(render);
})();
