/**
 * Сквозной тест: SOAP-клиент пользователя -> SOAP-сервер (прокси) -> SOAP-сервер ЦБ РФ.
 *
 * Требует доступа в Интернет (cbr.ru).
 */

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { CbrProxyClient } from '../src/client/user-client.js';
import { startProxyServer } from '../src/proxy/server.js';

const silentLogger = { log() {}, error() {} };

describe('сквозной сценарий SOAP', () => {
  let proxy;
  let client;

  before(async () => {
    proxy = await startProxyServer({ port: 0, logger: silentLogger });
    client = new CbrProxyClient({ endpoint: proxy.url });
  });

  after(async () => {
    await proxy?.close();
  });

  it('WSDL прокси-сервиса доступен и описывает обе операции', async () => {
    const response = await fetch(proxy.wsdlUrl);
    assert.equal(response.status, 200);
    const xml = await response.text();
    assert.match(xml, /<wsdl:definitions/);
    assert.match(xml, /name="getValutes"/);
    assert.match(xml, /name="getValute"/);
    assert.match(xml, new RegExp(proxy.wsdlUrl.replace('?wsdl', '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  });

  it('getValutes возвращает массив объектов {code, name, value}', async () => {
    const valutes = await client.getValutes();

    assert.ok(Array.isArray(valutes), 'ожидался массив');
    assert.ok(valutes.length > 10, `ожидалось больше 10 валют, получено ${valutes.length}`);

    for (const item of valutes) {
      assert.deepEqual(
        Object.keys(item).sort(),
        ['code', 'name', 'value'],
        'набор полей должен быть ровно code/name/value',
      );
      assert.match(item.code, /^R\d{5}[A-Z]?$/, `некорректный код валюты: ${item.code}`);
      assert.equal(typeof item.name, 'string');
      assert.ok(item.name.length > 0, 'название валюты не должно быть пустым');
      assert.equal(typeof item.value, 'number');
      assert.ok(Number.isFinite(item.value) && item.value > 0, `некорректное значение: ${item.value}`);
    }
  });

  it('getValutes отсортирован по названию валюты', async () => {
    const valutes = await client.getValutes();
    const names = valutes.map((item) => item.name);
    const sorted = [...names].sort((a, b) => a.localeCompare(b, 'ru'));
    assert.deepEqual(names, sorted);
  });

  it('getValute возвращает историю курса {date, value}', async () => {
    const history = await client.getValute('R01010', '01.03.2023', '15.03.2023');

    assert.ok(Array.isArray(history));
    assert.ok(history.length > 0, 'история не должна быть пустой');

    for (const item of history) {
      assert.deepEqual(Object.keys(item).sort(), ['date', 'value']);
      assert.match(item.date, /^\d{2}\.\d{2}\.\d{4}$/, `некорректная дата: ${item.date}`);
      assert.equal(typeof item.value, 'number');
    }

    assert.equal(history[0].date, '01.03.2023');
    assert.equal(history[0].value, 50.4031);
    assert.equal(history[history.length - 1].date, '15.03.2023');
    assert.equal(history[history.length - 1].value, 49.9956);
  });

  it('getValute принимает буквенный код валюты (JPY)', async () => {
    const history = await client.getValute('JPY', '01.03.2023', '15.03.2023');
    assert.ok(history.length > 0);
    assert.equal(history[0].date, '01.03.2023');
    assert.ok(history[0].value > 0);
  });

  it('getValute принимает даты в разных форматах', async () => {
    const a = await client.getValute('R01010', '01.03.2023', '15.03.2023');
    const b = await client.getValute('R01010', '2023-03-01', '2023-03-15');
    assert.deepEqual(a, b);
  });

  it('неизвестный код валюты приводит к ошибке', async () => {
    await assert.rejects(() => client.getValute('ZZZZ', '01.03.2023', '15.03.2023'));
  });
});
