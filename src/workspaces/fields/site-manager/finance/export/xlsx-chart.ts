import { xml } from "./xlsx-cell.js";
export function updateExpenseChart(template: string, first: number, last: number, valueColumn: string, labels: string[], values: number[], titleCell: string) {
  const range = (col: string) => `'Dashboard &amp; Rekap'!$${col}$${first}:$${col}$${last}`;
  const cats = `<cat><strRef><f>${range("C")}</f><strCache><ptCount val="${labels.length}"/>${labels.map((v, i) => `<pt idx="${i}"><v>${xml(v)}</v></pt>`).join("")}</strCache></strRef></cat>`;
  const nums = `<val><numRef><f>${range(valueColumn)}</f><numCache><formatCode>#,##0</formatCode><ptCount val="${values.length}"/>${values.map((v, i) => `<pt idx="${i}"><v>${v}</v></pt>`).join("")}</numCache></numRef></val>`;
  return template.replace(/<cat>[\s\S]*?<\/cat>/, cats).replace(/<val>[\s\S]*?<\/val>/, nums)
    .replace(/<tx><strRef>[\s\S]*?<\/strRef><\/tx>/, `<tx><strRef><f>'Dashboard &amp; Rekap'!${titleCell}</f><strCache><ptCount val="1"/><pt idx="0"><v>Nominal (Rp)</v></pt></strCache></strRef></tx>`);
}
