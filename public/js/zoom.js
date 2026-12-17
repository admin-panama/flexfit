// Phóng to ảnh kết quả (ảnh 3D…): bấm ảnh có class .zoomable → mở toàn màn hình; bấm ảnh để phóng to/thu nhỏ, kéo/cuộn để xem.
let dlg = null;
function open(src, alt) {
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'img-zoom';
    dlg.innerHTML = '<div class="iz-stage"><img alt=""></div><button class="iz-close" aria-label="Đóng ảnh">×</button>';
    dlg.addEventListener('click', (e) => {
      if (e.target.closest('.iz-close') || e.target === dlg) return dlg.close();
      if (e.target.tagName === 'IMG') dlg.classList.toggle('big');
    });
    document.body.appendChild(dlg);
  }
  const im = dlg.querySelector('img');
  im.src = src; im.alt = alt || '';
  dlg.classList.remove('big');
  dlg.showModal();
}
document.addEventListener('click', (e) => {
  const im = e.target.closest?.('.zoomable img, img.zoomable') || e.target.closest?.('.zoomable')?.querySelector('img');
  if (im?.src) { e.preventDefault(); open(im.src, im.alt); }
});
