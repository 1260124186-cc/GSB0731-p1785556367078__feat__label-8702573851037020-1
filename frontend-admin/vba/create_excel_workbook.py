#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
excel办公用品统计分析系统 - Excel工作簿创建脚本

跨平台Python脚本，用于创建包含VBA代码的Excel工作簿。
支持 Windows、macOS、Linux 系统。

使用方法：
    python create_excel_workbook.py

依赖安装：
    pip install openpyxl

注意：由于openpyxl不支持直接写入VBA代码，
此脚本会创建一个.xlsx文件并提供VBA代码导入说明。
如需完整的.xlsm文件，请在Windows系统上运行PowerShell脚本。
"""

import os
import sys
from datetime import datetime

try:
    from openpyxl import Workbook
    from openpyxl.styles import Font, Alignment, Border, Side, PatternFill
    from openpyxl.utils import get_column_letter
except ImportError:
    print("错误：需要安装 openpyxl 库")
    print("请运行: pip install openpyxl")
    sys.exit(1)


def create_workbook():
    """创建Excel工作簿"""
    wb = Workbook()
    
    # ========== 创建系统介绍工作表 ==========
    ws_intro = wb.active
    ws_intro.title = "系统介绍"
    
    # 标题样式
    title_font = Font(name='微软雅黑', size=18, bold=True, color='1F4E79')
    header_font = Font(name='微软雅黑', size=12, bold=True)
    normal_font = Font(name='微软雅黑', size=11)
    
    # 边框样式
    thin_border = Border(
        left=Side(style='thin'),
        right=Side(style='thin'),
        top=Side(style='thin'),
        bottom=Side(style='thin')
    )
    
    # 填充样式
    header_fill = PatternFill(start_color='DCE6F1', end_color='DCE6F1', fill_type='solid')
    
    # 写入内容
    ws_intro['A1'] = 'excel办公用品统计分析系统'
    ws_intro['A1'].font = title_font
    ws_intro.merge_cells('A1:H1')
    
    ws_intro['A3'] = '系统功能说明：'
    ws_intro['A3'].font = header_font
    
    functions = [
        '1. 导入外部Excel文件（年度办公用品采购汇总单）',
        '2. 自动清理空白行数据',
        '3. 统计各部门年办公用品采购金额',
        '4. 统计各部门年办公用品采购数量',
        '5. 生成柱状图和扇形图',
        '6. 导出统计结果到指定位置'
    ]
    
    for i, func in enumerate(functions, start=4):
        ws_intro[f'A{i}'] = func
        ws_intro[f'A{i}'].font = normal_font
    
    ws_intro['A11'] = '使用方法：'
    ws_intro['A11'].font = header_font
    
    steps = [
        '1. 切换到【统计操作】工作表',
        '2. 点击【开始统计分析】按钮（需先导入VBA代码）',
        '3. 在弹出的界面中选择要分析的Excel文件',
        '4. 设置结果保存路径',
        '5. 点击【开始分析】查看统计结果和图表'
    ]
    
    for i, step in enumerate(steps, start=12):
        ws_intro[f'A{i}'] = step
        ws_intro[f'A{i}'].font = normal_font
    
    ws_intro['A18'] = '数据格式要求：'
    ws_intro['A18'].font = header_font
    
    ws_intro['A19'] = '导入的Excel文件需包含以下字段：'
    ws_intro['A19'].font = normal_font
    
    # 示例数据表头
    headers = ['部门', '物品名称', '规格型号', '单位', '数量', '单价', '金额', '采购日期']
    for col, header in enumerate(headers, start=1):
        cell = ws_intro.cell(row=21, column=col, value=header)
        cell.font = header_font
        cell.fill = header_fill
        cell.border = thin_border
        cell.alignment = Alignment(horizontal='center')
    
    # 示例数据
    sample_data = [
        ['人事部', '打印纸', 'A4 70g', '箱', 10, 85, 850, '2024-01-15'],
        ['财务部', '签字笔', '0.5mm黑色', '盒', 20, 15, 300, '2024-02-20'],
        ['技术部', '文件夹', 'A4双夹', '个', 50, 8, 400, '2024-03-10']
    ]
    
    for row_idx, row_data in enumerate(sample_data, start=22):
        for col_idx, value in enumerate(row_data, start=1):
            cell = ws_intro.cell(row=row_idx, column=col_idx, value=value)
            cell.font = normal_font
            cell.border = thin_border
            if col_idx in [5, 6, 7]:  # 数字列居右
                cell.alignment = Alignment(horizontal='right')
    
    # 设置列宽
    column_widths = [15, 15, 15, 8, 8, 10, 10, 15]
    for i, width in enumerate(column_widths, start=1):
        ws_intro.column_dimensions[get_column_letter(i)].width = width
    
    # ========== 创建统计操作工作表 ==========
    ws_op = wb.create_sheet(title="统计操作")
    
    ws_op['B2'] = 'excel办公用品统计分析系统'
    ws_op['B2'].font = Font(name='微软雅黑', size=16, bold=True, color='1F4E79')
    
    ws_op['B4'] = '操作说明：'
    ws_op['B4'].font = header_font
    
    instructions = [
        '1. 请先导入VBA代码模块（参见VBA目录下的README.md）',
        '2. 导入完成后，在此处插入按钮并关联"Main"宏',
        '3. 或者直接按 Alt+F8 运行"Main"宏',
        '',
        '如需Web版本，请访问: http://localhost:8082'
    ]
    
    for i, inst in enumerate(instructions, start=5):
        ws_op[f'B{i}'] = inst
        ws_op[f'B{i}'].font = normal_font
    
    ws_op['B12'] = '【VBA代码导入步骤】'
    ws_op['B12'].font = header_font
    
    vba_steps = [
        '1. 按 Alt+F11 打开VBA编辑器',
        '2. 在左侧项目浏览器中右键点击工作簿',
        '3. 选择"导入文件..."',
        '4. 依次导入 vba/ 目录下的所有 .bas 文件',
        '5. 保存为 .xlsm 格式',
        '6. 在工作表中插入按钮，关联"Main"宏'
    ]
    
    for i, step in enumerate(vba_steps, start=13):
        ws_op[f'B{i}'] = step
        ws_op[f'B{i}'].font = normal_font
    
    ws_op.column_dimensions['B'].width = 60
    
    # ========== 创建示例数据工作表 ==========
    ws_sample = wb.create_sheet(title="示例数据")
    
    # 读取示例CSV数据
    script_dir = os.path.dirname(os.path.abspath(__file__))
    csv_path = os.path.join(script_dir, '年度办公用品采购汇总单-12.18.csv')
    
    if os.path.exists(csv_path):
        try:
            with open(csv_path, 'r', encoding='utf-8') as f:
                lines = f.readlines()
            
            for row_idx, line in enumerate(lines, start=1):
                values = line.strip().split(',')
                for col_idx, value in enumerate(values, start=1):
                    cell = ws_sample.cell(row=row_idx, column=col_idx, value=value)
                    if row_idx == 1:
                        cell.font = header_font
                        cell.fill = header_fill
                    else:
                        cell.font = normal_font
                    cell.border = thin_border
            
            # 设置列宽
            for i, width in enumerate(column_widths, start=1):
                ws_sample.column_dimensions[get_column_letter(i)].width = width
                
        except Exception as e:
            ws_sample['A1'] = f'无法读取示例数据: {e}'
    else:
        ws_sample['A1'] = '示例数据文件不存在'
        ws_sample['A2'] = '请确保 示例数据-年度办公用品采购汇总单.csv 文件存在'
    
    return wb


def main():
    print("=" * 60)
    print("excel办公用品统计分析系统 - 工作簿创建工具")
    print("=" * 60)
    print()
    
    script_dir = os.path.dirname(os.path.abspath(__file__))
    output_path = os.path.join(script_dir, 'excel办公用品统计分析系统.xlsx')
    
    print("[*] 正在创建Excel工作簿...")
    
    try:
        wb = create_workbook()
        wb.save(output_path)
        print(f"[√] 工作簿创建成功！")
        print()
        print(f"文件位置: {output_path}")
        print()
        print("=" * 60)
        print("后续步骤：")
        print("=" * 60)
        print()
        print("1. 用Excel打开生成的 .xlsx 文件")
        print("2. 按 Alt+F11 打开VBA编辑器")
        print("3. 右键点击工作簿 -> 导入文件")
        print("4. 导入 vba/ 目录下的所有 .bas 文件")
        print("5. 另存为 .xlsm 格式（Excel启用宏的工作簿）")
        print("6. 在【统计操作】工作表中插入按钮，关联 'Main' 宏")
        print()
        print("或者使用Web版本（推荐）：")
        print("  访问 http://localhost:8082 使用跨平台Web版本")
        print()
        
    except Exception as e:
        print(f"[×] 创建失败: {e}")
        sys.exit(1)


if __name__ == '__main__':
    main()
