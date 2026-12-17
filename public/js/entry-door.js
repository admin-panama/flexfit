// Decode the short film ahead of submit when the visitor starts composing.
// The same media element is moved into the dialog, keeping its buffered frames.
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let prepared;
function variant() {
  return matchMedia('(orientation:portrait)').matches ? 'courtyard-portrait' : 'courtyard-wide';
}
function allowsFilm() {
  return !motion.matches && !navigator.connection?.saveData && !document.hidden;
}
function release(video) {
  video.pause();
  video.replaceChildren();
  video.removeAttribute('src');
  video.load();
}
function discardPrepared() {
  if (prepared) release(prepared);
  prepared = null;
}
function prepare() {
  if (!allowsFilm()) return null;
  const name = variant();
  if (prepared?.dataset.variant === name) return prepared;
  discardPrepared();
  const video = document.createElement('video');
  for (const [extension,type] of [['mp4','video/mp4; codecs="avc1.640020"'],['webm','video/webm; codecs="vp9"']]) {
    if (!video.canPlayType(type)) continue;
    const source = document.createElement('source');
    source.type = type;
    source.src = 'assets/entry-film/' + name + '.' + extension;
    video.append(source);
  }
  if (!video.childElementCount) return null;
  video.muted = true;
  video.playsInline = true;
  video.disablePictureInPicture = true;
  video.setAttribute('aria-hidden','true');
  video.preload = 'auto';
  video.dataset.variant = name;
  video.poster = 'assets/entry-film/' + name + '.webp';
  video.load();
  prepared = video;
  return video;
}
document.addEventListener('focusin',event => {
  if (event.target.closest('.portal-question-form')) prepare();
});
window.addEventListener('pagehide',discardPrepared);
window.addEventListener('hashchange',discardPrepared);
motion.addEventListener('change',discardPrepared);

export function enterThroughDoor() {
  const video = prepare();
  if (!video) return null;
  prepared = null;
  const dialog = document.createElement('dialog');
  dialog.className = 'entry-door';
  dialog.setAttribute('aria-label','Đang vào không gian làm việc');
  dialog.innerHTML = '<button type="button" autofocus>Bỏ qua <span aria-hidden="true">→</span></button>';
  dialog.prepend(video);
  document.body.append(dialog);
  try { dialog.showModal(); } catch { dialog.remove(); release(video); return null; }

  const listeners = new AbortController();
  const options = {signal:listeners.signal};
  const fadeDuration = 480;
  const entrance = dialog.animate([{opacity:0},{opacity:1}], {
    duration:240, easing:'cubic-bezier(.22,.61,.36,1)'
  });
  const covered = entrance.finished.catch(() => {});
  let deadline, resolve, closed = false;
  const finished = new Promise(done => { resolve = done; });
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(deadline);
    entrance.cancel();
    listeners.abort();
    dialog.close();
    dialog.remove();
    release(video);
    resolve();
  }
  function fadeOut() {
    if (closed || dialog.hasAttribute('data-leaving')) return;
    dialog.dataset.leaving = '';
    clearTimeout(deadline);
    const exit = dialog.animate([{opacity:getComputedStyle(dialog).opacity},{opacity:0}], {
      duration:fadeDuration, easing:'ease-in-out', fill:'forwards'
    });
    exit.finished.then(close,close);
  }
  dialog.querySelector('button').addEventListener('click',close,options);
  dialog.addEventListener('cancel',event => { event.preventDefault(); close(); },options);
  window.addEventListener('pagehide',close,options);
  document.addEventListener('visibilitychange',() => { if (document.hidden) close(); },options);
  motion.addEventListener('change',() => { if (motion.matches) close(); },options);
  video.addEventListener('error',fadeOut,options);
  video.addEventListener('ended',fadeOut,options);
  video.addEventListener('timeupdate',() => {
    if (video.duration - video.currentTime <= fadeDuration / 1000) fadeOut();
  },options);
  video.addEventListener('waiting',() => {
    if (!dialog.hasAttribute('data-ready')) return;
    clearTimeout(deadline);
    deadline = setTimeout(fadeOut,850);
  },options);
  video.addEventListener('playing',() => {
    clearTimeout(deadline);
    dialog.dataset.ready = '';
    deadline = setTimeout(fadeOut,4200);
  },options);
  deadline = setTimeout(fadeOut,1800);
  video.play().catch(fadeOut);
  return {covered,finished,close};
}
