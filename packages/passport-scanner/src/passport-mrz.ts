import countries from 'i18n-iso-countries'

export type PassportReading = {
  family?: string; given?: string; number: string; expiry: string
  issuer?: string; nationality?: string; birth?: string; gender?: 'male'|'female'
}

function valid(data: string, digit: string) {
  const sum = [...data].reduce((n,c,i) => n + (c === '<' ? 0 : parseInt(c,36)) * [7,3,1][i%3],0)
  return String(sum%10) === digit
}

function date(raw: string, year: number) {
  const iso = year + '-' + raw.slice(2,4) + '-' + raw.slice(4)
  const d = new Date(iso+'T00:00:00Z')
  return Number.isFinite(d.valueOf()) && d.toISOString().startsWith(iso+'T') ? iso : undefined
}

// ICAO 9303 TD3 only. No guessing missing characters or repairing failed checks.
export function readTD3(text: string, now = new Date()): PassportReading | undefined {
  const lines = text.split(/\r?\n/).map(s=>s.replace(/\s/g,'')).filter(Boolean)
  const header = /^P[A-Z<][A-Z]{3}[A-Z<]{39}$/
  const index = lines.findIndex(s => header.test(s))
  if (index < 0 || lines.slice(index+1).some(s => header.test(s))) return
  const top = lines[index]
  const row = lines[index+1]
  if (!top || !row || !/^[A-Z0-9<]{9}\d[A-Z]{3}\d{7}[MF<]\d{7}[A-Z0-9<]{14}[\d<]\d$/.test(row)) return
  const number = row.slice(0,9)
  const dob = row.slice(13,19)
  const end = row.slice(21,27)
  const optional = row.slice(28,42)
  if (!/^[A-Z0-9]+<*$/.test(number) || !valid(number,row[9]) || !valid(dob,row[19]) ||
      !valid(end,row[27]) || !(valid(optional,row[42]) || (/^<+$/.test(optional) && row[42] === '<')) ||
      !valid(row.slice(0,10)+row.slice(13,20)+row.slice(21,43),row[43])) return
  const year = now.getUTCFullYear()
  const expiration = 2000 + Number(end.slice(0,2))
  const expiry = date(end,expiration)
  if (!expiry || expiration < year-15 || expiration > year+15) return
  const birthYear = 2000 + Number(dob.slice(0,2))
  const today = now.toISOString().slice(0,10)
  const candidates = [birthYear,birthYear-100].map(y=>date(dob,y)).filter((d): d is string =>
    !!d && d <= today && d <= expiry && year-Number(d.slice(0,4)) <= 110)
  if (!candidates.length) return
  const details = {number:number.replace(/<+$/,''), expiry}
  const parts = top.slice(5).replace(/<+$/,'').split('<<')
  // A valid machine-readable number and expiry do not establish the name
  // printed on the page, or that either name field was intentionally blank.
  if (parts.length !== 2 || !parts.every(s=>/^[A-Z]+(<[A-Z]+)*$/.test(s)) || !top.endsWith('<')) return details
  const country = (code:string) => /^[A-Z]{2}$/.test(countries.alpha3ToAlpha2(code) ?? '') ? countries.alpha3ToAlpha2(code) : undefined
  return {
    ...details,
    family:parts[0].replaceAll('<',' '), given:parts[1].replaceAll('<',' '),
    birth:candidates.length === 1 ? candidates[0] : undefined,
    gender:row[20] === 'M' ? 'male' : row[20] === 'F' ? 'female' : undefined,
    issuer:country(top.slice(2,5)), nationality:country(row.slice(10,13)),
  }
}
