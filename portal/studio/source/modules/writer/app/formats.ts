import * as Y from 'yjs';
import { coverFields, returnElement, returnsOf, defaultStyle, sceneColor, sceneNumbers, stylesOf, type ElementStyle } from './writing';
import { orderedBlocks,type ScriptBlock } from './model';
import { catalog, listEntries, normalizedName, removedEntries,normalizeElement,headingPrefix } from './catalog';

type Attributes = { bold?: boolean; italic?: boolean; underline?: boolean; highlight?: string; revisionColor?: string; fdxRevisionId?: string; fdxAttributes?: string };
type Run = { insert: string; attributes?: Attributes };
type Entry = Y.Map<unknown>;
type Paragraph = { element: Element; top: Element; group?: string; side?: number };
const styleKeys = ['bold', 'italic', 'underline'] as const;
const xml = (element: Node) => new XMLSerializer().serializeToString(element);
const children = (parent: Element | null, name: string) =>
  parent ? Array.from(parent.children).filter(child => child.localName === name) : [];
const first = (parent: Element | null, name: string) => children(parent, name)[0] ?? null;
const value = (entry: Entry, key: string) => String(entry.get(key) ?? '');
const uid = () => crypto.randomUUID();
const paragraphs = (doc: Y.Doc) => doc.getArray<Entry>('blocks');
const comments = (doc: Y.Doc) => doc.getArray<Entry>('notes');
const bodyRuns = (block: Entry): Run[] =>
  (block.get('text') as Y.Text | undefined)?.toDelta() ?? [];
const ownText = (p: Element) => children(p, 'Text').map(t => t.textContent ?? '').join('');
const words = (runs: Run[]) => runs.map(run => run.insert).join('');

function parseXml(source: string) {
  const parsed = new DOMParser().parseFromString(source, 'application/xml');
  if (parsed.documentElement.localName === 'parsererror' || parsed.getElementsByTagName('parsererror').length) {
    throw new Error('The FDX contains invalid XML.');
  }
  return parsed;
}

function addBlock(doc: Y.Doc, type: string, runs: Run[], fields: Record<string, unknown> = {}) {
  const block = new Y.Map<unknown>();
  block.set('id', uid());
  block.set('type', type);
  for (const [key, field] of Object.entries(fields)) block.set(key, field);
  const text = new Y.Text();
  block.set('text', text);
  paragraphs(doc).push([block]);
  text.applyDelta(runs.filter(run => run.insert));
  normalizeElement(block as ScriptBlock);
  return block;
}

function addNote(doc: Y.Doc, blockId: string, body: string, author: string, fields: Record<string, unknown> = {}) {
  const note = new Y.Map<unknown>();
  for (const [key, field] of Object.entries({
    id: uid(), blockId, body, author, createdAt: new Date().toISOString(), resolved: false, ...fields
  })) note.set(key, field);
  comments(doc).push([note]);
}

function cssColor(color: string) {
  if (/^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase();
  if (!/^#[0-9a-f]{12}$/i.test(color)) return '';
  return ('#' + color.slice(1, 3) + color.slice(5, 7) + color.slice(9, 11)).toLowerCase();
}

function revisionColors(table: Element | null) {
  const byId = new Map<string, string>();
  for (const revision of children(table, 'Revision')) {
    const id = revision.getAttribute('ID'), color = cssColor(revision.getAttribute('Color') ?? '');
    if (id && id !== '0' && color) byId.set(id, color);
  }
  return byId;
}

function readRuns(p: Element, revisions?: Map<string, string>): Run[] {
  return children(p, 'Text').map(t => {
    const attributes: Attributes = {};
    const extras = Object.fromEntries(Array.from(t.attributes).map(a => [a.name, a.value]));
    const background = cssColor(extras.Background || '');
    if (background && background !== '#ffffff') {
      attributes.highlight = background;
      delete extras.Background;
    }
    const color = revisions?.get(extras.RevisionID);
    if (color) {
      attributes.revisionColor = color;
      attributes.fdxRevisionId = extras.RevisionID;
      delete extras.RevisionID;
    }
    const styles = (extras.Style ?? '').split(/[+,\s]+/).filter(Boolean);
    for (const key of styleKeys) {
      if (styles.some(style => style.toLowerCase() === key)) attributes[key] = true;
    }
    delete extras.Style;
    const otherStyles = styles.filter(s => !styleKeys.some(key => key === s.toLowerCase()));
    if (otherStyles.length) extras.Style = otherStyles.join('+');
    if (Object.keys(extras).length) attributes.fdxAttributes = JSON.stringify(extras);
    return { insert: t.textContent ?? '', attributes };
  });
}

function collectParagraphs(content: Element): Paragraph[] {
  const result: Paragraph[] = [];
  for (const [index, top] of Array.from(content.children).entries()) {
    const dual = top.localName === 'DualDialogue' ? top : first(top, 'DualDialogue');
    if (dual && children(dual, 'Paragraph').length) {
      let side = 0, foundCharacter = false;
      for (const element of children(dual, 'Paragraph')) {
        if (element.getAttribute('Type') === 'Character') {
          if (foundCharacter) side++;
          foundCharacter = true;
        }
        result.push({ element, top, group: 'fdx-' + index, side });
      }
    } else if (top.localName === 'Paragraph') result.push({ element: top, top });
  }
  return result;
}

function noteBody(note: Element) {
  const lines = children(note, 'Paragraph');
  return lines.length ? lines.map(ownText).join('\n') : ownText(note);
}

function readNote(doc: Y.Doc, blockId: string, el: Element, index: number) {
  const stamp = (el.getAttribute('DateTime') ?? '').replace(
    /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/, '$1-$2-$3T$4:$5:$6Z'
  );
  const date = new Date(stamp);
  addNote(doc, blockId, noteBody(el), el.getAttribute('Author') ?? '', {
    fdxNoteIndex: index, fdxNoteXml: xml(el),
    resolved: /^(yes|true|1)$/i.test(el.getAttribute('Resolved') ?? ''),
    ...(Number.isFinite(date.getTime()) ? { createdAt: date.toISOString() } : {})
  });
}

function titleElements(root: Element) {
  const list = children(first(first(root, 'TitlePage'), 'Content'), 'Paragraph');
  const filled = list.filter(p => ownText(p).trim());
  const title = filled.find(p => /^(title|script title)$/i.test(p.getAttribute('Type') ?? '')) ?? filled[0];
  const credit = filled.findIndex(p => /^(?:written |screenplay |story )?by[:.]?$/i.test(ownText(p).trim()));
  const author = filled.find(p => /^authors?$/i.test(p.getAttribute('Type') ?? ''))
    ?? (credit >= 0 ? filled[credit + 1] : undefined);
  const extras = new Map<string, Element>();
  for (const [key, label] of coverFields) {
    const explicit = filled.find(p => (p.getAttribute('Type') || '').replace(/\s/g, '').toLowerCase() === label.replace(/\s/g, '').toLowerCase());
    if (explicit) extras.set(key, explicit);
  }
  if (!extras.has('credit') && credit >= 0) extras.set('credit', filled[credit]);
  return { title, author, extras };
}

const fontMarks = { bold: 'Bold', italic: 'Italic', underline: 'Underline', caps: 'AllCaps' } as const;
function readElementStyle(type: string, font: Element): ElementStyle {
  const marks = (font.getAttribute('Style') || '').toLowerCase().split(/[+,\s]+/);
  const size = Number(font.getAttribute('Size'));
  return { ...defaultStyle(type), font: font.getAttribute('Font') || 'Courier New', size: size > 0 && size <= 144 ? size : 12,
    bold: marks.includes('bold'), italic: marks.includes('italic'), underline: marks.includes('underline'), caps: marks.includes('allcaps') };
}
function writeElementStyles(root: Element, doc: Y.Doc) {
  const out = root.ownerDocument;
  const layout: Record<string, [number, number, number, string, number]> = {
    'Scene Heading': [1.5, 7.5, 24, 'Action', 1], Action: [1.5, 7.5, 12, 'Action', 2],
    Character: [3.5, 7.25, 12, 'Dialogue', 3], Parenthetical: [3, 5.5, 0, 'Dialogue', 4],
    Dialogue: [2.5, 6, 0, 'Character', 5], Transition: [5.25, 7.5, 12, 'Scene Heading', 6], Shot: [1.5, 7.5, 12, 'Action', 7]
  };
  const types = new Set([...stylesOf(doc).keys(), ...returnsOf(doc).keys()]);
  if (!doc.getMap('meta').has('fdxTemplate')) types.add('Dialogue');
  for (const type of types) {
    const style = stylesOf(doc).get(type) || defaultStyle(type);
    let element = children(root, 'ElementSettings').find(e => e.getAttribute('Type') === type);
    if (!element) {
      element = out.createElement('ElementSettings'); element.setAttribute('Type', type); root.appendChild(element);
      const [left, right, before, next, shortcut] = layout[type] || [1.5, 7.5, 12, 'Action', 0];
      const paragraph = out.createElement('ParagraphSpec');
      for (const [key, value] of Object.entries({ Alignment: type === 'Transition' ? 'Right' : 'Left',
        FirstIndent: type === 'Parenthetical' ? '-0.10' : '0.00', Leading: 'Regular', LeftIndent: left.toFixed(2),
        RightIndent: right.toFixed(2), SpaceBefore: String(before), Spacing: '1', StartsNewPage: 'No' })) paragraph.setAttribute(key, value);
      element.appendChild(paragraph);
      const behavior = out.createElement('Behavior'); behavior.setAttribute('PaginateAs', type); behavior.setAttribute('ReturnKey', next);
      behavior.setAttribute('Shortcut', String(shortcut)); element.appendChild(behavior);
    }
    if (returnsOf(doc).has(type) || !doc.getMap('meta').has('fdxTemplate')) {
      let behavior = first(element, 'Behavior');
      if (!behavior) { behavior = out.createElement('Behavior'); element.appendChild(behavior); }
      behavior.setAttribute('ReturnKey', returnElement(doc, type));
    }
    let font = first(element, 'FontSpec');
    if (font && JSON.stringify(readElementStyle(type, font)) === JSON.stringify(style)) continue;
    if (!font) { font = out.createElement('FontSpec'); element.insertBefore(font, element.firstChild); }
    font.setAttribute('Font', style.font); font.setAttribute('Size', String(style.size));
    const known = Object.values(fontMarks).map(m => m.toLowerCase());
    const marks = (font.getAttribute('Style') || '').split(/[+,\s]+/).filter(m => m && !known.includes(m.toLowerCase()));
    for (const key of Object.keys(fontMarks) as (keyof typeof fontMarks)[]) if (style[key]) marks.push(fontMarks[key]);
    font.setAttribute('Style', marks.join('+'));
  }
}
export function importFDX(source: string): Y.Doc {
  const root = parseXml(source).documentElement;
  const content = first(root, 'Content');
  if (root.localName !== 'FinalDraft' || !content) throw new Error('This file is missing Final Draft screenplay content.');
  const doc = new Y.Doc();
  const meta = doc.getMap('meta');
  const title = titleElements(root);
  const revisionTable = first(root, 'Revisions'), revisions = revisionColors(revisionTable);
  const activeColor = revisions.get(revisionTable?.getAttribute('ActiveSet') ?? '');
  let noteIndex = 0;
  doc.transact(() => {
    meta.set('fdxTemplate', xml(root));
    for (const setting of children(root, 'ElementSettings')) {
      const type = setting.getAttribute('Type'), font = first(setting, 'FontSpec');
      if (type && font) stylesOf(doc).set(type, readElementStyle(type, font));
      const next = first(setting, 'Behavior')?.getAttribute('ReturnKey');
      if (type && next) returnsOf(doc).set(type, next);
    }
    const smart = first(root, 'SmartType');
    for (const kind of ['Character','Location'] as const) {
      const entries = children(first(smart, kind+'s'),kind).map(e=>(e.textContent || '').trim()).filter(Boolean);
      if (entries.length) meta.set('fdxList.'+kind,entries);
    }

    const extensions = ['Extensions', 'CharacterExtensions'].flatMap(group =>
      Array.from(first(smart, group)?.children || []).map(entry => (entry.textContent || '').trim()).filter(Boolean));
    if (extensions.length) meta.set('fdxList.Extension', extensions);
    const times = children(first(smart, 'TimesOfDay'), 'TimeOfDay').map(e => (e.textContent || '').trim().toUpperCase()).filter(Boolean);
    if (times.length) meta.set('fdxList.TimeOfDay', times);
    if (activeColor) {
      meta.set('lastRevisionColor', activeColor);
      if (revisionTable?.getAttribute('RevisionMode') === 'Yes') meta.set('revisionColor', activeColor);
    }
    meta.set('title', title.title ? ownText(title.title) : '');
    meta.set('author', title.author ? ownText(title.author) : '');
    for (const [key, el] of title.extras) meta.set(key, ownText(el));
    const imported = collectParagraphs(content);
    meta.set('autoSceneNumbers', imported.some(({ element }) => element.getAttribute('Type') === 'Scene Heading' && !!element.getAttribute('Number')?.trim()));
    for (const [index, { element, group, side }] of imported.entries()) {
      const fields: Record<string, unknown> = { fdxIndex: index };
      if (element.getAttribute('StartsNewPage') === 'Yes') fields.pageBreak = true;
      if (element.getAttribute('Number')?.trim()) fields.sceneNumber = element.getAttribute('Number');
      else if (element.getAttribute('Type') === 'Scene Heading') fields.sceneNumberRemoved = true;
      if (element.hasAttribute('Alignment')) fields.alignment = element.getAttribute('Alignment');
      if (group) Object.assign(fields, { dualGroup: group, dualSide: side });
      const block = addBlock(doc, element.getAttribute('Type') || 'General', readRuns(element, revisions), fields);
      const color = cssColor(first(element, 'SceneProperties')?.getAttribute('Color') || '');
      if (color) doc.getMap('sceneColors').set(value(block, 'id'), color);
      for (const note of children(element, 'ScriptNote')) readNote(doc, value(block, 'id'), note, noteIndex++);
    }
    for (const note of children(first(root, 'UnanchoredScriptNotes'), 'ScriptNote')) readNote(doc, '', note, noteIndex++);
    if (!paragraphs(doc).length) addBlock(doc, 'Action', []);
  });
  return doc;
}

function textElement(doc: XMLDocument, run: Run) {
  const element = doc.createElement('Text');
  const extra = run.attributes?.fdxAttributes;
  const attributes: Record<string, string> = extra ? JSON.parse(extra) : {};
  const styles = [attributes.Style, ...styleKeys.filter(k => run.attributes?.[k]).map(k => k[0].toUpperCase() + k.slice(1))].filter(Boolean);
  delete attributes.Style;
  const highlight = cssColor(run.attributes?.highlight || '');
  if (highlight) attributes.Background = '#' + highlight.slice(1).match(/../g)!.map(pair => pair + pair).join('').toUpperCase();
  for (const [key, attr] of Object.entries(attributes)) element.setAttribute(key, attr);
  if (styles.length) element.setAttribute('Style', styles.join('+'));
  element.textContent = run.insert;
  return element;
}

function normalized(runs: Run[]) {
  const normalizedRuns: [string, string][] = [];
  for (const run of runs) {
    if (!run.insert) continue;
    const extra = Object.entries(JSON.parse(run.attributes?.fdxAttributes || '{}')).sort(([a], [b]) => a.localeCompare(b));
    const attrs = JSON.stringify([...(styleKeys.map(key => !!run.attributes?.[key])), run.attributes?.highlight || '', extra]);
    const previous = normalizedRuns[normalizedRuns.length - 1];
    if (previous?.[1] === attrs) previous[0] += run.insert;
    else normalizedRuns.push([run.insert, attrs]);
  }
  return JSON.stringify(normalizedRuns);
}

// Keep inline markers on their original side of any untouched prefix or suffix.
function mappedOffset(oldText: string, newText: string) {
  let start = 0, end = 0;
  const limit = Math.min(oldText.length, newText.length);
  while (start < limit && oldText[start] === newText[start]) start++;
  while (end < limit - start && oldText[oldText.length - 1 - end] === newText[newText.length - 1 - end]) end++;
  return (offset: number) => {
    if (offset <= start) return offset;
    if (offset >= oldText.length - end) return newText.length - (oldText.length - offset);
    const fraction = (offset - start) / (oldText.length - start - end);
    return start + Math.round(fraction * (newText.length - start - end));
  };
}

function replaceRuns(p: Element, runs: Run[]) {
  const original = readRuns(p);
  if (normalized(original) === normalized(runs) && children(p, 'Text').length) return;
  const doc = p.ownerDocument;
  const newText = words(runs);
  const offset = mappedOffset(words(original), newText);
  let seen = 0, index = 0, used = 0, written = 0;
  const content = doc.createDocumentFragment();
  function emitUntil(stop: number) {
    while (index < runs.length && written < stop) {
      const run = runs[index];
      const part = run.insert.slice(used, used + stop - written);
      if (part) content.append(textElement(doc, { ...run, insert: part }));
      used += part.length;
      written += part.length;
      if (used === run.insert.length) { index++; used = 0; }
    }
  }
  for (const child of Array.from(p.children)) {
    if (child.localName === 'Text') seen += (child.textContent ?? '').length;
    else { emitUntil(offset(seen)); content.append(child); }
  }
  emitUntil(newText.length);
  if (!newText) content.append(textElement(doc, { insert: '' }));
  p.replaceChildren(content);
}

function timestamp(iso: string) {
  const date = new Date(iso);
  return (Number.isFinite(date.getTime()) ? date : new Date()).toISOString().slice(0, 19).replace(/[-:]/g, '');
}

function writeNote(doc: XMLDocument, note: Entry, parse = parseXml) {
  const original = value(note, 'fdxNoteXml');
  const el = original ? doc.importNode(parse(original).documentElement, true) : doc.createElement('ScriptNote');
  const author = value(note, 'author'), body = value(note, 'body');
  if (!original) {
    el.setAttribute('Name', body.split('\n')[0].slice(0, 72));
    el.setAttribute('Color', '#FFFFCCCC6666');
    el.setAttribute('Type', '');
    el.setAttribute('DateTime', timestamp(value(note, 'createdAt')));
    el.setAttribute('DateModified', el.getAttribute('DateTime')!);
  }
  if ((el.getAttribute('Author') ?? '') !== author || !original) el.setAttribute('Author', author);
  if (note.get('resolved')) el.setAttribute('Resolved', 'Yes');
  else if (el.hasAttribute('Resolved') && /^(yes|true|1)$/i.test(el.getAttribute('Resolved')!)) el.setAttribute('Resolved', 'No');
  if (original && noteBody(el) === body) return el;
  const lines = body.split('\n'), old = children(el, 'Paragraph');
  for (const direct of children(el, 'Text')) direct.remove();
  lines.forEach((line, i) => {
    const p = old[i] ?? doc.createElement('Paragraph');
    if (!old[i]) el.appendChild(p);
    if (!old[i] || ownText(p) !== line) replaceRuns(p, [{ insert: line, attributes: readRuns(p)[0]?.attributes }]);
  });
  old.slice(lines.length).forEach(p => p.remove());
  return el;
}

function writeTitle(root: Element, title: string, author: string, meta: Y.Map<unknown>) {
  const fields = titleElements(root);
  const doc = root.ownerDocument;
  let page = first(root, 'TitlePage');
  if (!page && !title && !author) return;
  if (!page) { page = doc.createElement('TitlePage'); root.appendChild(page); }
  let content = first(page, 'Content');
  if (!content && !title && !author) return;
  if (!content) { content = doc.createElement('Content'); page.insertBefore(content, page.firstChild); }
  const line = (text: string, spaceBefore: number) => {
    const p = doc.createElement('Paragraph');
    p.setAttribute('Alignment', 'Center');
    p.setAttribute('SpaceBefore', String(spaceBefore));
    p.appendChild(textElement(doc, { insert: text }));
    content.appendChild(p);
    return p;
  };
  if (fields.title) {
    if (ownText(fields.title) !== title) replaceRuns(fields.title, [{ insert: title, attributes: readRuns(fields.title)[0]?.attributes }]);
  } else if (title) line(title, 180).setAttribute('Type', 'Title');
  const credit = String(meta.get('credit') ?? 'Written by');
  if (fields.extras.has('credit')) {
    const field = fields.extras.get('credit')!;
    if (ownText(field) !== credit) replaceRuns(field, [{ insert: credit }]);
  } else if (author && credit && !fields.author) line(credit, 24).setAttribute('Type', 'Credit');
  if (fields.author) {
    if (ownText(fields.author) !== author) replaceRuns(fields.author, [{ insert: author, attributes: readRuns(fields.author)[0]?.attributes }]);
  } else if (author) line(author, 12).setAttribute('Type', 'Author');
  for (const [key, label] of coverFields) {
    if (key === 'credit' || !meta.has(key)) continue;
    const text = String(meta.get(key) || '');
    const old = fields.extras.get(key);
    if (old) {
      if (ownText(old) !== text) replaceRuns(old, [{ insert: text }]);
    } else if (text) {
      const para = line(text, key === 'contact' ? 48 : 18);
      para.setAttribute('Type', label);
      if (key === 'contact' || key === 'copyright') para.setAttribute('Alignment', 'Left');
    }
  }
}

function groupNotes(doc: Y.Doc) {
  const grouped = new Map<string, Entry[]>();
  for (const note of comments(doc).toArray()) {
    const id = value(note, 'blockId');
    if (!grouped.has(id)) grouped.set(id, []);
    grouped.get(id)!.push(note);
  }
  return grouped;
}

function prepareRevisionExport(root: Element, meta: Y.Map<unknown>) {
  let table = first(root, 'Revisions');
  const byId = revisionColors(table);
  const byColor = new Map(Array.from(byId, ([id, color]) => [color, id]));
  // Some files refer to a set without including its definition. Leave its ID available for that reference.
  let maxId = 0;
  for (const element of root.querySelectorAll('Revision[ID], Text[RevisionID]')) {
    const id = Number(element.getAttribute('ID') ?? element.getAttribute('RevisionID'));
    if (Number.isSafeInteger(id)) maxId = Math.max(maxId, id);
  }
  const idFor = (color: string, preferred?: string) => {
    if (preferred && byId.get(preferred) === color) return preferred;
    const known = byColor.get(color);
    if (known) return known;
    const doc = root.ownerDocument;
    if (!table) {
      table = doc.createElement('Revisions');
      root.appendChild(table);
      for (const [attr, value] of Object.entries({
        Location: '7.75', RevisionMode: 'No', RevisionsShown: 'All', ShowAllMarks: 'No', ShowAllSets: 'No', ShowPageColor: 'No'
      })) table.setAttribute(attr, value);
    }
    const id = String(++maxId), set = doc.createElement('Revision');
    const nativeColor = '#' + color.slice(1).toUpperCase().replace(/../g, pair => pair + pair);
    for (const [attr, value] of Object.entries({
      ID: id, Name: 'Revision ' + id, Mark: '*', Color: nativeColor, PageColor: nativeColor, FullRevision: 'No', Style: ''
    })) set.setAttribute(attr, value);
    table.appendChild(set);
    if (!table.hasAttribute('ActiveSet')) table.setAttribute('ActiveSet', id);
    byColor.set(color, id); byId.set(id, color);
    return id;
  };
  const active = cssColor(String(meta.get('revisionColor') ?? ''));
  if (active) {
    const id = idFor(active, table?.getAttribute('ActiveSet') ?? undefined);
    table!.setAttribute('ActiveSet', id);
    table!.setAttribute('RevisionMode', 'Yes');
  } else if (meta.has('revisionColor') && table) table.setAttribute('RevisionMode', 'No');
  return (run: Run): Run => {
    const attrs = run.attributes, color = cssColor(attrs?.revisionColor ?? '');
    if (!color) return run;
    const extras = JSON.parse(attrs?.fdxAttributes || '{}') as Record<string, string>;
    extras.RevisionID = idFor(color, attrs?.fdxRevisionId || extras.RevisionID);
    return { ...run, attributes: { ...attrs, fdxAttributes: JSON.stringify(extras) } };
  };
}

export function exportFDX(doc: Y.Doc, title: string, codec = { parse: parseXml, serialize: xml }): string {
  const meta = doc.getMap('meta');
  const source = String(meta.get('fdxTemplate') || '<FinalDraft DocumentType="Script" Template="No" Version="3"><Content/></FinalDraft>');
  const out = codec.parse(source), root = out.documentElement, content = first(root, 'Content')!;
  const originals = collectParagraphs(content), owned = new Set(originals.map(p => p.top));
  const oldNoteIds = new Map<Element, number>();
  for (const { element } of originals) {
    for (const note of children(element, 'ScriptNote')) oldNoteIds.set(note, oldNoteIds.size);
  }
  const byBlock = groupNotes(doc), withRevision = prepareRevisionExport(root, meta);
  const numbers = sceneNumbers(doc);
  const makeParagraph = (block: Entry) => {
    const index = block.get('fdxIndex');
    const orig = typeof index === 'number' ? originals[index]?.element : undefined;
    const p = orig?.cloneNode(true) as Element | undefined ?? out.createElement('Paragraph');
    const type = value(block, 'type') || 'Action';
    if (!orig || orig.getAttribute('Type') || type !== 'General') p.setAttribute('Type', type);
    for (const [key, attribute] of [['sceneNumber', 'Number'], ['alignment', 'Alignment']]) {
      const attr = key === 'sceneNumber' && type === 'Scene Heading' ? numbers.get(value(block, 'id')) : value(block, key);
      if (attr) p.setAttribute(attribute, attr);
      else if (orig?.hasAttribute(attribute)) p.removeAttribute(attribute);
    }
    const id = value(block, 'id');
    if (type === 'Scene Heading') {
      const color = sceneColor(doc, id);
      let props = first(p, 'SceneProperties');
      if (color && !props) { props = out.createElement('SceneProperties'); p.appendChild(props); }
      if (color && props && cssColor(props.getAttribute('Color') || '') !== color)
        props.setAttribute('Color', '#' + (color.slice(1).match(/../g) || []).map(pair => pair + pair).join(''));
      else if (!color && doc.getMap('sceneColors').has(id)) props?.removeAttribute('Color');
    }
    if (block.get('pageBreak') || block.get('fountainKind') === 'page') p.setAttribute('StartsNewPage', 'Yes');
    else if (block.has('pageBreak')) p.removeAttribute('StartsNewPage');
    const current = byBlock.get(value(block, 'id')) ?? [];
    const existing = new Map(current.map(n => [n.get('fdxNoteIndex'), n]));
    const written = new Set<Entry>();
    const originalNotes = children(orig ?? null, 'ScriptNote');
    for (const [i, slot] of children(p, 'ScriptNote').entries()) {
      const note = existing.get(oldNoteIds.get(originalNotes[i]));
      if (note) { slot.replaceWith(writeNote(out, note, codec.parse)); written.add(note); }
      else slot.remove();
    }
    replaceRuns(p, bodyRuns(block).map(withRevision));
    for (const note of current) if (!written.has(note)) p.appendChild(writeNote(out, note, codec.parse));
    return p;
  };

  // Anchor unfamiliar top-level elements to the following known paragraph, even after reordering.
  const before = new Map<Element, Element[]>(), remainder: Element[] = [];
  for (const child of Array.from(content.children)) {
    if (owned.has(child)) before.set(child, remainder.splice(0));
    else remainder.push(child);
  }
  const output = out.createDocumentFragment(), list = orderedBlocks(doc);
  for (let i = 0; i < list.length;) {
    const block = list[i], original = originals[Number(block.get('fdxIndex'))];
    if (original) { output.append(...(before.get(original.top) ?? [])); before.delete(original.top); }
    const group = value(block, 'dualGroup');
    if (!group) { output.append(makeParagraph(block)); i++; continue; }
    const members: Entry[] = [];
    while (i < list.length && value(list[i], 'dualGroup') === group) members.push(list[i++]);
    const wrap = original?.group === group ? original.top.cloneNode(true) as Element : out.createElement('Paragraph');
    let dual = wrap.localName === 'DualDialogue' ? wrap : first(wrap, 'DualDialogue');
    if (!dual) { dual = out.createElement('DualDialogue'); wrap.appendChild(dual); }
    const old = children(dual, 'Paragraph');
    members.forEach((m, j) => {
      const p = makeParagraph(m);
      if (old[j]) old[j].replaceWith(p);
      else dual.appendChild(p);
    });
    old.slice(members.length).forEach(p => p.remove());
    output.append(wrap);
  }
  for (const group of before.values()) output.append(...group);
  output.append(...remainder);
  content.replaceChildren(output);
  // Preserve notes whose paragraph has been deleted as unanchored script notes.
  const ids = new Set(list.map(block => value(block, 'id')));
  const unattached = comments(doc).toArray().filter(note => !ids.has(value(note, 'blockId')));
  let unanchored = first(root, 'UnanchoredScriptNotes');
  if (unattached.length && !unanchored) { unanchored = out.createElement('UnanchoredScriptNotes'); root.appendChild(unanchored); }
  if (unanchored) {
    children(unanchored, 'ScriptNote').forEach(n => n.remove());
    for (const note of unattached) unanchored.appendChild(writeNote(out, note, codec.parse));
  }
  let smart = first(root,'SmartType');
  for (const kind of ['Character','Location'] as const) {
    const hidden = removedEntries(doc,kind), manual = listEntries(doc,kind);
    if (!hidden.size && !manual.size) continue;
    if (!smart) { smart = out.createElement('SmartType'); root.appendChild(smart); }
    let group = first(smart,kind+'s');
    if (!group) { group = out.createElement(kind+'s'); smart.appendChild(group); }
    const wanted = new Map(catalog(doc,kind).filter(entry=>!hidden.has(entry.key)).map(entry=>[entry.key,entry.name]));
    for (const existing of children(group,kind)) {
      const key = normalizedName(existing.textContent || '');
      if (!wanted.has(key)) existing.remove();
      else { existing.textContent = wanted.get(key)!; wanted.delete(key); }
    }
    for (const name of wanted.values()) {
      const entry = out.createElement(kind); entry.textContent = name; group.appendChild(entry);
    }
  }
  writeElementStyles(root, doc);
  writeTitle(root, String(meta.get('title') || title || ''), String(meta.get('author') ?? ''), meta);
  return '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n' + codec.serialize(root);
}

const scenePattern = /^(?:INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|INT|EXT|EST|I\s*\/\s*E)(?:\.|\s)\s*\S/i;
const cuePattern = (text: string) => {
  const name = text.replace(/\s*\([^()]*\)\s*$/, '').trim();
  return /\p{Lu}/u.test(name) && name === name.toUpperCase();
};

function fountainRuns(text: string): Run[] {
  type Mark = { pos: number; end: number; tag: string; paired?: boolean };
  const marks: Mark[] = [], pending: Mark[] = [];
  for (let i = 0; i < text.length;) {
    if (text[i] === '\\') { i += 2; continue; }
    const c = text[i];
    if (c !== '*' && c !== '_') { i++; continue; }
    let end = i + 1;
    if (c === '*') while (text[end] === '*') end++;
    const before = text[i - 1] ?? '', after = text[end] ?? '';
    const canOpen = !!after && !/\s/.test(after), canClose = !!before && !/\s/.test(before);
    if (c === '_' && /[\p{L}\p{N}]/u.test(before) && /[\p{L}\p{N}]/u.test(after)) { i = end; continue; }
    let pos = i;
    if (canClose) {
      while (pending.length && pos < end) {
        const open = pending[pending.length - 1];
        if (open.tag[0] !== c || open.tag.length > end - pos) break;
        pending.pop(); open.paired = true;
        marks.push({ pos, end: pos + open.tag.length, tag: open.tag, paired: true });
        pos += open.tag.length;
      }
    }
    if (canOpen) while (pos < end) {
      const tag = c === '*' && end - pos >= 2 ? '**' : c;
      const open = { pos, end: pos + tag.length, tag };
      marks.push(open); pending.push(open); pos = open.end;
    }
    i = end;
  }
  const byPosition = new Map(marks.filter(m => m.paired).map(m => [m.pos, m]));
  const active = new Set<string>(), result: Run[] = [];
  let chunk = '';
  const flush = () => {
    if (!chunk) return;
    const attributes: Attributes = {};
    if (active.has('**')) attributes.bold = true;
    if (active.has('*')) attributes.italic = true;
    if (active.has('_')) attributes.underline = true;
    result.push({ insert: chunk, attributes });
    chunk = '';
  };
  for (let i = 0; i < text.length;) {
    const m = byPosition.get(i);
    if (m) { flush(); if (active.has(m.tag)) active.delete(m.tag); else active.add(m.tag); i = m.end; }
    else if (text[i] === '\\' && /[\\*_\[\]#@!<>~.=^/]/.test(text[i + 1] ?? '')) { chunk += text[i + 1]; i += 2; }
    else chunk += text[i++];
  }
  flush(); return result;
}

function fountainText(runs: Run[]) {
  let output = '', opened: string[] = [];
  const switchTo = (next: string[]) => {
    let keep = 0;
    while (keep < Math.min(opened.length, next.length) && opened[keep] === next[keep]) keep++;
    output += opened.slice(keep).reverse().join('') + next.slice(keep).join('');
    opened = next;
  };
  for (const run of runs) {
    const attr = run.attributes ?? {};
    const styles = [attr.underline && '_', attr.bold && '**', attr.italic && '*'].filter(Boolean) as string[];
    // Fountain delimiters must hug non-whitespace. Whitespace itself has no visible emphasis.
    const [, leading, inner, trailing] = /^(\s*)([\s\S]*?)(\s*)$/.exec(run.insert)!;
    if (leading && opened.join('') !== styles.join('')) { switchTo([]); output += leading; }
    else output += leading;
    if (inner) {
      switchTo(styles);
      output += inner.replace(/([\\*_])/g, '\\$1').replace(/\[\[|\]\]|\/\*|\*\//g, match => '\\' + match);
    }
    if (trailing) { switchTo([]); output += trailing; }
  }
  switchTo([]);
  return output;
}

type TitleField = [string, string];
function fountainTitle(lines: string[]): { fields: TitleField[]; start: number } {
  const fields: TitleField[] = [];
  // A bare transition or a word followed by a colon can also open the screenplay.
  if (!/^(Title|Credit|Authors?|Source|Draft date|Contact|Copyright|Notes|Date|Revision)\s*:/i.test(lines[0] ?? '')) return { fields, start: 0 };
  let i = 0;
  while (i < lines.length) {
    const match = /^([A-Za-z][\w -]*):[ \t]*(.*)$/.exec(lines[i]);
    if (match) { fields.push([match[1], match[2]]); i++; }
    else if (/^(?: {3,}|\t)/.test(lines[i]) && fields.length) {
      const field = fields[fields.length - 1];
      field[1] = [field[1], lines[i++].trim()].filter(Boolean).join('\n');
    } else break;
  }
  return { fields, start: i };
}

function splitNotes(source: string) {
  const notes: string[] = [];
  const text = source.replace(/(?<!\\)\[\[([\s\S]*?)(?<!\\)\]\]/g, (_m, note: string) => {
    notes.push(note.replace(/\\([\]\\])/g, '$1').trim()); return '';
  });
  return { text, notes };
}

export function importFountain(input: string): Y.Doc {
  const doc = new Y.Doc(), meta = doc.getMap('meta');
  // Private-use placeholders keep multi-line notes intact during line classification.
  let token = '\uE000';
  while (input.includes(token)) token += '\uE000';
  const notePool: string[] = [];
  const omissionPool: string[] = [];
  const source = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    .replace(/(?<!\\)\[\[([\s\S]*?)(?<!\\)\]\]/g, (_m, note: string) => {
      const id = notePool.push(note) - 1;
      return token + id + token;
    })
    .replace(/(?<!\\)\/\*([\s\S]*?)\*\//g, section => {
      const id = omissionPool.push(section) - 1;
      return token + 'o' + id + token;
    });
  const lines = source.split('\n'), title = fountainTitle(lines);
  const restore = (s: string) => s.replace(new RegExp(token + '(\\d+)' + token, 'g'), (_m, id: string) => '[[' + notePool[Number(id)] + ']]');
  const omissionPattern = new RegExp(token + 'o(\\d+)' + token, 'g');
  const plain = (line: string) => splitNotes(restore(line.replace(omissionPattern, ''))).text;
  const storeNotes = (block: Entry, texts: string[]) => {
    for (const body of texts) {
      const labeled = /^([^:\n]{1,64}): ([\s\S]+)$/.exec(body);
      addNote(doc, value(block, 'id'), labeled ? labeled[2] : body, labeled ? labeled[1] : '');
    }
  };
  doc.transact(() => {
    const fields = title.fields.map(([key, content]) => [key, restore(content)] as TitleField);
    meta.set('fountainTitleFields', fields);
    meta.set('title', fields.find(([key]) => /^title$/i.test(key))?.[1] ?? '');
    meta.set('author', fields.find(([key]) => /^authors?$/i.test(key))?.[1] ?? '');
    for (const [key, label] of coverFields) {
      const field = fields.find(([k]) => k.toLowerCase() === label.toLowerCase());
      if (field) meta.set(key, field[1]);
    }
    let last: Entry | undefined, dialogue = false, firstInGroup = true, actionLast = false;
    let priorDialogue: Entry[] = [], activeGroup = '', activeSide = 0;
    const waitingNotes: string[] = [];
    const omissions: { id: string; text: string; offset: number; body: string; before: boolean }[] = [];
    const pendingOmissions: string[] = [];
    for (let i = title.start; i < lines.length; i++) {
      const lineOmissions: { body: string; offset: number }[] = [];
      const anchored = lines[i].replace(omissionPattern, (_m, id: string, offset: number) => {
        const preceding = plain(lines[i].slice(0, offset));
        lineOmissions.push({ body: restore(omissionPool[Number(id)]), offset: words(fountainRuns(preceding)).length });
        return '';
      });
      const { text: raw, notes } = splitNotes(restore(anchored));
      const trimmed = raw.trim(), fields: Record<string, unknown> = {};
      if (!trimmed) {
        pendingOmissions.push(...lineOmissions.map(omit => omit.body));
        if (notes.length) { if (last) storeNotes(last, notes); else waitingNotes.push(...notes); }
        if (!notes.length) {
          if (dialogue && raw === '  ' && last?.get('type') === 'Dialogue') {
            const txt = last.get('text') as Y.Text;
            txt.insert(txt.length, '\n'); continue;
          }
          dialogue = false; firstInGroup = true; actionLast = false;
        }
        continue;
      }
      let type = 'Action', text = raw, join = false;
      const explicit = trimmed[0];
      const cue = firstInGroup && cuePattern(words(fountainRuns(trimmed.replace(/\s*\^$/, ''))))
        && i + 1 < lines.length && !!plain(lines[i + 1]).trim();
      if (dialogue && !firstInGroup) {
        type = /^\([\s\S]*\)$/.test(trimmed) ? 'Parenthetical' : 'Dialogue';
        text = trimmed;
        join = type === 'Dialogue' && last?.get('type') === 'Dialogue';
      } else if (explicit === '.' && !trimmed.startsWith('..') || scenePattern.test(trimmed) || !!headingPrefix(trimmed)) {
        type = 'Scene Heading'; text = explicit === '.' ? trimmed.slice(1) : trimmed;
        const number = /\s+#([^#\n]+)#\s*$/.exec(text);
        if (number) { fields.sceneNumber = number[1]; text = text.slice(0, number.index); }
        else fields.sceneNumberRemoved = true;
      } else if (explicit === '!') { text = raw.replace(/^(\s*)!/, '$1'); }
      else if (explicit === '>' && trimmed.endsWith('<')) {
        fields.alignment = 'Center'; text = trimmed.slice(1, -1).trim();
      } else if (explicit === '>' || (trimmed === trimmed.toUpperCase() && / TO:$/.test(trimmed))) {
        type = 'Transition'; text = explicit === '>' ? trimmed.slice(1).trimStart() : trimmed;
      } else if (explicit === '~') { type = 'Lyrics'; text = trimmed.slice(1).trimStart(); }
      else if (/^={3,}$/.test(trimmed)) { type = 'General'; fields.fountainKind = 'page'; text = ''; }
      else if (/^#+\s/.test(trimmed)) { type = 'General'; fields.fountainKind = 'section'; fields.sectionDepth = trimmed.match(/^#+/)![0].length; text = trimmed.replace(/^#+\s+/, ''); }
      else if (explicit === '=') { type = 'General'; fields.fountainKind = 'synopsis'; text = trimmed.slice(1).trimStart(); }
      else if (explicit === '@' || cue) {
        type = 'Character'; dialogue = true; text = (explicit === '@' ? trimmed.slice(1) : trimmed);
        const dual = /(?<!\\)\s*\^$/.test(text);
        if (dual) text = text.replace(/\s*\^$/, '').trimEnd();
        if (dual && priorDialogue.length) {
          activeGroup = uid(); activeSide = 1;
          priorDialogue.forEach(p => { p.set('dualGroup', activeGroup); p.set('dualSide', 0); });
        } else { activeGroup = ''; activeSide = 0; }
        priorDialogue = [];
      } else join = actionLast;
      if (dialogue && activeGroup) Object.assign(fields, { dualGroup: activeGroup, dualSide: activeSide });
      const runs = fountainRuns(text);
      const previousLength = join && last ? (last.get('text') as Y.Text).length + 1 : 0;
      if (join && last) {
        const txt = last.get('text') as Y.Text;
        txt.applyDelta([{ retain: txt.length }, { insert: '\n' }, ...runs]);
      } else {
        last = addBlock(doc, type, runs, fields);
        if (dialogue) priorDialogue.push(last);
        else { priorDialogue = []; activeGroup = ''; }
      }
      const id = value(last!, 'id'), visible = (last!.get('text') as Y.Text).toString();
      for (const body of pendingOmissions.splice(0)) omissions.push({ id, text: visible, offset: 0, body, before: true });
      for (const omit of lineOmissions) omissions.push({ ...omit, id, text: visible, offset: previousLength + Math.max(0, omit.offset - raw.indexOf(text)), before: false });
      storeNotes(last!, waitingNotes.splice(0).concat(notes));
      firstInGroup = false;
      actionLast = type === 'Action' && !fields.alignment;
    }
    for (const body of pendingOmissions) omissions.push({ id: '', text: '', offset: 0, body, before: true });
    if (omissions.length) meta.set('fountainOmissions', omissions);
    meta.set('autoSceneNumbers', paragraphs(doc).toArray().some(b => b.get('type') === 'Scene Heading' && !!b.get('sceneNumber')));
    if (!last) last = addBlock(doc, 'Action', []);
    storeNotes(last, waitingNotes);
  });
  return doc;
}

export function exportFountain(doc: Y.Doc, title: string): string {
  const meta = doc.getMap('meta'), byBlock = groupNotes(doc);
  const fields: TitleField[] = ((meta.get('fountainTitleFields') as TitleField[] | undefined) ?? []).map(([key, text]) => [key, text]);
  const setField = (key: string, pattern: RegExp, text: string) => {
    const found = fields.findIndex(([name]) => pattern.test(name));
    if (found >= 0) fields[found][1] = text;
    else if (text) {
      if (key === 'Title') fields.unshift([key, text]);
      else fields.push([key, text]);
    }
  };
  setField('Title', /^title$/i, String(meta.get('title') || title || ''));
  setField('Author', /^authors?$/i, String(meta.get('author') ?? ''));
  for (const [key, label] of coverFields) if (meta.has(key)) setField(label, new RegExp('^' + label + '$', 'i'), String(meta.get(key) || ''));
  const header = fields.filter(([, text]) => text).map(([key, value]) => value.includes('\n')
    ? key + ':\n' + value.split('\n').map(v => '    ' + v).join('\n')
    : key + ': ' + value).join('\n');
  const noteText = (n: Entry) => {
    const author = value(n, 'author'), body = value(n, 'body');
    return '[[' + (author ? author + ': ' : '') + body.replace(/\\/g, '\\\\').replace(/\]\]/g, ']\\]') + ']]';
  };
  type Omission = { id: string; text: string; offset: number; body: string; before: boolean };
  const omissions = (meta.get('fountainOmissions') as Omission[] | undefined) ?? [];
  const insertOmissions = (block: Entry, entries: Omission[]) => {
    const runs = bodyRuns(block), flat = words(runs);
    if (!entries.length) return fountainText(runs);
    const pieces: string[] = [];
    let start = 0;
    const segment = (end: number) => {
      let taken = 0;
      const slice: Run[] = [];
      for (const run of runs) {
        const text = run.insert.slice(Math.max(0, start - taken), Math.max(0, end - taken));
        if (text) slice.push({ ...run, insert: text });
        taken += run.insert.length;
        if (taken >= end) break;
      }
      start = end;
      return fountainText(slice);
    };
    for (const entry of entries) {
      const at = Math.max(start, Math.min(flat.length, mappedOffset(entry.text, flat)(entry.offset)));
      pieces.push(segment(at), entry.body);
    }
    pieces.push(segment(flat.length));
    return pieces.join('');
  };
  const output: string[] = [], blocks = orderedBlocks(doc), numbers = sceneNumbers(doc);
  let previous = '', previousCentered = false;
  for (const block of blocks) {
    const type = value(block, 'type'), kind = value(block, 'fountainKind');
    const id = value(block, 'id');
    const attached = omissions.filter(omission => omission.id === id);
    let line = insertOmissions(block, attached.filter(omission => !omission.before));
    const number = numbers.get(id);
    const centered = value(block, 'alignment').toLowerCase() === 'center';
    if (type === 'Scene Heading') {
      if (!scenePattern.test(line)) line = '.' + line;
      if (number) line += ' #' + number + '#';
    } else if (type === 'Character') {
      if (!cuePattern(line) || /^[!~.>@#=]/.test(line)) line = '@' + line;
      if (block.get('dualSide') === 1) line += ' ^';
    } else if (type === 'Transition') { if (!/ TO:$/.test(line) || line !== line.toUpperCase()) line = '> ' + line; }
    else if (type === 'Lyrics') line = '~' + line;
    else if (kind === 'section') line = '#'.repeat(Math.min(6, Math.max(1, Number(block.get('sectionDepth')) || 1))) + ' ' + line;
    else if (kind === 'page') line = '===';
    else if (kind === 'synopsis') line = '= ' + line;
    else if (centered) line = '>' + line + '<';
    else if (type !== 'Dialogue' && type !== 'Parenthetical' && (cuePattern(line.split('\n')[0]) || scenePattern.test(line) || /^[.!@~>#=]/.test(line))) line = '!' + line;
    if (type === 'Dialogue') line = line.replace(/\n\n/g, '\n  \n');
    const notes = byBlock.get(id);
    if (notes?.length) line += notes.map(noteText).join('');
    const continued = (type === 'Dialogue' || type === 'Parenthetical') && ['Character', 'Parenthetical', 'Dialogue'].includes(previous);
    const adjacentLyrics = type === 'Lyrics' && previous === 'Lyrics';
    if (output.length && !continued && !adjacentLyrics && !(centered && previousCentered)) output.push('');
    if (block.get('pageBreak') && kind !== 'page') output.push('===', '');
    const prior = attached.filter(entry => entry.before).map(entry => entry.body);
    if (prior.length) output.push(...prior, '');
    output.push(line);
    previous = type; previousCentered = centered;
  }
  const ids = new Set(blocks.map(b => value(b, 'id')));
  for (const entry of omissions) if (!ids.has(entry.id)) output.push('', entry.body);
  for (const [id, notes] of byBlock) if (!ids.has(id)) output.push('', ...notes.map(noteText));
  return (header ? header + '\n\n' : '') + output.join('\n') + '\n';
}
