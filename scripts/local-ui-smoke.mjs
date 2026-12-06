const endpoint = process.env.CDP_ENDPOINT ?? 'http://127.0.0.1:9223';
const appUrl = process.env.APP_URL ?? 'http://127.0.0.1:5173/';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForTarget() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const targets = await fetch(`${endpoint}/json/list`).then((response) => response.json());
      const target = targets.find((item) => item.type === 'page');
      if (target) return target;
    } catch {
      // Browser is still starting.
    }
    await delay(250);
  }
  throw new Error('Chromium DevTools target was not found.');
}

class CdpClient {
  constructor(url) {
    this.socket = new WebSocket(url);
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const request = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) request?.reject(new Error(message.error.message));
        else request?.resolve(message.result);
      } else {
        this.events.push(message);
      }
    });
  }

  async open() {
    if (this.socket.readyState === WebSocket.OPEN) return;
    await new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true });
      this.socket.addEventListener('error', reject, { once: true });
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  }
}

async function waitFor(client, expression, label) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (await client.evaluate(expression)) return;
    await delay(100);
  }
  throw new Error(`Timed out while waiting for ${label}.`);
}

const target = await waitForTarget();
const client = new CdpClient(target.webSocketDebuggerUrl);
await client.open();
await client.send('Page.enable');
await client.send('Runtime.enable');
await client.send('Log.enable');
await client.send('Page.navigate', { url: appUrl });
await waitFor(
  client,
  `Boolean(document.querySelector('button[aria-label^="Свернуть карточку"]'))`,
  'an expanded card',
);

const initial = await client.evaluate(`(() => {
  const button = document.querySelector('button[aria-label^="Свернуть карточку"]');
  const section = button?.closest('section');
  const link = section?.querySelector('a[href*="/material/"]');
  return { label: button?.getAttribute('aria-label'), href: link?.getAttribute('href') };
})()`);
if (!initial.label || !initial.href) throw new Error('Card or material link is unavailable.');
const materialId = decodeURIComponent(initial.href.split('/material/')[1].split('?')[0]);

await client.evaluate(`document.querySelector('button[aria-label^="Свернуть карточку"]')?.click()`);
await waitFor(
  client,
  `document.querySelector('button[aria-label^="Развернуть карточку"]')?.getAttribute('aria-expanded') === 'false'`,
  'the card to collapse',
);

await client.send('Page.navigate', {
  url: `${appUrl}?day=1&highlight=task:${encodeURIComponent(materialId)}`,
});
await waitFor(
  client,
  `document.querySelector('button[aria-label^="Свернуть карточку"]')?.getAttribute('aria-expanded') === 'true'`,
  'temporary search expansion',
);

await client.evaluate(`document.querySelector('button[aria-label^="Свернуть карточку"]')?.click()`);
await waitFor(
  client,
  `document.querySelector('button[aria-label^="Развернуть карточку"]')?.getAttribute('aria-expanded') === 'false' && !location.search.includes('highlight=')`,
  'manual collapse after search',
);

await client.evaluate(`document.querySelector('button[aria-label^="Развернуть карточку"]')?.click()`);
await waitFor(
  client,
  `document.querySelector('button[aria-label^="Свернуть карточку"]')?.getAttribute('aria-expanded') === 'true'`,
  'manual expansion',
);

const pageText = await client.evaluate(`document.body.innerText`);
const runtimeErrors = client.events.filter(
  (event) => event.method === 'Runtime.exceptionThrown' || event.method === 'Log.entryAdded',
);
if (!pageText.includes('Сегодня') || !pageText.includes('Проверено материалов')) {
  throw new Error('Main interface did not render expected content.');
}
if (runtimeErrors.some((event) => event.method === 'Runtime.exceptionThrown')) {
  throw new Error(`Runtime errors detected: ${JSON.stringify(runtimeErrors)}`);
}

console.log(
  JSON.stringify(
    {
      ok: true,
      card: initial.label.replace('Свернуть карточку ', ''),
      scenarios: [
        'initial collapse',
        'temporary expansion from search',
        'collapse clears highlight URL',
        'manual re-expansion',
        'no runtime exceptions',
      ],
    },
    null,
    2,
  ),
);
client.socket.close();
