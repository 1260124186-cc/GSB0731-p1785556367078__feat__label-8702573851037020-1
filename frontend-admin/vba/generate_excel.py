#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Excel文件生成器 - 无需第三方库
直接生成Office Open XML格式的.xlsx文件
"""

import os
import zipfile
from datetime import datetime

def create_xlsx(output_path):
    """创建Excel文件"""
    
    # Content_Types.xml
    content_types = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
    <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
    <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
    <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
    <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>'''

    # _rels/.rels
    rels = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
    <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>'''

    # xl/_rels/workbook.xml.rels
    workbook_rels = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
    <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
    <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
    <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
    <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>'''

    # xl/workbook.xml
    workbook = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
    <sheets>
        <sheet name="系统介绍" sheetId="1" r:id="rId1"/>
        <sheet name="统计操作" sheetId="2" r:id="rId2"/>
    </sheets>
</workbook>'''

    # xl/styles.xml
    styles = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
    <fonts count="3">
        <font><sz val="11"/><name val="微软雅黑"/></font>
        <font><b/><sz val="18"/><color rgb="FF1F4E79"/><name val="微软雅黑"/></font>
        <font><b/><sz val="12"/><name val="微软雅黑"/></font>
    </fonts>
    <fills count="2">
        <fill><patternFill patternType="none"/></fill>
        <fill><patternFill patternType="gray125"/></fill>
    </fills>
    <borders count="1">
        <border><left/><right/><top/><bottom/><diagonal/></border>
    </borders>
    <cellStyleXfs count="1">
        <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
    </cellStyleXfs>
    <cellXfs count="3">
        <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
        <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
        <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    </cellXfs>
</styleSheet>'''

    # xl/sharedStrings.xml - 共享字符串
    shared_strings = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="30" uniqueCount="30">
    <si><t>excel办公用品统计分析系统</t></si>
    <si><t>系统功能说明：</t></si>
    <si><t>1. 导入外部Excel文件（年度办公用品采购汇总单）</t></si>
    <si><t>2. 自动清理空白行数据</t></si>
    <si><t>3. 统计各部门年办公用品采购金额</t></si>
    <si><t>4. 统计各部门年办公用品采购数量</t></si>
    <si><t>5. 生成柱状图和扇形图</t></si>
    <si><t>6. 导出统计结果到指定位置</t></si>
    <si><t>使用方法：</t></si>
    <si><t>【重要】本文件为模板文件，需要导入VBA代码后才能使用统计功能</t></si>
    <si><t>步骤1：按 Alt+F11 打开VBA编辑器</t></si>
    <si><t>步骤2：右键点击工作簿 → 导入文件</t></si>
    <si><t>步骤3：依次导入 vba/ 目录下的所有 .bas 文件</t></si>
    <si><t>步骤4：另存为 .xlsm 格式（Excel启用宏的工作簿）</t></si>
    <si><t>步骤5：在此工作表插入按钮，关联 Main 宏</t></si>
    <si><t>或者直接使用Web版本（推荐）：</t></si>
    <si><t>访问 http://localhost:8082 使用跨平台Web版本，功能完全一致</t></si>
    <si><t>数据格式要求（参考 年度办公用品采购汇总单-12.18.csv）：</t></si>
    <si><t>部门</t></si>
    <si><t>物品名称</t></si>
    <si><t>规格型号</t></si>
    <si><t>单位</t></si>
    <si><t>数量</t></si>
    <si><t>单价</t></si>
    <si><t>金额</t></si>
    <si><t>采购日期</t></si>
    <si><t>人事部</t></si>
    <si><t>打印纸</t></si>
    <si><t>A4 70g</t></si>
    <si><t>箱</t></si>
</sst>'''

    # xl/worksheets/sheet1.xml - 系统介绍
    sheet1 = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
    <sheetData>
        <row r="1"><c r="A1" s="1" t="s"><v>0</v></c></row>
        <row r="3"><c r="A3" s="2" t="s"><v>1</v></c></row>
        <row r="4"><c r="A4" t="s"><v>2</v></c></row>
        <row r="5"><c r="A5" t="s"><v>3</v></c></row>
        <row r="6"><c r="A6" t="s"><v>4</v></c></row>
        <row r="7"><c r="A7" t="s"><v>5</v></c></row>
        <row r="8"><c r="A8" t="s"><v>6</v></c></row>
        <row r="9"><c r="A9" t="s"><v>7</v></c></row>
        <row r="11"><c r="A11" s="2" t="s"><v>8</v></c></row>
        <row r="12"><c r="A12" s="2" t="s"><v>9</v></c></row>
        <row r="13"><c r="A13" t="s"><v>10</v></c></row>
        <row r="14"><c r="A14" t="s"><v>11</v></c></row>
        <row r="15"><c r="A15" t="s"><v>12</v></c></row>
        <row r="16"><c r="A16" t="s"><v>13</v></c></row>
        <row r="17"><c r="A17" t="s"><v>14</v></c></row>
        <row r="19"><c r="A19" s="2" t="s"><v>15</v></c></row>
        <row r="20"><c r="A20" t="s"><v>16</v></c></row>
        <row r="22"><c r="A22" s="2" t="s"><v>17</v></c></row>
        <row r="23">
            <c r="A23" s="2" t="s"><v>18</v></c>
            <c r="B23" s="2" t="s"><v>19</v></c>
            <c r="C23" s="2" t="s"><v>20</v></c>
            <c r="D23" s="2" t="s"><v>21</v></c>
            <c r="E23" s="2" t="s"><v>22</v></c>
            <c r="F23" s="2" t="s"><v>23</v></c>
            <c r="G23" s="2" t="s"><v>24</v></c>
            <c r="H23" s="2" t="s"><v>25</v></c>
        </row>
        <row r="24">
            <c r="A24" t="s"><v>26</v></c>
            <c r="B24" t="s"><v>27</v></c>
            <c r="C24" t="s"><v>28</v></c>
            <c r="D24" t="s"><v>29</v></c>
            <c r="E24"><v>15</v></c>
            <c r="F24"><v>85</v></c>
            <c r="G24"><v>1275</v></c>
            <c r="H24" t="s"><v>25</v></c>
        </row>
    </sheetData>
</worksheet>'''

    # xl/worksheets/sheet2.xml - 统计操作
    sheet2 = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
    <sheetData>
        <row r="2"><c r="B2" s="1" t="s"><v>0</v></c></row>
        <row r="4"><c r="B4" s="2" t="s"><v>9</v></c></row>
        <row r="6"><c r="B6" t="s"><v>10</v></c></row>
        <row r="7"><c r="B7" t="s"><v>11</v></c></row>
        <row r="8"><c r="B8" t="s"><v>12</v></c></row>
        <row r="9"><c r="B9" t="s"><v>13</v></c></row>
        <row r="10"><c r="B10" t="s"><v>14</v></c></row>
        <row r="12"><c r="B12" s="2" t="s"><v>15</v></c></row>
        <row r="13"><c r="B13" t="s"><v>16</v></c></row>
    </sheetData>
</worksheet>'''

    # 创建ZIP文件（.xlsx本质是ZIP）
    with zipfile.ZipFile(output_path, 'w', zipfile.ZIP_DEFLATED) as zf:
        zf.writestr('[Content_Types].xml', content_types)
        zf.writestr('_rels/.rels', rels)
        zf.writestr('xl/_rels/workbook.xml.rels', workbook_rels)
        zf.writestr('xl/workbook.xml', workbook)
        zf.writestr('xl/styles.xml', styles)
        zf.writestr('xl/sharedStrings.xml', shared_strings)
        zf.writestr('xl/worksheets/sheet1.xml', sheet1)
        zf.writestr('xl/worksheets/sheet2.xml', sheet2)
    
    print(f"✓ Excel文件已创建: {output_path}")


def main():
    script_dir = os.path.dirname(os.path.abspath(__file__))
    output_path = os.path.join(script_dir, 'excel办公用品统计分析系统-模板.xlsx')
    
    print("=" * 60)
    print("excel办公用品统计分析系统 - Excel模板生成器")
    print("=" * 60)
    print()
    
    create_xlsx(output_path)
    
    print()
    print("后续步骤：")
    print("1. 用Excel打开生成的 .xlsx 文件")
    print("2. 按 Alt+F11 打开VBA编辑器")
    print("3. 导入 vba/ 目录下的所有 .bas 文件")
    print("4. 另存为 .xlsm 格式")
    print()
    print("或直接使用Web版: http://localhost:8082")


if __name__ == '__main__':
    main()
