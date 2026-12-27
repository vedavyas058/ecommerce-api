'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');

let scratch, server, url;
before(async () => {
  // Test a copy of the real router with an isolated product store.
  scratch = fs.mkdtempSync(path.join(__dirname, '..', '.products-'));
  fs.mkdirSync(path.join(scratch, 'routes'));
  fs.mkdirSync(path.join(scratch, 'data'));
  fs.writeFileSync(path.join(scratch, 'data', 'products.json'), '[]');
  const router = path.join(scratch, 'routes', 'products.js');
  fs.copyFileSync(path.join(__dirname, '..', 'routes', 'products.js'), router);
  const app = express();
  app.use(express.json());
  app.use('/products', require(router));
  await new Promise((resolve, reject) => {
    server = app.listen(0, '127.0.0.1', resolve);
    server.on('error', reject);
  });
  url = 'http://127.0.0.1:' + server.address().port + '/products';
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (scratch) {
    fs.unlinkSync(path.join(scratch, 'routes', 'products.js'));
    fs.unlinkSync(path.join(scratch, 'data', 'products.json'));
    for (const sub of ['routes', 'data', '']) fs.rmdirSync(path.join(scratch, sub));
  }
});
function post(body) {
  return fetch(url, {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body)});
}
for (const [label, body] of [
  ['negative price', {name:'Cable',price:-10}],
  ['price as text', {name:'Cable',price:'not a number'}],
  ['blank product name', {name:'   ',price:22}],
  ['zero price', {name:'Cable',price:0}],
  ['missing price', {name:'Cable'}],
  ['numeric product name', {name:42,price:4}],
  ['null price', {name:'Cable',price:null}]
]) {
  test('rejects '+label+' without saving a product', async () => {
    const before = await (await fetch(url)).json();
    const response = await post(body);
    assert.equal(response.status, 400);
    assert.deepEqual(await (await fetch(url)).json(), before);
  });
}
test('persists a valid decimal price and assigns an ID',async () => {
  const response = await post({name:'Cable',price:14.25});
  assert.equal(response.status, 201);
  const {product} = await response.json();
  assert.equal(product.price, 14.25);
  assert.equal(product.name, 'Cable');
  assert.ok(Number.isInteger(product.id));
  const rows=await (await fetch(url)).json();
  assert.deepEqual(rows.at(-1),product);
});
