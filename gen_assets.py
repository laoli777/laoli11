# -*- coding: utf-8 -*-
"""批量生成五个剧本的 Q 版 3D 角色立绘头像 + 剧本场景背景。

- 断点续传：已存在且处理过的资产自动跳过
- 5 个并行子进程调用 image_generation 插件脚本
- 生成后用 PIL 压缩：头像 256px PNG（保留透明），背景 1600px JPG
用法: python gen_assets.py
"""
import subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).parent
IMGTOOL = r"C:\Users\李想\AppData\Roaming\kimi-desktop\daimon-share\daimon\runtime\kimi-code\home\plugins\managed\image_generation\scripts\image_generation_tool.py"
AV = ROOT / "webserver/static/assets/avatars"
BG = ROOT / "webserver/static/assets/bg"

Q = "三维Q版chibi角色立绘，大头小身体二头身比例，皮克斯式3D渲染，釉面光泽材质，大眼睛，柔和影棚光，全身像，干净构图，游戏角色立绘"

STYLE = {
    "luoke-wangguo": "完全仿照洛克王国游戏的美术风格，色彩鲜艳饱和，梦幻魔法学院氛围，卡通渲染",
    "qingyunmen-duanjian": "中国仙侠古风，青绿山水色调，飘逸道袍，云雾仙境氛围",
    "wusuo-shanzhuang": "1930年代民国风，复古色调，雾气山庄暖灯氛围",
    "wuye-zhibojian": "现代都市潮流风，直播间霓虹粉蓝色调，时尚活力氛围",
    "xinyue-lieche": "1930年代民国复古风，豪华列车暖金色调，优雅怀旧氛围",
}

# (剧本, 角色id, 外观描述)
CHARS = [
    # ---- 洛克王国：圣石之夜（完全仿洛克王国）----
    ("luoke-wangguo", "sherry", "优雅的女性占卜课老师，32岁，深紫色长发，星空图案长裙，手持发光水晶球，星月金饰"),
    ("luoke-wangguo", "robert", "48岁男性皇家炼金术士，圆眼镜，灰白短发，棕色马甲配白色炼金长袍，手持发光试管与烧瓶"),
    ("luoke-wangguo", "griffin", "60岁魔法学院院长老者，雪白长胡子，深蓝色院长法袍配金色鹰徽，尖顶法师帽，手持法杖"),
    ("luoke-wangguo", "musashi", "35岁男性皇家猎手，墨绿猎装与披风，背负长弓箭袋，短发利落，神情警觉"),
    ("luoke-wangguo", "andrew", "50岁威严国王，金色王冠，红金配色王袍配白鼬毛领，手持宝石权杖，络腮胡"),
    ("luoke-wangguo", "demo", "14岁见习魔法师少年，天蓝色学徒袍与尖顶小帽，手持星光小魔杖，腼腆热心"),
    ("luoke-wangguo", "amy", "14岁温柔见习魔法师少女，粉色学徒裙，头发别着花朵发卡，怀抱一只可爱小猫咪宠物"),
    ("luoke-wangguo", "vulcan", "15岁火系见习魔法师少年，火红短发，红黄学徒袍，头戴护目镜，手持烟花筒，顽皮笑容"),
    ("luoke-wangguo", "aqua", "14岁安静内向的见习魔法师少女，水蓝色长发与学徒裙，手持画板与画笔，身边环绕小水滴"),
    ("luoke-wangguo", "enzo", "38岁优雅阴冷的流浪法师，银白长发，黑紫配色华丽长袍，掌心悬浮暗紫色魔法光球"),
    ("luoke-wangguo", "phantom", "29岁沉默神秘的灰黑斗篷男子，半张脸隐在兜帽阴影中，周身环绕淡烟雾"),
    ("luoke-wangguo", "yasha", "33岁冷峻的暗黑骑士团长，深色全身骑士铠甲与黑披风，手持暗黑魔晶长剑"),
    ("luoke-wangguo", "kap", "27岁王国占星师，星空图案法袍，单片眼镜，手持星图卷轴，身边漂浮星座光点"),
    ("luoke-wangguo", "medea", "24岁华丽歌者，金色渐变舞台长裙，手持金色麦克风式法杖，周身环绕发光音符"),
    ("luoke-wangguo", "lily", "26岁英气女游侠，绿色皮甲，高马尾，手持短弓，腰挂箭袋"),
    ("luoke-wangguo", "shadow-lord", "一缕幽蓝暗影残魂，半透明烟雾形态，发光的双眼，头顶悬浮暗影王冠虚影，神秘威严"),
    ("luoke-wangguo", "kulun", "41岁圆滑的王国司礼官，紫红色典礼长袍，手持典礼卷轴，笑容可掬，胸前佩戴礼官徽章"),
    # ---- 青云门·断剑 ----
    ("qingyunmen-duanjian", "shen-jinghong", "25岁仙侠门派大弟子，青白配色道袍，束发玉冠，背负长剑，正直英气"),
    ("qingyunmen-duanjian", "liu-ruyan", "22岁天真烂漫的小师妹，粉色襦裙，双丫髻，手持小纸伞，笑容甜美"),
    ("qingyunmen-duanjian", "mo-huaigu", "50岁铁面执法长老，黑灰道袍，长须，手持戒律戒尺，不怒自威"),
    ("qingyunmen-duanjian", "jiang-yifan", "30岁游方郎中，粗布衣衫，背负药箱，手持药葫芦，和善"),
    # ---- 雾锁山庄 ----
    ("wusuo-shanzhuang", "lin-shuyao", "32岁温婉的义女秘书，淡雅印花旗袍，珍珠耳坠，手持账本，端庄"),
    ("wusuo-shanzhuang", "shen-yanzhou", "28岁叛逆画家，凌乱的西装马甲与衬衫，手持画笔与调色板，神情不羁"),
    ("wusuo-shanzhuang", "gu-mingqian", "45岁儒雅家庭医生，深色长衫，手持医药箱，戴金丝眼镜"),
    ("wusuo-shanzhuang", "su-man", "36岁精明的拍卖行经理，西式修身套裙，手持拍卖槌，干练短发"),
    ("wusuo-shanzhuang", "zhao-zhong", "60岁忠诚老管家，黑色马褂，花白头发，手持一盏暖黄灯笼"),
    # ---- 午夜直播间 ----
    ("wuye-zhibojian", "xu-zihao", "27岁王牌经纪人，潮流修身西装，戴耳麦，手持手机，自信精明"),
    ("wuye-zhibojian", "chen-mo", "30岁沉默的直播间导播，黑色连帽卫衣，头戴监听耳机，手持对讲机"),
    ("wuye-zhibojian", "su-yuqing", "26岁温柔的助理主播，奶系休闲毛衣，手持环形补光灯，甜美"),
    ("wuye-zhibojian", "zhao-tianyu", "29岁土豪粉丝榜一大哥，潮牌卫衣棒球帽，手持手机刷礼物，张扬"),
    ("wuye-zhibojian", "he-fang", "45岁精明强势的平台女高管，深色职业套装，手持合同文件夹，气场强大"),
    # ---- 新月号列车 ----
    ("xinyue-lieche", "zheng-wenyin", "26岁留洋归来的千金小姐，复古洋装配小圆帽，眉眼忧郁，手持皮箱"),
    ("xinyue-lieche", "gu-weijun", "42岁温文儒雅的随行医生，三件套西装，手持医药箱，戴圆框眼镜"),
    ("xinyue-lieche", "bai-lu", "34岁端庄的富商太太，酒红色丝绒旗袍，珍珠项链，手执折扇"),
    ("xinyue-lieche", "shen-mo", "31岁精明能干的贴身秘书，马甲衬衫配怀表链，手持公文包"),
    ("xinyue-lieche", "lu-wenxuan", "38岁风趣的侦探小说作家，卡其风衣与礼帽，手持烟斗与笔记本"),
    ("xinyue-lieche", "ma-liu", "45岁老实巴交的列车员，蓝色铁路制服配大盖帽，手持检票钳，憨厚"),
]

BGS = [
    ("luoke-wangguo", "完全仿照洛克王国游戏场景：夜晚的魔法学院全景，高耸的钟楼尖塔，深蓝色星空，漂浮的青色与金色魔法光点，Q版卡通场景插画，色彩鲜艳梦幻，无人"),
    ("qingyunmen-duanjian", "中国仙侠山门夜景：云海之上的古朴门派建筑群，竹林与石阶，明月高悬，青绿山水色调，Q版卡通场景插画，无人"),
    ("wusuo-shanzhuang", "1930年代民国山庄雨夜：雾气缭绕的中西合璧庄园，窗户透出暖黄灯光，雨丝与雾，复古色调，Q版卡通场景插画，无人"),
    ("wuye-zhibojian", "现代都市夜晚的直播间大楼：霓虹粉蓝色调，巨型屏幕与弹幕光点，赛博都市氛围，Q版卡通场景插画，无人"),
    ("xinyue-lieche", "雪夜中的复古豪华列车：暖金车窗灯光，蒸汽缭绕，星空下的雪原与远山，民国复古色调，Q版卡通场景插画，无人"),
]

def gen(desc, ratio, res, background, out: Path):
    out.parent.mkdir(parents=True, exist_ok=True)
    cmd = [sys.executable, IMGTOOL, "generate", "--description", desc,
           "--ratio", ratio, "--resolution", res, "--background", background,
           "--output", str(out)]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=280)
    return out.exists() and out.stat().st_size > 10000, (r.stdout or "")[-200:] + (r.stderr or "")[-200:]

def shrink_avatar(p: Path):
    from PIL import Image
    im = Image.open(p).convert("RGBA")
    im.thumbnail((256, 256), Image.LANCZOS)
    im.save(p, optimize=True)

def shrink_bg(p: Path):
    from PIL import Image
    im = Image.open(p).convert("RGB")
    if im.width > 1600:
        im = im.resize((1600, int(im.height * 1600 / im.width)), Image.LANCZOS)
    jpg = p.with_suffix(".jpg")
    im.save(jpg, quality=82, optimize=True)
    if jpg != p:
        p.unlink()

def main():
    tasks = []  # (out_path, desc, ratio, res, bg, kind)
    for sid, cid, look in CHARS:
        out = AV / sid / f"{cid}.png"
        tasks.append((out, f"{look}，{Q}，{STYLE[sid]}", "1:1", "1K", "transparent", "avatar"))
    for sid, desc in BGS:
        out = BG / f"{sid}.png"
        tasks.append((out, desc, "16:9", "2K", "opaque", "bg"))

    todo = []
    for out, desc, ratio, res, bg, kind in tasks:
        final = out.with_suffix(".jpg") if kind == "bg" else out
        if final.exists() and final.stat().st_size > 5000:
            continue  # 已完成
        todo.append((out, desc, ratio, res, bg, kind))
    print(f"总任务 {len(tasks)}，待生成 {len(todo)}", flush=True)
    if not todo:
        return

    failed = []
    with ThreadPoolExecutor(max_workers=5) as ex:
        futs = {ex.submit(gen, desc, ratio, res, bg, out): (out, kind)
                for out, desc, ratio, res, bg, kind in todo}
        for fut in as_completed(futs):
            out, kind = futs[fut]
            try:
                ok, tail = fut.result()
            except Exception as e:
                ok, tail = False, str(e)[:200]
            name = f"{out.parent.name}/{out.name}"
            if ok:
                try:
                    (shrink_bg if kind == "bg" else shrink_avatar)(out)
                    print(f"OK   {name} ({(out.with_suffix('.jpg') if kind=='bg' else out).stat().st_size//1024}KB)", flush=True)
                except Exception as e:
                    print(f"OK(压缩失败:{e}) {name}", flush=True)
            else:
                failed.append(name)
                print(f"FAIL {name} :: {tail.strip()[:150]}", flush=True)
    print(f"\n本轮完成，失败 {len(failed)}: {failed}", flush=True)

if __name__ == "__main__":
    main()
