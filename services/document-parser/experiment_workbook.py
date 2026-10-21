"""Render saved, provenance-labelled planning records as a dynamic XLSX.

Uses the same deployed openpyxl runtime as measurement_workbook.py. No model
calls, arbitrary paths, macros or formulas are accepted from generated text.
"""
import io
import json
import re
import sys

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter


def literal(cell, value):
    if isinstance(value, str):
        value = re.sub(r"[\x00-\x08\x0b-\x0c\x0e-\x1f]", "", value)[:32767]
        cell.value = value
        cell.data_type = "s"  # '=...', hyperlinks and formula-like names stay text.
    else:
        cell.value = value
    cell.alignment = Alignment(vertical="top", wrap_text=True)


def table(sheet, headers, rows, widths=None):
    sheet.sheet_view.showGridLines = False
    sheet.freeze_panes = "C2"
    for index, header in enumerate(headers, 1):
        cell = sheet.cell(1, index)
        literal(cell, header)
        cell.font = Font(name="Arial", size=11, bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="245B70")
        sheet.column_dimensions[get_column_letter(index)].width = (widths or [26] * len(headers))[index - 1]
    sheet.row_dimensions[1].height = 34
    for row_index, values in enumerate(rows, 2):
        for col_index, value in enumerate(values, 1):
            cell = sheet.cell(row_index, col_index)
            literal(cell, value)
            cell.font = Font(name="Arial", size=11, color="233743")
            if isinstance(value, (int, float)):
                cell.number_format = "0.######"
            if row_index % 2 == 0:
                cell.fill = PatternFill("solid", fgColor="F0F5F7")
            if value in ("待确认", "待核对", "结构待确认", "未指定"):
                cell.fill = PatternFill("solid", fgColor="FFF0CD")
        sheet.row_dimensions[row_index].height = 64
    sheet.auto_filter.ref = sheet.dimensions
    sheet.sheet_properties.pageSetUpPr.fitToPage = True
    sheet.page_setup.orientation = "landscape"
    sheet.page_setup.paperSize = sheet.PAPERSIZE_A3
    sheet.page_setup.fitToWidth = 1
    sheet.page_setup.fitToHeight = 0
    sheet.print_title_rows = "1:1"


def build(data):
    if len(data["columns"]) > 100 or len(data["rows"]) > 100:
        raise ValueError("Workbook exceeds the planning export limit")
    book = Workbook()
    book.properties.title = str(data["title"])[:200]
    book.properties.subject = f"Research planning draft v{data['version']}"
    sheet = book.active
    sheet.title = "实验方案"
    table(sheet, [c["title"] for c in data["columns"]], [r["values"] for r in data["rows"]], [c["width"] for c in data["columns"]])
    for row_index, row in enumerate(data["rows"], 2):
        for col_index, note in enumerate(row["comments"], 1):
            if note:
                sheet.cell(row_index, col_index).comment = Comment(note[:12000], "AutoResearch")
    provenance = book.create_sheet("依据与待确认")
    table(provenance, data["provenance"][0], data["provenance"][1:], [14, 24, 30, 16, 26, 45, 60, 55])
    for note in data["notes"]:
        row = provenance.max_row + 2
        literal(provenance.cell(row, 1), note)
        provenance.merge_cells(start_row=row, start_column=1, end_row=row, end_column=8)
        provenance.row_dimensions[row].height = 34
    if data["controls"]:
        controls = book.create_sheet("机理对照")
        table(controls, ["对照目的", "改变的因素", "预期观察", "竞争解释的观察", "如何判别", "限制"], data["controls"], [32, 38, 38, 38, 42, 42])
    output = io.BytesIO()
    book.save(output)
    return output.getvalue()


if __name__ == "__main__":
    payload = json.loads(sys.stdin.buffer.read(2 * 1024 * 1024 + 1))
    sys.stdout.buffer.write(build(payload))
