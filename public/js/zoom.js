// Phóng to ảnh kết quả (ảnh 3D…): bấm ảnh có class .zoomable → mở toàn màn hình; bấm ảnh để phóng to/thu nhỏ, kéo/cuộn để xem.
let dlg = null;
let photos = [], index = 0;
function move(step) {
  if (photos.length < 2) return;
  index = (index + step + photos.length) % photos.length;
  dlg.classList.remove('big');
  dlg.querySelector('img').src = photos[index];
  dlg.querySelector('output').textContent = `${index + 1} / ${photos.length}`;
}
export function open(src, alt, gallery) {
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'img-zoom';
    dlg.innerHTML = '<div class="iz-stage"><img alt=""></div><button class="iz-close" aria-label="Đóng ảnh">×</button>';
    dlg.insertAdjacentHTML('beforeend', '<div class="iz-nav"><button aria-label="Ảnh trước" data-move="-1">←</button><output aria-live="polite"></output><button aria-label="Ảnh sau" data-move="1">→</button></div>');
    const stage = dlg.querySelector('.iz-stage');
    let start, swiped = false;
    stage.addEventListener('pointerdown', e => {
      swiped = false;
      start = photos.length > 1 && !dlg.classList.contains('big') && e.isPrimary ? e : null;
    });
    stage.addEventListener('pointercancel', () => { start = null; });
    stage.addEventListener('pointerup', e => {
      if (!start || start.pointerId !== e.pointerId) return;
      const dx = e.clientX - start.clientX, dy = e.clientY - start.clientY;
      start = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
        swiped = true;
        move(dx < 0 ? 1 : -1);
      }
    });
    dlg.addEventListener('keydown', e => {
      if (photos.length > 1 && ['ArrowLeft','ArrowRight'].includes(e.key)) {
        e.preventDefault();
        move(e.key === 'ArrowLeft' ? -1 : 1);
      }
    });
    dlg.addEventListener('click', (e) => {
      if (e.target.dataset.move) return move(Number(e.target.dataset.move));
      if (swiped && stage.contains(e.target)) { swiped = false; return; }
      if (e.target.closest('.iz-close') || e.target === dlg) return dlg.close();
      if (e.target.tagName === 'IMG') dlg.classList.toggle('big');
    });
    document.body.appendChild(dlg);
  }
  const im = dlg.querySelector('img');
  im.src = src; im.alt = alt || '';
  photos = gallery ? JSON.parse(gallery.dataset.photos) : [];
  index = Number(gallery?.dataset.index || 0);
  dlg.querySelector('.iz-nav').hidden = photos.length < 2;
  dlg.classList.toggle('has-gallery', photos.length > 1);
  move(0);
  dlg.classList.remove('big');
  dlg.showModal();
}
document.addEventListener('click', (e) => {
  const im = e.target.closest?.('.zoomable img, img.zoomable') || e.target.closest?.('.zoomable')?.querySelector('img');
  if (im?.src) { e.preventDefault(); open(im.src, im.alt, im.closest('.exp-gallery')); }
});
