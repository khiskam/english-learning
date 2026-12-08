import http.cookiejar
import json
import os
import re
import threading
import unittest
from contextlib import redirect_stderr, redirect_stdout
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import StringIO
from unittest.mock import patch
from types import SimpleNamespace
from urllib.request import Request
import zipfile
from xml.sax.saxutils import escape
from pathlib import Path
from tempfile import TemporaryDirectory

from scripts.import_phrasal_verbs import (
    ApiError,
    LoopbackSecureCookiePolicy,
    WordwiseApi,
    main,
    normalize_key,
    read_workbook,
    run_import,
)


NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
NS_PKG = 'http://schemas.openxmlformats.org/package/2006/relationships'


def make_workbook(path: Path, headers: list[str], data_rows: list[list[str]], inline: bool = False) -> None:
    shared = [] if inline else headers + [value for row in data_rows for value in row]
    values = []
    for value in shared:
        values.append(f'<si><t>{escape(value)}</t></si>')
    shared_xml = f'<sst xmlns="{NS_MAIN}" count="{len(shared)}" uniqueCount="{len(shared)}">{"".join(values)}</sst>'
    rows = []
    row_values = [headers, *data_rows]
    for row_num, row in enumerate(row_values, 1):
        cells = []
        for col_num, value in enumerate(row):
            col = chr(ord('A') + col_num)
            if inline:
                cells.append(f'<c r="{col}{row_num}" t="inlineStr"><is><t>{escape(value)}</t></is></c>')
            else:
                idx = shared.index(value)
                cells.append(f'<c r="{col}{row_num}" t="s"><v>{idx}</v></c>')
        rows.append(f'<row r="{row_num}">{"".join(cells)}</row>')
    sheet_xml = f'<worksheet xmlns="{NS_MAIN}"><sheetData>{"".join(rows)}</sheetData></worksheet>'
    workbook_xml = f'<workbook xmlns="{NS_MAIN}" xmlns:r="{NS_REL}"><sheets><sheet name="Cards" sheetId="1" r:id="rId1"/></sheets></workbook>'
    shared_relationship = '' if inline else f'<Relationship Id="rId2" Type="{NS_REL}/sharedStrings" Target="sharedStrings.xml"/>'
    rels_xml = f'<Relationships xmlns="{NS_PKG}"><Relationship Id="rId1" Type="{NS_REL}/worksheet" Target="worksheets/sheet1.xml"/>{shared_relationship}</Relationships>'
    with zipfile.ZipFile(path, 'w') as archive:
        archive.writestr('xl/workbook.xml', workbook_xml)
        archive.writestr('xl/_rels/workbook.xml.rels', rels_xml)
        if not inline:
            archive.writestr('xl/sharedStrings.xml', shared_xml)
        archive.writestr('xl/worksheets/sheet1.xml', sheet_xml)


class ImportPhasalVerbWorkbookTests(unittest.TestCase):
    def test_maps_expected_headers_to_api_fields(self):
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'cards.xlsx'
            make_workbook(
                path,
                ['Выражение', 'Перевод', 'Описание на английском', 'Пример'],
                [['call off', 'отменить', 'to cancel an event', 'They called off the meeting.']],
            )
            self.assertEqual(
                read_workbook(path),
                [{
                    'word': 'call off',
                    'translation': 'отменить',
                    'definition': 'to cancel an event',
                    'exampleEn': 'They called off the meeting.',
                    '_source_row': '2',
                }],
            )

    def test_rejects_noncanonical_expression_headers(self):
        for header in ('', 'Идиома', 'Фразовый глагол', 'Коллокация', 'Word'):
            with self.subTest(header=header), TemporaryDirectory() as temp:
                path = Path(temp) / 'cards.xlsx'
                make_workbook(path, [header, 'Перевод', 'Описание на английском', 'Пример'], [])
                with self.assertRaisesRegex(ValueError, 'column 1.*Выражение'):
                    read_workbook(path)

    def test_preserves_duplicate_source_rows_for_import_summary(self):
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'cards.xlsx'
            make_workbook(
                path,
                ['Выражение', 'Перевод', 'Описание на английском', 'Пример'],
                [
                    ['', '', '', ''],
                    ['  CALL   OFF ', 'Отменить', 'to cancel an event', 'They called off the match.'],
                    ['call off', ' отменить ', 'to cancel something', 'We called off the trip.'],
                ],
            )
            cards = read_workbook(path)
            self.assertEqual(len(cards), 2)
            self.assertEqual(cards[0]['word'], 'CALL   OFF')
            self.assertEqual([card['_source_row'] for card in cards], ['3', '4'])
            self.assertEqual(normalize_key('  CALL   OFF ', ' Отменить '), ('call off', 'отменить'))

    def test_rejects_partial_rows_missing_required_fields_with_excel_row(self):
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'cards.xlsx'
            make_workbook(
                path,
                ['Выражение', 'Перевод', 'Описание на английском', 'Пример'],
                [['call off', '', 'to cancel an event', 'They called off the meeting.']],
            )
            with self.assertRaisesRegex(ValueError, 'row 2.*Перевод'):
                read_workbook(path)

    def test_rejects_reordered_headers(self):
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'cards.xlsx'
            make_workbook(
                path,
                ['Перевод', 'Выражение', 'Описание на английском', 'Пример'],
                [['отменить', 'call off', 'to cancel an event', 'They called off the meeting.']],
            )
            with self.assertRaisesRegex(ValueError, 'column 1.*Выражение'):
                read_workbook(path)

    def test_rejects_missing_expected_headers(self):
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'cards.xlsx'
            make_workbook(path, ['Выражение', 'Translation', 'Definition', 'Example'], [])
            with self.assertRaisesRegex(ValueError, 'column 2.*Перевод'):
                read_workbook(path)

    def test_rejects_field_over_api_limit(self):
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'cards.xlsx'
            make_workbook(
                path,
                ['Выражение', 'Перевод', 'Описание на английском', 'Пример'],
                [['go on', 'продолжать', 'to continue', 'x' * 1001]],
            )
            with self.assertRaisesRegex(ValueError, 'row 2.*1000'):
                read_workbook(path)

    def test_reads_inline_string_cells(self):
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'inline.xlsx'
            make_workbook(
                path,
                ['Выражение', 'Перевод', 'Описание на английском', 'Пример'],
                [['come across', 'случайно встретить', 'to find or meet by chance', 'I came across an old photo.']],
                inline=True,
            )
            cards = read_workbook(path)
            self.assertEqual(cards[0]['word'], 'come across')
            self.assertEqual(cards[0]['_source_row'], '2')

    def test_rejects_malformed_xlsx(self):
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'broken.xlsx'
            path.write_text('not a zip file')
            with self.assertRaises((ValueError, zipfile.BadZipFile)):
                read_workbook(path)


class WordwiseApiTests(unittest.TestCase):
    def setUp(self):
        self.state = {
            'cards': [],
            'created': [],
            'list_requests': [],
            'mutations_ok': [],
            'fail_word': None,
            'truncate_word': None,
            'truncate_error_word': None,
            'attempted_words': [],
            'created_records': [],
            'generated_audio': [],
            'audio_result': 'ready',
            'missing_deck': False,
            'requests': [],
        }
        state = self.state

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, format, *args):
                pass

            def send_json(self, status, body, headers=None):
                payload = json.dumps(body).encode()
                self.send_response(status)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(payload)))
                for name, value in (headers or []):
                    self.send_header(name, value)
                self.end_headers()
                self.wfile.write(payload)

            def has_cookie(self, name, value):
                return f'{name}={value}' in self.headers.get('Cookie', '')

            def do_GET(self):
                state['requests'].append(('GET', self.path))
                if self.path == '/api/auth/csrf':
                    return self.send_json(200, {'token': 'csrf-test'}, [
                        ('Set-Cookie', 'csrf_token=csrf-test; Path=/api; Secure; HttpOnly; SameSite=Lax'),
                    ])
                if self.path == '/api/decks/deck-test':
                    if not self.has_cookie('access_token', 'access-test'):
                        return self.send_json(401, {'code': 'UNAUTHORIZED'})
                    if state['missing_deck']:
                        return self.send_json(404, {'code': 'DECK_NOT_FOUND'})
                    return self.send_json(200, {'id': 'deck-test', 'name': 'Test'})
                if self.path.startswith('/api/cards?'):
                    if not self.has_cookie('access_token', 'access-test'):
                        return self.send_json(401, {'code': 'UNAUTHORIZED'})
                    from urllib.parse import parse_qs, urlsplit
                    query = parse_qs(urlsplit(self.path).query)
                    page = int(query['page'][0])
                    page_size = int(query['pageSize'][0])
                    state['list_requests'].append((page, page_size))
                    cards = state['cards'] + state['created_records']
                    start = (page - 1) * page_size
                    return self.send_json(200, {
                        'items': cards[start:start + page_size],
                        'page': page,
                        'pageSize': page_size,
                        'total': len(cards),
                    })
                return self.send_json(404, {'code': 'NOT_FOUND'})

            def do_POST(self):
                state['requests'].append(('POST', self.path))
                origin_ok = self.headers.get('Origin') == 'http://localhost:5173'
                csrf_ok = (
                    self.headers.get('x-csrf-token') == 'csrf-test'
                    and self.has_cookie('csrf_token', 'csrf-test')
                )
                if self.path == '/api/auth/login':
                    state['mutations_ok'].append(origin_ok and csrf_ok)
                    if not origin_ok or not csrf_ok:
                        return self.send_json(403, {'code': 'CSRF_REJECTED'})
                    return self.send_json(200, {'user': {'id': 'user-test'}}, [
                        ('Set-Cookie', 'access_token=access-test; Path=/api; Secure; HttpOnly; SameSite=Lax'),
                        ('Set-Cookie', 'refresh_token=refresh-test; Path=/api/auth; Secure; HttpOnly; SameSite=Lax'),
                    ])
                audio_match = re.fullmatch(r'/api/cards/([^/]+)/audio/generate/(word|example)', self.path)
                if audio_match:
                    auth_ok = self.has_cookie('access_token', 'access-test')
                    state['mutations_ok'].append(origin_ok and csrf_ok and auth_ok)
                    if not origin_ok or not csrf_ok or not auth_ok:
                        return self.send_json(403, {'code': 'CSRF_REJECTED'})
                    card_id, part = audio_match.groups()
                    state['generated_audio'].append((card_id, part))
                    return self.send_json(200, {
                        'audioStatus': state['audio_result'],
                        'audioRevision': 1,
                    })
                if self.path == '/api/cards':
                    auth_ok = self.has_cookie('access_token', 'access-test')
                    state['mutations_ok'].append(origin_ok and csrf_ok and auth_ok)
                    if not origin_ok or not csrf_ok or not auth_ok:
                        return self.send_json(403, {'code': 'CSRF_REJECTED'})
                    length = int(self.headers.get('Content-Length', '0'))
                    card = json.loads(self.rfile.read(length))
                    state['attempted_words'].append(card['word'])
                    if card['word'] == state['truncate_error_word']:
                        payload = json.dumps({'code': 'INVALID_CARD'}).encode()
                        self.send_response(400)
                        self.send_header('Content-Type', 'application/json')
                        self.send_header('Content-Length', str(len(payload) + 20))
                        self.end_headers()
                        self.wfile.write(payload[:5])
                        self.wfile.flush()
                        self.close_connection = True
                        self.connection.close()
                        return
                    if card['word'] == state['truncate_word']:
                        state['created'].append(card)
                        payload = json.dumps({'id': 'created-but-truncated', **card}).encode()
                        self.send_response(201)
                        self.send_header('Content-Type', 'application/json')
                        self.send_header('Content-Length', str(len(payload) + 20))
                        self.end_headers()
                        self.wfile.write(payload[:5])
                        self.wfile.flush()
                        self.close_connection = True
                        self.connection.close()
                        return
                    if card['word'] == state['fail_word']:
                        return self.send_json(400, {'code': 'INVALID_CARD', 'message': 'Rejected'})
                    state['created'].append(card)
                    record = {
                        'id': f'new-{len(state["created"])}',
                        **card,
                        'audioStatus': 'pending',
                        'wordAudioStatus': 'pending',
                    }
                    state['created_records'].append(record)
                    return self.send_json(201, record)
                return self.send_json(404, {'code': 'NOT_FOUND'})

        self.server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base_url = f'http://127.0.0.1:{self.server.server_port}'
        self.api = WordwiseApi(self.base_url, 'http://localhost:5173')
        self.api.login('user@example.test', 'secret')
        self.state['requests'].clear()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)

    @staticmethod
    def card(word, translation, row='2'):
        return {
            'word': word,
            'translation': translation,
            'definition': 'meaning',
            'exampleEn': 'An example sentence.',
            '_source_row': row,
        }

    def test_loopback_secure_cookie_policy_allows_only_plain_http_loopback(self):
        policy = LoopbackSecureCookiePolicy()
        secure_cookie = SimpleNamespace(secure=True)
        self.assertTrue(policy.return_ok_secure(secure_cookie, Request('http://localhost/api')))
        self.assertTrue(policy.return_ok_secure(secure_cookie, Request('http://127.0.0.1/api')))
        self.assertFalse(policy.return_ok_secure(secure_cookie, Request('http://example.com/api')))
        self.assertTrue(policy.return_ok_secure(secure_cookie, Request('https://example.com/api')))

    def test_login_and_create_card_use_csrf_origin_and_cookie(self):
        self.api.create_card({'deckId': 'deck-test', 'word': 'go on', 'translation': 'продолжать', 'exampleEn': 'Go on.'})
        self.assertEqual(self.state['mutations_ok'], [True, True])
        self.assertEqual(self.state['created'][0]['word'], 'go on')

    def test_lists_all_cards_in_pages_of_one_hundred(self):
        self.state['cards'] = [
            {'word': f'word {index}', 'translation': 'x'}
            for index in range(101)
        ]
        cards = self.api.list_cards('deck-test')
        self.assertEqual(len(cards), 101)
        self.assertEqual(self.state['list_requests'], [(1, 100), (2, 100)])

    def test_dry_run_skips_existing_and_repeated_source_keys_without_posts(self):
        self.state['cards'] = [{'word': 'call off', 'translation': 'отменить'}]
        cards = [
            self.card('call off', 'отменить', '2'),
            self.card('look into', 'расследовать', '3'),
            self.card(' LOOK   INTO ', 'РАССЛЕДОВАТЬ', '4'),
        ]
        summary = run_import(self.api, 'deck-test', cards, apply=False)
        self.assertEqual(summary, {
            'source_count': 3,
            'existing_count': 1,
            'duplicate_count': 1,
            'to_create': 1,
            'created': 0,
        })
        self.assertEqual(self.state['created'], [])

    def test_apply_posts_only_missing_cards_without_internal_row_metadata(self):
        self.state['cards'] = [{'word': 'call off', 'translation': 'отменить'}]
        summary = run_import(self.api, 'deck-test', [
            self.card('call off', 'отменить', '2'),
            self.card('look into', 'расследовать', '3'),
        ], apply=True)
        self.assertEqual(summary['created'], 1)
        self.assertEqual(len(self.state['created']), 1)
        self.assertEqual(self.state['created'][0], {
            'deckId': 'deck-test',
            'word': 'look into',
            'translation': 'расследовать',
            'definition': 'meaning',
            'exampleEn': 'An example sentence.',
        })
        repeated_summary = run_import(self.api, 'deck-test', [
            self.card('call off', 'отменить', '2'),
            self.card('look into', 'расследовать', '3'),
        ], apply=True)
        self.assertEqual(repeated_summary['created'], 0)
        self.assertEqual(len(self.state['created']), 1)

    def test_example_audio_is_generated_only_when_requested(self):
        summary = run_import(
            self.api,
            'deck-test',
            [self.card('go on', 'продолжать', '7')],
            apply=True,
            generate_example_audio=True,
        )
        self.assertEqual(self.state['generated_audio'], [('new-1', 'example')])
        self.assertEqual(summary['example_audio_ready'], 1)
        self.assertNotIn('word_audio_ready', summary)

    def test_word_audio_is_generated_only_when_requested(self):
        run_import(
            self.api,
            'deck-test',
            [self.card('go on', 'продолжать', '7')],
            apply=True,
            generate_word_audio=True,
        )
        self.assertEqual(self.state['generated_audio'], [('new-1', 'word')])

    def test_audio_flags_cover_pending_source_cards_and_new_cards(self):
        self.state['cards'] = [{
            'id': 'existing-1',
            'word': 'call off',
            'translation': 'отменить',
            'audioStatus': 'ready',
            'wordAudioStatus': 'pending',
        }]
        summary = run_import(
            self.api,
            'deck-test',
            [
                self.card('call off', 'отменить', '2'),
                self.card('look into', 'расследовать', '3'),
            ],
            apply=True,
            generate_example_audio=True,
            generate_word_audio=True,
        )
        self.assertEqual(
            self.state['generated_audio'],
            [('new-1', 'example'), ('existing-1', 'word'), ('new-1', 'word')],
        )
        self.assertEqual(summary['example_audio_ready'], 1)
        self.assertEqual(summary['word_audio_ready'], 2)

    def test_audio_dry_run_reports_work_without_creating_cards_or_audio(self):
        summary = run_import(
            self.api,
            'deck-test',
            [self.card('go on', 'продолжать', '7')],
            apply=False,
            generate_example_audio=True,
            generate_word_audio=True,
        )
        self.assertEqual(summary['example_audio_to_generate'], 1)
        self.assertEqual(summary['word_audio_to_generate'], 1)
        self.assertEqual(self.state['created'], [])
        self.assertEqual(self.state['generated_audio'], [])

    def test_failed_tts_status_is_reported_without_stopping_other_parts(self):
        self.state['audio_result'] = 'failed'
        summary = run_import(
            self.api,
            'deck-test',
            [self.card('go on', 'продолжать', '7')],
            apply=True,
            generate_example_audio=True,
            generate_word_audio=True,
        )
        self.assertEqual(summary['example_audio_failed'], 1)
        self.assertEqual(summary['word_audio_failed'], 1)
        self.assertEqual(self.state['generated_audio'], [('new-1', 'example'), ('new-1', 'word')])

    def test_missing_deck_aborts_before_any_card_post(self):
        self.state['missing_deck'] = True
        with self.assertRaises(ApiError):
            run_import(self.api, 'deck-test', [self.card('go on', 'продолжать')], apply=True)
        self.assertEqual(self.state['created'], [])

    def test_api_failure_reports_source_row_and_stops_later_posts(self):
        self.state['fail_word'] = 'look into'
        cards = [
            self.card('go on', 'продолжать', '2'),
            self.card('look into', 'расследовать', '18'),
            self.card('turn down', 'отклонить', '19'),
        ]
        with self.assertRaisesRegex(ApiError, 'row 18'):
            run_import(self.api, 'deck-test', cards, apply=True)
        self.assertEqual([card['word'] for card in self.state['created']], ['go on'])

    def test_truncated_success_response_reports_row_and_stops_without_retry(self):
        self.state['truncate_word'] = 'look into'
        cards = [
            self.card('go on', 'продолжать', '2'),
            self.card('look into', 'расследовать', '18'),
            self.card('turn down', 'отклонить', '19'),
        ]
        with self.assertRaisesRegex(ApiError, 'row 18'):
            run_import(self.api, 'deck-test', cards, apply=True)
        self.assertEqual(self.state['attempted_words'], ['go on', 'look into'])

    def test_truncated_error_response_reports_row_and_stops_without_retry(self):
        self.state['truncate_error_word'] = 'look into'
        cards = [
            self.card('go on', 'продолжать', '2'),
            self.card('look into', 'расследовать', '18'),
            self.card('turn down', 'отклонить', '19'),
        ]
        with self.assertRaisesRegex(ApiError, 'row 18'):
            run_import(self.api, 'deck-test', cards, apply=True)
        self.assertEqual(self.state['attempted_words'], ['go on', 'look into'])

    def test_cli_defaults_to_dry_run(self):
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'cards.xlsx'
            make_workbook(
                path,
                ['Выражение', 'Перевод', 'Описание на английском', 'Пример'],
                [['go on', 'продолжать', 'to continue', 'Go on.']],
            )
            with patch.dict(os.environ, {
                'WORDWISE_EMAIL': 'user@example.test',
                'WORDWISE_PASSWORD': 'secret',
            }):
                output = StringIO()
                with redirect_stdout(output):
                    exit_code = main([
                        '--file', str(path), '--deck-id', 'deck-test',
                        '--api-url', self.base_url, '--origin', 'http://localhost:5173',
                    ])
            self.assertEqual(exit_code, 0)
            self.assertIn('dry-run', output.getvalue().casefold())
            self.assertEqual(self.state['created'], [])

    def test_cli_apply_can_generate_example_audio(self):
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'cards.xlsx'
            make_workbook(
                path,
                ['Выражение', 'Перевод', 'Описание на английском', 'Пример'],
                [['go on', 'продолжать', 'to continue', 'Go on.']],
            )
            with patch.dict(os.environ, {
                'WORDWISE_EMAIL': 'user@example.test',
                'WORDWISE_PASSWORD': 'secret',
            }):
                output = StringIO()
                with redirect_stdout(output):
                    exit_code = main([
                        '--file', str(path), '--deck-id', 'deck-test',
                        '--api-url', self.base_url, '--origin', 'http://localhost:5173',
                        '--apply', '--generate-example-audio',
                    ])
            self.assertEqual(exit_code, 0)
            self.assertEqual(self.state['generated_audio'], [('new-1', 'example')])
            self.assertIn('example audio ready=1', output.getvalue())

    def test_cli_rejects_reordered_headers_before_any_api_request(self):
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'reordered.xlsx'
            make_workbook(
                path,
                ['Перевод', 'Выражение', 'Описание на английском', 'Пример'],
                [['отменить', 'call off', 'to cancel an event', 'They called off the meeting.']],
            )
            with patch.dict(os.environ, {
                'WORDWISE_EMAIL': 'user@example.test',
                'WORDWISE_PASSWORD': 'secret',
            }):
                with redirect_stdout(StringIO()), redirect_stderr(StringIO()):
                    exit_code = main([
                        '--file', str(path), '--deck-id', 'deck-test',
                        '--api-url', self.base_url, '--origin', 'http://localhost:5173', '--apply',
                    ])
            self.assertEqual(exit_code, 1)
            self.assertEqual(self.state['requests'], [])

    def test_cli_counts_duplicate_rows_from_the_workbook(self):
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'duplicates.xlsx'
            make_workbook(
                path,
                ['Выражение', 'Перевод', 'Описание на английском', 'Пример'],
                [
                    ['go on', 'продолжать', 'to continue', 'Go on.'],
                    [' GO   ON ', 'ПРОДОЛЖАТЬ', 'to carry on', 'Please go on.'],
                ],
            )
            with patch.dict(os.environ, {
                'WORDWISE_EMAIL': 'user@example.test',
                'WORDWISE_PASSWORD': 'secret',
            }):
                output = StringIO()
                with redirect_stdout(output):
                    exit_code = main([
                        '--file', str(path), '--deck-id', 'deck-test',
                        '--api-url', self.base_url, '--origin', 'http://localhost:5173',
                    ])
            self.assertEqual(exit_code, 0)
            self.assertIn('source=2', output.getvalue())
            self.assertIn('duplicate source rows=1', output.getvalue())
            self.assertIn('new=1', output.getvalue())
            self.assertEqual(self.state['created'], [])

    def test_cli_apply_flag_posts_cards(self):
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'cards.xlsx'
            make_workbook(
                path,
                ['Выражение', 'Перевод', 'Описание на английском', 'Пример'],
                [['go on', 'продолжать', 'to continue', 'Go on.']],
            )
            with patch.dict(os.environ, {
                'WORDWISE_EMAIL': 'user@example.test',
                'WORDWISE_PASSWORD': 'secret',
            }):
                with redirect_stdout(StringIO()):
                    exit_code = main([
                        '--file', str(path), '--deck-id', 'deck-test',
                        '--api-url', self.base_url, '--origin', 'http://localhost:5173', '--apply',
                    ])
            self.assertEqual(exit_code, 0)
            self.assertEqual(len(self.state['created']), 1)
            self.assertEqual(self.state['generated_audio'], [])


if __name__ == '__main__':
    unittest.main()
