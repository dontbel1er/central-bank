/**
 * Работа с датами.
 *
 * ЦБ РФ публикует курсы по московскому времени, поэтому «сегодня» считаем
 * в зоне Europe/Moscow, а в ЦБ отправляем дату без часового пояса
 * (формат `s:dateTime` вида YYYY-MM-DDTHH:mm:ss).
 */

import { TIMEZONE } from '../config.js';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const RU_DATE_RE = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/;
const DASH_DATE_RE = /^(\d{1,2})-(\d{1,2})-(\d{4})$/;

const pad = (n, len = 2) => String(n).padStart(len, '0');

/**
 * Текущая дата в московской зоне в формате YYYY-MM-DD.
 * @param {Date} [date]
 * @returns {string}
 */
export function todayInMoscow(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Приводит пользовательскую дату к каноническому виду YYYY-MM-DD.
 * Поддерживаются: Date, 'DD.MM.YYYY', 'DD-MM-YYYY', 'YYYY-MM-DD',
 * полная ISO-дата-время ('2023-03-01T00:00:00+03:00').
 *
 * @param {Date|string|number} input
 * @returns {string} YYYY-MM-DD
 */
export function normalizeDate(input) {
  if (input instanceof Date) {
    assertValid(input, String(input));
    return todayInMoscow(input);
  }

  if (typeof input === 'number') {
    return normalizeDate(new Date(input));
  }

  if (typeof input !== 'string' || input.trim() === '') {
    throw new TypeError(`Некорректная дата: ${JSON.stringify(input)}`);
  }

  const raw = input.trim();

  const ru = RU_DATE_RE.exec(raw);
  if (ru) {
    return `${ru[3]}-${pad(ru[2])}-${pad(ru[1])}`;
  }

  const dash = DASH_DATE_RE.exec(raw);
  if (dash) {
    return `${dash[3]}-${pad(dash[2])}-${pad(dash[1])}`;
  }

  const iso = DATE_RE.exec(raw);
  if (iso) {
    assertValid(new Date(`${raw}T00:00:00Z`), raw);
    return raw;
  }

  // Полный ISO-формат с временем: берём календарную дату из самого текста,
  // чтобы не сдвинуть её приведением к локальной зоне машины.
  const isoDateTime = /^(\d{4}-\d{2}-\d{2})T/.exec(raw);
  if (isoDateTime) {
    assertValid(new Date(`${isoDateTime[1]}T00:00:00Z`), raw);
    return isoDateTime[1];
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new TypeError(`Некорректная дата: ${JSON.stringify(input)}`);
  }
  return todayInMoscow(parsed);
}

/**
 * Дата в формате, который принимает ЦБ РФ (s:dateTime).
 * @param {string|Date} input
 * @returns {string} YYYY-MM-DDT00:00:00
 */
export function toCbrDateTime(input) {
  return `${normalizeDate(input)}T00:00:00`;
}

/**
 * Дата из ответа ЦБ РФ ('2023-03-01T00:00:00+03:00') в формате DD.MM.YYYY.
 * @param {string} value
 * @returns {string}
 */
export function formatCbrDate(value) {
  if (!value) {
    throw new TypeError('Пустое значение даты в ответе ЦБ РФ');
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value).trim());
  if (!match) {
    throw new TypeError(`Не удалось разобрать дату ЦБ РФ: ${value}`);
  }
  return `${match[3]}.${match[2]}.${match[1]}`;
}

/**
 * @param {string} value
 * @returns {number}
 */
export function toNumber(value) {
  if (value === null || value === undefined || value === '') {
    throw new TypeError('Не удалось преобразовать пустое значение в число');
  }
  const normalized = String(value).trim().replace(',', '.');
  const num = Number(normalized);
  if (!Number.isFinite(num)) {
    throw new TypeError(`Не удалось преобразовать в число: ${value}`);
  }
  return num;
}

function assertValid(date, source) {
  if (Number.isNaN(date.getTime())) {
    throw new TypeError(`Некорректная дата: ${source}`);
  }
}
