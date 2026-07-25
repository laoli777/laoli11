# -*- coding: utf-8 -*-
"""批量生成五个剧本的统一三渲二 Q 版角色立绘与场景背景。

注意：本脚本依赖本机配置的图像生成工具路径。所有提示词必须遵守
docs/art-direction.md；生成结果仍需人工检查 IP 相似性与构图规范。
"""
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).parent
IMGTOOL = r"C:\Users\李想\AppData\Roaming\kimi-desktop\daimon-share\daimon\runtime\kimi-code\home\plugins\managed\image_generation\scripts\image_generation_tool.py"
AV = ROOT / "webserver/static/assets/avatars"
BG = ROOT / "webserver/static/assets/bg"

GLOBAL_RENDER = (
    "原创三渲二美术，Cel-shading，2到3层明确色块明暗，黑色或深色均匀外轮廓，"
    "轮廓带轻微手绘抖动；纸纹、水彩边缘与手绘笔触材质，国风暖色，中等饱和度，"
    "大面积留白；禁止写实渐变、写实PBR、照片质感、现有IP角色徽章建筑道具、文字和水印"
)
CHAR_STANDARD = (
    "统一Q版三头身基础角色模型，全身像，正面四分之三视角，统一肩宽手脚比例与碰撞体型，"
    "只通过发型服装配饰区分身份，干净浅色背景，淡金轮廓光，"
    + GLOBAL_RENDER
)
BG_STANDARD = (
    "第三人称固定45度俯角的可探索游戏场景，等距感构图，可环绕旋转和缩放的空间布局，"
    "前景无遮挡，预留8到12个可点击调查物件，交互物件带淡金色发光轮廓，"
    + GLOBAL_RENDER
)

STYLE = {
    "xingqiong-xueyuan": "青金、黛蓝与暖橙，明亮温暖的原创星术学院",
    "qingyunmen-duanjian": "竹青、月白与淡墨，中国古风山门",
    "wusuo-shanzhuang": "茶褐、雾灰与旧金，民国山庄雨夜",
    "wuye-zhibojian": "黛蓝、绛紫与暖粉霓虹，现代直播空间",
    "xinyue-lieche": "墨绿、酒红与暖金，民国豪华列车",
}

# (剧本, 角色 id, 原创换装描述)。所有角色共享 CHAR_STANDARD 基础体型。
CHARS = [
    ("xingqiong-xueyuan", "cen-xinglan", "32岁女性星象导师，深紫束发，青金星轨长外套，手持黄铜观星镜"),
    ("xingqiong-xueyuan", "wen-yanqing", "48岁男性星药导师，灰白短发与圆眼镜，暖棕实验围袍，携黄铜药剂箱"),
    ("xingqiong-xueyuan", "yan-qiong", "60岁男性院长，银白短须，黛蓝院长袍与原创十二弧学院徽章，手持星轨杖"),
    ("xingqiong-xueyuan", "ling-lan", "35岁男性巡迹师，竹青短披肩和轻便巡查服，携折叠测风仪"),
    ("xingqiong-xueyuan", "pei-yaoting", "50岁男性理事长，暖白礼服配琥珀肩带，胸前佩戴原创理事会圆章"),
    ("xingqiong-xueyuan", "liang-xingye", "14岁男性学员，天青短斗篷与学院便装，抱着编号册"),
    ("xingqiong-xueyuan", "ye-milu", "14岁女性学员，杏粉短外套与园艺手套，携星灵饲料袋"),
    ("xingqiong-xueyuan", "zhu-zhaolin", "15岁男性学员，朱砂工装式校服与护目镜，携祭典烟火筒"),
    ("xingqiong-xueyuan", "shen-chengyin", "14岁女性学员，水青披肩与短裙，手持画板和炭笔"),
    ("xingqiong-xueyuan", "mo-yu", "38岁男性游历学者，银灰长发，墨紫层叠旅装，携黑玻璃书签"),
    ("xingqiong-xueyuan", "jin-ya", "29岁男性烟火顾问，灰黑连帽工作披肩，腰挂符纸盒"),
    ("xingqiong-xueyuan", "qi-yehang", "33岁男性巡游团长，黛黑轻甲与长披风，佩戴原创弧轨纹章"),
    ("xingqiong-xueyuan", "gu-xingheng", "27岁男性星历师，月白长外套与单片观测镜，手持卷轴星图"),
    ("xingqiong-xueyuan", "lin-yinluo", "24岁女性乐礼师，暖金短礼裙与绛紫披帛，手持音叉杖"),
    ("xingqiong-xueyuan", "qiao-yu", "26岁女性巡游使，青绿轻装与高束发，携便携路线盘"),
    ("xingqiong-xueyuan", "wuzhou", "寄存在挂坠中的失控研究者残识，青灰半透明人形与破碎星轨边缘"),
    ("xingqiong-xueyuan", "wen-zhili", "41岁男性祭典司仪，赭红礼服，手持流程卷轴与圆形司仪章"),
    ("qingyunmen-duanjian", "shen-jinghong", "25岁男性大弟子，青白短打道袍，束发，背负长剑"),
    ("qingyunmen-duanjian", "liu-ruyan", "22岁女性小师妹，粉白襦裙与双丫髻，手持纸伞"),
    ("qingyunmen-duanjian", "mo-huaigu", "50岁男性执法长老，黑灰道袍与长须，手持戒尺"),
    ("qingyunmen-duanjian", "jiang-yifan", "30岁男性游方郎中，粗布衣与药箱，手持药葫芦"),
    ("wusuo-shanzhuang", "lin-shuyao", "32岁女性秘书，淡雅印花旗袍，珍珠耳坠，手持账本"),
    ("wusuo-shanzhuang", "shen-yanzhou", "28岁男性画家，旧西装马甲与卷袖衬衫，携画板"),
    ("wusuo-shanzhuang", "gu-mingqian", "45岁男性家庭医生，深色长衫与金丝眼镜，携医药箱"),
    ("wusuo-shanzhuang", "su-man", "36岁女性拍卖经理，民国修身套裙，手持拍卖槌"),
    ("wusuo-shanzhuang", "zhao-zhong", "60岁男性老管家，黑色马褂与花白短发，提暖黄灯笼"),
    ("wuye-zhibojian", "xu-zihao", "27岁男性经纪人，暖灰修身西装与耳麦，手持手机"),
    ("wuye-zhibojian", "chen-mo", "30岁男性导播，黛蓝连帽外套与监听耳机，携对讲机"),
    ("wuye-zhibojian", "su-yuqing", "26岁女性助理主播，米白针织衫与绛粉半裙，携提词卡"),
    ("wuye-zhibojian", "zhao-tianyu", "29岁男性观众代表，暖紫休闲外套与棒球帽，手持手机"),
    ("wuye-zhibojian", "he-fang", "45岁女性平台高管，深黛职业套装，手持合同夹"),
    ("xinyue-lieche", "zheng-wenyin", "26岁女性归国旅客，酒红复古洋装与小圆帽，携皮箱"),
    ("xinyue-lieche", "gu-weijun", "42岁男性随行医生，墨绿三件套西装与圆框眼镜，携医药箱"),
    ("xinyue-lieche", "bai-lu", "34岁女性富商太太，酒红丝绒旗袍与珍珠项链，执折扇"),
    ("xinyue-lieche", "shen-mo", "31岁男性秘书，暖灰马甲衬衫与怀表链，携公文包"),
    ("xinyue-lieche", "lu-wenxuan", "38岁男性作家，卡其风衣与礼帽，携笔记本"),
    ("xinyue-lieche", "ma-liu", "45岁男性列车员，黛蓝铁路制服与大檐帽，持检票钳"),
]

BGS = [
    ("xingqiong-xueyuan", "星辉祭典前夜的观星塔庭院，玻璃穹顶、十二弧星轨法阵、学院徽章灯笼、古铜星盘、卷轴、未写完的信与青金悬浮基座"),
    ("qingyunmen-duanjian", "云海山门中的闭关静室与竹林石阶，香炉、断剑架、药圃竹牌、练功册、灯笼、纸伞和旧信"),
    ("wusuo-shanzhuang", "暴雨雾夜的民国山庄书房与回廊，药酒杯、遗嘱、棋盘、瓷瓶、旧报纸、账本、雨伞与暖灯"),
    ("wuye-zhibojian", "夜间直播工作室，导播台、补光灯、保温杯、提词卡、监听耳机、快递盒、合同、手机与弹幕屏"),
    ("xinyue-lieche", "雪夜行驶中的豪华列车软卧包厢与走廊，门栓、怀表、酒杯、医药箱、皮箱、车票、信件与暖金壁灯"),
]


def gen(desc, ratio, res, background, out: Path):
    out.parent.mkdir(parents=True, exist_ok=True)
    cmd = [sys.executable, IMGTOOL, "generate", "--description", desc,
           "--ratio", ratio, "--resolution", res, "--background", background,
           "--output", str(out)]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=280)
    tail = (result.stdout or "")[-200:] + (result.stderr or "")[-200:]
    return out.exists() and out.stat().st_size > 10000, tail


def shrink_avatar(path: Path):
    from PIL import Image
    image = Image.open(path).convert("RGBA")
    image.thumbnail((256, 256), Image.LANCZOS)
    image.save(path, optimize=True)


def shrink_bg(path: Path):
    from PIL import Image
    image = Image.open(path).convert("RGB")
    if image.width > 1600:
        image = image.resize((1600, int(image.height * 1600 / image.width)), Image.LANCZOS)
    jpg = path.with_suffix(".jpg")
    image.save(jpg, quality=82, optimize=True)
    if jpg != path:
        path.unlink()


def main():
    tasks = []
    for sid, cid, look in CHARS:
        tasks.append((AV / sid / f"{cid}.png",
                      f"{look}；{STYLE[sid]}；{CHAR_STANDARD}",
                      "1:1", "1K", "transparent", "avatar"))
    for sid, scene in BGS:
        tasks.append((BG / f"{sid}.png",
                      f"{scene}；{STYLE[sid]}；{BG_STANDARD}",
                      "16:9", "2K", "opaque", "bg"))

    todo = []
    for out, desc, ratio, res, bg, kind in tasks:
        final = out.with_suffix(".jpg") if kind == "bg" else out
        if final.exists() and final.stat().st_size > 5000:
            continue
        todo.append((out, desc, ratio, res, bg, kind))
    print(f"总任务 {len(tasks)}，待生成 {len(todo)}", flush=True)

    failed = []
    with ThreadPoolExecutor(max_workers=5) as executor:
        futures = {
            executor.submit(gen, desc, ratio, res, bg, out): (out, kind)
            for out, desc, ratio, res, bg, kind in todo
        }
        for future in as_completed(futures):
            out, kind = futures[future]
            try:
                ok, tail = future.result()
            except Exception as exc:
                ok, tail = False, str(exc)[:200]
            name = f"{out.parent.name}/{out.name}"
            if ok:
                try:
                    (shrink_bg if kind == "bg" else shrink_avatar)(out)
                    print(f"OK   {name}", flush=True)
                except Exception as exc:
                    print(f"OK(压缩失败:{exc}) {name}", flush=True)
            else:
                failed.append(name)
                print(f"FAIL {name} :: {tail.strip()[:150]}", flush=True)
    print(f"本轮完成，失败 {len(failed)}: {failed}", flush=True)


if __name__ == "__main__":
    main()
