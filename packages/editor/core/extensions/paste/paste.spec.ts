import { createSetup, DEFAULT_EXTENSIONS } from '@nib0-ui/editor/core';
import { validateDocument } from '@nib0-ui/model';
import type { Node, Schema } from 'prosemirror-model';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { readFileSync } from 'node:fs';
import { cleanHtml } from './clean-html';

/** What Word 365 and Excel 365 on Windows really wrote, without the parts that say the same. */
const word = (body: string) =>
  `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head><meta name=Generator content="Microsoft Word 15"><style><!--
 p.MsoNormal {margin-bottom:8.0pt; line-height:115%; font-size:12.0pt;}
h1 {font-size:20.0pt; color:#2F5496; font-weight:normal;}
--></style></head><body lang=EN-IN><!--StartFragment--><div class=WordSection1>${body}</div><!--EndFragment--></body></html>`;

const wordItem = (text: string, marker: string, level = 1) =>
  `<p class=MsoListParagraphCxSpMiddle style='margin-left:54.0pt;mso-add-space:
auto;text-indent:-18.0pt;mso-list:l1 level${level} lfo1'><![if !supportLists]><span
style='font-family:Symbol;mso-fareast-font-family:Symbol'><span
style='mso-list:Ignore'>${marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;
</span></span></span><![endif]><span style='font-size:11.0pt;line-height:115%'>${text}<o:p></o:p></span></p>

`;

const excel = (table: string) =>
  `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><style><!--table
	{mso-displayed-decimal-separator:"\\.";}
.xl63
	{color:black;
	font-size:11.0pt;
	font-weight:700;
	text-align:general;}
.xl64
	{color:red;
	font-weight:400;
	text-align:general;}
.xl65
	{color:black;
	text-align:center;}
--></style></head><body><table border=0 cellpadding=0 width=214 style='border-collapse:collapse'>${table}</table></body></html>`;

const docs = (body: string) =>
  `<meta charset='utf-8'><b style="font-weight:normal;" id="docs-internal-guid-1">${body}</b><br class="Apple-interchange-newline">`;

const vsCode = (lines: string) =>
  `<meta charset='utf-8'><div style="color: #cccccc;background-color: #1f1f1f;font-family: Consolas, 'Courier New', monospace;font-weight: normal;font-size: 14px;line-height: 19px;white-space: pre;">${lines}</div>`;

/** One line for each block, such as `heading.2 <bold>text`. */
function outline(node: Node, depth = 0): string[] {
  const lines: string[] = [];
  node.forEach((child) => {
    const attrs = Object.entries(child.attrs)
      .filter(([name, value]) => value !== child.type.spec.attrs![name]!.default)
      .map(([name, value]) => ` ${name}=${value}`);
    let text = '';
    child.forEach((part) => {
      if (!child.isTextblock) return;
      const marks = part.marks.map(({ type, attrs }) =>
        [type.name, ...Object.values(attrs)].join(':'),
      );
      text += (marks.length ? `<${marks.join(' ')}>` : '') + (part.text ?? `(${part.type.name})`);
    });
    const line = '  '.repeat(depth) + child.type.name + attrs.join('');
    lines.push(text ? `${line} | ${text}` : line);
    if (!child.isTextblock) lines.push(...outline(child, depth + 1));
  });
  return lines;
}

describe('paste cleanup', () => {
  beforeAll(() => {
    // The simulated browser has neither.
    globalThis.ClipboardEvent ??= class extends Event {} as unknown as typeof ClipboardEvent;
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect();
  });
  const views: EditorView[] = [];
  afterEach(() => views.splice(0).forEach((view) => view.destroy()));

  function open(make?: (schema: Schema) => Node[], at = 1) {
    const { schema, plugins } = createSetup(DEFAULT_EXTENSIONS);
    const doc = make && schema.node('doc', null, make(schema));
    const selection = doc && TextSelection.create(doc, at);
    const state = EditorState.create({ schema, doc, selection, plugins: [...plugins] });
    const view = new EditorView(document.createElement('div'), { state });
    views.push(view);
    return view;
  }
  function paste(html: string, codeMode?: string, plainText = '') {
    const view = open();
    const clipboardData = {
      getData: (type: string) =>
        type === 'text/plain'
          ? plainText
          : type === 'vscode-editor-data' && codeMode
            ? JSON.stringify({ mode: codeMode })
            : '',
    };
    const event = Object.assign(new Event('paste'), { clipboardData });
    view.someProp('handleDOMEvents', (handlers) => handlers.paste?.(view, event as ClipboardEvent));
    view.pasteHTML(html);
    view.state.doc.check();
    expect(validateDocument(view.state.doc.toJSON()).ok).toBe(true);
    return outline(view.state.doc);
  }

  /** What a person copied in the program itself, from the same sample document. */
  describe('real copies', () => {
    const read = (file: string) =>
      readFileSync(`packages/editor/core/extensions/paste/captures/${file}`, 'utf8');

    // What each has to become was compared with the sample by eye, line by line.
    it.each([
      ['Word', 'word'],
      ['Word, with lists made in Word', 'word-native'],
      ['Excel, with a column too narrow for its dates', 'excel'],
      ['Google Docs', 'google-docs'],
      ['Google Sheets', 'google-sheets'],
      ['VS Code', 'vs-code'],
    ])('from %s', (_program, name) => {
      const lines = paste(
        read(`${name}.html`),
        name === 'vs-code' ? 'typescript' : undefined,
        name === 'excel' ? read('excel.txt') : '',
      );
      expect(lines.join('\n')).toBe(read(`${name}.outline.txt`).replaceAll('\r', '').trimEnd());
    });
  });

  describe('Word', () => {
    it('keeps the structure and what the writer chose, not the look of the styles', () => {
      const lines = paste(
        word(`<p class=MsoTitle>Trip plan</p><h1>First heading</h1>
<p class=MsoNormal>Plain, <b style='mso-bidi-font-weight:normal'>bold</b>, <span style='color:red'>red</span>,
<span style='font-size:20.0pt;mso-bidi-font-size:12.0pt'>large</span><span style='mso-tab-count:1'>   </span><span
style='font-size:11.0pt;color:windowtext'>end<o:p></o:p></span></p>
<p class=MsoNormal><span style='background:yellow;mso-highlight:yellow'>Marked<o:p></o:p></span></p>
<p class=MsoNormal><span style='font-size:11.0pt'><o:p>&nbsp;</o:p></span></p>
<p class=MsoNormal><a href="https://example.com/"><span style='color:#0563C1;text-decoration:underline'>a link</span></a></p>`),
      );
      expect(lines).toEqual([
        'heading | Trip plan',
        'heading | First heading',
        'paragraph | Plain, <bold>bold, <text_color:red>red, <font_size:20>large end',
        'paragraph | <highlight:yellow>Marked',
        'paragraph',
        'paragraph | <link:https://example.com/>a link',
      ]);
    });

    it('keeps the fonts and sizes that differ from the styles', () => {
      const text = (style: string) =>
        paste(word(`<p class=MsoNormal><span style='${style}'>a</span></p>`))[0]!.slice(12);
      // As in the style of normal text, and as in nib0.
      expect(text('font-size:12.0pt')).toBe('a');
      expect(text('font-size:11.0pt')).toBe('a');
      expect(text('font-size:10.5pt')).toBe('<font_size:10.5>a');
      expect(text('font-size:200pt')).toBe('a');
      expect(text('font-family:"Times New Roman",serif')).toBe('<font_family:times-new-roman>a');
      expect(text('font-family:"Garamond",serif')).toBe('<font_family:plex-serif>a');
      expect(text('font-family:"Verdana",sans-serif')).toBe('a');
      expect(paste(word("<h1><span style='font-size:20.0pt'>a</span></h1>"))).toEqual([
        'heading | a',
      ]);
      expect(paste(word("<h1><span style='font-size:30.0pt'>a</span></h1>"))).toEqual([
        'heading | <font_size:30>a',
      ]);
    });

    it('reads alignment, indent and line spacing', () => {
      const block = (style: string, text = 'a') =>
        `<p class=MsoNormal style='${style}'>${text}</p>`;
      const lines = paste(
        word(
          block('text-align:center') +
            block('margin-left:36.0pt;line-height:150%') +
            block('margin-left:1.0in;line-height:200%') +
            block('margin-left:1.27cm;line-height:115%') +
            block('margin-left:0cm;line-height:normal') +
            block('margin-left:900pt;line-height:14.0pt') +
            block('margin-left:-36pt;line-height:107%'),
        ),
      );
      expect(lines.map((line) => line.replace(' | a', ''))).toEqual([
        'paragraph align=center',
        'paragraph indent=36 line_spacing=1.5',
        'paragraph indent=72 line_spacing=2',
        'paragraph indent=36',
        'paragraph line_spacing=1',
        'paragraph indent=288',
        'paragraph',
      ]);
    });

    it('makes lists from paragraphs with bullets and numbers', () => {
      const lines = paste(
        word(
          wordItem('One', '·') +
            wordItem('Inner', 'o', 2) +
            wordItem('Innermost', '§', 3) +
            wordItem('Two', '·') +
            '<p class=MsoNormal>Between</p>' +
            wordItem('First', '1.') +
            wordItem('Letter', 'a.', 2) +
            wordItem('Letter', 'b.', 2) +
            wordItem('Roman', 'iv)', 3) +
            wordItem('Second', '2.'),
        ),
      );
      expect(lines).toEqual([
        'list',
        '  list_item',
        '    paragraph | One',
        '    list',
        '      list_item',
        '        paragraph | Inner',
        '        list',
        '          list_item',
        '            paragraph | Innermost',
        '  list_item',
        '    paragraph | Two',
        'paragraph | Between',
        'list kind=ordered',
        '  list_item',
        '    paragraph | First',
        '    list kind=ordered',
        '      list_item',
        '        paragraph | Letter',
        '      list_item',
        '        paragraph | Letter',
        '        list kind=ordered start=4',
        '          list_item',
        '            paragraph | Roman',
        '  list_item',
        '    paragraph | Second',
      ]);
    });

    it('goes on with a number after other text, and starts a new list for another number', () => {
      const kinds = (...markers: string[]) =>
        paste(word(markers.map((marker) => wordItem('x', marker)).join(''))).filter((line) =>
          line.startsWith('list'),
        );
      expect(kinds('3.', '4.')).toEqual(['list kind=ordered start=3']);
      expect(kinds('1.', '1.')).toEqual(['list kind=ordered', 'list kind=ordered']);
      // The ninth letter is also the first Roman number.
      expect(kinds('h.', 'i.', 'j.')).toEqual(['list kind=ordered start=8']);
      expect(kinds('i.', 'ii.', 'iii.', 'iv.', 'v.')).toEqual(['list kind=ordered']);
      expect(kinds('1.1.', '1.2.', '·')).toEqual(['list kind=ordered', 'list']);
    });

    it('keeps items together over a bookmark, and reads a list Word writes in two parts', () => {
      const bookmark = "<span style='mso-bookmark:_Hlk1'></span>";
      expect(
        paste(word(wordItem('a', '1.') + bookmark + wordItem('b', 'a.', 2))).filter((line) =>
          line.includes('list '),
        ),
      ).toEqual(['list kind=ordered', '    list kind=ordered']);
      const parts = `<ul type=disc><li class=MsoNormal>a</li></ul>
<ul type=disc><ul type=circle><li class=MsoNormal>b</li></ul></ul>`;
      expect(paste(word(parts))).toEqual([
        'list',
        '  list_item',
        '    paragraph | a',
        '    list',
        '      list_item',
        '        paragraph | b',
      ]);
    });

    it('keeps the number of a heading as text', () => {
      const heading = wordItem('Costs', '1.2')
        .replace('<p ', '<h2 ')
        .replace('</p>', '</h2>')
        .replace('font-size:11.0pt;', '');
      expect(paste(word(heading))).toEqual(['heading level=2 | 1.2 Costs']);
    });

    it('reads tables with the widths of their cells', () => {
      const lines = paste(
        word(`<table class=MsoTableGrid border=1><thead><tr>
<td width=301 style='width:225.0pt'><p class=MsoNormal style='line-height:normal'>Name<o:p></o:p></p></td>
<td width=100 style='width:75.0pt'><p class=MsoNormal align=right style='text-align:right'>Price<o:p></o:p></p></td></tr></thead>
<tr><td><p class=MsoNormal>Pen</p></td><td><p class=MsoNormal>1</p></td></tr></table>`),
      );
      expect(lines).toEqual([
        'table widths=75,25',
        '  table_row',
        '    table_cell header=true',
        '      paragraph | Name',
        '    table_cell header=true',
        '      paragraph align=right | Price',
        '  table_row',
        '    table_cell',
        '      paragraph | Pen',
        '    table_cell',
        '      paragraph | 1',
      ]);
    });

    it('leaves out hidden text and comments, and puts quotes together', () => {
      const lines = paste(
        word(`<p class=MsoNormal>a<span style='display:none'>hidden</span><span style='mso-hide:all'>hidden</span></p>
<p class=MsoQuote>b</p><p class=MsoIntenseQuote>c</p>
<div style='mso-element:comment-list'><p>comment</p></div>`),
      );
      expect(lines).toEqual(['paragraph | a', 'blockquote', '  paragraph | b', '  paragraph | c']);
    });

    it('reads the lists of Word on the web', () => {
      const item = (text: string, level: number, place: number) =>
        `<div class="ListContainerWrapper"><ul role="list"><li data-aria-posinset="${place}" data-aria-level="${level}"><p class="Paragraph"><span class="TextRun">${text}</span><span class="EOP">&nbsp;</span></p></li></ul></div>`;
      expect(paste(item('a', 1, 1) + item('b', 2, 1) + item('c', 1, 2))).toEqual([
        'list',
        '  list_item',
        '    paragraph | a',
        '    list',
        '      list_item',
        '        paragraph | b',
        '  list_item',
        '    paragraph | c',
      ]);
    });
  });

  describe('Excel and Google Sheets', () => {
    it('takes a date from the plain text only when all other cells are the same there', () => {
      const cells = (text: string) =>
        paste(
          excel('<tr><td>Ink</td><td>###</td></tr><tr><td>Pen</td><td>5</td></tr>'),
          undefined,
          text,
        )
          .filter((line) => line.includes('|'))
          .map((line) => line.split('| ')[1]);
      expect(cells('Ink\t1 May\r\nPen\t5\r\n')).toEqual(['Ink', '1 May', 'Pen', '5']);
      // The lines don't belong to the same rows, as after a line break in a cell.
      expect(cells('Pen\t5\r\nInk\t1 May\r\n')).toEqual(['Ink', '###', 'Pen', '5']);
      expect(cells('')).toEqual(['Ink', '###', 'Pen', '5']);
    });

    it('reads the format of the cells, and leaves out hidden rows', () => {
      const lines = paste(
        excel(`<col width=150><col width=50>
 <tr height=19><td height=19 class=xl63 width=150>Item</td><td class=xl63>Cost</td></tr>
 <tr><td class=xl65>Pen</td><td class=xl64 align=right>100</td></tr>
 <![if supportMisalignedColumns]><tr height=0 style='display:none'><td width=150></td><td></td></tr><![endif]>`),
      );
      expect(lines).toEqual([
        'table widths=75,25',
        '  table_row',
        '    table_cell',
        '      paragraph | <bold>Item',
        '    table_cell',
        '      paragraph | <bold>Cost',
        '  table_row',
        '    table_cell',
        '      paragraph align=center | Pen',
        '    table_cell',
        '      paragraph align=right | <text_color:red>100',
      ]);
    });

    it('one cell is text, not a table', () => {
      expect(paste(excel('<tr><td class=xl63>Total</td></tr>'))).toEqual([
        'paragraph | <bold>Total',
      ]);
      const sheets =
        '<google-sheets-html-origin><table data-sheets-root="1"><tbody><tr><td style="font-weight:bold;">7</td></tr></tbody></table>';
      expect(paste(sheets)).toEqual(['paragraph | <bold>7']);
      expect(paste('<table><tr><td>of a web page</td></tr></table>')[0]).toBe('table');
    });

    it('reads cells that come without their table', () => {
      expect(paste('<tr><td>a</td><td>b</td></tr>')).toEqual([
        'table',
        '  table_row',
        '    table_cell',
        '      paragraph | a',
        '    table_cell',
        '      paragraph | b',
      ]);
    });
  });

  it('reads Google Docs', () => {
    const lines = paste(
      docs(
        `<h3 dir="ltr" style="line-height:1.38;"><span style="color:#434343;font-weight:400;">Small</span></h3><p style="line-height:1.8;margin-left:36pt;"><span style="color:#000000;background-color:#ffff00;">yellow</span><span style="background-color:transparent;color:#666666">, gray, </span><a href="https://a.b/" style="text-decoration:none;"><span style="color:#1155cc;text-decoration:underline;">link</span></a></p><br><br><p><span style="text-decoration:underline line-through;">both</span></p><ul><li role="checkbox" aria-checked="true"><img src="data:image/png;base64,AAAA" alt="checked"><p role="presentation">Done</p></li><ul><li>inner</li></ul></ul><br>`,
      ),
    );
    expect(lines).toEqual([
      'heading level=3 | Small',
      'paragraph indent=36 line_spacing=1.5 | <highlight:yellow>yellow<text_color:gray>, gray, <link:https://a.b/>link',
      'paragraph',
      'paragraph',
      'paragraph | <underline strike>both',
      'list kind=task',
      '  list_item checked=true',
      '    paragraph | Done',
      '    list',
      '      list_item',
      '        paragraph | inner',
    ]);
  });

  it('keeps the fonts and sizes of Google Docs, but not its normal ones', () => {
    const text = (tag: string, size: string, font = 'Arial,sans-serif') =>
      `<${tag} dir="ltr" style="line-height:1.38;"><span style="font-size:${size};font-family:${font};color:#000000;">a</span></${tag}>`;
    const lines = paste(
      docs(
        text('p', '34pt', 'Roboto,sans-serif') +
          text('p', '11pt') +
          text('p', '13.999999999999998pt', "'Times New Roman',serif") +
          text('h1', '20pt') +
          text('h3', '14pt') +
          text('h2', '21pt') +
          text('p', '11pt', "'Roboto Mono',monospace"),
      ),
    );
    expect(lines).toEqual([
      'paragraph | <font_size:34>a',
      'paragraph | a',
      'paragraph | <font_family:times-new-roman font_size:14>a',
      'heading | a',
      'heading level=3 | a',
      'heading level=2 | <font_size:21>a',
      'paragraph | <font_family:plex-mono>a',
    ]);
  });

  describe('pictures of Google Docs', () => {
    const png = 'data:image/png;base64,AAAA';
    const picture = (src = png, width = 300) =>
      `<span style="font-size:11pt;"><span style="border:none;display:inline-block;width:${width}px;"><img src="${src}" width="${width}" height="50" /></span></span>`;
    /** Each block, with what its picture is copied from. */
    const blocks = (html: string) =>
      [...new DOMParser().parseFromString(cleanHtml(html), 'text/html').querySelectorAll('p, img')]
        .filter((element) => element.localName === 'p' || element.hasAttribute('data-copy-from'))
        .map((element) =>
          element instanceof HTMLImageElement
            ? `${element.dataset['copyFrom']} ${element.dataset['width'] ?? '-'}`
            : element.textContent,
        );

    it('stand below the text before them, or in place of an empty line', () => {
      expect(blocks(docs(`<p>&nbsp;${picture()}</p><p>b</p>`))).toEqual([`${png} 49.9`, 'b']);
      expect(blocks(docs(`<p>a ${picture()}${picture(png, 30)} b</p>`))).toEqual([
        'a  b',
        `${png} 49.9`,
        `${png} 10`,
      ]);
      expect(blocks(docs(`<p>${picture(png, 2000)}a</p>`))).toEqual([`${png} 100`, 'a']);
      expect(blocks(docs(`<table><tr><td><p>${picture()}</p></td></tr></table>`))).toEqual([
        `${png} -`,
      ]);
    });

    it('come from the clipboard or from Google, and from nowhere else', () => {
      const google = 'https://lh7-rt.googleusercontent.com/docsz/a?key=b';
      expect(blocks(docs(`<p>${picture(google)}</p>`))).toEqual([`${google} 49.9`]);
      for (const src of [
        'https://evil.example/a.png',
        'https://evil.example/.google.com/',
        'https://a.google.com.evil.example/',
        'http://lh7-rt.googleusercontent.com/a',
        'file:///C:/a.png',
      ]) {
        expect(blocks(docs(`<p>a${picture(src)}</p>`))).toEqual(['a']);
      }
      expect(blocks(word(`<p class=MsoNormal>a${picture(google)}</p>`))).toEqual(['a']);
      expect(blocks(`<p>a<img src="${google}"></p>`)).toEqual(['a']);
    });
  });

  describe('where it lands', () => {
    const two = '<p style="text-align: center">a</p><p style="text-align: right">b</p>';
    const into = (at: number, make: (schema: Schema) => Node[], html = two) => {
      const view = open(make, at);
      view.pasteHTML(html);
      view.state.doc.check();
      return outline(view.state.doc);
    };

    it('takes the place of an empty line, also in a list and a cell', () => {
      const both = ['paragraph align=center | a', 'paragraph align=right | b'];
      const inside = (depth: number) => both.map((line) => '  '.repeat(depth) + line);
      expect(into(1, (s) => [s.node('paragraph')])).toEqual(both);
      expect(
        into(3, (s) => [s.node('list', null, [s.node('list_item', null, [s.node('paragraph')])])]),
      ).toEqual(['list', '  list_item', ...inside(2)]);
      const cell = (s: Schema) => s.node('table_cell', null, [s.node('paragraph')]);
      expect(
        into(4, (s) => [
          s.node('table', null, [s.node('table_row', null, [cell(s)])]),
          s.node('paragraph'),
        ]),
      ).toEqual(['table', '  table_row', '    table_cell', ...inside(3), 'paragraph']);
    });

    it('goes into a line that has text, which keeps its own format', () => {
      const line = (s: Schema) => [s.node('paragraph', null, [s.text('xy')])];
      expect(into(2, line)[0]).toBe('paragraph | xa');
      expect(into(2, line, '<p style="text-align: center">a</p>')).toEqual(['paragraph | xay']);
      // Lines of code stay together, also between words.
      expect(into(2, line, vsCode('<div>a</div><div>b</div>'))).toEqual([
        'paragraph | x',
        'code_block | a\nb',
        'paragraph | y',
      ]);
    });
  });

  describe('code', () => {
    const lines =
      '<div><span style="color: #569cd6;">const</span><span> a = 1;</span></div><br><div><span>    b &lt; 2;</span></div>';

    it('lines of VS Code become a code block in their language', () => {
      const text = 'const a = 1;\n\n    b < 2;';
      expect(paste(vsCode(lines), 'typescriptreact')).toEqual([`code_block | ${text}`]);
      expect(paste(vsCode(lines), 'typescript')).toEqual([
        `code_block language=typescript | ${text}`,
      ]);
      expect(paste(vsCode(`${lines}<br>`))).toEqual([`code_block | ${text}`]);
    });

    it('one line, or a text file, is text', () => {
      const line = '<div><span style="color: #569cd6;">const</span><span> a</span></div>';
      expect(paste(vsCode(line), 'typescript')).toEqual(['paragraph | const a']);
      expect(paste(vsCode(lines), 'markdown')).toEqual([
        'paragraph | const a = 1;',
        'paragraph | b < 2;',
      ]);
    });

    it('keeps the line breaks of other code editors', () => {
      const html =
        '<pre style="background-color:#2b2b2b;color:#a9b7c6;"><span>if </span>(a)<br>    b()<br></pre>';
      expect(paste(html)).toEqual(['code_block | if (a)\n    b()']);
    });
  });

  it('drops how a web page looks', () => {
    const dark = 'color: rgb(240, 200, 130); background-color: rgb(13, 17, 23);';
    const html = `<h2 style="font-weight: 600; ${dark}">Title</h2><p style="${dark}">Some <a href="https://a.b/" style="color: rgb(68, 147, 248); text-decoration: underline;">link</a><span class="Apple-converted-space">&nbsp;</span><b>bold</b></p><p><span style="color: rgb(89, 99, 110)">muted</span>, <span style="color: rgb(200, 0, 0)">red</span></p>`;
    expect(paste(html)).toEqual([
      'heading level=2 | Title',
      'paragraph | Some <link:https://a.b/>link <bold>bold',
      'paragraph | muted, <text_color:red>red',
    ]);
  });

  it('runs and loads nothing, and refuses unsafe addresses', () => {
    const html =
      '<p onclick="hacked=1">Safe<img src="x" onerror="hacked=1"><script>hacked=1</script><style>p{}</style> <a href="javascript:hacked=1">bad</a></p><iframe src="https://example.com/"></iframe>';
    expect(paste(html)).toEqual(['paragraph | Safe bad']);
    expect('hacked' in globalThis).toBe(false);
  });

  it('leaves what nib0 copied as it is', () => {
    const html =
      '<p data-pm-slice="0 0 []" data-indent="72"><span data-color="gray" style="color: gray">own</span></p>';
    expect(paste(html)).toEqual(['paragraph indent=72 | <text_color:gray>own']);
    expect(cleanHtml(html)).toBe(html);
  });
});
