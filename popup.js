const { DEFAULTS, normalizeChannel } = globalThis.NoAI;
const $ = (id) => document.getElementById(id);
const FLAGS = ['enabled', 'byTitle', 'shorts', 'search'];

const channelList = () => [...new Set($('channels').value.split('\n').map(normalizeChannel).filter(Boolean))];

function save() {
  const settings = { mode: $('mode').value, channels: channelList() };
  for (const f of FLAGS) settings[f] = $(f).checked;
  return chrome.storage.local.set({ settings });
}

async function init() {
  const { settings } = await chrome.storage.local.get('settings');
  const s = { ...DEFAULTS, ...settings };
  for (const f of FLAGS) { $(f).checked = s[f]; $(f).addEventListener('change', save); }
  $('mode').value = s.mode;
  $('mode').addEventListener('change', save);
  $('channels').value = s.channels.join('\n');
  $('channels').addEventListener('input', save);

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const status = await chrome.tabs.sendMessage(tab.id, 'status').catch(() => null);
  if (!status) return;
  $('count').textContent = `Blocked on this tab: ${status.hidden}`;
  if (status.channel && !channelList().includes(status.channel)) {
    $('add').hidden = false;
    $('add').textContent = `Block channel ${status.channel}`;
    $('add').addEventListener('click', async () => {
      $('channels').value = [...channelList(), status.channel].join('\n');
      $('add').hidden = true;
      await save();
    });
  }
}

init();
