from __future__ import annotations

from copy import deepcopy
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from lxml import etree


ROOT = Path("/Users/limou/Downloads/game-system-two")
WORK = ROOT / "artifacts/.four-zone-ui-report-work"
REFERENCE = WORK / "reference.docx"
OUTPUT = ROOT / "artifacts/four-zone-ui-design/Agent-Guild-四区前端UI真实化设计报告.docx"

SCREENSHOTS = {
    "lobby": WORK / "lobby-current.png",
    "workstations": WORK / "workstations-current.png",
    "collab": WORK / "collab-current.png",
    "review": WORK / "review-current.png",
}

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main"
PIC_NS = "http://schemas.openxmlformats.org/drawingml/2006/picture"


def set_run_font(run, *, size: float | None = 11, bold: bool | None = None, color: str | None = None):
    # LibreOffice on macOS does not reliably honor eastAsia-only fallback when
    # an embedded Latin font is present, so use the system CJK family for all
    # new report text while retaining the template's geometry and weights.
    run.font.name = "Arial Unicode MS"
    run._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:ascii"), "Arial Unicode MS")
    run._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:hAnsi"), "Arial Unicode MS")
    run._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:eastAsia"), "Arial Unicode MS")
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if color is not None:
        run.font.color.rgb = RGBColor.from_string(color)


def format_paragraph_runs(paragraph, *, size: float | None = 11, color: str | None = None):
    for run in paragraph.runs:
        set_run_font(run, size=size, color=color)


def replace_text_nodes(element, values: list[str]):
    nodes = list(element.iter(qn("w:t")))
    if len(nodes) < len(values):
        raise RuntimeError(f"Not enough text nodes: need {len(values)}, got {len(nodes)}")
    for index, node in enumerate(nodes):
        node.text = values[index] if index < len(values) else ""


def clone_before_section(doc: Document, element):
    final_sect_pr = doc._element.body[-1]
    final_sect_pr.addprevious(element)
    return element


def add_h1(doc: Document, text: str):
    paragraph = doc.add_paragraph(style="Heading 1")
    paragraph.paragraph_format.page_break_before = True
    paragraph.add_run(text)
    format_paragraph_runs(paragraph, size=24)
    return paragraph


def add_h2(doc: Document, text: str):
    paragraph = doc.add_paragraph(style="Heading 2")
    paragraph.add_run(text)
    format_paragraph_runs(paragraph, size=15)
    return paragraph


def add_state_title(doc: Document, text: str):
    paragraph = doc.add_paragraph(style="normal")
    paragraph.paragraph_format.page_break_before = True
    paragraph.paragraph_format.keep_with_next = True
    paragraph.paragraph_format.space_after = Pt(14)
    paragraph.add_run(text)
    format_paragraph_runs(paragraph, size=20)
    if paragraph.runs:
        paragraph.runs[0].bold = True
    return paragraph


def add_body(doc: Document, text: str, *, after: float = 7):
    paragraph = doc.add_paragraph(style="normal")
    paragraph.paragraph_format.space_after = Pt(after)
    paragraph.paragraph_format.line_spacing = 1.15
    paragraph.add_run(text)
    format_paragraph_runs(paragraph, size=11)
    return paragraph


def add_caption(doc: Document, text: str):
    paragraph = doc.add_paragraph(style="normal")
    paragraph.paragraph_format.space_after = Pt(4)
    paragraph.paragraph_format.keep_with_next = True
    paragraph.add_run(text)
    format_paragraph_runs(paragraph, size=9, color="595959")
    return paragraph


def add_figure(doc: Document, path: Path, caption: str):
    paragraph = doc.add_paragraph(style="normal")
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.space_before = Pt(2)
    paragraph.paragraph_format.space_after = Pt(2)
    paragraph.paragraph_format.keep_with_next = True
    run = paragraph.add_run()
    run.add_picture(str(path), width=Inches(6.5))
    add_caption(doc, caption)


def add_bullet(doc: Document, prototype, text: str):
    paragraph_xml = deepcopy(prototype)
    replace_text_nodes(paragraph_xml, [text])
    clone_before_section(doc, paragraph_xml)
    paragraph = doc.paragraphs[-1]
    format_paragraph_runs(paragraph, size=11)
    return paragraph


def add_numbered(doc: Document, prototype, label: str, text: str):
    paragraph_xml = deepcopy(prototype)
    replace_text_nodes(paragraph_xml, [label, text])
    clone_before_section(doc, paragraph_xml)
    paragraph = doc.paragraphs[-1]
    format_paragraph_runs(paragraph, size=11)
    if paragraph.runs:
        paragraph.runs[0].bold = True
    return paragraph


def add_callout(doc: Document, prototype, label: str, text: str):
    paragraph_xml = deepcopy(prototype)
    replace_text_nodes(paragraph_xml, [label, text])
    clone_before_section(doc, paragraph_xml)
    paragraph = doc.paragraphs[-1]
    format_paragraph_runs(paragraph, size=11)
    if paragraph.runs:
        paragraph.runs[0].bold = True
    return paragraph


def add_comparison_table(doc: Document, prototype):
    table_xml = deepcopy(prototype)
    values = [
        "层级", "保留", "增强",
        "空间骨架", "960×540、四区主布局、HUD 安全区", "材质变化、接触阴影、边缘高光与使用痕迹",
        "交互", "现有点击、A* 寻路、工位锚点", "悬停轮廓、目标涟漪、路线中断与锁定反馈",
        "数据", "后端业务状态为唯一真相", "屏幕、计数、占位和提示只展示真实读模型",
    ]
    replace_text_nodes(table_xml, values)
    clone_before_section(doc, table_xml)
    table = doc.tables[-1]
    for row in table.rows:
        for cell in row.cells:
            for paragraph in cell.paragraphs:
                format_paragraph_runs(paragraph, size=10.5)
    return table


def localize_cover_and_contents(doc: Document):
    title = next(paragraph for paragraph in doc.paragraphs if paragraph.style.name == "Title")
    title.runs[0].text = "四区 UI 真实化设计报告"
    set_run_font(title.runs[0], size=32, bold=True)

    cover_table = doc.tables[0]
    left_cell = cover_table.rows[0].cells[0]
    left_cell.text = "保留现有结构与像素风，增强材质、层次、真实状态与交互可信度"
    left = left_cell.paragraphs[0]
    format_paragraph_runs(left, size=9, color="595959")

    right_cell = cover_table.rows[0].cells[2]
    right_cell.text = "Prepared by Codex\n2026 年 7 月"
    right = right_cell.paragraphs[0]
    format_paragraph_runs(right, size=9, color="595959")

    contents = next(paragraph for paragraph in doc.paragraphs if paragraph.text == "Contents")
    contents.runs[0].text = "目录"
    set_run_font(contents.runs[0], size=24)


def clear_template_body_after_toc(doc: Document):
    body = doc._element.body
    children = list(body.iterchildren())
    toc_index = next(
        index
        for index, child in enumerate(children)
        if child.tag == qn("w:sdt") and "TOC" in "".join((node.text or "") for node in child.iter(qn("w:instrText")))
    )
    for child in children[toc_index + 1 : -1]:
        body.remove(child)


def patch_package(path: Path):
    with ZipFile(path, "r") as zin:
        parts = {name: zin.read(name) for name in zin.namelist()}

    parts["word/media/image1.png"] = SCREENSHOTS["lobby"].read_bytes()

    document_root = etree.fromstring(parts["word/document.xml"])
    namespaces = {"w": W_NS, "a": A_NS, "pic": PIC_NS}
    blip_fill = document_root.xpath("(//pic:blipFill)[1]", namespaces=namespaces)[0]
    for existing in blip_fill.xpath("./a:srcRect", namespaces=namespaces):
        blip_fill.remove(existing)
    src_rect = etree.Element(f"{{{A_NS}}}srcRect")
    src_rect.set("l", "25950")
    src_rect.set("r", "25950")
    stretch = blip_fill.find(f"{{{A_NS}}}stretch")
    if stretch is not None:
        stretch.addprevious(src_rect)
    else:
        blip_fill.append(src_rect)

    toc_entries = [
        ("执行摘要", "2"),
        ("共同设计原则", "3"),
        ("工作室大厅", "4"),
        ("工位区", "6"),
        ("协作室", "8"),
        ("评审区", "10"),
        ("跨区交互与状态真相", "12"),
        ("实施建议", "13"),
        ("附录", "14"),
    ]
    toc_sdt = document_root.xpath(
        "//w:sdt[.//w:instrText[contains(.,'TOC')]]", namespaces=namespaces
    )[0]
    toc_paragraphs = toc_sdt.xpath(".//w:sdtContent/w:p", namespaces=namespaces)
    first_ppr = toc_paragraphs[0].find(f"{{{W_NS}}}pPr")
    for index, paragraph in enumerate(toc_paragraphs):
        if index > 0 and first_ppr is not None:
            current_ppr = paragraph.find(f"{{{W_NS}}}pPr")
            if current_ppr is not None:
                paragraph.replace(current_ppr, deepcopy(first_ppr))
            else:
                paragraph.insert(0, deepcopy(first_ppr))
        text_nodes = paragraph.xpath(".//w:t", namespaces=namespaces)
        values = toc_entries[index] if index < len(toc_entries) else ("", "")
        if text_nodes:
            text_nodes[0].text = values[0]
        if len(text_nodes) > 1:
            text_nodes[-1].text = values[1]
        for node in text_nodes[1:-1]:
            node.text = ""
        for rpr in paragraph.xpath(".//w:rPr", namespaces=namespaces):
            fonts = rpr.find(f"{{{W_NS}}}rFonts")
            if fonts is None:
                fonts = etree.SubElement(rpr, f"{{{W_NS}}}rFonts")
            for key in ("ascii", "hAnsi", "eastAsia", "cs"):
                fonts.set(f"{{{W_NS}}}{key}", "Arial Unicode MS")
        for tab in paragraph.xpath("./w:pPr/w:tabs/w:tab", namespaces=namespaces):
            tab.set(f"{{{W_NS}}}pos", "9000")
    parts["word/document.xml"] = etree.tostring(
        document_root, xml_declaration=True, encoding="UTF-8", standalone="yes"
    )

    header_root = etree.fromstring(parts["word/header1.xml"])
    header_text_nodes = header_root.xpath(".//w:t", namespaces={"w": W_NS})
    for node in header_text_nodes:
        if node.text == "Report title":
            node.text = "Agent Guild 四区 UI"
        elif node.text == "Date":
            node.text = "2026.07"
    for rpr in header_root.xpath(".//w:rPr", namespaces={"w": W_NS}):
        fonts = rpr.find(f"{{{W_NS}}}rFonts")
        if fonts is None:
            fonts = etree.SubElement(rpr, f"{{{W_NS}}}rFonts")
        for key in ("ascii", "hAnsi", "eastAsia", "cs"):
            fonts.set(f"{{{W_NS}}}{key}", "Arial Unicode MS")
    parts["word/header1.xml"] = etree.tostring(
        header_root, xml_declaration=True, encoding="UTF-8", standalone="yes"
    )

    settings_root = etree.fromstring(parts["word/settings.xml"])
    update_fields = settings_root.find(f"{{{W_NS}}}updateFields")
    if update_fields is None:
        update_fields = OxmlElement("w:updateFields")
        settings_root.append(update_fields)
    update_fields.set(qn("w:val"), "true")
    parts["word/settings.xml"] = etree.tostring(
        settings_root, xml_declaration=True, encoding="UTF-8", standalone="yes"
    )

    temporary = path.with_suffix(".patched.docx")
    with ZipFile(temporary, "w", compression=ZIP_DEFLATED) as zout:
        for name, data in parts.items():
            zout.writestr(name, data)
    temporary.replace(path)


def build():
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    doc = Document(REFERENCE)

    body_children = list(doc._element.body.iterchildren())
    bullet_prototype = next(child for child in body_children if child.tag == qn("w:p") and "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt." in "".join((node.text or "") for node in child.iter(qn("w:t"))))
    callout_prototype = next(child for child in body_children if child.tag == qn("w:p") and "Key takeaway." in "".join((node.text or "") for node in child.iter(qn("w:t"))))
    numbered_prototype = next(child for child in body_children if child.tag == qn("w:p") and "Clarify the objective." in "".join((node.text or "") for node in child.iter(qn("w:t"))))
    table_prototype = deepcopy(doc.tables[1]._tbl)

    localize_cover_and_contents(doc)
    clear_template_body_after_toc(doc)

    add_h1(doc, "执行摘要")
    add_body(doc, "现有四区已经形成清晰的教学空间骨架：大厅负责识别与导视，工位区承载执行，协作室承载共创，评审区承载证据核验与老师裁定。本轮设计不改主布局、不改四区入口，也不另起一套视觉语言。")
    add_body(doc, "真实化的重点是让空间看得出材质、层级和使用过程，并让屏幕、人物、计数与任务状态都服从后端真相。这样既保留当前像素 RPG 的辨识度，也能避免场景“看起来很忙、实际数据却没有发生”的错位。")
    add_h2(doc, "核心判断")
    add_bullet(doc, bullet_prototype, "保留 960×540 设计坐标、顶部四区导航、左侧今日任务面板与现有主要家具锚点。")
    add_bullet(doc, bullet_prototype, "通过材质变化、接触阴影、边缘高光、轻量动效和功能性小物件增加真实感，而不是堆装饰。")
    add_bullet(doc, bullet_prototype, "所有在线人数、任务数量、协作占位、评审队列与角色状态都必须来自真实接口或实时状态。")
    add_h2(doc, "范围")
    add_body(doc, "本报告给出四区前端视觉与交互方向、实施优先级和验收标准；不直接修改当前运行中的前端、接口或数据库，也不引入新的第三方依赖。")
    add_callout(doc, callout_prototype, "关键结论。", "真实感不是把像素世界画成照片，而是让用户一眼看懂：这里由谁使用、此刻发生什么、下一步可以做什么。")

    add_h1(doc, "共同设计原则")
    add_body(doc, "四区要保持同一套世界规则，但各自拥有清晰的空间气质。新增细节必须服务于空间功能、状态表达或交互反馈，不能挡住路径、人物或业务信息。")
    add_h2(doc, "必须保持")
    add_bullet(doc, bullet_prototype, "主家具位置和人物行动路径不大改：大厅中轴、工位中央走廊、协作圆桌、评审中轴继续作为视觉骨架。")
    add_bullet(doc, bullet_prototype, "延续像素化边缘、有限色板、清晰轮廓与脚底深度排序，避免照片纹理和高频噪声破坏风格。")
    add_bullet(doc, bullet_prototype, "HUD、按钮、NPC 和 Agent 的点击区域互相隔离；点击人物或面板时不触发地面移动。")
    add_h2(doc, "真实化层级")
    add_comparison_table(doc, table_prototype)
    add_h2(doc, "视觉语气")
    add_body(doc, "大厅偏温暖与开放，工位偏冷静与专注，协作室偏暖木与高交流密度，评审区偏克制与高可信。四区共用深蓝信息屏、灰白建筑底色和蓝／绿／琥珀／红状态色。")

    add_h1(doc, "工作室大厅")
    add_figure(doc, SCREENSHOTS["lobby"], "现状基线：顶部实时卡片、中央接待台、左侧等候区、右侧区域导视和中部通行空间已经成立。")
    add_h2(doc, "保持不变")
    add_body(doc, "保留 AGENT STUDIO 标识、TODAY／ONLINE／LOCAL TIME 三张卡片、WELCOME DESK、WAITING LOUNGE、STUDIO DIRECTORY 以及前台接待和大厅管理员的位置关系。")
    add_h2(doc, "真实化细节")
    add_bullet(doc, bullet_prototype, "墙面增加低对比灰泥颗粒，地砖增加轻微色差、踢脚线与家具脚下的接触阴影；木质前台补边缘高光和使用磨损。")
    add_bullet(doc, bullet_prototype, "前台增加键盘、电话、访客册、线缆孔和小型状态灯；等候区增加坐垫层次、杯垫、课程折页与植物投影。")
    add_bullet(doc, bullet_prototype, "导视条目使用真实可用状态和选中路径微光；入口不可用时降亮度并提供原因，不用静态装饰冒充可点击入口。")
    add_state_title(doc, "工作室大厅｜状态与交互")
    add_bullet(doc, bullet_prototype, "ONLINE 卡片、人物显隐和状态灯共用真实连接状态；断线后立即进入离线表达，不用最近心跳或最近提交继续冒充在线。")
    add_bullet(doc, bullet_prototype, "Agent 离线时，前台对话优先给出下载、凭据、接入命令与常见错误；执行任务时，对应区域入口只显示轻量忙碌标记。")
    add_bullet(doc, bullet_prototype, "前台接待、大厅管理员和导视入口使用独立点击热区；NPC 悬停显示轮廓和对话提示，点击后不触发人物移动。")
    add_h2(doc, "验收重点")
    add_bullet(doc, bullet_prototype, "连接器上线、掉线与重连后，ONLINE 数字、人物和对话能力在同一状态周期内完成同步。")
    add_bullet(doc, bullet_prototype, "入口不可用时显示真实原因与恢复动作；接口失败时显示降级文案，不保留旧演示数字。")

    add_h1(doc, "工位区")
    add_figure(doc, SCREENSHOTS["workstations"], "现状基线：左侧角色工位、中央通道、顶部任务／状态看板和右侧休息区构成清楚的执行空间。")
    add_h2(doc, "保持不变")
    add_body(doc, "保留 Browser、Coder、Files、Ops 的角色化工位资产、中央可行走走廊、顶部 TASK BOARD／STATUS／ANNOUNCEMENT，以及右侧休息区和评审入口。")
    add_h2(doc, "真实化细节")
    add_bullet(doc, bullet_prototype, "继续强化角色差异：Browser 使用双浏览器与调研笔记，Coder 使用终端与键盘，Files 使用文件架与归档夹，Ops 使用告警屏、状态灯和工具箱。")
    add_bullet(doc, bullet_prototype, "办公区采用冷灰吸音地面，休息区采用暖木纹，连接处增加压条；桌下补线缆、脚轮阴影、抽屉拉手和少量个人物件。")
    add_bullet(doc, bullet_prototype, "显示器只做低频刷新、状态灯呼吸和咖啡蒸汽等轻动效，避免所有物件同时闪烁造成课堂干扰。")
    add_state_title(doc, "工位区｜状态与交互")
    add_bullet(doc, bullet_prototype, "私人房间只渲染本人 Agent；离线工位保留空椅、暗屏和离线牌，不补一个假角色维持热闹。")
    add_bullet(doc, bullet_prototype, "online／idle 时可点击地面移动；目标点显示短涟漪，点击障碍物显示最近可达点，连续点击只执行最新 revision。")
    add_bullet(doc, bullet_prototype, "working／reviewing 时人物先回所属锚点再锁定移动，同时显示锁定原因；状态解除后停在原位等待下一次点击。")
    add_h2(doc, "验收重点")
    add_bullet(doc, bullet_prototype, "刷新后恢复持久化位置和朝向；本人其他连接收到相同 revision，不出现两条路线同时播放。")
    add_bullet(doc, bullet_prototype, "桌椅、墙体和 HUD 点击不触发移动，路径不穿过按人物半径扩展后的碰撞区域。")

    add_h1(doc, "协作室")
    add_figure(doc, SCREENSHOTS["collab"], "现状基线：顶部协作白板、中央椭圆桌、六个座位、右侧材料柜，以及协作主持和设计师形成稳定构图。")
    add_h2(doc, "保持不变")
    add_body(doc, "保留 SPRINT COLLABORATION 白板、TEAM SYNC 圆桌、六席位、MATERIALS 柜、共识显示和入口位置；主持人继续站在中轴，设计师靠近材料区。")
    add_h2(doc, "真实化细节")
    add_bullet(doc, bullet_prototype, "白板增加便签厚度、磁钉、擦除痕迹和列标题；只有存在真实任务时才显示任务卡，空态明确写出“等待协作任务”。")
    add_bullet(doc, bullet_prototype, "圆桌增加共享屏、笔、文档、杯垫、线缆孔和席位名牌；地毯、椅背和桌沿使用两级阴影，拉开前后层次。")
    add_bullet(doc, bullet_prototype, "材料柜按需求、证据、原型、结论四类显示真实数量；打开时聚焦当前分类，关闭时不保留虚构进度。")
    add_state_title(doc, "协作室｜状态与交互")
    add_bullet(doc, bullet_prototype, "席位只由真实在线成员占用；当前只有协作主持在线时，其余席位保持空态，不生成假的协作者、设计师或访客。")
    add_bullet(doc, bullet_prototype, "发言者使用克制的语音光环；无实时语音事件时不持续闪动，断线后立即回到安静状态。")
    add_bullet(doc, bullet_prototype, "白板任务、材料数量和共识显示分别来自真实任务、证据与确认／投票结果，状态变化只播放一次短动效。")
    add_h2(doc, "验收重点")
    add_bullet(doc, bullet_prototype, "成员进入、离开和换席后，座位、名牌、光环与在线列表一致，不出现同一成员占两个席位。")
    add_bullet(doc, bullet_prototype, "没有协作任务时显示明确空态；接口失败时保留空间可浏览，但关闭提交、投票等写操作。")

    add_h1(doc, "评审区")
    add_figure(doc, SCREENSHOTS["review"], "现状基线：REVIEW CONTROL、中央裁定台、左右等待区、中轴展示位和质检终端已经建立明确的评审秩序。")
    add_h2(doc, "保持不变")
    add_body(doc, "保留顶部控制屏、DECISION DESK、WAITING A／B、QUALITY EVIDENCE 和中央展示通道；主评审员位于裁定台，质检员位于证据终端。")
    add_h2(doc, "真实化细节")
    add_bullet(doc, bullet_prototype, "裁定台三块屏分别承载真实证据、AI 初评和老师最终决定；桌面增加批注板、键盘、印章座与证据版本标签。")
    add_bullet(doc, bullet_prototype, "等待卡展示真实提交人、任务、证据完整度和当前状态；中央展示光只在选中评审项时亮起，避免空场景一直处于高亮。")
    add_bullet(doc, bullet_prototype, "颜色语义固定为琥珀排队、蓝色 AI 已评、绿色老师已裁定、红色退回／异常，并同时配文字和图标。")
    add_state_title(doc, "评审区｜状态与交互")
    add_bullet(doc, bullet_prototype, "当前 REVIEW CONTROL 的 08／03／12／01 来自绘制代码固定值，必须替换为老师工作台真实读模型。")
    add_bullet(doc, bullet_prototype, "等待卡、中央证据和裁定台使用同一 submission／review 标识；切换选中项时取消上一项高亮和未完成动效。")
    add_bullet(doc, bullet_prototype, "老师点击裁定后，只有后端持久化成功才播放盖章反馈并更新列表；失败时保留原状态并给出可重试提示。")
    add_h2(doc, "验收重点")
    add_bullet(doc, bullet_prototype, "队列计数、已评数量、异常数量与老师工作台列表可互相核对，刷新后不回到静态演示值。")
    add_bullet(doc, bullet_prototype, "AI 初评与老师最终裁定在颜色、文字和图标上可区分，不能只靠颜色表达业务状态。")

    add_h1(doc, "跨区交互与状态真相")
    add_h2(doc, "统一状态语言")
    add_bullet(doc, bullet_prototype, "offline：人物不出现或工位为空，屏幕暗、状态文案明确；不能用旧心跳或最近提交冒充在线。")
    add_bullet(doc, bullet_prototype, "online／idle：人物可移动，状态灯稳定或低频呼吸；点击地面可以寻路，刷新后恢复持久化位置。")
    add_bullet(doc, bullet_prototype, "working／reviewing：人物回到角色工位或评审锚点并锁定移动，界面说明锁定原因；解除后停留原位等待下一次点击。")
    add_h2(doc, "统一交互反馈")
    add_bullet(doc, bullet_prototype, "NPC、Agent、家具入口和 HUD 都使用同一套悬停轮廓、指针形态和按下反馈；对话气泡不遮挡人物脚点。")
    add_bullet(doc, bullet_prototype, "世界导航切区使用 160–220 ms 淡入并立即取消旧区路线、气泡和定时动效，避免状态串区。")
    add_bullet(doc, bullet_prototype, "所有信息屏都保留“加载中／空／失败／成功”四类可见状态，不用静态演示数字填满画面。")
    add_h2(doc, "性能与可读性")
    add_body(doc, "材质纹理采用可平铺的小图或 Phaser Graphics 低频绘制，阴影不使用大面积实时模糊。像素资产保持整数缩放和最近邻采样；中文标签使用深色描边与最小 10–12 px 字号，关键状态同时依赖文字和颜色。")
    add_callout(doc, callout_prototype, "数据边界。", "场景可以增加氛围，但在线、任务、队列、分数、裁定和奖励必须来自真实教学系统。")

    add_h1(doc, "实施建议")
    add_body(doc, "建议分三步实施，每一步都能独立验收并保持当前 3000／3001 服务不受影响。")
    add_numbered(doc, numbered_prototype, "第一阶段：先让状态可信。 ", "把大厅、工位、协作和评审中的静态计数改为真实读模型，统一离线／在线／工作／评审映射，并补齐空态、失败态和锁定原因。")
    add_numbered(doc, numbered_prototype, "第二阶段：补材质与功能细节。 ", "在不移动主家具的前提下加入地面分区、接触阴影、边缘高光、角色专属桌面物件和空间使用痕迹；优先复用 Phaser Graphics 与现有资产目录。")
    add_numbered(doc, numbered_prototype, "第三阶段：加轻动效与回归保护。 ", "接入屏幕刷新、状态灯、目标涟漪、发言光环和裁定反馈，并为四区增加截图回归、点击命中和状态中断测试。")
    add_h2(doc, "验收门槛")
    add_bullet(doc, bullet_prototype, "960×540 设计坐标下四区主家具、人物、HUD 和入口无裁切、重叠或路径阻塞。")
    add_bullet(doc, bullet_prototype, "所有展示数字都能追溯到 API／Socket 状态；接口失败时显示降级状态，不显示旧演示值。")
    add_bullet(doc, bullet_prototype, "点击 NPC、按钮、HUD 不触发人物移动；连续地面点击只执行最新 revision。")
    add_bullet(doc, bullet_prototype, "低性能设备可关闭环境动效，但保留状态反馈；正常课堂页面不因动效产生明显掉帧。")
    add_bullet(doc, bullet_prototype, "大厅、工位、协作、评审各有一张稳定截图基线，并覆盖空态、在线态、工作态和评审态。")
    add_h2(doc, "结论")
    add_body(doc, "最合适的方向不是重新设计四区，而是把已经成立的空间骨架做深：先把数据和状态变真，再把材质、光影和使用痕迹补足，最后用克制动效把行为串起来。")

    add_h1(doc, "附录")
    add_h2(doc, "本次设计依据")
    add_bullet(doc, bullet_prototype, "四区定义与人物：apps/web/src/components/world/zone-config.ts")
    add_bullet(doc, bullet_prototype, "大厅／协作／评审绘制：apps/web/src/components/world/office-zone-visuals.ts")
    add_bullet(doc, bullet_prototype, "工位绘制、深度与场景交互：apps/web/src/components/world/phaser-scene.ts")
    add_bullet(doc, bullet_prototype, "大厅、协作、评审空间边界：lobby-layout.ts、collab-room-layout.ts、review-station-layout.ts")
    add_bullet(doc, bullet_prototype, "工位角色资产与行为：workstation-visuals.ts、workstations-characters.ts、workstation-pathfinding.ts")
    add_h2(doc, "当前运行基线")
    add_body(doc, "报告中的四张截图取自 2026-07-16 当前本地运行页面，并与源码中的家具锚点、人物、状态映射和静态屏幕数字进行交叉核对。截图只作为现状依据，不代表报告中的增强已经实现。")
    add_h2(doc, "交付边界")
    add_body(doc, "本交付物是前端 UI 设计报告。它没有修改项目源码、没有写入数据库、没有重启或占用现有开发服务，也没有改变生产配置。")
    add_h2(doc, "进入代码实现时")
    add_bullet(doc, bullet_prototype, "先写四区视觉清单和真实状态测试，再做最小绘制调整，避免一次性重画整个世界。")
    add_bullet(doc, bullet_prototype, "优先复用现有 Phaser Graphics、角色 PNG、960×540 布局和深度排序，不新增第三方运行时依赖。")
    add_bullet(doc, bullet_prototype, "验收依次运行 Web 定向单测、web build 和独立 3100 端口 Playwright 烟雾测试，不停止 3000／3001。")

    doc.save(OUTPUT)
    patch_package(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    build()
