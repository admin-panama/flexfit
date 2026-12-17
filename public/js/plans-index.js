// Thư viện mặt bằng (~226 KB) tải sau khi app đã hiện, không chặn màn đầu tiên.
// PLANS là "live binding": lúc đầu rỗng, nạp xong thì mọi nơi import đều thấy danh sách đầy đủ và màn được vẽ lại.
export let PLANS = [];
export const plansReady = import('./plans-data.js').then((m) => {
  PLANS = m.PLANS;
  if (typeof dispatchEvent === 'function' && typeof CustomEvent === 'function') dispatchEvent(new CustomEvent('jega:data', { detail: 'plans' }));
  return PLANS;
});
