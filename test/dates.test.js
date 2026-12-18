import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formatCbrDate, normalizeDate, toCbrDateTime, toNumber, todayInMoscow } from '../src/utils/dates.js';

describe('normalizeDate', () => {
  it('принимает дату в формате DD.MM.YYYY', () => {
    assert.equal(normalizeDate('01.03.2023'), '2023-03-01');
    assert.equal(normalizeDate('1.3.2023'), '2023-03-01');
  });

  it('принимает дату в формате YYYY-MM-DD', () => {
    assert.equal(normalizeDate('2023-03-01'), '2023-03-01');
  });

  it('принимает дату в формате DD-MM-YYYY', () => {
    assert.equal(normalizeDate('01-03-2023'), '2023-03-01');
  });

  it('принимает полный ISO-формат без сдвига дня', () => {
    assert.equal(normalizeDate('2023-03-01T00:00:00+03:00'), '2023-03-01');
    assert.equal(normalizeDate('2023-03-01T23:59:59Z'), '2023-03-01');
  });

  it('принимает объект Date', () => {
    assert.match(normalizeDate(new Date('2023-03-01T12:00:00Z')), /^\d{4}-\d{2}-\d{2}$/);
  });

  it('отбрасывает некорректные значения', () => {
    assert.throws(() => normalizeDate('не дата'), TypeError);
    assert.throws(() => normalizeDate(''), TypeError);
    assert.throws(() => normalizeDate(null), TypeError);
    assert.throws(() => normalizeDate('2023-13-45'), TypeError);
  });
});

describe('toCbrDateTime', () => {
  it('строит дату в формате s:dateTime без часового пояса', () => {
    assert.equal(toCbrDateTime('01.03.2023'), '2023-03-01T00:00:00');
    assert.equal(toCbrDateTime('2023-03-15'), '2023-03-15T00:00:00');
  });
});

describe('formatCbrDate', () => {
  it('переводит дату ЦБ РФ в формат DD.MM.YYYY', () => {
    assert.equal(formatCbrDate('2023-03-01T00:00:00+03:00'), '01.03.2023');
    assert.equal(formatCbrDate('2023-03-15T00:00:00+03:00'), '15.03.2023');
  });

  it('отбрасывает пустые и нечитаемые значения', () => {
    assert.throws(() => formatCbrDate(''), TypeError);
    assert.throws(() => formatCbrDate('мусор'), TypeError);
  });
});

describe('toNumber', () => {
  it('преобразует значения ЦБ РФ в числа', () => {
    assert.equal(toNumber('50.4031'), 50.4031);
    assert.equal(toNumber(' 12.0000 '), 12);
    assert.equal(toNumber('1,5'), 1.5);
  });

  it('отбрасывает пустые и нечисловые значения', () => {
    assert.throws(() => toNumber(''), TypeError);
    assert.throws(() => toNumber(null), TypeError);
    assert.throws(() => toNumber('abc'), TypeError);
  });
});

describe('todayInMoscow', () => {
  it('возвращает дату в формате YYYY-MM-DD', () => {
    assert.match(todayInMoscow(), /^\d{4}-\d{2}-\d{2}$/);
  });
});
