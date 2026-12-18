import assert from 'node:assert/strict';

delete process.env.MUSE_API_KEY;
delete process.env.MODEL_API_KEY;
delete process.env.META_API_KEY;
const T = await import('../server/tryon.mjs');

let n = 0;
const ok = (name) => { n++; console.log('PASS', name); };

{
  const image = (data) => ({ mimeType: 'image/jpeg', data });
  const placements = ['Sofa', 'Bàn trà'].map((productName, i) => ({
    productName, productImage: image(i ? 'Yw==' : 'Yg=='),
  }));
  const input = { kind: 'compose', roomType: 'Phòng khách', roomImage: image('YQ=='), placements };
  T.validate(input);
  assert.equal(T.composeContent(input).refs.length, 3);
  input.styleImage = image('ZA==');
  T.validate(input);
  const { prompt, refs } = T.composeContent(input);
  assert.match(prompt, /Plaster every exposed masonry/);
  assert.match(prompt, /repaint all walls/);
  assert.match(prompt, /already finished room preserve sound finishes/);
  assert.match(prompt, /Image 2: Sofa\nImage 3: Bàn trà/);
  assert.deepEqual(refs.map((x) => x.data), ['YQ==', 'Yg==', 'Yw==', 'ZA==']);
  const ten = { ...input, placements: Array.from({ length: 10 }, (_, i) => ({ ...placements[0], productName: 'Mẫu ' + i })) };
  T.validate(ten);
  assert.equal(T.composeContent(ten).refs.length, 12);
  for (const invalid of [
    { placements: placements.slice(1) },
    { placements: Array(11).fill(placements[0]) },
    { styleImage: image('!') },
    { placements: [placements[0], {}] },
  ]) {
    assert.throws(() => T.validate({ ...input, ...invalid }), (e) => e.status === 400);
  }
  ok('Phối phòng: thứ tự ảnh gốc, từng sản phẩm và phong cách, giới hạn 2–10 món');
}

console.log(`Tryon compose tests: ${n} passed.`);
