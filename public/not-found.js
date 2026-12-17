// Trang 404 (public/404.html): bài tin tức được mở thiếu dấu "/" cuối (vd. /tin-tuc/ten-bai)
// thì chuyển sang /tin-tuc/ten-bai/ — mỗi bài là một thư mục có index.html.
// Chỉ thêm "/" đúng một lần; đường dẫn đã có "/" cuối hoặc có dấu chấm (file) thì để nguyên.
(function () {
  var p = location.pathname;
  if (/^\/tin-tuc\/[a-z0-9-]+$/.test(p)) location.replace(p + '/' + location.search + location.hash);
})();
