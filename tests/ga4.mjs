import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const script = readFileSync(new URL('../public/js/consent.js', import.meta.url), 'utf8');
const site = 'https://living.flexfit.vn';
const id = 'G-4RFLN3ZNDV';

function simulate(url, choice = 'granted') {
  const location = new URL(url);
  const listeners = {}, tags = [];
  const window = { location, addEventListener(k, fn) { listeners[k] = fn; } };
  window.top = window;
  const document = {
    title: 'PRIVATE', referrer: site + '/s/PRIVATE', cookie: '',
    addEventListener() {}, body: { appendChild() {} },
    head: { appendChild(el) { if (el.src) tags.push(el.src); } },
    createElement: () => ({ setAttribute() {}, remove() {}, addEventListener(k, fn) { listeners[k] = fn; } }),
  };
  const ctx = vm.createContext({ document, location, window,
    MutationObserver: class { observe() {} },
    localStorage: { getItem: () => choice, setItem() {} } });
  vm.runInContext(script, ctx);
  vm.runInContext(script, ctx);
  return { tags, log: window.dataLayer, choose: v => listeners.click({ target: { getAttribute: () => v } }),
    go(hash) { location.hash = hash; listeners.hashchange?.(); },
    views: () => window.dataLayer.filter(a => a[1] === 'page_view') };
}

for (const url of ['http://localhost:4321/', 'https://preview.vercel.app/', 'https://living.jega.asia/',
  ...['/flexfit/admin','/s/PRIVATE','/tin-tuc/', '/flexfit-template.html','/#/admin','/#/home'].map(p => site + p)]) {
  const app = simulate(url);
  assert.equal(app.tags.length + app.log.length, 0, url);
}
for (const path of ['/', '/collection.html', '/chinh-sach.html', '/index.html', '/flexfit']) {
  const app = simulate(site + path + '?email=PRIVATE', null);
  assert.equal(app.tags.length + app.log.length, 0);
  app.choose('denied');
  assert.equal(app.tags.length + app.log.length, 0);
  app.choose('granted');
  assert.equal(app.views().length, 1);
  assert.equal(app.views()[0][2].send_to, id);
  assert.deepEqual(app.tags, ['https://www.googletagmanager.com/gtag/js?id=' + id]);
  const init = app.log.findIndex(a => a[0] === 'js');
  assert.ok(init > 0 && app.log.slice(0, init).some(a => a[0] === 'set' && a[1].send_page_view === false));
  assert.equal(app.log.find(a => a[0] === 'config')[2].send_page_view, false);
  assert.ok(!JSON.stringify(app.log).includes('PRIVATE'));
}
const app = simulate(site);
app.go('#/style?name=PRIVATE');
app.go('#/style?phone=PRIVATE');
assert.equal(app.views().length, 2);
app.go('#/combo/PRIVATE');
app.go('#/combo/PRIVATE2');
assert.equal(app.views().length, 4);
app.go('#/admin');
assert.equal(app.views().length, 4);
assert.ok(!JSON.stringify(app.log).includes('PRIVATE'));
console.log('GA4 consent, domain, privacy and SPA checks passed');
