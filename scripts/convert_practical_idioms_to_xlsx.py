#!/usr/bin/env python3
"""Export translated Anki vocabulary notes to a Wordwise XLSX workbook."""

from __future__ import annotations

import argparse
import json
import posixpath
import re
import sqlite3
import xml.etree.ElementTree as ET
import zipfile
from html.parser import HTMLParser
from pathlib import Path
from tempfile import TemporaryDirectory

NOTE_FIELDS = ('Вопрос', 'Ответ', 'Remark', 'Sample')
HEADERS = ['Выражение', 'Перевод', 'Описание на английском', 'Пример']
SHEET_NAME = 'Cards'
TABLE_NAME = 'Cards'
BULLET_PATTERN = re.compile(r'[•·●○▪▫◦‣⁃∙]')
DEFINITION_TAIL_MARKERS = (
    'as for instance',
    'as an illustration',
    'as in',
    'for example',
    'for instance',
)


def unicase_compare(left: str, right: str) -> int:
    return (left.lower() > right.lower()) - (left.lower() < right.lower())


class TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.parts: list[str] = []

    def handle_data(self, data: str) -> None:
        self.parts.append(data)

    def text(self) -> str:
        return re.sub(r'\s+', ' ', ''.join(self.parts)).strip()


def strip_html(value: str) -> str:
    if not value or '<' not in value:
        return (value or '').strip()
    parser = TextExtractor()
    parser.feed(value)
    parser.close()
    return parser.text()


def remove_details_blocks(value: str) -> str:
    return re.sub(
        r'<details[^>]*>.*?</details>',
        '',
        value,
        flags=re.IGNORECASE | re.DOTALL,
    )


def remove_bullet_prefix(value: str) -> str:
    return BULLET_PATTERN.sub('', value, count=1).strip()


def truncate_definition_tail(value: str) -> str:
    lowered = value.lower()
    cut_at = len(value)
    for marker in DEFINITION_TAIL_MARKERS:
        index = lowered.find(marker)
        if index > 0:
            cut_at = min(cut_at, index)
    return value[:cut_at].strip().rstrip(',;:')


def first_html_fragment(value: str) -> str:
    """First list item or first segment before ``<br>`` / bullet markers."""
    if not value:
        return ''
    list_match = re.search(r'<li[^>]*>(.*?)</li>', value, flags=re.IGNORECASE | re.DOTALL)
    if list_match:
        return list_match.group(1)
    br_parts = re.split(r'<br\s*/?>', value, flags=re.IGNORECASE)
    if len(br_parts) > 1:
        for part in br_parts:
            plain = strip_html(part).strip()
            if plain and not re.fullmatch(r'\d+\.', plain):
                return part
        return br_parts[0]
    bullet_parts = [part.strip() for part in BULLET_PATTERN.split(value) if part.strip()]
    if len(bullet_parts) > 1:
        return bullet_parts[0]
    return value


def truncate_inline_numbered_segments(value: str) -> str:
    match = re.search(r'(?<=[A-Za-z)])(\d+\.\s*)', value)
    if match:
        value = value[: match.start()]
    for pattern in (r'(?<=[a-z])Note:', r'(?<![A-Za-z])Note:'):
        note_match = re.search(pattern, value)
        if note_match:
            value = value[: note_match.start()]
            break
    return value.strip()


def extract_first_definition(value: str) -> str:
    if not value:
        return ''
    without_details = remove_details_blocks(value)
    fragment = first_html_fragment(without_details)
    bullet_parts = [
        part.strip() for part in BULLET_PATTERN.split(fragment) if part.strip()
    ]
    if bullet_parts:
        fragment = bullet_parts[0]
    text = strip_html(fragment)
    text = remove_bullet_prefix(text)
    text = re.sub(r'^\d+\.\s*', '', text)
    text = truncate_inline_numbered_segments(text)
    return truncate_definition_tail(text)


def extract_first_example(value: str) -> str:
    if not value:
        return ''
    fragment = first_html_fragment(value)
    text = strip_html(fragment)
    text = re.sub(r'^\d+\.\s*', '', text.strip())
    text = remove_bullet_prefix(text)
    trailing_number = re.match(r'^(.*?)(?=\d+\.\s)', text + ' END', flags=re.DOTALL)
    if trailing_number and trailing_number.group(1).strip():
        text = trailing_number.group(1)
    return text.strip()


def is_xml_character(character: str) -> bool:
    codepoint = ord(character)
    return (
        codepoint in (0x9, 0xA, 0xD)
        or 0x20 <= codepoint <= 0xD7FF
        or 0xE000 <= codepoint <= 0xFFFD
        or 0x10000 <= codepoint <= 0x10FFFF
    )


def clean_cell_text(value: str) -> str:
    """Normalize text for Excel cells: one segment, safe XML, readable punctuation."""
    if not value:
        return ''
    replacements = {
        '\u2018': "'",
        '\u2019': "'",
        '\u201c': '"',
        '\u201d': '"',
        '\u2013': '-',
        '\u2014': '-',
        '\u2026': '...',
        '\u00a0': ' ',
        '\ufeff': '',
        '\u200b': '',
        '\u200c': '',
        '\u200d': '',
    }
    text = value.translate(str.maketrans(replacements))
    text = BULLET_PATTERN.sub('', text)
    text = re.sub(r'/([^/]+)/', r'(\1)', text)
    text = ''.join(character for character in text if is_xml_character(character))
    return re.sub(r'\s+', ' ', text).strip()


def xml_escape(value: str) -> str:
    return (
        value.replace('&', '&amp;')
        .replace('<', '&lt;')
        .replace('>', '&gt;')
        .replace('"', '&quot;')
        .replace('\r', '')
    )


def connect_anki_db(path: Path) -> sqlite3.Connection:
    connection = sqlite3.connect(f'{path.resolve().as_uri()}?mode=ro', uri=True)
    connection.create_collation('unicase', unicase_compare)
    return connection


def load_card_rows(db_path: Path, note_type_id: int | None = None) -> list[list[str]]:
    connection = connect_anki_db(db_path)
    try:
        cursor = connection.cursor()
        candidates = [
            candidate
            for (candidate,) in cursor.execute(
                '''
                SELECT fields.ntid FROM fields
                WHERE fields.name IN (?, ?, ?, ?)
                  AND EXISTS (SELECT 1 FROM notes WHERE notes.mid = fields.ntid)
                GROUP BY fields.ntid
                HAVING COUNT(DISTINCT fields.name) = ?
                ''',
                (*NOTE_FIELDS, len(NOTE_FIELDS)),
            )
        ]
        if note_type_id is not None:
            candidates = [candidate for candidate in candidates if candidate == note_type_id]
        if not candidates:
            scope = 'the database' if note_type_id is None else f'note type {note_type_id}'
            raise ValueError(f'No notes in {scope} with fields: {", ".join(NOTE_FIELDS)}')
        if len(candidates) > 1:
            ids = ', '.join(map(str, candidates))
            raise ValueError(f'Multiple compatible note types found ({ids}). Use --note-type-id.')
        selected_id = candidates[0]
        field_names = [
            row[0]
            for row in cursor.execute(
                'SELECT name FROM fields WHERE ntid=? ORDER BY ord',
                (selected_id,),
            )
        ]
        index = {name: position for position, name in enumerate(field_names)}
        rows: list[tuple[str, list[str]]] = []
        for (raw_fields,) in cursor.execute(
            'SELECT flds FROM notes WHERE mid=?',
            (selected_id,),
        ):
            parts = raw_fields.split('\x1f')
            data = {
                name: parts[position] if position < len(parts) else ''
                for name, position in index.items()
            }
            rows.append(
                (
                    data.get('Id', ''),
                    [
                        clean_cell_text(strip_html(data.get('Вопрос', ''))),
                        clean_cell_text(strip_html(data.get('Ответ', ''))),
                        clean_cell_text(extract_first_definition(data.get('Remark', ''))),
                        clean_cell_text(extract_first_example(data.get('Sample', ''))),
                    ],
                )
            )
    finally:
        connection.close()

    rows.sort(key=lambda item: item[0])
    return [values for _, values in rows]


def template_relationship(
    archive: zipfile.ZipFile, source_part: str, kind: str
) -> tuple[str, str]:
    directory, filename = posixpath.split(source_part)
    relationships_part = posixpath.join(directory, '_rels', f'{filename}.rels')
    relationships = ET.fromstring(archive.read(relationships_part))
    matches = [
        relation for relation in relationships
        if relation.attrib['Type'].endswith(f'/{kind}')
    ]
    if len(matches) != 1:
        raise ValueError(f'Template must have exactly one {kind} relationship in {source_part}')
    relation = matches[0]
    target = relation.attrib['Target']
    part = posixpath.normpath(posixpath.join(directory, target)).lstrip('/')
    return relation.attrib['Id'], part


def build_sheet_xml(
    rows: list[list[str]], *, table_part_id: str, header_style: str, first_row_style: str
) -> str:
    sheet_rows = [
        '<x:row r="1" ht="30" customHeight="1">'
        + ''.join(
            f'<x:c r="{chr(ord("A") + column)}1" s="{header_style}" t="str">'
            f'<x:v>{xml_escape(header)}</x:v></x:c>'
            for column, header in enumerate(HEADERS)
        )
        + '</x:row>'
    ]
    for row_number, values in enumerate(rows, start=2):
        style = first_row_style if row_number == 2 else '0'
        cells = []
        for column, value in enumerate(values):
            reference = f'{chr(ord("A") + column)}{row_number}'
            cells.append(
                f'<x:c r="{reference}" s="{style}" t="str">'
                f'<x:v>{xml_escape(value)}</x:v></x:c>'
            )
        sheet_rows.append(f'<x:row r="{row_number}">{"".join(cells)}</x:row>')

    last_row = len(rows) + 1
    return (
        '<?xml version="1.0" encoding="utf-8"?>'
        '<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        '<x:sheetViews><x:sheetView showGridLines="0" workbookViewId="0">'
        '<x:pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen" />'
        '</x:sheetView></x:sheetViews>'
        '<x:sheetFormatPr defaultRowHeight="15" />'
        '<x:cols>'
        '<x:col min="1" max="1" width="28" hidden="0" customWidth="1" />'
        '<x:col min="2" max="2" width="42" hidden="0" customWidth="1" />'
        '<x:col min="3" max="3" width="60" hidden="0" customWidth="1" />'
        '<x:col min="4" max="4" width="58" hidden="0" customWidth="1" />'
        '</x:cols>'
        f'<x:sheetData>{"".join(sheet_rows)}</x:sheetData>'
        '<x:pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" '
        'header="0.3" footer="0.3" />'
        f'<x:tableParts count="1"><x:tablePart r:id="{table_part_id}" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" />'
        '</x:tableParts>'
        '</x:worksheet>'
    )


def build_workbook_xml(sheet_id: str) -> str:
    return (
        '<?xml version="1.0" encoding="utf-8"?>'
        '<x:workbook xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f'<x:sheets><x:sheet name="{xml_escape(SHEET_NAME)}" sheetId="1" '
        f'r:id="{sheet_id}" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" />'
        '</x:sheets></x:workbook>'
    )


def build_table_xml(row_count: int) -> str:
    last_row = row_count + 1
    columns = ''.join(
        f'<x:tableColumn id="{index + 1}" name="{xml_escape(header)}" />'
        for index, header in enumerate(HEADERS)
    )
    return (
        '<?xml version="1.0" encoding="utf-8"?>'
        f'<x:table id="1" name="{TABLE_NAME}" displayName="{TABLE_NAME}" '
        f'ref="A1:D{last_row}" headerRowCount="1" totalsRowCount="0" totalsRowShown="0" '
        'xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f'<x:tableColumns count="4">{columns}</x:tableColumns>'
        '<x:tableStyleInfo name="TableStyleMedium2" showFirstColumn="0" '
        'showLastColumn="0" showRowStripes="1" showColumnStripes="0" />'
        '</x:table>'
    )


def write_workbook(
    template_xlsx: Path,
    output_xlsx: Path,
    rows: list[list[str]],
) -> None:
    if output_xlsx.resolve() == template_xlsx.resolve():
        raise ValueError('Output workbook must have a different path from the template')
    output_xlsx.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(template_xlsx) as source, TemporaryDirectory(
        dir=output_xlsx.parent
    ) as temp_dir:
        workbook_part = 'xl/workbook.xml'
        sheet_id, sheet_part = template_relationship(source, workbook_part, 'worksheet')
        table_id, table_part = template_relationship(source, sheet_part, 'table')
        sheet = ET.fromstring(source.read(sheet_part))
        styles = {
            cell.attrib['r']: cell.attrib.get('s', '0')
            for cell in sheet.findall('.//{*}sheetData/{*}row/{*}c')
            if cell.attrib.get('r') in ('A1', 'A2')
        }
        replacements = {
            workbook_part: build_workbook_xml(sheet_id),
            sheet_part: build_sheet_xml(
                rows, table_part_id=table_id,
                header_style=styles.get('A1', '0'), first_row_style=styles.get('A2', '0'),
            ),
            table_part: build_table_xml(len(rows)),
        }
        temp_path = Path(temp_dir) / output_xlsx.name
        with zipfile.ZipFile(temp_path, 'w', compression=zipfile.ZIP_DEFLATED) as target:
            for item in source.infolist():
                payload = replacements.pop(item.filename, None)
                target.writestr(item, source.read(item) if payload is None else payload)
            for name, payload in replacements.items():
                target.writestr(name, payload)
        temp_path.replace(output_xlsx)


def write_inspect_ndjson(output_xlsx: Path, rows: list[list[str]]) -> None:
    inspect_path = output_xlsx.with_suffix('.xlsx.inspect.ndjson')
    records = [
        {
            'kind': 'workbook',
            'id': 'wb/cards',
            'sheets': 1,
            'tables': 1,
        },
        {
            'kind': 'sheet',
            'name': SHEET_NAME,
            'range': f'A1:D{len(rows) + 1}',
            'rows': len(rows) + 1,
            'cols': 4,
        },
        {
            'kind': 'table',
            'sheet': SHEET_NAME,
            'address': f'A1:D{len(rows) + 1}',
            'rows': len(rows) + 1,
            'cols': 4,
            'values': [HEADERS] + rows[:5],
        },
    ]
    with inspect_path.open('w', encoding='utf-8') as handle:
        for record in records:
            handle.write(json.dumps(record, ensure_ascii=False) + '\n')


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        '--db', type=Path, required=True,
        help=f'Anki collection SQLite with fields {", ".join(NOTE_FIELDS)}',
    )
    parser.add_argument(
        '--template', type=Path, required=True,
        help='Styled XLSX template with one worksheet and one table',
    )
    parser.add_argument(
        '--output', type=Path, required=True, help='Destination workbook',
    )
    parser.add_argument(
        '--note-type-id', type=int, help='Select a note type when several match the fields',
    )
    args = parser.parse_args()

    if not args.db.is_file():
        raise SystemExit(f'Anki database not found: {args.db}')
    if not args.template.is_file():
        raise SystemExit(f'Template workbook not found: {args.template}')

    try:
        rows = load_card_rows(args.db, args.note_type_id)
        write_workbook(args.template, args.output, rows)
        write_inspect_ndjson(args.output, rows)
    except (OSError, ValueError, KeyError, sqlite3.Error, ET.ParseError, zipfile.BadZipFile) as error:
        raise SystemExit(f'Error: {error}') from error
    print(f'Wrote {len(rows)} cards to {args.output}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
