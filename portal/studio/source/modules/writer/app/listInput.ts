const listMarkers=/^(?:[•●◦▪▫‣⁃☐☑✓✔]\s*|[-*+–—](?:\s+|$)|\(?\p{Nd}+[.)](?:\s+|$)|\[[ xX✓]\]\s*)+/u

export function parseProductionList(text:string):string[]{
  const source=text.replace(/\r\n?|\u2028|\u2029/g,'\n')
  // Quoted spreadsheet cells can contain tabs, newlines and doubled quotes.
  // Interpret quotes as delimiters only when the entire cell is quoted.
  const cell=/(?:"((?:[^"]|"")*)"(?=[\t\n]|$)|([^\t\n]*))(?:[\t\n]|$)/gy
  const cells=/[\t\n]/.test(source)
    ? Array.from(source.matchAll(cell),match=>match[1]===undefined?match[2]:match[1].replace(/""/g,'"'))
    : [source]
  const names:string[]=[],seen=new Set<string>()
  for(const value of cells){
    const name=value.trim().replace(listMarkers,'').trim().replace(/\s+/g,' ').normalize('NFC')
    const key=name.toUpperCase()
    if(name&&!seen.has(key)){names.push(name);seen.add(key)}
  }
  return names
}
