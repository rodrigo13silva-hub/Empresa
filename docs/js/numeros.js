// Números dichos en palabras. Lo usan los gastos, los avisos y las cuentas.
export const UNITS = { cero: 0, uno: 1, un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900 };
export const value = (w) => (/^\d+(?:\.\d+)?$/.test(w ?? '') ? Number(w) : Object.hasOwn(UNITS, w ?? '') ? UNITS[w] : undefined);

// Lee el número que empieza en words[from]. Devuelve { n, next }, o null si ahí no hay un número.
export function takeNumber(words, from = 0) {
  let total = 0;
  let part = 0;
  let i = from;
  let any = false;
  for (; i < words.length; i++) {
    const w = words[i];
    if (w === 'mil' || w === 'lucas' || w === 'luca') { total += (part || 1) * 1000; part = 0; } else if ((w === 'millon' || w === 'millones') && any) { total = (total + (part || 1)) * 1e6; part = 0; } else if (value(w) !== undefined) part += value(w);
    else if (!(any && w === 'y' && value(words[i + 1]) !== undefined)) break;
    any = true;
  }
  return any ? { n: total + part, next: i } : null;
}
