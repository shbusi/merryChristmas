"""Build model/revenue_model.xlsx — Chanyang Room 36-month revenue model.

Run: python3 model/build_model.py
All outputs are Excel formulas driven by the Assumptions sheet, so editing an
assumption in Excel recalculates every month.
"""
from pathlib import Path

from openpyxl import Workbook
from openpyxl.chart import LineChart, Reference
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

OUT = Path(__file__).with_name("revenue_model.xlsx")
PINE = "1E5A42"
INPUT_FILL = PatternFill("solid", fgColor="FBF1D9")
HEAD_FILL = PatternFill("solid", fgColor=PINE)
THIN = Side(style="thin", color="D8E1DB")

# (key, label, value, number format, note)
ASSUMPTIONS = [
    ("users0", "시작 개인 유료 구독자 (명)", 500, "#,##0", "런칭 첫 달, 시범 교회 성도 중심"),
    ("user_growth", "개인 구독자 월 성장률", 0.20, "0.0%", "1년차 평균. 이후 감속 반영"),
    ("growth_decay", "성장률 연간 감속 계수", 0.6, "0.00", "매년 성장률에 곱함"),
    ("churn", "개인 구독 월 이탈률", 0.04, "0.0%", ""),
    ("price", "개인 구독료 ($/월)", 6.99, "$#,##0.00", ""),
    ("church0", "시작 교회 단체 구독 (곳)", 10, "#,##0", "미국 내 한인 교회 약 4,000곳 가정"),
    ("church_add", "교회 신규 가입 (곳/월)", 8, "#,##0", ""),
    ("church_churn", "교회 구독 월 이탈률", 0.02, "0.0%", ""),
    ("church_price", "교회 구독료 ($/월)", 39, "$#,##0", ""),
    ("plays_per_user", "구독자 1인당 월 재생 수", 60, "#,##0", ""),
    ("plays_per_church", "교회 1곳당 월 재생 수", 400, "#,##0", ""),
    ("creator_share", "크리에이터 로열티 풀 비율", 0.50, "0%", "구독 매출 중 크리에이터 몫"),
    ("sub_proc", "구독 결제 수수료 (블렌드)", 0.03, "0.0%", "카드 + 일부 앱스토어"),
    ("tip_per_user", "구독자 1인당 월 후원액 ($)", 1.2, "$#,##0.00", "무료 유저 후원 포함 평균"),
    ("avg_tip", "평균 후원 1건 금액 ($)", 5, "$#,##0.00", ""),
    ("tip_take", "후원 플랫폼 수수료", 0.15, "0%", ""),
    ("card_pct", "카드 수수료 (%)", 0.029, "0.0%", "Stripe 표준"),
    ("card_fixed", "카드 수수료 (건당 $)", 0.30, "$#,##0.00", ""),
    ("commission_jobs", "교회 편곡 의뢰 (건/월, 런칭 시)", 2, "#,##0", "매월 +1건 증가"),
    ("commission_price", "평균 의뢰 금액 ($)", 300, "$#,##0", ""),
    ("commission_take", "의뢰 중개 수수료", 0.20, "0%", ""),
    ("opex_fixed", "고정 운영비 ($/월)", 15000, "$#,##0", "인건비 2~3명, 법무, 툴"),
    ("infra_per_user", "유저당 인프라 비용 ($/월)", 0.15, "$#,##0.00", "스트리밍, 저장소"),
    ("months", "모델 기간 (개월)", 36, "0", "참고용. 시트는 36개월 고정"),
]

COLUMNS = [
    ("월", None),
    ("개인 구독자", "{users}"),
    ("교회 구독", "{church}"),
    ("개인 구독 매출", "=B{r}*{price}"),
    ("교회 구독 매출", "=C{r}*{church_price}"),
    ("구독 매출 합계", "=D{r}+E{r}"),
    ("월 재생 수", "=B{r}*{plays_per_user}+C{r}*{plays_per_church}"),
    ("크리에이터 로열티 풀", "=F{r}*{creator_share}"),
    ("재생당 로열티 ($)", "=IFERROR(H{r}/G{r},0)"),
    ("후원 총액", "=B{r}*{tip_per_user}"),
    ("후원 건수", "=IFERROR(J{r}/{avg_tip},0)"),
    ("후원 플랫폼 수수료", "=J{r}*{tip_take}"),
    ("후원 카드 수수료", "=J{r}*{card_pct}+K{r}*{card_fixed}"),
    ("크리에이터 후원 수령", "=J{r}-L{r}-M{r}"),
    ("의뢰 거래액", "=({commission_jobs}+A{r}-1)*{commission_price}"),
    ("의뢰 수수료 매출", "=O{r}*{commission_take}"),
    ("플랫폼 순매출", "=F{r}-H{r}-F{r}*{sub_proc}+L{r}+P{r}"),
    ("운영비", "={opex_fixed}+B{r}*{infra_per_user}"),
    ("영업이익", "=Q{r}-R{r}"),
    ("누적 손익", "{cum}"),
    ("크리에이터 총 수령", "=H{r}+N{r}+O{r}-P{r}"),
]


def build() -> None:
    wb = Workbook()

    # --- Assumptions ---
    a = wb.active
    a.title = "Assumptions"
    a["A1"] = "찬양방 (Chanyang Room) 수익 모델 — 가정"
    a["A1"].font = Font(bold=True, size=14, color=PINE)
    a["A2"] = "노란 칸이 입력값입니다. 값을 바꾸면 Monthly, Summary 시트가 다시 계산됩니다."
    a["A2"].font = Font(italic=True, color="5A6A62")
    for c, h in enumerate(["항목", "값", "메모"], 1):
        cell = a.cell(row=4, column=c, value=h)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = HEAD_FILL
    ref = {}
    for i, (key, label, val, fmt, note) in enumerate(ASSUMPTIONS, start=5):
        a.cell(row=i, column=1, value=label)
        v = a.cell(row=i, column=2, value=val)
        v.number_format = fmt
        v.fill = INPUT_FILL
        a.cell(row=i, column=3, value=note).font = Font(color="5A6A62")
        ref[key] = f"Assumptions!$B${i}"
    a.column_dimensions["A"].width = 34
    a.column_dimensions["B"].width = 14
    a.column_dimensions["C"].width = 40

    # --- Monthly ---
    m = wb.create_sheet("Monthly")
    for c, (h, _) in enumerate(COLUMNS, 1):
        cell = m.cell(row=1, column=c, value=h)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = HEAD_FILL
        cell.alignment = Alignment(wrap_text=True, vertical="center", horizontal="center")
        m.column_dimensions[get_column_letter(c)].width = 14
    m.row_dimensions[1].height = 34
    m.freeze_panes = "B2"

    first, last = 2, 37
    for r in range(first, last + 1):
        month = r - 1
        if r == first:
            users = f"={ref['users0']}"
            church = f"={ref['church0']}"
            cum = f"=S{r}"
        else:
            # growth decays each year: g * decay^(INT((month-1)/12))
            users = (
                f"=ROUND(B{r-1}*(1+{ref['user_growth']}*{ref['growth_decay']}^INT((A{r}-1)/12)"
                f"-{ref['churn']}),0)"
            )
            church = f"=ROUND(C{r-1}*(1-{ref['church_churn']})+{ref['church_add']},0)"
            cum = f"=T{r-1}+S{r}"
        fmt = {**ref, "r": r, "users": users, "church": church, "cum": cum}
        m.cell(row=r, column=1, value=month)
        for c, (_, f) in enumerate(COLUMNS[1:], 2):
            cell = m.cell(row=r, column=c, value=f.format(**fmt))
            cell.number_format = "$#,##0.0000" if c == 9 else ("#,##0" if c in (2, 3, 7, 11) else "$#,##0")
            cell.border = Border(bottom=THIN)

    # --- Summary ---
    s = wb.create_sheet("Summary", 0)
    s["A1"] = "찬양방 (Chanyang Room) — 연도별 요약"
    s["A1"].font = Font(bold=True, size=14, color=PINE)
    heads = ["지표", "1년차", "2년차", "3년차"]
    for c, h in enumerate(heads, 1):
        cell = s.cell(row=3, column=c, value=h)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = HEAD_FILL
    rows = [
        ("연말 개인 구독자", "B", "end", "#,##0"),
        ("연말 교회 구독", "C", "end", "#,##0"),
        ("구독 매출", "F", "sum", "$#,##0"),
        ("후원 총액", "J", "sum", "$#,##0"),
        ("의뢰 거래액", "O", "sum", "$#,##0"),
        ("크리에이터 총 수령", "U", "sum", "$#,##0"),
        ("플랫폼 순매출", "Q", "sum", "$#,##0"),
        ("운영비", "R", "sum", "$#,##0"),
        ("영업이익", "S", "sum", "$#,##0"),
        ("연말 누적 손익", "T", "end", "$#,##0"),
        ("연말 재생당 로열티", "I", "end", "$#,##0.0000"),
    ]
    for i, (label, col, how, fmt) in enumerate(rows, start=4):
        s.cell(row=i, column=1, value=label)
        for y in range(3):
            lo, hi = 2 + 12 * y, 13 + 12 * y
            f = f"=SUM(Monthly!{col}{lo}:{col}{hi})" if how == "sum" else f"=Monthly!{col}{hi}"
            cell = s.cell(row=i, column=2 + y, value=f)
            cell.number_format = fmt
    s["A16"] = "손익분기 도달 월"
    s["B16"] = '=IFERROR(INDEX(Monthly!A2:A37,MATCH(TRUE,INDEX(Monthly!S2:S37>0,0),0)),"36개월 내 미도달")'
    s["A17"] = "최대 누적 적자 (필요 자금 추정)"
    s["B17"] = "=-MIN(Monthly!T2:T37)"
    s["B17"].number_format = "$#,##0"
    for r in (16, 17):
        s.cell(row=r, column=1).font = Font(bold=True)
    s.column_dimensions["A"].width = 30
    for col in "BCD":
        s.column_dimensions[col].width = 16

    chart = LineChart()
    chart.title = "월별 플랫폼 순매출 vs 운영비"
    chart.y_axis.title = "$"
    chart.x_axis.title = "월"
    chart.height, chart.width = 8, 18
    data = Reference(m, min_col=17, max_col=18, min_row=1, max_row=last)
    chart.add_data(data, titles_from_data=True)
    chart.set_categories(Reference(m, min_col=1, min_row=2, max_row=last))
    s.add_chart(chart, "F3")

    wb.save(OUT)
    print(f"wrote {OUT}")


if __name__ == "__main__":
    build()
