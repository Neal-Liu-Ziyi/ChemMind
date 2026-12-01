"""Grouped laboratory intake: source binding, unit safety and row conservation."""
import base64
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import sys
import unittest

from openpyxl import Workbook

ROOT = Path(__file__).resolve().parents[1]
PARSER = ROOT / 'services/document-parser/experimental_workbook.py'


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


parser = load_module('experimental_workbook', PARSER)
grouped = load_module('grouped_experimental_workbook', PARSER.with_name('grouped_experimental_workbook.py'))


def workbook():
    book = Workbook()
    book.remove(book.active)
    for name in grouped.TABLE_SHEETS:
        sheet = book.create_sheet(name)
        sheet.append([name])
        sheet.append(['Synthetic fixture; no research data'])
        sheet.append(grouped.HEADERS)
    raw = book.create_sheet('原字段')
    raw.append(['原字段'])
    raw.append(['Fixture source cells'])
    raw.append(grouped.RAW_HEADERS)
    return book


def add_record(book, *, sheet='同原料条件', experiment='CFC1-PL14-W1', value=.61,
               source_file='磺酰叠氮产率总结新1.xlsx', source_sheet='Sheet1', source_row=53,
               original_value=None, number_format='General', group='AZ3-01',
               reaction='磺酰叠氮 · 三组分', yield_column='L', id_column='A',
               yield_header='NMR-Yield', conditions=None, original_fields=True):
    values = [group, 1, reaction, experiment, 'DCE', 'Cat', 'L1', None, None,
              'blue', None, 'rt', 24, value, '粗核磁', 'C(C)O', 'CN', 'C=C',
              .02, .05, None, None, .005, .25, None, source_sheet, source_row, source_file, None]
    if conditions:
        for name, item in conditions.items():
            values[grouped.CONDITION_COLUMNS[name] - 1] = item
    book[sheet].append(values)
    book[sheet].cell(book[sheet].max_row, 14).number_format = number_format
    if original_fields:
        original_value = value if original_value is None else original_value
        for column, header, item in [(id_column, 'No.', experiment), (yield_column, yield_header, original_value)]:
            book['原字段'].append([reaction, experiment, source_sheet, source_row,
                                  f'{column}{source_row}', header, item, source_file])


def payload(book):
    target = io.BytesIO()
    book.save(target)
    return {'filename': 'grouped-fixture.xlsx', 'base64': base64.b64encode(target.getvalue()).decode()}


class GroupedWorkbookTests(unittest.TestCase):
    def test_verified_section_units_zero_and_provenance(self):
        book = workbook()
        add_record(book)
        add_record(book, experiment='CFC1-PL14-W2', value=0, source_row=54)
        result = parser.parse(payload(book))
        self.assertEqual([r['yieldPercent'] for r in result['rows']], [61, 0])
        row = result['rows'][0]
        self.assertEqual(row['section'], 'azide:52:PL14')
        self.assertEqual(row['originalSection'], 'azide:52')
        self.assertEqual(row['yieldUnitBasis'], 'reviewed-profile:azide:52')
        self.assertEqual(row['originalYieldCell'], 'L53')
        self.assertEqual(row['yieldCell'], 'N4')
        self.assertEqual(row['sourceSheet'], '同原料条件')
        self.assertEqual(row['sourceRow'], 4)
        self.assertEqual(row['substrate1Smiles'], 'CCO')
        self.assertEqual(row['yieldMethod'], 'NMR')
        self.assertEqual(row['schemaVersion'], 'chemistry-final-v1')
        self.assertEqual(result['provenance']['schemaVersion'], 'chemistry-grouped-v1')
        self.assertEqual(len(row['sourceHash']), 64)
        self.assertIn('L53', row['originalRawFields'])
        self.assertEqual(json.loads(row['rawCells'])['N'], .61)
        self.assertEqual(result['provenance']['originalFieldCount'], 4)

    def test_unknown_source_never_guesses_unit_from_magnitude(self):
        book = workbook()
        for i, value in enumerate([.61, 61, 0], 1):
            add_record(book, experiment=f'CFC1-PL14-W{i}', source_row=52 + i,
                       value=value, source_file='unreviewed.xlsx')
        rows = parser.parse(payload(book))['rows']
        self.assertTrue(all(r['yieldUnit'] == 'unknown' for r in rows))
        self.assertTrue(all(r['yieldPercent'] is None for r in rows))
        self.assertTrue(all(r['yieldReviewReason'] == 'yield-unit-unverified' for r in rows))

    def test_explicit_percent_format_and_text_do_not_need_magnitude_guess(self):
        book = workbook()
        add_record(book, value=.42, number_format='0%', source_file='unreviewed.xlsx')
        add_record(book, experiment='CFC1-PL14-W2', source_row=54,
                   value='14%', source_file='unreviewed.xlsx')
        rows = parser.parse(payload(book))['rows']
        self.assertEqual([r['yieldPercent'] for r in rows], [42, 14])
        self.assertEqual([r['yieldUnitBasis'] for r in rows], ['excel-percent-format', 'explicit-percent-text'])

    def test_source_disagreement_is_preserved_and_excluded(self):
        book = workbook()
        add_record(book, value=.61, original_value=.17)
        row = parser.parse(payload(book))['rows'][0]
        self.assertIsNone(row['yieldPercent'])
        self.assertEqual(row['yieldRaw'], '0.61')
        self.assertEqual(row['originalYieldRaw'], '0.17')
        self.assertEqual(row['yieldReviewReason'], 'grouped-yield-differs-from-original')

    def test_literal_percent_glyph_is_not_an_excel_scaling_operator(self):
        book = workbook()
        for i, fmt in enumerate(['0"%"', '0\\%'], 1):
            add_record(book, experiment=f'CFC1-PL14-W{i}', source_row=52 + i,
                       value=.42, number_format=fmt, source_file='unreviewed.xlsx')
        rows = parser.parse(payload(book))['rows']
        self.assertTrue(all(row['yieldUnit'] == 'unknown' for row in rows))
        self.assertTrue(all(row['yieldPercent'] is None for row in rows))

    def test_qualified_out_of_range_and_formula_yields_are_not_measurements(self):
        book = workbook()
        for i, value in enumerate(['102不确定', 1.02, '=1/2'], 1):
            add_record(book, experiment=f'CFC1-PL14-W{i}', source_row=52 + i, value=value)
        rows = parser.parse(payload(book))['rows']
        self.assertTrue(all(r['yieldPercent'] is None and r['yieldStatus'] == 'needs-review' for r in rows))
        self.assertEqual(rows[0]['yieldRaw'], '102不确定')
        self.assertEqual(rows[1]['yieldReviewReason'], 'yield-outside-0-100-percent')
        self.assertEqual(rows[2]['yieldReviewReason'], 'yield-formula-needs-review')
        self.assertEqual(json.loads(rows[2]['rawFormulas'])['N'], '=1/2')
        self.assertEqual(json.loads(rows[2]['originalRawFields'])[1]['formula'], '=1/2')

    def test_duplicates_remain_flagged_without_dropping_source_rows(self):
        book = workbook()
        add_record(book, experiment='W326', value=.82, source_file='汇总.xlsx',
                   source_sheet='PL11-W1-288', source_row=4, group='SC-02',
                   reaction='磺酰氯', yield_column='AB', yield_header='Yield', number_format='0%')
        add_record(book, sheet='单条记录', experiment='W326', value=.82, source_file='汇总.xlsx',
                   source_sheet='PL11-W289-432', source_row=4, group='SC-02',
                   reaction='磺酰氯', yield_column='Z', yield_header='Yield', number_format='0%')
        rows = parser.parse(payload(book))['rows']
        self.assertEqual(len(rows), 2)
        self.assertTrue(all(r['duplicateStatus'] == 'identity-needs-review' for r in rows))
        self.assertEqual(len(set(r['recordId'] for r in rows)), 2)
        self.assertEqual(len(set(r['identity'] for r in rows)), 1)
        self.assertNotEqual(rows[0]['section'], rows[1]['section'])

    def test_full_recorded_conditions_are_retained_without_fill(self):
        book = workbook()
        conditions = {'base': 'K2HPO4', 'additive': 'FeCl2', 'light': 'Blue-side',
                      'wavelength': '450nm', 'catalystEquivalents': .02,
                      'ligandEquivalents': .05, 'baseEquivalents': 2,
                      'additiveEquivalents': .2, 'reactionScale': '0.005 mmol',
                      'volume': '250 uL', 'conditionCode': 'c1', 'time': None}
        add_record(book, conditions=conditions)
        row = parser.parse(payload(book))['rows'][0]
        for field, value in conditions.items():
            self.assertEqual(row[field], '' if value is None else str(value))
        self.assertEqual(row['conditionCompleteness'], 'partial')

    def test_verified_template_header_and_original_cell_uniqueness(self):
        book = workbook()
        add_record(book)
        book['同原料条件']['N3'] = 'Yield'
        with self.assertRaisesRegex(ValueError, '表头'):
            parser.parse(payload(book))
        book['同原料条件']['N3'] = grouped.HEADERS[13]
        book['原字段'].append([c.value for c in book['原字段'][4]])
        with self.assertRaisesRegex(ValueError, '重复定义'):
            parser.parse(payload(book))

    def test_dispatch_rejects_incomplete_and_unknown_sheet_sets(self):
        book = workbook()
        add_record(book)
        book.create_sheet('unmapped experiments')
        with self.assertRaisesRegex(ValueError, '未识别'):
            parser.parse(payload(book))
        book.remove(book['unmapped experiments'])
        book.remove(book['单条记录'])
        with self.assertRaisesRegex(ValueError, '同时包含'):
            parser.parse(payload(book))

    def test_isolated_api_python_invocation_can_resolve_adapter(self):
        book = workbook()
        add_record(book)
        result = subprocess.run([sys.executable, '-I', '-B', str(PARSER)],
                                input=json.dumps(payload(book)), text=True,
                                capture_output=True, check=True)
        self.assertEqual(json.loads(result.stdout)['rows'][0]['yieldPercent'], 61)


if __name__ == '__main__':
    unittest.main()
