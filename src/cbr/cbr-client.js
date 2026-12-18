/**
 * SOAP-клиент к веб-службе ЦБ РФ (https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx).
 *
 * Это «внутренний» клиент прокси-сервера: он скрывает WSDL/XML-детали ЦБ
 * и отдаёт наружу обычные JS-объекты.
 *
 * Соответствие операциям ЦБ:
 *   getValutes()  -> GetCursOnDateXML (на текущую дату) + EnumValutesXML(Seld=false)
 *   getValute()   -> GetCursDynamicXML(FromDate, ToDate, ValutaCode)
 */

import soap from 'soap';

import { CBR } from '../config.js';
import { formatCbrDate, normalizeDate, toCbrDateTime, toNumber, todayInMoscow } from '../utils/dates.js';

/** Таймаут обращения к ЦБ РФ, мс */
const CBR_TIMEOUT_MS = 60_000;

export class CbrClient {
  #client = null;
  #connecting = null;

  /**
   * @param {{wsdl?: string}} [options]
   */
  constructor(options = {}) {
    this.wsdl = options.wsdl || CBR.wsdl;
  }

  /** Ленивое подключение: WSDL ЦБ РФ скачивается один раз и переиспользуется. */
  async connect() {
    if (this.#client) {
      return this.#client;
    }
    if (!this.#connecting) {
      this.#connecting = soap
        .createClientAsync(this.wsdl, {
          disableCache: true,
          wsdl_options: { timeout: CBR_TIMEOUT_MS },
        })
        .then((client) => {
          this.#client = client;
          this.#connecting = null;
          return client;
        })
        .catch((error) => {
          this.#connecting = null;
          throw wrapCbrError(error, 'Не удалось загрузить WSDL веб-службы ЦБ РФ');
        });
    }
    return this.#connecting;
  }

  /**
   * Вызов произвольной операции ЦБ РФ.
   * @param {string} method имя операции
   * @param {object} args параметры операции
   * @returns {Promise<object>} разобранный результат операции
   */
  async call(method, args) {
    const client = await this.connect();
    let response;
    try {
      response = await client[`${method}Async`](args);
    } catch (error) {
      throw wrapCbrError(error, `Ошибка вызова операции ЦБ РФ ${method}`);
    }
    // Ответ `soap` — кортеж [result, rawResponse, attachments, headers, ...]
    const payload = Array.isArray(response) ? response[0] : response;
    if (!payload) {
      throw new Error(`Пустой ответ операции ЦБ РФ ${method}`);
    }
    return payload;
  }

  /**
   * Курсы всех валют на текущую дату.
   *
   * @returns {Promise<Array<{code: string, name: string, value: number}>>}
   */
  async getValutes() {
    const onDate = todayInMoscow();

    const [ratesPayload, enumPayload] = await Promise.all([
      this.call('GetCursOnDateXML', { On_date: toCbrDateTime(onDate) }),
      this.call('EnumValutesXML', { Seld: false }),
    ]);

    const rates = pickList(ratesPayload.GetCursOnDateXMLResult, 'ValuteCursOnDate');
    const currencies = pickList(enumPayload.EnumValutesXMLResult, 'EnumValutes');

    // Курсы на сегодня: ключ — буквенный код (AUD) и цифровой ISO-код (36).
    const rateByCharCode = new Map();
    const rateByNumCode = new Map();
    for (const rate of rates) {
      const value = toNumber(rate.Vcurs);
      const charCode = clean(rate.VchCode).toUpperCase();
      const numCode = clean(rate.Vcode);
      if (charCode) {
        rateByCharCode.set(charCode, value);
      }
      if (numCode) {
        rateByNumCode.set(numCode, value);
      }
    }

    // EnumValutesXML даёт код (R01010) и название валюты,
    // GetCursOnDateXML — актуальный курс. Соединяем их по коду валюты.
    const result = [];
    for (const currency of currencies) {
      const charCode = clean(currency.VcharCode).toUpperCase();
      const numCode = clean(currency.VnumCode);
      const value = rateByCharCode.get(charCode) ?? rateByNumCode.get(numCode);
      if (value === undefined) {
        // Валюты без курса на текущую дату (например, вышедшие из обращения) не выводим.
        continue;
      }
      result.push({
        code: clean(currency.Vcode),
        name: clean(currency.Vname),
        value,
      });
    }

    result.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    return result;
  }

  /**
   * Динамика курса валюты за период.
   *
   * @param {string} code код валюты (R01820) либо буквенный код (JPY)
   * @param {string|Date} fromDate начало периода
   * @param {string|Date} toDate конец периода
   * @returns {Promise<Array<{date: string, value: number}>>}
   */
  async getValute(code, fromDate, toDate) {
    const from = normalizeDate(fromDate);
    const to = normalizeDate(toDate);
    if (from > to) {
      throw new RangeError(`Начало периода (${from}) позже конца (${to})`);
    }

    const valutaCode = await this.resolveValutaCode(code);

    const payload = await this.call('GetCursDynamicXML', {
      FromDate: toCbrDateTime(from),
      ToDate: toCbrDateTime(to),
      ValutaCode: valutaCode,
    });

    return pickList(payload.GetCursDynamicXMLResult, 'ValuteCursDynamic').map((item) => ({
      date: formatCbrDate(item.CursDate),
      value: toNumber(item.Vcurs),
    }));
  }

  /**
   * Приводит код валюты к формату ЦБ РФ (R01820).
   * Буквенный код (USD) ищется в справочнике EnumValutes.
   *
   * @param {string} code
   * @returns {Promise<string>}
   */
  async resolveValutaCode(code) {
    const raw = clean(code).toUpperCase();
    if (!raw) {
      throw new TypeError('Не указан код валюты');
    }
    if (/^R\d{5}[A-Z]?$/.test(raw)) {
      return raw;
    }

    const payload = await this.call('EnumValutesXML', { Seld: false });
    const currencies = pickList(payload.EnumValutesXMLResult, 'EnumValutes');
    const found = currencies.find(
      (currency) => clean(currency.VcharCode).toUpperCase() === raw || clean(currency.Vcode).toUpperCase() === raw,
    );
    if (!found) {
      throw new RangeError(`Неизвестный код валюты: ${code}`);
    }
    return clean(found.Vcode);
  }
}

/**
 * Достаёт массив элементов из разобранного XML-ответа ЦБ РФ.
 * @param {object} result
 * @param {string} key имя повторяющегося элемента
 * @returns {object[]}
 */
function pickList(result, key) {
  const data = result?.ValuteData;
  if (!data) {
    return [];
  }
  const items = data[key];
  if (items === undefined || items === null) {
    return [];
  }
  return Array.isArray(items) ? items : [items];
}

/**
 * Убирает пробелы-выравнивание, которыми ЦБ РФ форматирует строковые поля.
 * @param {string} value
 * @returns {string}
 */
function clean(value) {
  return value === null || value === undefined ? '' : String(value).trim();
}

/**
 * @param {unknown} error
 * @param {string} message
 * @returns {Error}
 */
function wrapCbrError(error, message) {
  if (error instanceof Error) {
    const detail = error.root?.Envelope?.Body?.Fault?.faultstring ?? error.message;
    const wrapped = new Error(`${message}: ${detail}`);
    wrapped.cause = error;
    return wrapped;
  }
  return new Error(`${message}: ${String(error)}`);
}
