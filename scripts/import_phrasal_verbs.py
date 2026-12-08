#!/usr/bin/env python3
"""Import translated phrasal-verb cards into a Wordwise deck."""

from __future__ import annotations

import posixpath
import argparse
import getpass
import http.client
import http.cookiejar
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Callable
import re
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
DOC_REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
PKG_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships'

HEADERS = {
    'Идиома': 'word',
    'Перевод': 'translation',
    'Описание на английском': 'definition',
    'Пример': 'exampleEn',
}
MAX_LENGTHS = {
    'word': 300,
    'translation': 300,
    'definition': 1000,
    'exampleEn': 1000,
}
REQUIRED_FIELDS = ('word', 'translation', 'exampleEn')


def normalize_key(word: str, translation: str) -> tuple[str, str]:
    """Return a case-insensitive, whitespace-normalized card identity."""
    normalize = lambda value: re.sub(r'\s+', ' ', value).strip().casefold()
    return normalize(word), normalize(translation)


def _resolve_target(source_part: str, target: str) -> str:
    if target.startswith('/'):
        return target.lstrip('/')
    return posixpath.normpath(posixpath.join(posixpath.dirname(source_part), target))


def _relationship_targets(archive: zipfile.ZipFile, rels_part: str) -> dict[str, tuple[str, str]]:
    try:
        root = ET.fromstring(archive.read(rels_part))
    except (KeyError, ET.ParseError) as error:
        raise ValueError(f'Invalid XLSX relationships: {rels_part}') from error
    result = {}
    for relation in root.findall(f'{{{PKG_REL_NS}}}Relationship'):
        rel_id = relation.attrib.get('Id')
        target = relation.attrib.get('Target')
        rel_type = relation.attrib.get('Type', '')
        if rel_id and target:
            result[rel_id] = (target, rel_type)
    return result


def _column_index(cell_reference: str) -> int:
    letters = re.match(r'[A-Za-z]+', cell_reference)
    if not letters:
        raise ValueError(f'Invalid XLSX cell reference: {cell_reference}')
    value = 0
    for letter in letters.group(0).upper():
        value = value * 26 + ord(letter) - ord('A') + 1
    return value - 1


def _read_shared_strings(archive: zipfile.ZipFile, path: str | None) -> list[str]:
    if path is None:
        return []
    try:
        root = ET.fromstring(archive.read(path))
    except (KeyError, ET.ParseError) as error:
        raise ValueError(f'Invalid XLSX shared strings: {path}') from error
    return [
        ''.join(node.text or '' for node in item.findall(f'.//{{{MAIN_NS}}}t'))
        for item in root.findall(f'{{{MAIN_NS}}}si')
    ]


def _cell_value(cell: ET.Element, shared_strings: list[str]) -> str:
    cell_type = cell.attrib.get('t')
    if cell_type == 'inlineStr':
        return ''.join(
            node.text or '' for node in cell.findall(f'.//{{{MAIN_NS}}}t')
        )
    value = cell.find(f'{{{MAIN_NS}}}v')
    if value is None or value.text is None:
        return ''
    if cell_type == 's':
        try:
            return shared_strings[int(value.text)]
        except (ValueError, IndexError) as error:
            raise ValueError(f'Invalid shared string index: {value.text}') from error
    return value.text


def _read_first_sheet(archive: zipfile.ZipFile) -> list[tuple[int, list[str]]]:
    workbook_part = 'xl/workbook.xml'
    try:
        workbook = ET.fromstring(archive.read(workbook_part))
    except (KeyError, ET.ParseError) as error:
        raise ValueError('Invalid XLSX workbook.xml') from error

    sheets = workbook.findall(f'.//{{{MAIN_NS}}}sheet')
    if not sheets:
        raise ValueError('XLSX workbook has no worksheets')
    relation_id = sheets[0].attrib.get(f'{{{DOC_REL_NS}}}id')
    if not relation_id:
        raise ValueError('First XLSX worksheet has no relationship id')

    relationships = _relationship_targets(archive, 'xl/_rels/workbook.xml.rels')
    if relation_id not in relationships:
        raise ValueError('First XLSX worksheet relationship is missing')
    sheet_target, _ = relationships[relation_id]
    sheet_part = _resolve_target(workbook_part, sheet_target)

    shared_path = next(
        (
            _resolve_target(workbook_part, target)
            for target, rel_type in relationships.values()
            if rel_type.endswith('/sharedStrings')
        ),
        None,
    )
    shared_strings = _read_shared_strings(archive, shared_path)
    try:
        sheet = ET.fromstring(archive.read(sheet_part))
    except (KeyError, ET.ParseError) as error:
        raise ValueError(f'Invalid XLSX worksheet: {sheet_part}') from error

    output = []
    for fallback_row, row in enumerate(sheet.findall(f'.//{{{MAIN_NS}}}sheetData/{{{MAIN_NS}}}row'), 1):
        row_number = int(row.attrib.get('r', fallback_row))
        cells: dict[int, str] = {}
        for cell in row.findall(f'{{{MAIN_NS}}}c'):
            reference = cell.attrib.get('r', '')
            if reference:
                cells[_column_index(reference)] = _cell_value(cell, shared_strings)
        last_column = max(cells, default=-1)
        output.append((row_number, [cells.get(index, '') for index in range(last_column + 1)]))
    return output


def read_workbook(path: Path) -> list[dict[str, str]]:
    """Read and validate the four-column translated phrasal-verb workbook."""
    try:
        with zipfile.ZipFile(path) as archive:
            rows = _read_first_sheet(archive)
    except zipfile.BadZipFile:
        raise
    except OSError as error:
        raise ValueError(f'Cannot read workbook: {path}') from error

    if not rows:
        raise ValueError('Workbook has no header row')
    header_row_number, header_values = rows[0]
    expected_headers = list(HEADERS)
    actual_headers = [value.strip() for value in header_values]
    while actual_headers and not actual_headers[-1]:
        actual_headers.pop()
    if actual_headers != expected_headers:
        mismatch = next(
            (
                index
                for index in range(max(len(actual_headers), len(expected_headers)))
                if index >= len(actual_headers)
                or index >= len(expected_headers)
                or actual_headers[index] != expected_headers[index]
            ),
            0,
        )
        expected = expected_headers[mismatch] if mismatch < len(expected_headers) else '<end>'
        actual = actual_headers[mismatch] if mismatch < len(actual_headers) else '<missing>'
        raise ValueError(
            f'Workbook header row {header_row_number}, column {mismatch + 1}: '
            f'expected "{expected}", found "{actual}"; expected order: '
            + ', '.join(expected_headers)
        )
    header_indexes = {header: index for index, header in enumerate(expected_headers)}

    cards = []
    for row_number, values in rows[1:]:
        card = {
            field: (values[index] if index < len(values) else '').strip()
            for header, field in HEADERS.items()
            for index in (header_indexes[header],)
        }
        card['_source_row'] = str(row_number)
        if not any(card[field] for field in HEADERS.values()):
            continue

        for field in REQUIRED_FIELDS:
            if not card[field]:
                raise ValueError(
                    f'Workbook row {row_number} has an empty required field: '
                    f'{next(header for header, name in HEADERS.items() if name == field)}'
                )
        for field, maximum in MAX_LENGTHS.items():
            if len(card[field]) > maximum:
                raise ValueError(
                    f'Workbook row {row_number} field {field} exceeds API limit '
                    f'of {maximum} characters'
                )

        cards.append(card)
    return cards


DEFAULT_DECK_ID = '034bb1c6-8f65-48d5-be8a-50515706356d'
DEFAULT_API_URL = 'http://localhost:3000'
DEFAULT_ORIGIN = 'http://localhost:5173'
PAGE_SIZE = 100


class ApiError(RuntimeError):
    """An HTTP or API response prevented the requested import operation."""


class LoopbackSecureCookiePolicy(http.cookiejar.DefaultCookiePolicy):
    """Honor Secure cookies over HTTP only on local loopback hosts."""

    LOOPBACK_HOSTS = {'localhost', '127.0.0.1', '::1'}

    def return_ok_secure(self, cookie, request):
        if super().return_ok_secure(cookie, request):
            return True
        parsed = urllib.parse.urlsplit(request.get_full_url())
        return parsed.scheme == 'http' and parsed.hostname in self.LOOPBACK_HOSTS


class WordwiseApi:
    def __init__(self, base_url: str, origin: str):
        self.base_url = base_url.rstrip('/')
        self.origin = origin.rstrip('/')
        self.csrf_token: str | None = None
        self.cookie_jar = http.cookiejar.CookieJar(policy=LoopbackSecureCookiePolicy())
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(self.cookie_jar)
        )

    def _request(self, method: str, path: str, payload: dict | None = None):
        body = json.dumps(payload).encode('utf-8') if payload is not None else None
        headers = {'Accept': 'application/json'}
        if body is not None:
            headers['Content-Type'] = 'application/json'
        if method not in ('GET', 'HEAD', 'OPTIONS'):
            headers['Origin'] = self.origin
            if self.csrf_token:
                headers['x-csrf-token'] = self.csrf_token
        request = urllib.request.Request(
            f'{self.base_url}/api{path}', data=body, headers=headers, method=method
        )
        try:
            with self.opener.open(request, timeout=30) as response:
                if response.status == 204:
                    return None
                content = response.read()
        except urllib.error.HTTPError as error:
            try:
                response_body = error.read()
            except (http.client.HTTPException, OSError, TimeoutError) as read_error:
                raise ApiError(
                    f'{method} {path} returned HTTP {error.code}, but its response body was incomplete'
                ) from read_error
            try:
                details = json.loads(response_body.decode('utf-8'))
                message = details.get('message') or details.get('code')
                if isinstance(message, list):
                    message = '. '.join(str(part) for part in message)
            except (UnicodeDecodeError, json.JSONDecodeError, AttributeError):
                message = None
            suffix = f': {message}' if message else ''
            raise ApiError(f'{method} {path} returned HTTP {error.code}{suffix}') from error
        except (urllib.error.URLError, http.client.HTTPException, OSError, TimeoutError) as error:
            reason = getattr(error, 'reason', error)
            raise ApiError(f'{method} {path} failed: {reason}') from error
        if not content:
            return None
        try:
            return json.loads(content.decode('utf-8'))
        except (UnicodeDecodeError, json.JSONDecodeError) as error:
            raise ApiError(f'{method} {path} returned invalid JSON') from error

    def login(self, email: str, password: str) -> None:
        csrf = self._request('GET', '/auth/csrf')
        token = csrf.get('token') if isinstance(csrf, dict) else None
        if not token:
            raise ApiError('GET /auth/csrf did not return a CSRF token')
        self.csrf_token = token
        self._request('POST', '/auth/login', {'email': email, 'password': password})

    def get_deck(self, deck_id: str):
        deck = self._request('GET', f'/decks/{urllib.parse.quote(deck_id, safe="")}')
        if not isinstance(deck, dict) or deck.get('id') != deck_id:
            raise ApiError(f'Deck {deck_id} was not returned by the API')
        return deck

    def list_cards(self, deck_id: str) -> list[dict]:
        cards = []
        page = 1
        while True:
            query = urllib.parse.urlencode({
                'deckId': deck_id,
                'page': page,
                'pageSize': PAGE_SIZE,
            })
            result = self._request('GET', f'/cards?{query}')
            if not isinstance(result, dict) or not isinstance(result.get('items'), list):
                raise ApiError(f'GET /cards page {page} returned an invalid response')
            items = result['items']
            cards.extend(items)
            try:
                total = int(result['total'])
            except (KeyError, TypeError, ValueError) as error:
                raise ApiError(f'GET /cards page {page} omitted total') from error
            if len(cards) >= total:
                return cards
            if not items:
                raise ApiError(f'GET /cards page {page} was empty before all cards were read')
            page += 1

    def create_card(self, card: dict[str, str]):
        return self._request('POST', '/cards', card)

    def generate_audio(self, card_id: str, part: str):
        path = f'/cards/{urllib.parse.quote(card_id, safe="")}/audio/generate/{part}'
        result = self._request('POST', path)
        if not isinstance(result, dict) or result.get('audioStatus') not in {
            'ready', 'failed', 'pending'
        }:
            raise ApiError(f'POST {path} returned an invalid audio status')
        return result


def run_import(
    api: WordwiseApi,
    deck_id: str,
    cards: list[dict[str, str]],
    apply: bool = False,
    generate_example_audio: bool = False,
    generate_word_audio: bool = False,
    on_audio_progress: Callable[[str, int, int, int, str], None] | None = None,
) -> dict[str, int]:
    api.get_deck(deck_id)
    existing_cards = api.list_cards(deck_id)
    existing_by_key = {}
    for existing_card in existing_cards:
        key = normalize_key(
            existing_card.get('word', ''), existing_card.get('translation', '')
        )
        existing_by_key.setdefault(key, existing_card)
    existing_keys = set(existing_by_key)
    seen_source = set()
    pending = []
    audio_jobs = {'example': [], 'word': []}
    requested_audio = {
        'example': generate_example_audio,
        'word': generate_word_audio,
    }
    existing_count = 0
    duplicate_count = 0
    for index, card in enumerate(cards, 1):
        key = normalize_key(card['word'], card['translation'])
        if key in seen_source:
            duplicate_count += 1
            continue
        seen_source.add(key)
        if key in existing_keys:
            existing_count += 1
            row_number = int(card.get('_source_row', str(index + 1)))
            existing_card = existing_by_key[key]
            for part, requested in requested_audio.items():
                status_field = 'audioStatus' if part == 'example' else 'wordAudioStatus'
                if requested and existing_card.get(status_field) != 'ready':
                    card_id = existing_card.get('id')
                    if not card_id:
                        raise ApiError(
                            f'Workbook row {row_number}: existing matching card has no id'
                        )
                    audio_jobs[part].append((row_number, card_id))
            continue
        existing_keys.add(key)
        row_number = int(card.get('_source_row', str(index + 1)))
        pending.append((row_number, card))

    created = 0
    if apply:
        for row_number, card in pending:
            payload = {
                'deckId': deck_id,
                'word': card['word'],
                'translation': card['translation'],
                'definition': card.get('definition', ''),
                'exampleEn': card['exampleEn'],
            }
            try:
                created_card = api.create_card(payload)
            except ApiError as error:
                raise ApiError(f'Failed to import workbook row {row_number}: {error}') from error
            created += 1
            if generate_example_audio or generate_word_audio:
                card_id = created_card.get('id') if isinstance(created_card, dict) else None
                if not card_id:
                    raise ApiError(
                        f'Workbook row {row_number}: card creation response omitted its id'
                    )
                if generate_example_audio:
                    audio_jobs['example'].append((row_number, card_id))
                if generate_word_audio:
                    audio_jobs['word'].append((row_number, card_id))

    summary = {
        'source_count': len(cards),
        'existing_count': existing_count,
        'duplicate_count': duplicate_count,
        'to_create': len(pending),
        'created': created,
    }
    for part, requested in requested_audio.items():
        if not requested:
            continue
        summary[f'{part}_audio_to_generate'] = len(audio_jobs[part]) + (
            len(pending) if not apply else 0
        )
        for status in ('ready', 'failed', 'pending'):
            summary[f'{part}_audio_{status}'] = 0
        if not apply:
            continue
        for completed, (row_number, card_id) in enumerate(audio_jobs[part], 1):
            try:
                result = api.generate_audio(card_id, part)
            except ApiError as error:
                raise ApiError(
                    f'Failed to generate {part} audio for workbook row {row_number}: {error}'
                ) from error
            status = result['audioStatus']
            summary[f'{part}_audio_{status}'] += 1
            if on_audio_progress:
                on_audio_progress(part, completed, len(audio_jobs[part]), row_number, status)
    return summary


def _build_parser() -> argparse.ArgumentParser:
    default_file = (
        Path(__file__).resolve().parents[1]
        / 'outputs'
        / 'translated-idioms'
        / 'English_Idioms_EN-RU.xlsx'
    )
    parser = argparse.ArgumentParser(
        description='Preview or import translated phrasal-verb cards into Wordwise.'
    )
    parser.add_argument('--file', type=Path, default=default_file, help='Source XLSX workbook')
    parser.add_argument('--deck-id', default=DEFAULT_DECK_ID, help='Destination deck UUID')
    parser.add_argument(
        '--api-url',
        default=os.environ.get('WORDWISE_API_URL', DEFAULT_API_URL),
        help=f'Wordwise server root URL (default: {DEFAULT_API_URL})',
    )
    parser.add_argument(
        '--origin',
        default=os.environ.get('WORDWISE_ORIGIN', DEFAULT_ORIGIN),
        help=f'Allowed frontend Origin (default: {DEFAULT_ORIGIN})',
    )
    parser.add_argument(
        '--apply', action='store_true', help='Create missing cards; without this flag only preview'
    )
    parser.add_argument(
        '--generate-example-audio',
        action='store_true',
        help='Generate example audio for source cards whose audio is not ready',
    )
    parser.add_argument(
        '--generate-word-audio',
        action='store_true',
        help='Generate phrasal-verb audio for source cards whose audio is not ready',
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    args = _build_parser().parse_args(argv)
    try:
        cards = read_workbook(args.file)
        if not cards:
            raise ValueError('Workbook contains no cards')
        email = os.environ.get('WORDWISE_EMAIL') or input('Wordwise email: ').strip()
        password = os.environ.get('WORDWISE_PASSWORD') or getpass.getpass('Wordwise password: ')
        api = WordwiseApi(args.api_url, args.origin)
        api.login(email, password)

        def show_audio_progress(part, completed, total, row_number, status):
            label = 'пример' if part == 'example' else 'фразовый глагол'
            status_label = {
                'ready': 'готово',
                'failed': 'ошибка генерации',
                'pending': 'ожидает генерации',
            }[status]
            print(
                f'Аудио: {completed}/{total}, {label}, строка {row_number} — {status_label}'
            )

        summary = run_import(
            api,
            args.deck_id,
            cards,
            apply=args.apply,
            generate_example_audio=args.generate_example_audio,
            generate_word_audio=args.generate_word_audio,
            on_audio_progress=show_audio_progress,
        )
    except (ApiError, OSError, ValueError, zipfile.BadZipFile) as error:
        print(f'Error: {error}', file=sys.stderr)
        return 1

    mode = 'APPLY' if args.apply else 'DRY-RUN'
    print(
        f'{mode}: source={summary["source_count"]}, '
        f'already in deck={summary["existing_count"]}, '
        f'duplicate source rows={summary["duplicate_count"]}, '
        f'new={summary["to_create"]}, created={summary["created"]}'
    )
    if not args.apply and summary['to_create']:
        print('No cards were written. Re-run with --apply to import them.')
    for part, flag in (
        ('example', args.generate_example_audio),
        ('word', args.generate_word_audio),
    ):
        if not flag:
            continue
        label = 'example' if part == 'example' else 'word'
        if args.apply:
            print(
                f'{label} audio ready={summary[f"{part}_audio_ready"]}, '
                f'failed={summary[f"{part}_audio_failed"]}, '
                f'pending={summary[f"{part}_audio_pending"]}'
            )
        else:
            print(
                f'{label} audio to generate='
                f'{summary[f"{part}_audio_to_generate"]}; no audio was generated'
            )
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
